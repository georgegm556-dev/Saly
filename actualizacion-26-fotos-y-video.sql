-- =====================================================================
-- Actualización 26: fotos y video del perfil del médico.
--   «Conóceme»: video corto (enlace de YouTube) con resumen escrito obligatorio.
--   «Así llegas»: hasta 5 fotos en orden por consultorio, cada una con una instrucción.
--   «El lugar por dentro»: hasta 4 fotos.
--   Accesibilidad: solo se muestra lo que alguna foto aprobada dice mostrar.
-- Todo entra como «pendiente» y lo publica el equipo de Saly.
-- Se puede correr más de una vez.
-- =====================================================================

-- ---------- 1. Tabla ----------
create table if not exists public.medios_medico (
  id           uuid primary key default gen_random_uuid(),
  doctor_id    text not null references public.doctores(id) on delete cascade,
  tipo         text not null check (tipo in ('video', 'ruta', 'lugar')),
  sede         text not null default 'p' check (sede ~ '^[A-Za-z0-9_-]{1,40}$'),
  orden        smallint not null default 1 check (orden between 1 and 5),
  texto        text check (texto is null or char_length(texto) <= 300),
  foto         text check (foto is null or foto ~ '^[0-9a-f-]{36}/[a-z0-9]{8,40}\.(webp|jpg)$'),
  video        text check (video is null or video ~ '^[A-Za-z0-9_-]{11}$'),
  muestra      text[] not null default '{}'
               check (muestra <@ array['sin_escalones', 'elevador', 'estacionamiento', 'bano_accesible']::text[]),
  estado       text not null default 'pendiente' check (estado in ('pendiente', 'aprobado', 'rechazado')),
  motivo       text check (motivo is null or char_length(motivo) <= 300),
  revisado_por text,
  revisado     timestamptz,
  creado       timestamptz not null default now(),
  constraint medios_video_o_foto check ((tipo = 'video') = (video is not null) and (tipo = 'video') = (foto is null)),
  constraint medios_lugar_max check (tipo <> 'lugar' or orden <= 4),
  constraint medios_video_uno check (tipo <> 'video' or (orden = 1 and sede = 'p'))
);
create index if not exists medios_medico_doc on public.medios_medico (doctor_id, estado);

alter table public.medios_medico enable row level security;
revoke all on public.medios_medico from anon, authenticated;
grant select on public.medios_medico to anon, authenticated;

-- Las políticas usan funciones propias: los permisos por columna de «doctores» no dejan leer user_id.
create or replace function public.medio_es_mio(p_doc text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from doctores where id = p_doc and user_id = auth.uid())
$$;
create or replace function public.medio_publico(p_doc text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from doctores where id = p_doc and verificado and tarjeta_cumple(tarjeta_ok) and not suspendido)
$$;
revoke all on function public.medio_es_mio(text) from public;
revoke all on function public.medio_publico(text) from public;
grant execute on function public.medio_es_mio(text) to anon, authenticated;
grant execute on function public.medio_publico(text) to anon, authenticated;

drop policy if exists "medios: aprobados de médicos visibles" on public.medios_medico;
create policy "medios: aprobados de médicos visibles" on public.medios_medico for select to anon, authenticated
  using (estado = 'aprobado' and public.medio_publico(doctor_id));
drop policy if exists "medios: los míos" on public.medios_medico;
create policy "medios: los míos" on public.medios_medico for select to authenticated
  using (public.medio_es_mio(doctor_id));

-- ---------- 2. Archivos: carpeta propia, solo .webp o .jpg, máximo 600 KB ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-perfil', 'fotos-perfil', true, 614400, array['image/webp', 'image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = 614400, allowed_mime_types = array['image/webp', 'image/jpeg'];

drop policy if exists "fotos perfil: subir las propias" on storage.objects;
drop policy if exists "fotos perfil: borrar las propias" on storage.objects;
drop policy if exists "fotos perfil: ver las propias" on storage.objects;
drop policy if exists "fotos perfil: el equipo borra" on storage.objects;
create policy "fotos perfil: subir las propias" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos-perfil' and (storage.foldername(name))[1] = auth.uid()::text
              and exists (select 1 from public.doctores d where d.user_id = auth.uid()));
