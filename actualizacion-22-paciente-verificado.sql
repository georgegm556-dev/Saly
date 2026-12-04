-- =====================================================================
-- Saly · Actualización 22: "Perfil verificado" del paciente
--   · Es opcional: quien no se verifica usa la app igual.
--   · Para verificarse: nombre completo, teléfono de 10 dígitos, fecha de nacimiento y foto de perfil.
--     (No se pide INE. El código por SMS se sumará cuando se conecte un proveedor de mensajes.)
--   · Premio: 10 puntos Saly, una sola vez por cuenta (aunque borre y vuelva a llenar sus datos).
--   · El médico y su recepción ven en su agenda "Perfil verificado" y la foto del paciente
--     (solo de sus propias citas; la foto se guarda en una carpeta privada, no es pública).
--   · Si el paciente borra su foto o deja un dato incompleto, pierde la insignia (no los puntos).
-- Requiere las actualizaciones 13, 15, 19 y 20. Se puede correr más de una vez. No borra datos.
-- =====================================================================

insert into public.config_plataforma (clave, valor) values ('lealtad_puntos_verificacion', '10'::jsonb)
on conflict (clave) do nothing;

-- ---------- 1. Datos nuevos del perfil ----------
alter table public.perfiles add column if not exists nacimiento date;
alter table public.perfiles add column if not exists foto_path text
  check (foto_path is null or foto_path ~ '^[0-9a-f-]{36}/perfil\.jpg$');
alter table public.perfiles add column if not exists verificado_en timestamptz;   -- solo lo pone el servidor

-- El paciente puede escribir su fecha de nacimiento y su foto; "verificado_en" no.
grant insert (nacimiento, foto_path) on public.perfiles to authenticated;
grant update (nacimiento, foto_path) on public.perfiles to authenticated;

create or replace function public.perfil_completo(p public.perfiles) returns boolean
language sql stable set search_path = public, pg_temp as $$
  select coalesce(btrim(p.nombre), '') ~ '\S+\s+\S+'
     and coalesce(p.telefono, '') ~ '^[0-9]{10}$'
     and p.nacimiento is not null
     and p.foto_path is not null
$$;
revoke all on function public.perfil_completo(public.perfiles) from public, anon, authenticated;

create or replace function public.perfil_guardia() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.foto_path is not null and split_part(new.foto_path, '/', 1) <> new.id::text then
    perform hd_error('foto_invalida', 'Esa foto no es de tu cuenta.');
  end if;
  if new.nacimiento is not null and (new.nacimiento > hoy_mx() or new.nacimiento < date '1900-01-01') then
    perform hd_error('fecha_invalida', 'Revisa tu fecha de nacimiento.');
  end if;
  if tg_op = 'INSERT' then
    new.verificado_en := null;
  elsif new.verificado_en is not null and not perfil_completo(new) then
    new.verificado_en := null;                     -- borró su foto o un dato: pierde la insignia
  end if;
  return new;
end $$;
revoke all on function public.perfil_guardia() from public, anon, authenticated;
drop trigger if exists perfiles_guardia on public.perfiles;
create trigger perfiles_guardia before insert or update on public.perfiles
  for each row execute function public.perfil_guardia();

-- ---------- 2. Carpeta privada para las fotos de los pacientes ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-pacientes', 'fotos-pacientes', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- ---------- 3. La cita guarda si el paciente estaba verificado (para la agenda del médico) ----------
alter table public.citas add column if not exists paciente_verificado boolean not null default false;
alter table public.citas add column if not exists paciente_foto text;

-- La foto solo se anota si la cita es para el titular de la cuenta (no para un familiar).
create or replace function public.cita_marca_verificado() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare p perfiles;
begin
  new.paciente_verificado := false; new.paciente_foto := null;
  if new.origen in ('app', 'enlace_medico') then
    select * into p from perfiles where id = new.user_id;
    if found and p.verificado_en is not null then
      new.paciente_verificado := true;
      if p.foto_path is not null and lower(btrim(new.paciente)) = lower(btrim(p.nombre)) then
        new.paciente_foto := p.foto_path;
      end if;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.cita_marca_verificado() from public, anon, authenticated;
drop trigger if exists citas_marca_verificado on public.citas;
create trigger citas_marca_verificado before insert on public.citas
  for each row execute function public.cita_marca_verificado();

-- Si el paciente se verifica, cambia su foto o pierde la insignia, se actualizan sus citas próximas.
create or replace function public.perfil_sync_citas() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    update citas set paciente_verificado = false, paciente_foto = null where user_id = old.id and paciente_verificado;
    return null;
  end if;
  if new.verificado_en is distinct from old.verificado_en or new.foto_path is distinct from old.foto_path
     or new.nombre is distinct from old.nombre then
    update citas c
       set paciente_verificado = (new.verificado_en is not null),
           paciente_foto = case when new.verificado_en is not null and new.foto_path is not null
                                 and lower(btrim(c.paciente)) = lower(btrim(new.nombre)) then new.foto_path end
     where c.user_id = new.id and c.fecha >= hoy_mx() and c.origen in ('app', 'enlace_medico');
  end if;
  return null;
