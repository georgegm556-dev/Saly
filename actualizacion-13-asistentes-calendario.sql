-- =====================================================================
-- Saly · Actualización 13: asistentes del médico y calendario conectado
--   · El médico invita a su asistente con un enlace (WhatsApp o correo). Permisos: ver, agenda, agenda y pagos.
--   · Vista "Recepción": citas del día, llegó / no llegó, agendar pacientes de teléfono o mostrador (0% comisión),
--     mover, cancelar y bloquear horarios. Todo queda en un historial ("Laura movió la cita…").
--   · La asistente nunca ve el motivo de consulta (dato clínico) ni la tarjeta del médico.
--   · Calendario: las citas de Saly se ven en Google / iPhone / Outlook (enlace privado), y los eventos
--     ocupados de su calendario bloquean esos horarios en Saly.
-- Requiere la actualización 12. Se puede correr más de una vez. No borra datos.
-- =====================================================================

-- ---------- 1. Citas de consultorio (agendadas por el médico o su asistente) ----------
alter table public.citas add column if not exists contacto text check (contacto is null or char_length(contacto) <= 40);
alter table public.citas add column if not exists creada_por uuid references auth.users(id) on delete set null;
alter table public.citas drop constraint if exists citas_origen_check;
alter table public.citas add constraint citas_origen_check check (origen in ('app','enlace_medico','consultorio'));

-- Pacientes de consultorio no generan comisión (igual que los del enlace propio).
create or replace function public.estado_comision(c public.citas) returns text
language sql stable as $$
  select case
    when c.estado = 'cancelada' then 'sin_comision'
    when now() < inicio_cita(c.fecha, c.hora) then 'pendiente'
    when c.asistencia_medico = 'no_asistio' and c.asistencia_paciente = 'asistio' then 'en_revision'
    when c.asistencia_medico = 'no_asistio' then 'no_asistio'
    when c.asistencia_paciente = 'no_asistio' and c.asistencia_medico is distinct from 'asistio' then 'no_asistio'
    when c.origen in ('enlace_medico', 'consultorio') then 'paciente_propio'
    when c.asistencia_medico = 'asistio' then 'cobrable'
    when now() > inicio_cita(c.fecha, c.hora) + interval '72 hours' then 'cobrable'
    else 'por_confirmar'
  end
$$;

-- Una cita de consultorio no se puede calificar (no la reservó un paciente en Saly).
create or replace function public.resena_valida() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from citas c where c.id = new.cita_id and c.origen = 'consultorio') then
    raise exception 'Las citas de consultorio no se califican';
  end if;
  return new;
end $$;
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'resenas' and column_name = 'cita_id') then
    drop trigger if exists resenas_valida on public.resenas;
    create trigger resenas_valida before insert on public.resenas for each row execute function public.resena_valida();
  end if;
end $$;

