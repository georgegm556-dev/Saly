-- =====================================================================================
-- Saly · Actualización 31 · El equipo se entera de lo que suben los médicos y lo aprueba más rápido (dic 2026)
-- Requiere: 1–29. No depende de la 30. Se puede correr más de una vez. No borra datos ni toca citas, precios u horarios.
--
--   1. Avisos al equipo: la base revisa cada 2 minutos si hay algo nuevo (fotos, videos, documentos, foto de perfil,
--      e-books, cambios de nombre o cédula, reportes y casos) y pide a la función «aviso-medico» UN correo que lo junta.
--      A las 9 a. m. recuerda lo que lleve casi un día sin revisarse.
--   2. Fotos de médicos de confianza: si su identidad está confirmada y la última foto que revisó el equipo se aprobó,
--      la nueva se publica sola y el equipo la ve después. Siempre pasan por revisión: videos, cirugías, «otra foto»,
--      las que dicen mostrar accesibilidad y las que traen precios, teléfonos, enlaces o promesas.
--      Si el equipo quita una, la siguiente vuelve a esperar revisión.
--      La foto de perfil y la portada se publican al momento, como antes; ahora el equipo las ve y puede quitarlas.
--   3. Documentos: el panel muestra al médico que subió un documento sin revisar, aunque ya esté publicado.
--   Banderas: avisos_equipo y fotos_confianza. Para apagar una: update config_plataforma set valor='false' where clave='…'.
--
-- Reversión sin borrar datos: apagar las dos banderas y
--   select cron.unschedule('saly-avisos-equipo'); select cron.unschedule('saly-recordatorio-equipo');
-- =====================================================================================