end $$;
revoke all on function public.perfil_sync_citas() from public, anon, authenticated;
drop trigger if exists perfiles_sync_citas on public.perfiles;
create trigger perfiles_sync_citas after update or delete on public.perfiles
  for each row execute function public.perfil_sync_citas();

-- ---------- 4. Quién puede ver cada foto ----------
-- El paciente, la suya. El médico y su recepción, la de pacientes con cita en su agenda (último mes o próximas).
create or replace function public.puede_ver_foto_paciente(p_name text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from citas c
                  where c.paciente_foto = p_name and c.estado <> 'cancelada'
                    and c.fecha >= hoy_mx() - 30 and puede_agenda(c.doctor_id, 'ver'))
$$;
revoke all on function public.puede_ver_foto_paciente(text) from public, anon;
grant execute on function public.puede_ver_foto_paciente(text) to authenticated;

drop policy if exists "fotos pacientes: subir la propia" on storage.objects;
drop policy if exists "fotos pacientes: cambiar la propia" on storage.objects;
drop policy if exists "fotos pacientes: borrar la propia" on storage.objects;
drop policy if exists "fotos pacientes: ver" on storage.objects;
create policy "fotos pacientes: subir la propia" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos-pacientes' and name = auth.uid()::text || '/perfil.jpg');
create policy "fotos pacientes: cambiar la propia" on storage.objects for update to authenticated
  using (bucket_id = 'fotos-pacientes' and name = auth.uid()::text || '/perfil.jpg')
  with check (bucket_id = 'fotos-pacientes' and name = auth.uid()::text || '/perfil.jpg');
create policy "fotos pacientes: borrar la propia" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos-pacientes' and name = auth.uid()::text || '/perfil.jpg');
create policy "fotos pacientes: ver" on storage.objects for select to authenticated
  using (bucket_id = 'fotos-pacientes'
         and (name = auth.uid()::text || '/perfil.jpg' or public.puede_ver_foto_paciente(name)));

-- ---------- 5. Verificarse y ganar los puntos ----------
alter table public.sellos_lealtad drop constraint if exists sellos_lealtad_origen_check;
alter table public.sellos_lealtad add constraint sellos_lealtad_origen_check
  check (origen in ('cita', 'compra', 'verificacion'));
create unique index if not exists sellos_verificacion_unica on public.sellos_lealtad(user_id) where origen = 'verificacion';

create or replace function public.verificar_mi_perfil() returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); p perfiles; v_falta text[] := '{}'; v_n int := 0;
        v_pts int := config_num('lealtad_puntos_verificacion', 10)::int;
begin
  if v_uid is null then perform hd_error('sin_sesion', 'Inicia sesión.'); end if;
  select * into p from perfiles where id = v_uid for update;
  if not found then perform hd_error('sin_perfil', 'Primero guarda tus datos.'); end if;
  if coalesce(btrim(p.nombre), '') !~ '\S+\s+\S+' then v_falta := v_falta || 'nombre'::text; end if;
  if coalesce(p.telefono, '') !~ '^[0-9]{10}$' then v_falta := v_falta || 'telefono'::text; end if;
  if p.nacimiento is null then v_falta := v_falta || 'nacimiento'::text; end if;
  if p.foto_path is null or not exists (select 1 from storage.objects o
                                         where o.bucket_id = 'fotos-pacientes' and o.name = p.foto_path) then
    v_falta := v_falta || 'foto'::text;
  end if;
  if cardinality(v_falta) > 0 then
    return jsonb_build_object('verificado', false, 'faltan', to_jsonb(v_falta), 'puntos', 0);
  end if;
  if p.verificado_en is null then update perfiles set verificado_en = now() where id = v_uid; end if;
  if bandera('lealtad_activa') and v_pts > 0 then
    insert into sellos_lealtad (user_id, origen, valor, tarjeta, vence, puntos)
    values (v_uid, 'verificacion', 1, 1, now() + interval '12 months', v_pts)
    on conflict do nothing;
    get diagnostics v_n = row_count;
  end if;
  return jsonb_build_object('verificado', true, 'faltan', '[]'::jsonb, 'puntos', case when v_n > 0 then v_pts else 0 end);
end $$;
revoke all on function public.verificar_mi_perfil() from public, anon;
grant execute on function public.verificar_mi_perfil() to authenticated;