-- Ventana de agenda: el consultorio puede agendar hasta 120 días (los pacientes, 14 o 60).
create or replace function public.validar_agenda(d doctores, p_servicio text, p_fecha date, p_hora text, p_modalidad text,
                                                 out serv jsonb, out inicio timestamptz, out fin timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_min int; v_dias int := coalesce(nullif(current_setting('saly.ventana', true), '')::int, dias_agenda(auth.uid()));
begin
  select s into serv from jsonb_array_elements(d.servicios) s where s->>'id' = p_servicio limit 1;
  if serv is null then perform hd_error('servicio_invalido', 'Ese servicio no existe para este profesional.'); end if;
  if coalesce((serv->>'p')::int, -1) < 0 then perform hd_error('servicio_invalido', 'Servicio sin precio.'); end if;
  if not (d.modos ? p_modalidad) then perform hd_error('modalidad_invalida', 'El profesional no ofrece esa modalidad.'); end if;
  if p_hora !~ '^[0-9]{2}:[0-9]{2}$' or not (d.horas ? p_hora) then perform hd_error('fuera_de_agenda', 'Ese horario no está en la agenda.'); end if;
  if not (d.dias @> to_jsonb(extract(dow from p_fecha)::int)) then perform hd_error('fuera_de_agenda', 'El profesional no atiende ese día.'); end if;
  inicio := inicio_cita(p_fecha, p_hora);
  if inicio <= now() then perform hd_error('fuera_de_agenda', 'Ese horario ya pasó.'); end if;
  if p_fecha >= hoy_mx() + v_dias then
    perform hd_error('fuera_de_ventana', 'Puedes reservar hasta ' || v_dias || ' días antes.');
  end if;
  v_min := coalesce(nullif(serv->>'min', '')::int, 30);
  if v_min < 5 or v_min > 480 then v_min := 30; end if;
  fin := inicio + make_interval(mins => v_min);
end $$;
revoke all on function public.validar_agenda(doctores, text, date, text, text) from public, anon, authenticated;

-- ---------- 2. Asistentes, invitaciones e historial ----------
create table if not exists public.asistentes (
  doctor_id text not null references public.doctores(id) on delete cascade,
  user_id   uuid not null references auth.users(id) on delete cascade,
  nombre    text not null check (char_length(nombre) between 2 and 60),
  permiso   text not null check (permiso in ('ver','agenda','agenda_pagos')),
  creado    timestamptz not null default now(),
  primary key (doctor_id, user_id)
);
create table if not exists public.invitaciones_asistente (
  token     uuid primary key default gen_random_uuid(),
  doctor_id text not null references public.doctores(id) on delete cascade,
  nombre    text not null check (char_length(nombre) between 2 and 60),
  permiso   text not null check (permiso in ('ver','agenda','agenda_pagos')),
  creado    timestamptz not null default now(),
  vence     timestamptz not null default now() + interval '7 days',
  usada_por uuid references auth.users(id) on delete set null,
  usada_en  timestamptz,
  cancelada boolean not null default false
);
create table if not exists public.bitacora_agenda (
  id        bigint generated always as identity primary key,
  doctor_id text not null references public.doctores(id) on delete cascade,
  user_id   uuid,
  quien     text not null,
  accion    text not null,
  detalle   text,
  creado    timestamptz not null default now()
);
create index if not exists bitacora_doctor_idx on public.bitacora_agenda(doctor_id, creado desc);
alter table public.asistentes enable row level security;
alter table public.invitaciones_asistente enable row level security;
alter table public.bitacora_agenda enable row level security;
revoke all on public.asistentes, public.invitaciones_asistente, public.bitacora_agenda from anon, authenticated;
-- Sin políticas: todo pasa por las funciones de abajo.

-- ¿Puede esta persona ver / manejar / ver pagos de la agenda de este médico?
create or replace function public.puede_agenda(p_doctor text, p_nivel text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from medicos m where m.user_id = auth.uid() and m.doctor_id = p_doctor)
      or exists (select 1 from asistentes a where a.user_id = auth.uid() and a.doctor_id = p_doctor
                  and case p_nivel when 'ver' then true
                                   when 'agenda' then a.permiso in ('agenda','agenda_pagos')
                                   when 'pagos' then a.permiso = 'agenda_pagos'
                                   else false end)
$$;
revoke all on function public.puede_agenda(text, text) from public, anon, authenticated;

create or replace function public.quien_agenda(p_doctor text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select a.nombre from asistentes a where a.user_id = auth.uid() and a.doctor_id = p_doctor),
                  (select 'El médico' from medicos m where m.user_id = auth.uid() and m.doctor_id = p_doctor),
                  'Saly')
$$;
revoke all on function public.quien_agenda(text) from public, anon, authenticated;

create or replace function public.anotar_agenda(p_doctor text, p_accion text, p_detalle text) returns void
language sql volatile security definer set search_path = public as $$
  insert into bitacora_agenda (doctor_id, user_id, quien, accion, detalle)
  values (p_doctor, auth.uid(), quien_agenda(p_doctor), p_accion, left(p_detalle, 300))
$$;
revoke all on function public.anotar_agenda(text, text, text) from public, anon, authenticated;

create or replace function public.mi_doctor_id() returns text
language sql stable security definer set search_path = public as $$
  select doctor_id from medicos where user_id = auth.uid()
$$;
revoke all on function public.mi_doctor_id() from public, anon, authenticated;

-- ---------- 3. El médico maneja a su equipo ----------
create or replace function public.invitar_asistente(p_nombre text, p_permiso text) returns uuid
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_doc text := mi_doctor_id(); v_tok uuid;
begin
  if v_doc is null then perform hd_error('no_medico', 'Solo el médico puede invitar a su asistente.'); end if;
  p_nombre := btrim(coalesce(p_nombre, ''));
  if char_length(p_nombre) not between 2 and 60 then perform hd_error('nombre_invalido', 'Escribe el nombre de tu asistente.'); end if;
  if p_permiso not in ('ver','agenda','agenda_pagos') then perform hd_error('permiso_invalido', 'Elige qué puede hacer.'); end if;
  if (select count(*) from invitaciones_asistente where doctor_id = v_doc and usada_por is null and not cancelada and vence > now()) >= 5 then
    perform hd_error('demasiadas_invitaciones', 'Tienes 5 invitaciones sin usar. Cancela alguna primero.');
  end if;
  if (select count(*) from asistentes where doctor_id = v_doc) >= 10 then
    perform hd_error('demasiados_asistentes', 'Máximo 10 personas en tu equipo.');
  end if;
  insert into invitaciones_asistente (doctor_id, nombre, permiso) values (v_doc, p_nombre, p_permiso) returning token into v_tok;
  perform anotar_agenda(v_doc, 'invitó', p_nombre);
  return v_tok;
