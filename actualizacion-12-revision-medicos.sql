-- =====================================================================
-- Saly · Actualización 12: revisar médicos desde la app
--   · Panel "Revisar médicos" dentro de la app, solo para administradoras (tabla admins).
--   · Publicar antes y verificar después: el médico aparece cuando su CÉDULA está aprobada y registró su
--     tarjeta. Mientras no se confirme su identidad, su perfil dice "Identidad por confirmar".
--   · Aviso por correo cuando se registra un médico (función aviso-medico + Resend).
--   · Las administradoras pueden ver los documentos que suben los médicos.
-- Requiere la actualización 8. Se puede correr más de una vez. No borra datos.
-- =====================================================================

-- ---------- 1. Administradoras ----------
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nombre  text not null check (char_length(nombre) between 2 and 60),
  creado  timestamptz not null default now()
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;
-- Sin políticas: nadie la lee ni la escribe desde el navegador. Se agrega gente desde SQL Editor.

create or replace function public.es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid())
$$;
revoke all on function public.es_admin() from public, anon;
grant execute on function public.es_admin() to authenticated;

-- ---------- 2. Cédula publica; identidad se confirma después ----------
alter table public.doctores add column if not exists identidad_ok boolean not null default false;
alter table public.doctores add column if not exists aviso_enviado boolean not null default false;
grant select (identidad_ok) on public.doctores to anon, authenticated;

-- Médicos con revisiones registradas: se recalcula. Médicos aprobados a mano antes (sin revisiones): se respetan.
update public.doctores d set identidad_ok = paso_aprobado(d.id, 'identidad'), verificado = paso_aprobado(d.id, 'cedula_sep')
 where exists (select 1 from public.verificaciones_medico v where v.doctor_id = d.id) and not d.identidad_ok;
update public.doctores d set identidad_ok = true
 where d.verificado and not exists (select 1 from public.verificaciones_medico v where v.doctor_id = d.id);

create or replace function public.registrar_verificacion(
  p_cedula text, p_paso text, p_resultado text, p_revisor text, p_evidencia text, p_nota text default null)
returns table (medico text, paso text, resultado text, verificado boolean, especialidad boolean, consejo boolean, consultorio boolean)
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare d doctores;
begin
  select * into d from doctores where cedula = p_cedula;
  if not found then raise exception 'No hay un médico con la cédula %', p_cedula; end if;
  insert into verificaciones_medico (doctor_id, paso, resultado, revisor, evidencia)
  values (d.id, p_paso, p_resultado, p_revisor, p_evidencia);

  update doctores x set
    verificado             = paso_aprobado(d.id, 'cedula_sep'),     -- con esto (y su tarjeta) ya aparece
    identidad_ok           = paso_aprobado(d.id, 'identidad'),      -- quita "Identidad por confirmar"
    esp_verificada         = paso_aprobado(d.id, 'especialidad'),
    consejo_verificado     = paso_aprobado(d.id, 'consejo'),
    consultorio_verificado = paso_aprobado(d.id, 'consultorio'),
    verificacion_nota      = case when p_resultado = 'rechazado'
                                  then coalesce(p_nota, 'Revisa tu perfil: hay un dato que no pudimos confirmar.')
                                  else p_nota end
  where x.id = d.id
  returning * into d;

  return query select d.nombre, p_paso, p_resultado, d.verificado, d.esp_verificada, d.consejo_verificado, d.consultorio_verificado;
end $$;
revoke all on function public.registrar_verificacion(text, text, text, text, text, text) from public, anon, authenticated;

create or replace function public.medicos_por_verificar()
returns table (nombre text, especialidad text, cedula text, telefono text, email text, creado timestamptz,
               cedula_sep text, identidad text, documentos bigint)
language sql stable security definer set search_path = public, pg_temp as $$
  select d.nombre, d.especialidad, d.cedula, d.telefono, u.email::text, d.creado,
         coalesce((select v.resultado from verificaciones_medico v where v.doctor_id = d.id and v.paso = 'cedula_sep' order by v.creado desc limit 1), 'pendiente'),
         coalesce((select v.resultado from verificaciones_medico v where v.doctor_id = d.id and v.paso = 'identidad' order by v.creado desc limit 1), 'pendiente'),
         (select count(*) from storage.objects o where o.bucket_id = 'documentos-medicos' and (storage.foldername(o.name))[1] = d.user_id::text)
    from doctores d left join auth.users u on u.id = d.user_id
   where not (d.verificado and d.identidad_ok)
   order by d.creado
$$;
revoke all on function public.medicos_por_verificar() from public, anon, authenticated;

-- Si cambia su nombre o cédula, se vuelve a revisar todo.
create or replace function public.doctores_revision() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null then
    if new.especialidad is distinct from old.especialidad then
      new.verificado := false; new.esp_verificada := false; new.consejo_verificado := false;
      new.verificacion_nota := 'Cambiaste tu especialidad: la volvemos a revisar.';
    end if;
    if new.cedula is distinct from old.cedula or new.nombre is distinct from old.nombre then
      new.verificado := false; new.identidad_ok := false;
      new.verificacion_nota := 'Cambiaste tu nombre o cédula: lo volvemos a revisar.';
    end if;
    if new.direccion is distinct from old.direccion or new.consultorio is distinct from old.consultorio then
      new.consultorio_verificado := false;
    end if;
  end if;
  return new;