create policy "fotos perfil: borrar las propias" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos-perfil' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "fotos perfil: ver las propias" on storage.objects for select to authenticated
  using (bucket_id = 'fotos-perfil' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "fotos perfil: el equipo borra" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos-perfil' and public.es_admin());

-- ---------- 3. El médico sube o cambia una pieza ----------
-- Regresa las fotos que ya no se usan, para que la app las borre del almacenamiento.
create or replace function public.medio_guardar(p_tipo text, p_sede text, p_orden int, p_texto text,
                                               p_foto text, p_video text, p_muestra text[])
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare d doctores; v_txt text := nullif(btrim(coalesce(p_texto, '')), ''); v_id uuid; v_borrar text[];
        v_sede text := coalesce(nullif(p_sede, ''), 'p'); v_orden int := coalesce(p_orden, 1); v_max int;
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
  -- Lo que estaba pendiente o rechazado en ese mismo lugar se reemplaza; lo publicado sigue hasta aprobar lo nuevo.
  with x as (delete from medios_medico where doctor_id = d.id and tipo = p_tipo and sede = v_sede and orden = v_orden
               and estado in ('pendiente', 'rechazado') returning foto)
  select coalesce(array_agg(foto) filter (where foto is not null), '{}') into v_borrar from x;
  insert into medios_medico (doctor_id, tipo, sede, orden, texto, foto, video, muestra)
  values (d.id, p_tipo, v_sede, v_orden, v_txt,
          case when p_tipo = 'video' then null else p_foto end,
          case when p_tipo = 'video' then p_video else null end,
          case when p_tipo = 'video' then '{}' else coalesce(p_muestra, '{}') end)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'borrar', to_jsonb(v_borrar));
end $$;
revoke all on function public.medio_guardar(text, text, int, text, text, text, text[]) from public, anon;
grant execute on function public.medio_guardar(text, text, int, text, text, text, text[]) to authenticated;

create or replace function public.medio_borrar(p_id uuid) returns text
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_foto text;
begin
  delete from medios_medico m using doctores d
   where m.id = p_id and d.id = m.doctor_id and d.user_id = auth.uid()
  returning m.foto into v_foto;
  if not found then perform hd_error('no_encontrado', 'Esa foto ya no existe.'); end if;
  return v_foto;
end $$;
revoke all on function public.medio_borrar(uuid) from public, anon;
grant execute on function public.medio_borrar(uuid) to authenticated;

-- ---------- 4. El equipo de Saly revisa ----------
create or replace function public.admin_medios() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not es_admin() then perform hd_error('no_admin', 'Solo el equipo de Saly puede ver esto.'); end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', m.id, 'tipo', m.tipo, 'sede', m.sede, 'orden', m.orden, 'texto', m.texto, 'foto', m.foto, 'video', m.video,
      'muestra', to_jsonb(m.muestra), 'creado', m.creado, 'doctor_id', d.id, 'medico', d.nombre, 'cedula', d.cedula,
      'lugar', case when m.sede = 'p' then concat_ws(' · ', nullif(d.hospital, ''), nullif(d.consultorio, ''), nullif(d.direccion, ''))
                    else (select concat_ws(' · ', nullif(s->>'hospital', ''), nullif(s->>'consultorio', ''), nullif(s->>'direccion', ''))
                            from jsonb_array_elements(coalesce(d.sedes, '[]'::jsonb)) s where s->>'id' = m.sede limit 1) end)
    order by m.creado)
    from medios_medico m join doctores d on d.id = m.doctor_id where m.estado = 'pendiente'), '[]'::jsonb);
end $$;
revoke all on function public.admin_medios() from public, anon;
grant execute on function public.admin_medios() to authenticated;

create or replace function public.admin_revisar_medio(p_id uuid, p_aprobar boolean, p_motivo text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_nombre text; m medios_medico; v_borrar text[];
begin
  select nombre into v_nombre from admins where user_id = auth.uid();
  if v_nombre is null then perform hd_error('no_admin', 'Solo el equipo de Saly puede hacer esto.'); end if;
  select * into m from medios_medico where id = p_id and estado = 'pendiente' for update;
  if m.id is null then perform hd_error('no_encontrado', 'Esa foto ya no está en revisión.'); end if;
  if not p_aprobar then
    if char_length(coalesce(btrim(p_motivo), '')) < 3 then perform hd_error('falta_nota', 'Elige o escribe el motivo.'); end if;
    update medios_medico set estado = 'rechazado', motivo = left(btrim(p_motivo), 300), revisado_por = v_nombre, revisado = now()
     where id = p_id;
    return jsonb_build_object('borrar', '[]'::jsonb);
  end if;
  -- Al aprobar, lo publicado antes en ese mismo lugar se retira.
  with x as (delete from medios_medico where doctor_id = m.doctor_id and tipo = m.tipo and sede = m.sede and orden = m.orden
               and id <> m.id and estado = 'aprobado' returning foto)
  select coalesce(array_agg(foto) filter (where foto is not null), '{}') into v_borrar from x;
  update medios_medico set estado = 'aprobado', motivo = null, revisado_por = v_nombre, revisado = now() where id = p_id;
  return jsonb_build_object('borrar', to_jsonb(v_borrar));
end $$;
revoke all on function public.admin_revisar_medio(uuid, boolean, text) from public, anon;
grant execute on function public.admin_revisar_medio(uuid, boolean, text) to authenticated;