end $$;

create or replace function public.mi_equipo() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_doc text := mi_doctor_id();
begin
  if v_doc is null then perform hd_error('no_medico', 'Solo el médico puede ver su equipo.'); end if;
  return jsonb_build_object(
    'asistentes', coalesce((select jsonb_agg(jsonb_build_object('user_id', a.user_id, 'nombre', a.nombre, 'permiso', a.permiso,
                     'desde', a.creado) order by a.creado) from asistentes a where a.doctor_id = v_doc), '[]'::jsonb),
    'invitaciones', coalesce((select jsonb_agg(jsonb_build_object('token', i.token, 'nombre', i.nombre, 'permiso', i.permiso,
                     'vence', i.vence) order by i.creado) from invitaciones_asistente i
                     where i.doctor_id = v_doc and i.usada_por is null and not i.cancelada and i.vence > now()), '[]'::jsonb),
    'historial', coalesce((select jsonb_agg(jsonb_build_object('quien', b.quien, 'accion', b.accion, 'detalle', b.detalle,
                     'creado', b.creado) order by b.creado desc) from (select * from bitacora_agenda where doctor_id = v_doc
                     order by creado desc limit 40) b), '[]'::jsonb));
end $$;

create or replace function public.cambiar_asistente(p_user uuid, p_permiso text) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_doc text := mi_doctor_id(); v_nombre text;
begin
  if v_doc is null then perform hd_error('no_medico', 'Solo el médico puede cambiar permisos.'); end if;
  if p_permiso = 'quitar' then
    delete from asistentes where doctor_id = v_doc and user_id = p_user returning nombre into v_nombre;
    if v_nombre is null then perform hd_error('no_encontrado', 'Esa persona ya no está en tu equipo.'); end if;
    perform anotar_agenda(v_doc, 'quitó el acceso de', v_nombre);
    return;
  end if;
  if p_permiso not in ('ver','agenda','agenda_pagos') then perform hd_error('permiso_invalido', 'Permiso desconocido.'); end if;
  update asistentes set permiso = p_permiso where doctor_id = v_doc and user_id = p_user returning nombre into v_nombre;
  if v_nombre is null then perform hd_error('no_encontrado', 'Esa persona ya no está en tu equipo.'); end if;
  perform anotar_agenda(v_doc, 'cambió el permiso de', v_nombre || ' a ' || p_permiso);
end $$;

create or replace function public.cancelar_invitacion(p_token uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  update invitaciones_asistente set cancelada = true
   where token = p_token and doctor_id = mi_doctor_id() and usada_por is null;
  if not found then perform hd_error('no_encontrado', 'Esa invitación ya no existe.'); end if;
end $$;

-- ---------- 4. La asistente acepta la invitación ----------
create or replace function public.ver_invitacion(p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('valida', i.usada_por is null and not i.cancelada and i.vence > now(),
                          'usada', i.usada_por is not null, 'nombre', i.nombre, 'permiso', i.permiso,
                          'medico', d.nombre, 'especialidad', d.especialidad)
                     from invitaciones_asistente i join doctores d on d.id = i.doctor_id where i.token = p_token),
                  jsonb_build_object('valida', false))
$$;