end $$;

-- ---------- 3. Panel de revisión (solo administradoras) ----------
create or replace function public.admin_medicos(p_todos boolean default false) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not es_admin() then perform hd_error('no_admin', 'Solo el equipo de Saly puede ver esto.'); end if;
  return coalesce((select jsonb_agg(x order by x.creado) from (
    select d.id, d.nombre, d.especialidad, d.cedula, d.telefono, u.email::text as email, d.creado, d.zona,
           d.universidad, d.verificado, d.identidad_ok, d.tarjeta_ok, d.suspendido, d.verificacion_nota as nota,
           d.esp_verificada, d.consejo_verificado, d.consultorio_verificado,
           (d.verificado and d.tarjeta_ok and not d.suspendido) as publicado,
           coalesce((select v.resultado from verificaciones_medico v where v.doctor_id = d.id and v.paso = 'cedula_sep' order by v.creado desc limit 1), 'pendiente') as cedula_sep,
           coalesce((select v.resultado from verificaciones_medico v where v.doctor_id = d.id and v.paso = 'identidad' order by v.creado desc limit 1), 'pendiente') as identidad,
           coalesce((select jsonb_agg(jsonb_build_object('nombre', o.name, 'creado', o.created_at) order by o.created_at)
                       from storage.objects o where o.bucket_id = 'documentos-medicos'
                        and (storage.foldername(o.name))[1] = d.user_id::text), '[]'::jsonb) as documentos,
           coalesce((select jsonb_agg(jsonb_build_object('paso', v.paso, 'resultado', v.resultado, 'revisor', v.revisor,
                                                         'evidencia', v.evidencia, 'creado', v.creado) order by v.creado desc)
                       from verificaciones_medico v where v.doctor_id = d.id), '[]'::jsonb) as historial
      from doctores d left join auth.users u on u.id = d.user_id
     where p_todos or not (d.verificado and d.identidad_ok and d.tarjeta_ok)
  ) x), '[]'::jsonb);
end $$;
revoke all on function public.admin_medicos(boolean) from public, anon;
grant execute on function public.admin_medicos(boolean) to authenticated;

create or replace function public.admin_verificar(p_doctor text, p_paso text, p_resultado text,
                                                  p_evidencia text, p_nota text default null)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_nombre text; v_cedula text; r record;
begin
  select nombre into v_nombre from admins where user_id = auth.uid();
  if v_nombre is null then perform hd_error('no_admin', 'Solo el equipo de Saly puede hacer esto.'); end if;
  if p_paso not in ('cedula_sep','identidad','especialidad','consejo','consultorio') then perform hd_error('paso_invalido', 'Paso desconocido.'); end if;
  if p_resultado not in ('aprobado','rechazado') then perform hd_error('paso_invalido', 'Resultado desconocido.'); end if;
  if char_length(coalesce(btrim(p_evidencia), '')) < 5 then perform hd_error('falta_evidencia', 'Escribe qué revisaste (mínimo 5 letras).'); end if;
  select cedula into v_cedula from doctores where id = p_doctor;
  if v_cedula is null then perform hd_error('medico_no_encontrado', 'No encontramos a ese médico.'); end if;
  select * into r from registrar_verificacion(v_cedula, p_paso, p_resultado, v_nombre, left(btrim(p_evidencia), 1000),
                                               nullif(left(btrim(coalesce(p_nota, '')), 300), ''));
  return to_jsonb(r);
end $$;
revoke all on function public.admin_verificar(text, text, text, text, text) from public, anon;
grant execute on function public.admin_verificar(text, text, text, text, text) to authenticated;

-- Las administradoras pueden abrir los documentos que suben los médicos.
drop policy if exists "documentos medicos: equipo Saly" on storage.objects;
create policy "documentos medicos: equipo Saly" on storage.objects for select to authenticated
  using (bucket_id = 'documentos-medicos' and public.es_admin());

-- ---------- 4. Aviso por correo al registrarse un médico ----------
-- Guarda aquí la dirección de la función (se hace una sola vez, ver instrucciones).
insert into public.config_plataforma (clave, valor) values ('aviso_medico_url', 'null'::jsonb)
on conflict (clave) do nothing;

create or replace function public.avisar_medico_nuevo() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_url text;
begin
  select valor #>> '{}' into v_url from config_plataforma where clave = 'aviso_medico_url';
  if v_url is null or v_url !~ '^https://' or not exists (select 1 from pg_extension where extname = 'pg_net') then
    return new;
  end if;
  begin
    -- La función no confía en lo que le mandan: solo recibe el id y revisa en la base que sea un registro nuevo.
    execute 'select net.http_post(url := $1, body := $2, headers := $3)'
      using v_url, jsonb_build_object('doctor_id', new.id), jsonb_build_object('Content-Type', 'application/json');
  exception when others then null;   -- un aviso fallido nunca impide que el médico se registre
  end;
  return new;
end $$;
drop trigger if exists doctores_aviso on public.doctores;
create trigger doctores_aviso after insert on public.doctores for each row execute function public.avisar_medico_nuevo();