do $$ begin
  if coalesce((select (valor #>> '{}')::int from public.config_plataforma where clave = 'esquema_version'), 0) < 29 then
    raise exception 'Falta la actualización 29. Corre antes las actualizaciones 27, 28 y 29.';
  end if;
end $$;

-- ---------- 1. Datos ----------
alter table public.medios_medico add column if not exists auto  boolean not null default false;   -- se publicó sola
alter table public.medios_medico add column if not exists visto timestamptz;                       -- cuándo la vio una persona del equipo

-- Última foto de perfil (con su portada) que vio el equipo. Privada: «doctores» solo concede columnas una por una.
alter table public.doctores add column if not exists foto_vista text;

-- Lo que decide el equipo sobre las fotos de cada médico. La última decisión dice si es de confianza.
create table if not exists public.medios_revisiones (
  id        bigint generated always as identity primary key,
  doctor_id text not null references public.doctores(id) on delete cascade,
  medio_id  uuid,
  aprobada  boolean not null,
  quien     text not null,
  creado    timestamptz not null default now()
);
create index if not exists medios_revisiones_doc on public.medios_revisiones (doctor_id, id desc);
alter table public.medios_revisiones enable row level security;
revoke all on public.medios_revisiones from anon, authenticated;

-- Lo revisado antes de esta actualización cuenta igual.
insert into public.medios_revisiones (doctor_id, medio_id, aprobada, quien, creado)
select m.doctor_id, m.id, m.estado = 'aprobado', m.revisado_por, m.revisado
  from public.medios_medico m
 where m.revisado is not null and m.revisado_por is not null and not m.auto and m.estado in ('aprobado', 'rechazado')
   and not exists (select 1 from public.medios_revisiones r where r.medio_id = m.id)
 order by m.revisado;
update public.medios_medico set visto = revisado where visto is null and not auto and revisado is not null;

-- Qué se avisó y cuándo. La clave identifica cada cosa: no se avisa dos veces de lo mismo.
create table if not exists public.avisos_equipo (
  clave     text primary key check (char_length(clave) <= 400),
  tipo      text not null,
  doctor_id text references public.doctores(id) on delete cascade,
  creado    timestamptz not null default now(),
  tomado    timestamptz,
  intentos  int not null default 0,
  enviado   timestamptz
);
create index if not exists avisos_equipo_pend on public.avisos_equipo (creado) where enviado is null;
alter table public.avisos_equipo enable row level security;
revoke all on public.avisos_equipo from anon, authenticated;

insert into public.config_plataforma (clave, valor) values
  ('avisos_equipo', 'true'::jsonb), ('fotos_confianza', 'true'::jsonb), ('avisos_equipo_recordado', 'null'::jsonb)
on conflict (clave) do nothing;

-- ---------- 2. Fotos de médicos de confianza ----------
create or replace function public.medico_de_confianza(p_doc text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select valor = 'true'::jsonb from config_plataforma where clave = 'fotos_confianza'), false)
     and exists (select 1 from doctores where id = p_doc and verificado and identidad_ok and not suspendido)
     and coalesce((select aprobada from medios_revisiones where doctor_id = p_doc order by id desc limit 1), false)
$$;
revoke all on function public.medico_de_confianza(text) from public, anon, authenticated;

-- ¿Esta foto puede publicarse sin que alguien la vea antes?
create or replace function public.foto_sin_riesgo(p_tipo text, p_texto text, p_muestra text[]) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select p_tipo in ('lugar', 'ruta')
     and coalesce(p_texto, '') ~ '^#(con|pro|tec|eqp|cur)( |$)'
     and coalesce(cardinality(p_muestra), 0) = 0
     and coalesce(p_texto, '') !~* '(\$|%|@|https?:|www\.|\.com|\mwhats|\mpromo|\moferta|\mdescuento|\mgratis|\mgarant|\mcura[rns]?\M|\mpaciente|antes y desp|[0-9][0-9 .-]{5,}[0-9])'
$$;
revoke all on function public.foto_sin_riesgo(text, text, text[]) from public, anon, authenticated;

create or replace function public.medio_guardar(p_tipo text, p_sede text, p_orden int, p_texto text,
                                               p_foto text, p_video text, p_muestra text[])
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare d doctores; v_txt text := nullif(btrim(coalesce(p_texto, '')), ''); v_id uuid; v_borrar text[]; v_mas text[] := '{}';
        v_sede text := coalesce(nullif(p_sede, ''), 'p'); v_orden int := coalesce(p_orden, 1); v_max int; v_auto boolean;
begin
  select * into d from doctores where user_id = auth.uid();
  if d.id is null then perform hd_error('no_medico', 'Solo un médico registrado puede subir fotos.'); end if;
  if p_tipo not in ('video', 'ruta', 'lugar') then perform hd_error('medio_invalido', 'Tipo no válido.'); end if;
  if p_tipo = 'video' then v_sede := 'p'; v_orden := 1; end if;
  if v_sede <> 'p' and not exists (select 1 from jsonb_array_elements(coalesce(d.sedes, '[]'::jsonb)) s where s->>'id' = v_sede) then
    perform hd_error('medio_invalido', 'Ese consultorio no está en tu perfil.');
  end if;
  v_max := (case p_tipo when 'lugar' then 4 when 'ruta' then 5 else 1 end);
  if v_orden < 1 or v_orden > v_max then
    perform hd_error('medio_invalido', 'Paso no válido.');
  end if;
  if p_tipo = 'video' then
    if coalesce(p_video, '') !~ '^[A-Za-z0-9_-]{11}$' then perform hd_error('video_invalido', 'Pega el enlace de un video de YouTube.'); end if;
    if char_length(coalesce(v_txt, '')) < 10 then perform hd_error('falta_resumen', 'Escribe el resumen del video.'); end if;
  else
    if coalesce(p_foto, '') !~ '^[0-9a-f-]{36}/[a-z0-9]{8,40}\.(webp|jpg)$' or split_part(p_foto, '/', 1) <> auth.uid()::text then
      perform hd_error('medio_invalido', 'Foto no válida.');
    end if;
    if p_tipo = 'ruta' and char_length(coalesce(v_txt, '')) < 3 then perform hd_error('falta_instruccion', 'Escribe qué hace el paciente en este paso.'); end if;
    if char_length(coalesce(v_txt, '')) > 90 then perform hd_error('texto_largo', 'Máximo 90 caracteres.'); end if;
  end if;
  if not (coalesce(p_muestra, '{}') <@ array['sin_escalones', 'elevador', 'estacionamiento', 'bano_accesible']::text[]) then
    perform hd_error('medio_invalido', 'Accesibilidad no válida.');
  end if;
  if (select count(*) from medios_medico where doctor_id = d.id and estado = 'pendiente') >= 30 then
    perform hd_error('demasiados', 'Tienes muchas fotos esperando revisión. Espera a que las revisemos.');
  end if;
  v_auto := foto_sin_riesgo(p_tipo, v_txt, p_muestra) and medico_de_confianza(d.id)
            -- con muchas publicadas solas que nadie ha visto, las siguientes esperan
            and (select count(*) from medios_medico where doctor_id = d.id and auto and visto is null) < 9;
  -- Lo que estaba pendiente o rechazado en ese mismo lugar se reemplaza; lo publicado sigue hasta aprobar lo nuevo.
  with x as (delete from medios_medico where doctor_id = d.id and tipo = p_tipo and sede = v_sede and orden = v_orden
               and estado in ('pendiente', 'rechazado') returning foto)
  select coalesce(array_agg(foto) filter (where foto is not null), '{}') into v_borrar from x;
  if v_auto then
    with x as (delete from medios_medico where doctor_id = d.id and tipo = p_tipo and sede = v_sede and orden = v_orden
                 and estado = 'aprobado' returning foto)
    select coalesce(array_agg(foto) filter (where foto is not null), '{}') into v_mas from x;
  end if;
  insert into medios_medico (doctor_id, tipo, sede, orden, texto, foto, video, muestra, estado, auto, revisado_por, revisado)
  values (d.id, p_tipo, v_sede, v_orden, v_txt,
          case when p_tipo = 'video' then null else p_foto end,
          case when p_tipo = 'video' then p_video else null end,
          case when p_tipo = 'video' then '{}' else coalesce(p_muestra, '{}') end,
          case when v_auto then 'aprobado' else 'pendiente' end, v_auto,
          case when v_auto then 'Publicada sola' end, case when v_auto then now() end)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'borrar', to_jsonb(v_borrar || v_mas), 'publicada', v_auto);
end $$;
revoke all on function public.medio_guardar(text, text, int, text, text, text, text[]) from public, anon;
grant execute on function public.medio_guardar(text, text, int, text, text, text, text[]) to authenticated;

-- El equipo ve lo que espera y lo que se publicó solo y nadie ha visto («auto»).
create or replace function public.admin_medios() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not es_admin() then perform hd_error('no_admin', 'Solo el equipo de Saly puede ver esto.'); end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', m.id, 'tipo', m.tipo, 'sede', m.sede, 'orden', m.orden, 'texto', m.texto, 'foto', m.foto, 'video', m.video,
      'muestra', to_jsonb(m.muestra), 'creado', m.creado, 'auto', m.auto, 'doctor_id', d.id, 'medico', d.nombre, 'cedula', d.cedula,
      'lugar', case when m.sede = 'p' then concat_ws(' · ', nullif(d.hospital, ''), nullif(d.consultorio, ''), nullif(d.direccion, ''))
                    else (select concat_ws(' · ', nullif(s->>'hospital', ''), nullif(s->>'consultorio', ''), nullif(s->>'direccion', ''))
                            from jsonb_array_elements(coalesce(d.sedes, '[]'::jsonb)) s where s->>'id' = m.sede limit 1) end)
    order by m.auto, m.creado)
    from medios_medico m join doctores d on d.id = m.doctor_id
   where m.estado = 'pendiente' or (m.estado = 'aprobado' and m.auto and m.visto is null)), '[]'::jsonb)
  || coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'tipo', 'perfil', 'auto', true, 'foto_url', d.foto_url,
                 'doctor_id', d.id, 'medico', d.nombre, 'cedula', d.cedula) order by d.nombre)
       from doctores d where d.foto_url is not null and d.foto_url is distinct from d.foto_vista), '[]'::jsonb);