create or replace function public.aceptar_invitacion(p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare i invitaciones_asistente; v_uid uuid := auth.uid();
begin
  if v_uid is null then perform hd_error('sin_sesion', 'Inicia sesión para aceptar la invitación.'); end if;
  select * into i from invitaciones_asistente where token = p_token for update;
  if not found or i.cancelada or i.vence <= now() then perform hd_error('invitacion_invalida', 'Esta invitación ya no es válida. Pide una nueva.'); end if;
  if i.usada_por is not null and i.usada_por <> v_uid then perform hd_error('invitacion_usada', 'Esta invitación ya la usó otra persona. Pide una nueva.'); end if;
  if exists (select 1 from medicos m where m.user_id = v_uid and m.doctor_id = i.doctor_id) then
    perform hd_error('invitacion_invalida', 'Esta es tu propia agenda.');
  end if;
  insert into asistentes (doctor_id, user_id, nombre, permiso) values (i.doctor_id, v_uid, i.nombre, i.permiso)
  on conflict (doctor_id, user_id) do update set permiso = excluded.permiso, nombre = excluded.nombre;
  if i.usada_por is null then
    update invitaciones_asistente set usada_por = v_uid, usada_en = now() where token = p_token;
    perform anotar_agenda(i.doctor_id, 'aceptó la invitación', null);
  end if;
  return jsonb_build_object('doctor_id', i.doctor_id, 'permiso', i.permiso);
end $$;

-- Las agendas que puede ver esta persona (la suya si es médico y las de los médicos que la invitaron).
create or replace function public.mis_agendas() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x->>'nombre'), '[]'::jsonb) from (
    select jsonb_build_object('doctor_id', d.id, 'nombre', d.nombre, 'especialidad', d.especialidad, 'permiso', 'medico',
                              'servicios', d.servicios, 'modos', d.modos, 'dias', d.dias, 'horas', d.horas) x
      from medicos m join doctores d on d.id = m.doctor_id where m.user_id = auth.uid()
    union all
    select jsonb_build_object('doctor_id', d.id, 'nombre', d.nombre, 'especialidad', d.especialidad, 'permiso', a.permiso,
                              'servicios', d.servicios, 'modos', d.modos, 'dias', d.dias, 'horas', d.horas, 'yo', a.nombre)
      from asistentes a join doctores d on d.id = a.doctor_id where a.user_id = auth.uid()
  ) s
$$;

-- ---------- 5. Recepción: ver y manejar la agenda ----------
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
      'folio', c.folio,
      -- el motivo es información clínica: solo lo ve el médico
      'motivo', case when exists (select 1 from medicos m where m.user_id = auth.uid() and m.doctor_id = c.doctor_id) then c.motivo end)
      order by c.inicio)
    from citas c
   where c.fecha between p_desde and p_hasta and puede_agenda(c.doctor_id, 'ver')), '[]'::jsonb);
end $$;

-- Agendar a un paciente que llamó o llegó al consultorio (0% de comisión).
create or replace function public.agenda_cita_consultorio(p_doctor text, p_servicio text, p_fecha date, p_hora text,
                                                          p_modalidad text, p_paciente text, p_contacto text)
returns public.citas
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare d doctores; v jsonb; v_ini timestamptz; v_fin timestamptz; v_key text; v_dueno uuid; c citas;
begin
  if not puede_agenda(p_doctor, 'agenda') then perform hd_error('no_permiso', 'No tienes permiso para agendar en esta agenda.'); end if;
  p_paciente := btrim(coalesce(p_paciente, ''));
  if char_length(p_paciente) not between 2 and 120 then perform hd_error('paciente_invalido', 'Escribe el nombre del paciente.'); end if;
  p_contacto := nullif(regexp_replace(coalesce(p_contacto, ''), '[^0-9+ ]', '', 'g'), '');
  select * into d from doctores where id = p_doctor;
  if not found or d.suspendido then perform hd_error('medico_no_disponible', 'Esta agenda está pausada.'); end if;
  select user_id into v_dueno from medicos where doctor_id = p_doctor;
  perform set_config('saly.ventana', '120', true);
  select a.serv, a.inicio, a.fin into v, v_ini, v_fin from validar_agenda(d, p_servicio, p_fecha, p_hora, p_modalidad) a;
  perform set_config('saly.ventana', '', true);
  v_key := d.id || '_' || p_fecha::text || '_' || replace(p_hora, ':', '');
  begin
    insert into ocupados (id, doctor_id, fecha, hora, modalidad, tipo, user_id, inicio, fin)
    values (v_key, d.id, p_fecha, p_hora, p_modalidad, 'cita', v_dueno, v_ini, v_fin);
  exception when unique_violation or exclusion_violation then
    perform hd_error('horario_ocupado', 'Ese horario ya está ocupado.');
  end;
  insert into citas (user_id, doctor_id, fecha, hora, modalidad, paciente, estado, cubierta, precio, servicio, servicio_id,
                     duracion_min, inicio, fin, slot, folio, idem_key, reglas, origen, anticipo, anticipo_estado, contacto, creada_por)
  values (v_dueno, d.id, p_fecha, p_hora, p_modalidad, p_paciente, 'confirmada', false, (v->>'p')::int, left(v->>'n', 120),
          v->>'id', extract(epoch from (v_fin - v_ini))::int / 60, v_ini, v_fin, v_key,
          'CO' || upper(substr(md5(gen_random_uuid()::text), 1, 8)), 'consultorio-' || gen_random_uuid()::text,
          jsonb_build_object('comision', 0, 'origen', 'consultorio', 'precio', (v->>'p')::int, 'reservada', now()),
          'consultorio', 0, 'no_requerido', p_contacto, auth.uid())
  returning * into c;
  update ocupados set cita_id = c.id where id = v_key;
  perform anotar_agenda(d.id, 'agendó a', p_paciente || ' · ' || to_char(p_fecha, 'DD/MM') || ' ' || p_hora);
  return c;