-- ---------- 6. Agenda del médico y su recepción: ahora dice si el paciente está verificado ----------
create or replace function public.agenda_citas(p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then perform hd_error('sin_sesion', 'Inicia sesión.'); end if;
  if p_hasta < p_desde or p_hasta - p_desde > 62 then perform hd_error('rango_invalido', 'Rango de fechas no válido.'); end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', c.id, 'doctor_id', c.doctor_id, 'fecha', c.fecha, 'hora', c.hora, 'inicio', c.inicio, 'fin', c.fin,
      'modalidad', c.modalidad, 'paciente', c.paciente, 'servicio', c.servicio, 'estado', c.estado, 'origen', c.origen,
      'contacto', c.contacto, 'asistencia', c.asistencia_medico, 'precio', c.precio, 'descuento', coalesce(c.descuento, 0),
      'cubierta', c.cubierta, 'anticipo', case when c.anticipo_estado = 'pagado' then c.anticipo else 0 end,
      'folio', c.folio, 'verificado', c.paciente_verificado, 'foto', c.paciente_foto,
      -- el motivo es información clínica: solo lo ve el médico
      'motivo', case when exists (select 1 from medicos m where m.user_id = auth.uid() and m.doctor_id = c.doctor_id) then c.motivo end)
      order by c.inicio)
    from citas c
   where c.fecha between p_desde and p_hasta and puede_agenda(c.doctor_id, 'ver')), '[]'::jsonb);
end $$;

-- ---------- 7. Puntos: el historial dice "Verificaste tu perfil" ----------
create or replace function public.mi_lealtad()
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); v_ult timestamptz;
begin
  if v_uid is null then perform hd_error('sin_sesion', 'Inicia sesión.'); end if;
  if not bandera('lealtad_activa') then return jsonb_build_object('activa', false); end if;
  perform sumar_sellos(v_uid);
  v_ult := ultima_actividad_puntos(v_uid);
  return jsonb_build_object(
    'activa', true, 'modelo', 'puntos',
    'puntos', saldo_puntos(v_uid),
    'ganados', coalesce((select sum(coalesce(puntos, round(valor * 10))) from sellos_lealtad where user_id = v_uid), 0)::int,
    'por_consulta', config_num('lealtad_puntos_consulta', 10)::int,
    'pesos_por_punto', config_num('lealtad_pesos_por_punto', 20)::int,
    'por_verificacion', config_num('lealtad_puntos_verificacion', 10)::int,
    'vencen', case when v_ult is null then null else v_ult + interval '12 months' end,
    'pct_consulta', config_num('lealtad_pct_consulta', 0.10), 'monto_consulta', config_num('lealtad_monto_consulta', 50)::int,
    'tope_consulta', config_num('lealtad_tope_consulta', 150)::int,
    'ultimo', (select jsonb_build_object('puntos', coalesce(s.puntos, 10), 'doctor', d.nombre, 'fecha', coalesce(y.fecha, s.ganado::date),
                                         'tipo', case when s.origen = 'verificacion' then 'verificacion'
                                                      when s.compra_id is not null then 'ebook' else 'consulta' end, 'ebook', e.titulo)
                 from sellos_lealtad s left join citas y on y.id = s.cita_id left join doctores d on d.id = s.doctor_id
                 left join compras_ebook k on k.id = s.compra_id left join ebooks e on e.id = k.ebook_id
                where s.user_id = v_uid order by s.ganado desc limit 1),
    'premios', (select jsonb_agg(jsonb_build_object('tipo', p.tipo, 'titulo', p.titulo, 'detalle', p.detalle, 'puntos', p.puntos, 'disponible', p.disponible)
                 order by p.puntos) from premios_puntos() p),
    'cupones', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'tipo', u.tipo, 'titulo', u.titulo, 'estado', u.estado,
                          'vence', u.vence, 'cita_id', u.cita_id, 'puntos', u.puntos) order by u.creado)
                 from cupones_lealtad u where u.user_id = v_uid and u.estado in ('disponible','reservado')), '[]'::jsonb),
    'historial', coalesce((select jsonb_agg(jsonb_build_object('fecha', z.f, 'puntos', z.pts, 'texto', z.t) order by z.f desc) from (
        select coalesce(y.inicio, s.ganado) as f, coalesce(s.puntos, 10) as pts,
               case when s.origen = 'verificacion' then 'Verificaste tu perfil'
                    when s.compra_id is not null then 'E-book: ' || coalesce(e.titulo, 'compra')
                    else 'Consulta con ' || coalesce(d.nombre, 'tu médico') end as t
          from sellos_lealtad s left join citas y on y.id = s.cita_id left join doctores d on d.id = s.doctor_id
          left join compras_ebook k on k.id = s.compra_id left join ebooks e on e.id = k.ebook_id
         where s.user_id = v_uid
        union all
        select u.creado, -u.puntos, case when u.tipo = 'vencimiento' then u.titulo else 'Canjeaste: ' || u.titulo end
          from cupones_lealtad u where u.user_id = v_uid and u.puntos is not null
        order by 1 desc limit 15) z), '[]'::jsonb));
end $$;
revoke all on function public.mi_lealtad() from public, anon;
grant execute on function public.mi_lealtad() to authenticated;

-- Revisión: debe salir  puntos_verificacion | 10  y  carpeta | fotos-pacientes (privada)
select 'puntos_verificacion' as que, valor::text as valor from public.config_plataforma where clave = 'lealtad_puntos_verificacion'
union all select 'carpeta', id || case when public then ' (pública)' else ' (privada)' end from storage.buckets where id = 'fotos-pacientes';