end $$;
revoke all on function public.admin_medios() from public, anon;
grant execute on function public.admin_medios() to authenticated;

create or replace function public.admin_revisar_medio(p_id uuid, p_aprobar boolean, p_motivo text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_nombre text; m medios_medico; v_borrar text[];
begin
  select nombre into v_nombre from admins where user_id = auth.uid();
  if v_nombre is null then perform hd_error('no_admin', 'Solo el equipo de Saly puede hacer esto.'); end if;
  select * into m from medios_medico
   where id = p_id and (estado = 'pendiente' or (estado = 'aprobado' and auto and visto is null)) for update;
  if m.id is null then perform hd_error('no_encontrado', 'Esa foto ya no está en revisión.'); end if;
  if not p_aprobar then
    if char_length(coalesce(btrim(p_motivo), '')) < 3 then perform hd_error('falta_nota', 'Elige o escribe el motivo.'); end if;
    update medios_medico set estado = 'rechazado', motivo = left(btrim(p_motivo), 300), revisado_por = v_nombre, revisado = now(), visto = now()
     where id = p_id;
    insert into medios_revisiones (doctor_id, medio_id, aprobada, quien) values (m.doctor_id, m.id, false, v_nombre);
    return jsonb_build_object('borrar', '[]'::jsonb);
  end if;
  -- Al aprobar, lo publicado antes en ese mismo lugar se retira.
  with x as (delete from medios_medico where doctor_id = m.doctor_id and tipo = m.tipo and sede = m.sede and orden = m.orden
               and id <> m.id and estado = 'aprobado' returning foto)
  select coalesce(array_agg(foto) filter (where foto is not null), '{}') into v_borrar from x;
  update medios_medico set estado = 'aprobado', motivo = null, revisado_por = v_nombre, revisado = now(), visto = now() where id = p_id;
  insert into medios_revisiones (doctor_id, medio_id, aprobada, quien) values (m.doctor_id, m.id, true, v_nombre);
  return jsonb_build_object('borrar', to_jsonb(v_borrar));
end $$;
revoke all on function public.admin_revisar_medio(uuid, boolean, text) from public, anon;
grant execute on function public.admin_revisar_medio(uuid, boolean, text) to authenticated;

-- Foto de perfil y portada: «está bien» la da por vista; «quitar» la retira y le dice al médico por qué.
create or replace function public.admin_revisar_perfil(p_doctor text, p_foto text, p_aprobar boolean, p_motivo text) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if not es_admin() then perform hd_error('no_admin', 'Solo el equipo de Saly puede hacer esto.'); end if;
  if not p_aprobar and char_length(coalesce(btrim(p_motivo), '')) < 3 then perform hd_error('falta_nota', 'Elige o escribe el motivo.'); end if;
  if p_aprobar then update doctores set foto_vista = foto_url where id = p_doctor and foto_url = p_foto;
  else update doctores set foto_url = null, foto_vista = null, verificacion_nota = 'Quitamos tu foto de perfil: ' || left(btrim(p_motivo), 200) || '. Sube otra cuando quieras.'
        where id = p_doctor and foto_url = p_foto; end if;
  if not found then perform hd_error('no_encontrado', 'El médico ya cambió esa foto. Vuelve a abrir la lista.'); end if;
end $$;
revoke all on function public.admin_revisar_perfil(text, text, boolean, text) from public, anon;
grant execute on function public.admin_revisar_perfil(text, text, boolean, text) to authenticated;

-- Para que al quitar una foto también se borre su archivo (borrar pide poder verlo).
drop policy if exists "fotos medicos: el equipo ve" on storage.objects;
drop policy if exists "fotos medicos: el equipo borra" on storage.objects;
drop policy if exists "fotos perfil: el equipo ve" on storage.objects;
create policy "fotos medicos: el equipo ve" on storage.objects for select to authenticated using (bucket_id = 'fotos-medicos' and public.es_admin());
create policy "fotos medicos: el equipo borra" on storage.objects for delete to authenticated using (bucket_id = 'fotos-medicos' and public.es_admin());
create policy "fotos perfil: el equipo ve" on storage.objects for select to authenticated using (bucket_id = 'fotos-perfil' and public.es_admin());

-- ---------- 3. Documentos sin revisar ----------
-- Un documento está revisado cuando hay una revisión de ese paso posterior a él.
create or replace function public.documentos_sin_revisar(p_doc text default null)
returns table (doctor_id text, nombre text, paso text, creado timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select d.id, o.name, t.paso, o.created_at
    from storage.objects o
    join doctores d on d.user_id::text = (storage.foldername(o.name))[1]
    cross join lateral (select split_part(regexp_replace(o.name, '^.*/', ''), '-', 1) as paso) t
   where o.bucket_id = 'documentos-medicos' and t.paso in ('especialidad', 'consejo', 'consultorio') and (p_doc is null or d.id = p_doc)
     and not exists (select 1 from verificaciones_medico v where v.doctor_id = d.id and v.paso = t.paso and v.creado > o.created_at)
$$;
revoke all on function public.documentos_sin_revisar(text) from public, anon, authenticated;

create or replace function public.admin_medicos(p_todos boolean default false) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not es_admin() then perform hd_error('no_admin', 'Solo el equipo de Saly puede ver esto.'); end if;
  return coalesce((select jsonb_agg(x order by x.creado) from (
    select d.id, d.nombre, d.especialidad, d.cedula, d.telefono, u.email::text as email, d.creado, d.zona,
           d.universidad, d.verificado, d.identidad_ok, d.tarjeta_ok, d.suspendido, d.verificacion_nota as nota,
           d.esp_verificada, d.consejo_verificado, d.consultorio_verificado,
           (d.verificado and tarjeta_cumple(d.tarjeta_ok) and not d.suspendido) as publicado,
           coalesce((select v.resultado from verificaciones_medico v where v.doctor_id = d.id and v.paso = 'cedula_sep' order by v.creado desc limit 1), 'pendiente') as cedula_sep,
           coalesce((select v.resultado from verificaciones_medico v where v.doctor_id = d.id and v.paso = 'identidad' order by v.creado desc limit 1), 'pendiente') as identidad,
           coalesce((select jsonb_agg(jsonb_build_object('nombre', o.name, 'creado', o.created_at) order by o.created_at)
                       from storage.objects o where o.bucket_id = 'documentos-medicos'
                        and (storage.foldername(o.name))[1] = d.user_id::text), '[]'::jsonb) as documentos,
           coalesce((select jsonb_agg(jsonb_build_object('nombre', s.nombre, 'paso', s.paso) order by s.creado) from documentos_sin_revisar(d.id) s), '[]'::jsonb) as docs_nuevos,
           coalesce((select jsonb_agg(jsonb_build_object('paso', v.paso, 'resultado', v.resultado, 'revisor', v.revisor,
                                                         'evidencia', v.evidencia, 'creado', v.creado) order by v.creado desc)
                       from verificaciones_medico v where v.doctor_id = d.id), '[]'::jsonb) as historial
      from doctores d left join auth.users u on u.id = d.user_id
     where p_todos or not (d.verificado and d.identidad_ok and tarjeta_cumple(d.tarjeta_ok))
        or exists (select 1 from documentos_sin_revisar(d.id))
  ) x), '[]'::jsonb);
end $$;
revoke all on function public.admin_medicos(boolean) from public, anon;
grant execute on function public.admin_medicos(boolean) to authenticated;

-- ---------- 4. Avisos al equipo ----------
-- Todo lo que hoy necesita a una persona del equipo (o que conviene que vea), con una clave estable por cosa.
create or replace function public.equipo_novedades()
returns table (clave text, tipo text, doctor_id text, creado timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select 'medio:' || m.id, case when m.tipo = 'video' then 'video' else 'foto' end, m.doctor_id, m.creado
    from medios_medico m where m.estado = 'pendiente'
  union all
  select 'auto:' || m.id, 'foto_sola', m.doctor_id, m.creado
    from medios_medico m where m.estado = 'aprobado' and m.auto and m.visto is null
  union all
  select 'doc:' || s.nombre, 'documento', s.doctor_id, s.creado from documentos_sin_revisar(null) s
  union all
  select 'ebook:' || e.id || ':' || extract(epoch from e.actualizado)::bigint, 'ebook', e.doctor_id, e.actualizado
    from ebooks e where e.estado = 'en_revision'
  union all   -- la foto de perfil se publica al momento: se avisa para que alguien la vea
  select 'perfil:' || d.id || ':' || md5(d.foto_url), 'perfil', d.id, now() from doctores d where d.foto_url is not null and d.foto_url is distinct from d.foto_vista
  union all   -- cambió su especialidad (o Saly corrigió su nombre o cédula): dejó de verse hasta que se revise
  select 'cambio:' || d.id || ':' || md5(concat_ws('|', d.nombre, d.cedula, d.especialidad)), 'cambio', d.id, now()
    from doctores d where not d.verificado and d.verificacion_nota like 'Cambiaste tu %'
  union all   -- médico nuevo cuyo aviso inmediato no salió
  select 'medico:' || d.id, 'medico', d.id, d.creado
    from doctores d where not d.verificado and not d.aviso_enviado and d.creado < now() - interval '15 minutes'
     and not exists (select 1 from verificaciones_medico v where v.doctor_id = d.id)
  union all
  select 'reporte:' || r.id, 'reporte', r.doctor_id, r.creado from reportes_medico r where r.resuelto is null
  union all
  select 'caso:' || c.id, 'caso', null, c.creado from casos_soporte c where c.estado = 'abierto'
$$;
revoke all on function public.equipo_novedades() from public, anon, authenticated;

create or replace function public.equipo_llamar(p_cuerpo jsonb) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_url text;
begin
  select valor #>> '{}' into v_url from config_plataforma where clave = 'aviso_medico_url';
  if v_url is null or v_url !~ '^https://' or not exists (select 1 from pg_extension where extname = 'pg_net') then return false; end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3)' using v_url, p_cuerpo, jsonb_build_object('Content-Type', 'application/json');
  return true;
exception when others then return false;
end $$;
revoke all on function public.equipo_llamar(jsonb) from public, anon, authenticated;

-- La corre el programador cada 2 minutos. Anota lo nuevo y, cuando el médico deja de subir (o a los 10 minutos), pide el correo.
create or replace function public.equipo_avisar() returns text
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_n int; v_primero timestamptz; v_ultimo timestamptz;
begin
  if not coalesce((select valor = 'true'::jsonb from config_plataforma where clave = 'avisos_equipo'), false) then return 'apagado'; end if;
  insert into avisos_equipo (clave, tipo, doctor_id) select n.clave, n.tipo, n.doctor_id from equipo_novedades() n on conflict (clave) do nothing;
  select count(*), min(creado), max(creado) into v_n, v_primero, v_ultimo from avisos_equipo
   where enviado is null and intentos < 6 and (tomado is null or tomado < now() - interval '10 minutes');
  if v_n = 0 then return 'nada'; end if;
  if v_ultimo > now() - interval '110 seconds' and v_primero > now() - interval '10 minutes' then return 'espera'; end if;
  return case when equipo_llamar('{"equipo": true}'::jsonb) then 'pedido' else 'sin_funcion' end;
end $$;
revoke all on function public.equipo_avisar() from public, anon, authenticated;

-- Las usa solo la función «aviso-medico» (llave de servidor). Lo que ya se resolvió entre tanto no se avisa.
create or replace function public.equipo_tomar() returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v jsonb;
begin
  if not coalesce((select valor = 'true'::jsonb from config_plataforma where clave = 'avisos_equipo'), false) then return '[]'::jsonb; end if;
  delete from avisos_equipo a where a.enviado is null and a.tipo <> 'prueba' and not exists (select 1 from equipo_novedades() n where n.clave = a.clave);
  with t as (
    select clave from avisos_equipo where enviado is null and intentos < 6 and (tomado is null or tomado < now() - interval '10 minutes')
     order by creado limit 60 for update skip locked
  ), u as (
    update avisos_equipo a set tomado = now(), intentos = a.intentos + 1 from t where a.clave = t.clave returning a.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('clave', u.clave, 'tipo', u.tipo, 'doctor_id', u.doctor_id, 'medico', d.nombre) order by u.creado), '[]'::jsonb)
    into v from u left join doctores d on d.id = u.doctor_id;
  return v;
end $$;
revoke all on function public.equipo_tomar() from public, anon, authenticated;
grant execute on function public.equipo_tomar() to service_role;

create or replace function public.equipo_enviado(p_claves text[]) returns int
language sql volatile security definer set search_path = public, pg_temp as $$
  with u as (update avisos_equipo set enviado = now() where clave = any(p_claves) and enviado is null returning 1) select count(*)::int from u
$$;
revoke all on function public.equipo_enviado(text[]) from public, anon, authenticated;
grant execute on function public.equipo_enviado(text[]) to service_role;

-- Recordatorio: una vez al día, por la mañana, de lo que lleva más de 20 horas esperando (no de lo que ya está publicado).
create or replace function public.equipo_recordatorio() returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v jsonb; v_hoy text := (now() at time zone 'America/Mexico_City')::date::text; v_hora int := extract(hour from now() at time zone 'America/Mexico_City');
begin
  if v_hora not between 9 and 11 or not coalesce((select valor = 'true'::jsonb from config_plataforma where clave = 'avisos_equipo'), false) then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(jsonb_build_object('tipo', n.tipo, 'doctor_id', n.doctor_id, 'medico', d.nombre) order by a.creado), '[]'::jsonb) into v
    from equipo_novedades() n join avisos_equipo a on a.clave = n.clave left join doctores d on d.id = n.doctor_id
   where n.tipo not in ('foto_sola', 'perfil') and a.creado < now() - interval '20 hours';
  if jsonb_array_length(v) = 0 then return v; end if;
  update config_plataforma set valor = to_jsonb(v_hoy) where clave = 'avisos_equipo_recordado' and valor is distinct from to_jsonb(v_hoy);
  if not found then return '[]'::jsonb; end if;
  return v;