end $$;

-- Mover una cita de consultorio. (Las de pacientes de Saly las mueve el paciente desde su app.)
create or replace function public.agenda_mover(p_cita uuid, p_fecha date, p_hora text) returns public.citas
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare c citas; d doctores; v jsonb; v_ini timestamptz; v_fin timestamptz; v_key text;
begin
  select * into c from citas where id = p_cita for update;
  if not found or not puede_agenda(c.doctor_id, 'agenda') then perform hd_error('no_permiso', 'No tienes permiso para mover esta cita.'); end if;
  if c.origen <> 'consultorio' then perform hd_error('solo_consultorio', 'Las citas de pacientes de Saly las reprograma el paciente. Puedes cancelarla si es necesario.'); end if;
  if c.estado <> 'confirmada' or c.inicio <= now() then perform hd_error('cita_cerrada', 'Esta cita ya no se puede mover.'); end if;
  select * into d from doctores where id = c.doctor_id;
  perform set_config('saly.ventana', '120', true);
  select a.serv, a.inicio, a.fin into v, v_ini, v_fin from validar_agenda(d, c.servicio_id, p_fecha, p_hora, c.modalidad) a;
  perform set_config('saly.ventana', '', true);
  delete from ocupados where id = c.slot;
  v_key := d.id || '_' || p_fecha::text || '_' || replace(p_hora, ':', '');
  begin
    insert into ocupados (id, doctor_id, fecha, hora, modalidad, tipo, user_id, inicio, fin, cita_id)
    values (v_key, d.id, p_fecha, p_hora, c.modalidad, 'cita', c.user_id, v_ini, v_fin, c.id);
  exception when unique_violation or exclusion_violation then
    perform hd_error('horario_ocupado', 'Ese horario ya está ocupado.');
  end;
  update citas set fecha = p_fecha, hora = p_hora, inicio = v_ini, fin = v_fin, slot = v_key where id = c.id returning * into c;
  perform anotar_agenda(d.id, 'movió la cita de', c.paciente || ' a ' || to_char(p_fecha, 'DD/MM') || ' ' || p_hora);
  return c;
end $$;

-- Cancelar (médico o asistente con permiso de agenda).
create or replace function public.cancelar_por_medico(p_cita uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_slot text; v_doc text; v_pac text;
begin
  update citas c set estado = 'cancelada', cancelada_por = 'medico', cancelada_en = now(),
         anticipo_estado = case when c.anticipo_estado = 'pagado' then 'reembolso_pendiente'
                                when c.anticipo_estado = 'pendiente' then 'vencido' else c.anticipo_estado end
   where c.id = p_cita and c.estado = 'confirmada' and now() < c.inicio and not c.liquidada
     and puede_agenda(c.doctor_id, 'agenda')
  returning slot, doctor_id, paciente into v_slot, v_doc, v_pac;
  if not found then perform hd_error('cita_cerrada', 'Esta cita ya no se puede cancelar.'); end if;
  delete from ocupados where id = v_slot;
  perform anotar_agenda(v_doc, 'canceló la cita de', v_pac);
end $$;

-- Llegó / no llegó: desde una hora antes de la cita y hasta 72 horas después.
create or replace function public.marcar_asistencia(p_cita uuid, p_valor text) returns void
language plpgsql security definer set search_path = public as $$
declare v_doc text; v_pac text;
begin
  if p_valor not in ('asistio','no_asistio') then raise exception 'Valor no válido'; end if;
  update citas c set asistencia_medico = p_valor, asistencia_en = now()
   where c.id = p_cita and c.estado = 'confirmada' and puede_agenda(c.doctor_id, 'agenda')
     and now() >= inicio_cita(c.fecha, c.hora) - interval '1 hour'
     and now() <= inicio_cita(c.fecha, c.hora) + interval '72 hours'
  returning doctor_id, paciente into v_doc, v_pac;
  if not found then raise exception 'Esta cita ya no se puede marcar'; end if;
  perform anotar_agenda(v_doc, case when p_valor = 'asistio' then 'marcó que llegó' else 'marcó que no llegó' end, v_pac);
end $$;

-- Bloquear / liberar horarios de una agenda (el médico o su asistente).
create or replace function public.agenda_bloquear(p_doctor text, p_fecha date, p_hora text, p_min integer default 30) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_ini timestamptz; v_dueno uuid;
begin
  if not puede_agenda(p_doctor, 'agenda') then perform hd_error('no_permiso', 'No tienes permiso para bloquear horarios.'); end if;
  if p_hora !~ '^[0-9]{2}:[0-9]{2}$' or p_fecha < hoy_mx() then perform hd_error('fuera_de_agenda', 'Horario no válido.'); end if;
  select user_id into v_dueno from medicos where doctor_id = p_doctor;
  v_ini := inicio_cita(p_fecha, p_hora);
  begin
    insert into ocupados (id, doctor_id, fecha, hora, tipo, user_id, inicio, fin)
    values (p_doctor || '_' || p_fecha::text || '_' || replace(p_hora, ':', ''), p_doctor, p_fecha, p_hora, 'bloqueo', v_dueno,
            v_ini, v_ini + make_interval(mins => greatest(5, least(coalesce(p_min, 30), 720))));
  exception when unique_violation or exclusion_violation then
    perform hd_error('horario_ocupado', 'Ese horario ya está ocupado.');
  end;
  perform anotar_agenda(p_doctor, 'bloqueó', to_char(p_fecha, 'DD/MM') || ' ' || p_hora);
end $$;
create or replace function public.agenda_liberar(p_doctor text, p_fecha date, p_hora text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not puede_agenda(p_doctor, 'agenda') then perform hd_error('no_permiso', 'No tienes permiso para liberar horarios.'); end if;
  delete from ocupados where doctor_id = p_doctor and tipo = 'bloqueo' and fecha = p_fecha and hora = p_hora;
  if not found then perform hd_error('no_encontrado', 'No hay un bloqueo en ese horario.'); end if;
  perform anotar_agenda(p_doctor, 'liberó', to_char(p_fecha, 'DD/MM') || ' ' || p_hora);
end $$;

-- Estado de cuenta: el médico o la asistente con permiso de pagos.
create or replace function public.estado_cuenta_de(p_doctor text, p_desde date, p_hasta date)
returns table (cita_id uuid, fecha date, hora text, paciente text, servicio text, precio integer, cubierta boolean,
               estado text, comision numeric, credito numeric, origen text, anticipo integer, descuento integer)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not puede_agenda(p_doctor, 'pagos') then perform hd_error('no_permiso', 'No tienes permiso para ver pagos.'); end if;
  return query
  select c.id, c.fecha, c.hora, c.paciente, c.servicio, c.precio, c.cubierta, estado_comision(c),
         case when estado_comision(c) = 'cobrable' and not c.cubierta then round(c.precio * d.comision, 2) else 0 end,
         case when estado_comision(c) = 'cobrable' and c.cubierta then round(c.precio * (1 - d.comision), 2) else 0 end,
         c.origen, case when c.anticipo_estado = 'pagado' then c.anticipo else 0 end,
         case when estado_comision(c) in ('cobrable','paciente_propio') then coalesce(c.descuento, 0) else 0 end
    from citas c join doctores d on d.id = c.doctor_id
   where c.doctor_id = p_doctor and c.fecha between p_desde and p_hasta
   order by c.fecha, c.hora;
end $$;

-- ---------- 6. Calendario conectado ----------
alter table public.ocupados add column if not exists fuente text;
grant select (fuente) on public.ocupados to anon, authenticated;

create table if not exists public.calendario_doctor (
  doctor_id        text primary key references public.doctores(id) on delete cascade,
  token            uuid not null unique default gen_random_uuid(),   -- enlace privado de sus citas (Saly → su calendario)
  externo_url      text check (externo_url is null or char_length(externo_url) <= 600),
  externo_estado   text,
  externo_error    text,
  externo_ultimo   timestamptz,
  externo_bloqueos integer not null default 0
);
alter table public.calendario_doctor enable row level security;
revoke all on public.calendario_doctor from anon, authenticated;

create or replace function public.mi_calendario(p_doctor text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare c calendario_doctor; v_es_medico boolean;
begin
  if not puede_agenda(p_doctor, 'agenda') then perform hd_error('no_permiso', 'No tienes permiso para el calendario de esta agenda.'); end if;
  insert into calendario_doctor (doctor_id) values (p_doctor) on conflict do nothing;
  select * into c from calendario_doctor where doctor_id = p_doctor;
  v_es_medico := exists (select 1 from medicos m where m.user_id = auth.uid() and m.doctor_id = p_doctor);
  return jsonb_build_object(
    'token', case when v_es_medico then c.token end,      -- el enlace con sus citas solo lo ve el médico
    'externo', c.externo_url is not null,
    'externo_url', case when v_es_medico then c.externo_url end,
    'estado', c.externo_estado, 'error', c.externo_error, 'ultimo', c.externo_ultimo, 'bloqueos', c.externo_bloqueos);
end $$;

create or replace function public.nuevo_enlace_calendario() returns uuid
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_doc text := mi_doctor_id(); v uuid;
begin
  if v_doc is null then perform hd_error('no_medico', 'Solo el médico puede cambiar este enlace.'); end if;
  insert into calendario_doctor (doctor_id) values (v_doc) on conflict do nothing;
  update calendario_doctor set token = gen_random_uuid() where doctor_id = v_doc returning token into v;
  return v;
end $$;

create or replace function public.guardar_calendario_externo(p_doctor text, p_url text) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if not puede_agenda(p_doctor, 'agenda') then perform hd_error('no_permiso', 'No tienes permiso para el calendario de esta agenda.'); end if;
  p_url := btrim(coalesce(p_url, ''));
  if p_url = '' then
    update calendario_doctor set externo_url = null, externo_estado = null, externo_error = null, externo_bloqueos = 0 where doctor_id = p_doctor;
    delete from ocupados where doctor_id = p_doctor and fuente = 'calendario';
    perform anotar_agenda(p_doctor, 'desconectó el calendario', null);
    return;
  end if;
  p_url := regexp_replace(p_url, '^webcals?://', 'https://', 'i');
  if p_url !~* '^https://[a-z0-9.-]+\.[a-z]{2,}(/|$)' or char_length(p_url) > 600 then
    perform hd_error('url_invalida', 'Ese enlace no parece de calendario. Copia la "dirección secreta en formato iCal".');
  end if;
  insert into calendario_doctor (doctor_id, externo_url, externo_estado) values (p_doctor, p_url, 'pendiente')
  on conflict (doctor_id) do update set externo_url = excluded.externo_url, externo_estado = 'pendiente', externo_error = null;
  perform anotar_agenda(p_doctor, 'conectó su calendario', null);
end $$;

-- La función de sincronización (con llave de servicio) entrega los eventos ocupados ya leídos del calendario.
-- p_eventos: [{"inicio":"2026-12-03T16:00:00Z","fin":"2026-12-03T18:00:00Z"}, …]
create or replace function public.aplicar_calendario_externo(p_doctor text, p_eventos jsonb, p_error text default null)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare r record; v_dueno uuid; n_ok int := 0; n_choque int := 0; v_ini timestamptz; v_fin timestamptz;
        v_fecha date; v_hora text;
begin
  if p_error is not null then
    update calendario_doctor set externo_estado = 'error', externo_error = left(p_error, 300), externo_ultimo = now() where doctor_id = p_doctor;
    return jsonb_build_object('ok', false);
  end if;
  select user_id into v_dueno from medicos where doctor_id = p_doctor;
  if v_dueno is null then return jsonb_build_object('ok', false); end if;
  delete from ocupados where doctor_id = p_doctor and fuente = 'calendario';
  -- junta los eventos que se enciman y recorta a los próximos 120 días
  for r in
    with ev as (
      select greatest((e->>'inicio')::timestamptz, now()) as a, least((e->>'fin')::timestamptz, now() + interval '120 days') as b
        from jsonb_array_elements(coalesce(p_eventos, '[]'::jsonb)) e
       where (e->>'fin')::timestamptz > now() and (e->>'inicio')::timestamptz < now() + interval '120 days'
    ), ord as (
      select a, b, case when a <= max(b) over (order by a, b rows between unbounded preceding and 1 preceding) then 0 else 1 end as nuevo
        from ev where b > a
    ), grp as (select a, b, sum(nuevo) over (order by a, b) g from ord)
    select min(a) a, max(b) b from grp group by g order by 1 limit 3000
  loop
    v_ini := date_trunc('minute', r.a); v_fin := r.b;
    v_fecha := (v_ini at time zone 'America/Mexico_City')::date;
    v_hora := to_char(v_ini at time zone 'America/Mexico_City', 'HH24:MI');
    begin
      insert into ocupados (id, doctor_id, fecha, hora, tipo, user_id, inicio, fin, fuente)
      values (p_doctor || '_' || v_fecha::text || '_' || replace(v_hora, ':', ''), p_doctor, v_fecha, v_hora, 'bloqueo', v_dueno,
              v_ini, v_fin, 'calendario');
      n_ok := n_ok + 1;
    exception when unique_violation or exclusion_violation then
      n_choque := n_choque + 1;   -- ya hay una cita de Saly en ese horario: la cita se respeta
    end;
  end loop;
  update calendario_doctor set externo_estado = 'ok', externo_error = case when n_choque > 0
           then n_choque || ' evento(s) de tu calendario se enciman con citas de Saly: revisa esos horarios.' end,
         externo_ultimo = now(), externo_bloqueos = n_ok
   where doctor_id = p_doctor;
  return jsonb_build_object('ok', true, 'bloqueos', n_ok, 'choques', n_choque);
end $$;
revoke all on function public.aplicar_calendario_externo(text, jsonb, text) from public, anon, authenticated;

-- Lo que lee la función que arma el enlace de calendario (Saly → Google / iPhone / Outlook).
create or replace function public.calendario_feed(p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when cd.doctor_id is null then null else jsonb_build_object(
    'medico', d.nombre, 'direccion', d.direccion,
    'citas', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'inicio', c.inicio, 'fin', c.fin, 'paciente', c.paciente,
               'servicio', c.servicio, 'modalidad', c.modalidad, 'origen', c.origen, 'contacto', c.contacto, 'folio', c.folio,
               'actualizada', greatest(c.creada, coalesce(c.cancelada_en, c.creada))) order by c.inicio)
             from citas c where c.doctor_id = cd.doctor_id and c.estado = 'confirmada'
              and c.fecha between hoy_mx() - 30 and hoy_mx() + 180), '[]'::jsonb)) end
    from calendario_doctor cd join doctores d on d.id = cd.doctor_id where cd.token = p_token