end $$;
revoke all on function public.equipo_recordatorio() from public, anon, authenticated;
grant execute on function public.equipo_recordatorio() to service_role;

-- Lo que ya existía no se avisa de golpe; las fotos de perfil de antes cuentan como vistas.
update public.doctores set foto_vista = foto_url where foto_url is not null and foto_vista is null and not exists (select 1 from public.avisos_equipo);
insert into public.avisos_equipo (clave, tipo, doctor_id, enviado) select n.clave, n.tipo, n.doctor_id, now() from public.equipo_novedades() n
 where not exists (select 1 from public.avisos_equipo) on conflict (clave) do nothing;

-- ---------- 5. Programador ----------
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('saly-avisos-equipo', '*/2 * * * *', 'select public.equipo_avisar()');
    perform cron.schedule('saly-recordatorio-equipo', '3 15 * * *', $c$select public.equipo_llamar('{"recordatorio": true}'::jsonb)$c$);   -- 9:03 en el centro de México
  end if;
end $$;

select 'actualización 31' as listo, (select valor from public.config_plataforma where clave = 'avisos_equipo') as avisos_equipo,
       (select valor from public.config_plataforma where clave = 'fotos_confianza') as fotos_confianza,
       (select count(*) from public.avisos_equipo where enviado is null) as por_avisar,
       (select count(*) from public.medios_revisiones) as revisiones;