$$;
revoke all on function public.calendario_feed(uuid) from public, anon, authenticated;

-- Calendarios por sincronizar (para la función programada).
create or replace function public.calendarios_por_sincronizar() returns table (doctor_id text, url text)
language sql stable security definer set search_path = public as $$
  select doctor_id, externo_url from calendario_doctor
   where externo_url is not null and (externo_ultimo is null or externo_ultimo < now() - interval '20 minutes')
   order by externo_ultimo nulls first limit 50
$$;
revoke all on function public.calendarios_por_sincronizar() from public, anon, authenticated;

-- ---------- 7. Permisos de ejecución ----------
revoke all on function public.invitar_asistente(text, text), public.mi_equipo(), public.cambiar_asistente(uuid, text),
  public.cancelar_invitacion(uuid), public.aceptar_invitacion(uuid), public.mis_agendas(), public.agenda_citas(date, date),
  public.agenda_cita_consultorio(text, text, date, text, text, text, text), public.agenda_mover(uuid, date, text),
  public.agenda_bloquear(text, date, text, integer), public.agenda_liberar(text, date, text),
  public.estado_cuenta_de(text, date, date), public.mi_calendario(text), public.nuevo_enlace_calendario(),
  public.guardar_calendario_externo(text, text) from public, anon;
grant execute on function public.invitar_asistente(text, text), public.mi_equipo(), public.cambiar_asistente(uuid, text),
  public.cancelar_invitacion(uuid), public.aceptar_invitacion(uuid), public.mis_agendas(), public.agenda_citas(date, date),
  public.agenda_cita_consultorio(text, text, date, text, text, text, text), public.agenda_mover(uuid, date, text),
  public.agenda_bloquear(text, date, text, integer), public.agenda_liberar(text, date, text),
  public.estado_cuenta_de(text, date, date), public.mi_calendario(text), public.nuevo_enlace_calendario(),
  public.guardar_calendario_externo(text, text) to authenticated;
revoke all on function public.ver_invitacion(uuid) from public;
grant execute on function public.ver_invitacion(uuid) to anon, authenticated;
revoke all on function public.cancelar_por_medico(uuid), public.marcar_asistencia(uuid, text) from public, anon;
grant execute on function public.cancelar_por_medico(uuid), public.marcar_asistencia(uuid, text) to authenticated;
