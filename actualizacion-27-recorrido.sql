-- =====================================================================================
-- Saly · Actualización 27 · Recorrido completo del paciente y del médico
-- =====================================================================================
-- Aditiva y compatible: no borra columnas ni cambia el comportamiento de reservar_cita,
-- reprogramar_cita, cancelar_cita ni de los cobros. Todo lo nuevo pasa por funciones con
-- permisos revisados en el servidor y tablas con RLS sin acceso directo.
--
-- Banderas (config_plataforma). Las que dependen de servicios externos empiezan apagadas:
--   notificaciones_envio   false  → el trabajador envía correos reales (necesita RESEND_API_KEY).
--   notificaciones_prueba  false  → el trabajador procesa la cola en modo prueba (sin enviar nada).
--   propuestas_cambio      true   → el equipo del médico puede proponer otro horario.
--   lista_espera_citas     false  → inscripción a lista de espera por horario.
--   recordatorio_horas     [24,2] → horas antes de la cita para los recordatorios.
--   propuesta_horas        48     → vigencia máxima de una propuesta de cambio.
--   oferta_espera_minutos  120    → vigencia de una oferta de lista de espera.
--   correccion_asistencia_horas 72 → ventana para corregir asistencia sin solicitud.
--
-- Reversión: ver RECORRIDO.md (sección «Reversión»). Las tablas nuevas pueden borrarse sin
-- afectar las anteriores; los disparadores nuevos se quitan con drop trigger.
-- =====================================================================================

insert into public.config_plataforma (clave, valor) values
  ('notificaciones_envio', 'false'::jsonb),
  ('notificaciones_prueba', 'false'::jsonb),
  ('propuestas_cambio', 'true'::jsonb),
  ('lista_espera_citas', 'false'::jsonb),
  ('recordatorio_horas', '[24,2]'::jsonb),
  ('propuesta_horas', '48'::jsonb),
  ('oferta_espera_minutos', '120'::jsonb),
  ('correccion_asistencia_horas', '72'::jsonb)
on conflict (clave) do nothing;

-- ---------- 0. Trazabilidad de cada cita ----------
alter table public.citas add column if not exists version integer not null default 1;
alter table public.citas add column if not exists confirmo_asistir timestamptz;   -- el paciente confirmó que irá
alter table public.citas add column if not exists video_url text
  check (video_url is null or (video_url ~ '^https://' and char_length(video_url) <= 300));

create table if not exists public.historial_cita (
  id       bigint generated always as identity primary key,
  cita_id  uuid not null references public.citas(id) on delete cascade,
  evento   text not null,
  detalle  jsonb not null default '{}'::jsonb,
  actor    uuid,
  rol      text check (rol in ('paciente','equipo','sistema','admin')),
  creado   timestamptz not null default now()
);
create index if not exists historial_cita_idx on public.historial_cita(cita_id, creado);
alter table public.historial_cita enable row level security;
revoke all on public.historial_cita from anon, authenticated;

-- Quién es el usuario actual respecto a una cita.
create or replace function public.rol_en_cita(c public.citas) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case when auth.uid() is null then null
              when c.user_id = auth.uid() then 'paciente'
              when puede_agenda(c.doctor_id, 'ver') then 'equipo'
              when exists (select 1 from admins a where a.user_id = auth.uid()) then 'admin'
              else null end
$$;
revoke all on function public.rol_en_cita(public.citas) from public, anon, authenticated;

-- La versión sube cuando cambia el horario o el estado: invalida recordatorios viejos.
create or replace function public.citas_version() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.inicio is distinct from old.inicio or new.estado is distinct from old.estado then
    new.version := old.version + 1;
  end if;
  return new;
end $$;
drop trigger if exists citas_version on public.citas;
create trigger citas_version before update on public.citas for each row execute function public.citas_version();

-- ---------- 1. Cola de comunicaciones operativas ----------
create table if not exists public.notificaciones (
  id                bigint generated always as identity primary key,
  clave             text not null unique,            -- deduplicación: cita · tipo · versión · canal
  user_id           uuid not null references auth.users(id) on delete cascade,
  cita_id           uuid references public.citas(id) on delete cascade,
  tipo              text not null check (tipo in ('reserva_confirmada','recordatorio','propuesta_cambio','cambio_aceptado',
                                                  'cancelacion','accion_requerida','nueva_oferta','oferta_espera')),
  version           integer not null default 1,
  canal             text not null default 'correo' check (canal in ('correo')),
  programada        timestamptz not null default now(),
  estado            text not null default 'en_cola'
                    check (estado in ('en_cola','enviando','aceptada','entregada','fallida','invalidada','omitida')),
  intentos          integer not null default 0,
  max_intentos      integer not null default 4,
  siguiente_intento timestamptz,
  ultimo_error      text check (ultimo_error is null or char_length(ultimo_error) <= 300),
  motivo            text,                             -- por qué se omitió o invalidó
  proveedor         text,
  proveedor_id      text,
  datos             jsonb not null default '{}'::jsonb, -- referencias (nunca motivos clínicos)
  creada            timestamptz not null default now(),
  actualizada       timestamptz not null default now(),
  aceptada_en       timestamptz,
  entregada_en      timestamptz
);
create index if not exists notificaciones_pendientes on public.notificaciones(programada) where estado = 'en_cola';
create index if not exists notificaciones_cita on public.notificaciones(cita_id);
create index if not exists notificaciones_proveedor on public.notificaciones(proveedor_id) where proveedor_id is not null;
alter table public.notificaciones enable row level security;
revoke all on public.notificaciones from anon, authenticated;

-- Encolar (sin duplicar). Los recordatorios cuya hora ya pasó no se crean; los que el paciente
-- desactivó en sus preferencias se registran como omitidos (cuentan en la medición).
create or replace function public.encolar_aviso(p_user uuid, p_cita uuid, p_tipo text, p_version int,
                                                p_programada timestamptz, p_extra text default '', p_datos jsonb default '{}'::jsonb)
returns void language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_pref boolean; v_estado text := 'en_cola'; v_motivo text;
begin
  if p_user is null then return; end if;
  if p_tipo = 'recordatorio' and p_programada <= now() then return; end if;
  select coalesce((notif->>'recordatorios')::boolean, true) into v_pref from perfiles where id = p_user;
  if p_tipo = 'recordatorio' and v_pref is false then v_estado := 'omitida'; v_motivo := 'preferencia_paciente'; end if;
  insert into notificaciones (clave, user_id, cita_id, tipo, version, programada, estado, motivo, datos)
  values (coalesce(p_cita::text, 'sin-cita') || ':' || p_tipo || ':' || p_version || ':correo' || coalesce(nullif(p_extra, ''), ''),
          p_user, p_cita, p_tipo, p_version, p_programada, v_estado, v_motivo, coalesce(p_datos, '{}'::jsonb))
  on conflict (clave) do nothing;
end $$;
revoke all on function public.encolar_aviso(uuid, uuid, text, int, timestamptz, text, jsonb) from public, anon, authenticated;

create or replace function public.encolar_recordatorios(c public.citas) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare h numeric;
begin
  for h in select (x #>> '{}')::numeric from jsonb_array_elements(
             coalesce((select valor from config_plataforma where clave = 'recordatorio_horas'), '[24,2]'::jsonb)) x loop
    perform encolar_aviso(c.user_id, c.id, 'recordatorio', c.version, c.inicio - make_interval(mins => (h * 60)::int), ':' || h::text);
  end loop;
end $$;
revoke all on function public.encolar_recordatorios(public.citas) from public, anon, authenticated;

-- Eventos de la cita → historial + avisos. Las citas de consultorio (sin cuenta de paciente) no generan avisos.
create or replace function public.citas_eventos() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_rol text := case when auth.uid() is null then 'sistema' when auth.uid() = new.user_id then 'paciente' else 'equipo' end;
begin
  if tg_op = 'INSERT' then
    insert into historial_cita (cita_id, evento, detalle, actor, rol)
    values (new.id, 'reservada', jsonb_build_object('origen', new.origen, 'fecha', new.fecha, 'hora', new.hora, 'precio', new.precio), auth.uid(), v_rol);
    if new.estado = 'confirmada' and new.origen <> 'consultorio' then
      perform encolar_aviso(new.user_id, new.id, 'reserva_confirmada', new.version, now());
      perform encolar_recordatorios(new);
    end if;
    return new;
  end if;
  -- Cambio de horario
  if new.inicio is distinct from old.inicio and new.estado = 'confirmada' then
    insert into historial_cita (cita_id, evento, detalle, actor, rol)
    values (new.id, 'horario_cambiado', jsonb_build_object('antes', jsonb_build_object('fecha', old.fecha, 'hora', old.hora, 'modalidad', old.modalidad),
                                                            'despues', jsonb_build_object('fecha', new.fecha, 'hora', new.hora, 'modalidad', new.modalidad)),
            auth.uid(), v_rol);
    update notificaciones set estado = 'invalidada', motivo = 'cita_cambiada', actualizada = now()
     where cita_id = new.id and estado = 'en_cola' and version < new.version;
    if new.origen <> 'consultorio' then
      perform encolar_aviso(new.user_id, new.id, 'cambio_aceptado', new.version, now());
      perform encolar_recordatorios(new);
    end if;
  end if;
  -- Cancelación
  if new.estado = 'cancelada' and old.estado <> 'cancelada' then
    insert into historial_cita (cita_id, evento, detalle, actor, rol)
    values (new.id, 'cancelada', jsonb_build_object('por', new.cancelada_por, 'anticipo', new.anticipo_estado), auth.uid(), v_rol);
    update notificaciones set estado = 'invalidada', motivo = 'cita_cancelada', actualizada = now()
     where cita_id = new.id and estado = 'en_cola';
    if new.origen <> 'consultorio' then
      perform encolar_aviso(new.user_id, new.id, 'cancelacion', new.version, now());
    end if;
  end if;
  -- Asistencia (quién y cuándo)
  if new.asistencia_medico is distinct from old.asistencia_medico then
    insert into historial_cita (cita_id, evento, detalle, actor, rol)
    values (new.id, 'asistencia_medico', jsonb_build_object('antes', old.asistencia_medico, 'despues', new.asistencia_medico), auth.uid(), v_rol);
  end if;
  if new.asistencia_paciente is distinct from old.asistencia_paciente then
    insert into historial_cita (cita_id, evento, detalle, actor, rol)
    values (new.id, 'asistencia_paciente', jsonb_build_object('antes', old.asistencia_paciente, 'despues', new.asistencia_paciente), auth.uid(), v_rol);
  end if;
  if new.anticipo_estado is distinct from old.anticipo_estado then
    insert into historial_cita (cita_id, evento, detalle, actor, rol)
    values (new.id, 'anticipo', jsonb_build_object('antes', old.anticipo_estado, 'despues', new.anticipo_estado), auth.uid(), v_rol);
  end if;
  return new;
end $$;
revoke all on function public.citas_eventos() from public, anon, authenticated;
drop trigger if exists citas_eventos on public.citas;
create trigger citas_eventos after insert or update on public.citas for each row execute function public.citas_eventos();

-- Enlaces de acción: un solo uso, con vencimiento, guardados como huella (sha256), nunca en claro.
create table if not exists public.enlaces_accion (
  huella   text primary key,
  cita_id  uuid references public.citas(id) on delete cascade,
  user_id  uuid not null references auth.users(id) on delete cascade,
  accion   text not null check (accion in ('ver','confirmar_asistir')),
  vence    timestamptz not null,
  usado_en timestamptz,
  creado   timestamptz not null default now()
);
alter table public.enlaces_accion enable row level security;
revoke all on public.enlaces_accion from anon, authenticated;

-- Trabajador (solo con la llave de servicio): toma avisos listos y marca «enviando».
-- Antes de entregarlos revisa que sigan vigentes: una cita cancelada o cambiada invalida sus recordatorios.
create or replace function public.notif_tomar(p_limite int default 25)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare n notificaciones; c citas; v_token text; out jsonb := '[]'::jsonb; v_modo text;
begin
  v_modo := case when bandera('notificaciones_envio') then 'real' when bandera('notificaciones_prueba') then 'prueba' else null end;
  if v_modo is null then return jsonb_build_object('modo', 'apagado', 'avisos', '[]'::jsonb); end if;
  -- Recupera los que quedaron «enviando» por una caída (el proveedor recibe la misma llave de idempotencia).
  update notificaciones set estado = 'en_cola', actualizada = now()
   where estado = 'enviando' and actualizada < now() - interval '10 minutes';
  for n in select * from notificaciones
            where estado = 'en_cola' and programada <= now() and coalesce(siguiente_intento, now()) <= now()
            order by programada limit greatest(1, least(p_limite, 100)) for update skip locked loop
    if n.cita_id is not null then
      select * into c from citas where id = n.cita_id;
      if not found or (n.tipo in ('recordatorio','reserva_confirmada') and (c.estado <> 'confirmada' or c.version <> n.version))
         or (n.tipo = 'recordatorio' and c.inicio <= now()) then
        update notificaciones set estado = 'invalidada', motivo = 'ya_no_aplica', actualizada = now() where id = n.id;
        continue;
      end if;
    end if;
    v_token := encode(gen_random_bytes(24), 'hex');
    insert into enlaces_accion (huella, cita_id, user_id, accion, vence)
    values (encode(digest(v_token, 'sha256'), 'hex'), n.cita_id, n.user_id,
            case when n.tipo = 'recordatorio' then 'confirmar_asistir' else 'ver' end,
            least(now() + interval '7 days', coalesce(c.fin + interval '1 day', now() + interval '7 days')));
    update notificaciones set estado = 'enviando', intentos = intentos + 1, actualizada = now() where id = n.id;
    out := out || jsonb_build_object('id', n.id, 'clave', n.clave, 'tipo', n.tipo, 'user_id', n.user_id, 'token', v_token,
      'fecha', c.fecha, 'hora', c.hora, 'zona', coalesce(c.zona_horaria, 'America/Mexico_City'),
      'modalidad', c.modalidad, 'datos', n.datos);
  end loop;
  return jsonb_build_object('modo', v_modo, 'avisos', out);
end $$;
revoke all on function public.notif_tomar(int) from public, anon, authenticated;

-- Resultado del envío. «aceptada» = el proveedor la recibió; NO significa entregada.
create or replace function public.notif_resultado(p_id bigint, p_ok boolean, p_proveedor text, p_proveedor_id text,
                                                  p_error text default null, p_reintentable boolean default true)
returns text language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare n notificaciones;
begin
  select * into n from notificaciones where id = p_id for update;
  if not found then return 'no_existe'; end if;
  if n.estado <> 'enviando' then return n.estado; end if;     -- idempotente ante reintentos del trabajador
  if p_ok then
    update notificaciones set estado = 'aceptada', proveedor = p_proveedor, proveedor_id = p_proveedor_id,
           aceptada_en = now(), ultimo_error = null, actualizada = now() where id = p_id;
    return 'aceptada';
  elsif p_reintentable and n.intentos < n.max_intentos then
    update notificaciones set estado = 'en_cola', ultimo_error = left(p_error, 300),
           siguiente_intento = now() + make_interval(mins => (5 * power(2, n.intentos - 1))::int), actualizada = now() where id = p_id;
    return 'reintento';
  else
    update notificaciones set estado = 'fallida', ultimo_error = left(p_error, 300), actualizada = now() where id = p_id;
    return 'fallida';
  end if;
end $$;
revoke all on function public.notif_resultado(bigint, boolean, text, text, text, boolean) from public, anon, authenticated;

-- Eventos de entrega que reporta el proveedor (webhook). Solo avanza; nunca regresa a «aceptada».
create or replace function public.notif_entrega(p_proveedor_id text, p_evento text)
returns text language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if p_evento = 'entregado' then
    update notificaciones set estado = 'entregada', entregada_en = now(), actualizada = now()
     where proveedor_id = p_proveedor_id and estado = 'aceptada';
  elsif p_evento in ('rebotado','rechazado','fallido') then
    update notificaciones set estado = 'fallida', ultimo_error = p_evento, actualizada = now()
     where proveedor_id = p_proveedor_id and estado in ('aceptada','entregada');
  else return 'ignorado'; end if;
  return case when found then 'ok' else 'sin_cambios' end;
end $$;
revoke all on function public.notif_entrega(text, text) from public, anon, authenticated;

-- Abrir un enlace solo LEE (una vista previa del enlace no cambia nada).
create or replace function public.enlace_ver(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare e enlaces_accion; c citas;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{48}$' then return jsonb_build_object('estado', 'invalido'); end if;
  select * into e from enlaces_accion where huella = encode(digest(p_token, 'sha256'), 'hex');
  if not found then return jsonb_build_object('estado', 'invalido'); end if;
  if e.vence < now() then return jsonb_build_object('estado', 'vencido'); end if;
  select * into c from citas where id = e.cita_id;
  return jsonb_build_object('estado', case when e.usado_en is not null then 'usado' else 'vigente' end, 'accion', e.accion,
    'cita', case when c.id is null then null else jsonb_build_object('id', c.id, 'fecha', c.fecha, 'hora', c.hora,
      'estado', c.estado, 'modalidad', c.modalidad, 'confirmo_asistir', c.confirmo_asistir is not null) end);
end $$;
grant execute on function public.enlace_ver(text) to anon, authenticated;

-- Usar el enlace exige una acción explícita (botón) y solo hace lo que el enlace permite.
create or replace function public.enlace_usar(p_token text, p_accion text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare e enlaces_accion; c citas;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{48}$' then perform hd_error('enlace_invalido', 'Este enlace no es válido.'); end if;
  select * into e from enlaces_accion where huella = encode(digest(p_token, 'sha256'), 'hex') for update;
  if not found then perform hd_error('enlace_invalido', 'Este enlace no es válido.'); end if;
  if e.vence < now() then perform hd_error('enlace_vencido', 'Este enlace ya venció. Entra a Saly para ver tu cita.'); end if;
  if p_accion <> e.accion or e.accion <> 'confirmar_asistir' then perform hd_error('accion_no_permitida', 'Este enlace no permite esa acción.'); end if;
  if e.usado_en is not null then return jsonb_build_object('estado', 'ya_confirmada'); end if;
  select * into c from citas where id = e.cita_id for update;
  if c.estado <> 'confirmada' or c.inicio <= now() then perform hd_error('cita_cerrada', 'Esta cita ya no admite confirmación.'); end if;
  update citas set confirmo_asistir = coalesce(confirmo_asistir, now()) where id = c.id;
  update enlaces_accion set usado_en = now() where huella = e.huella;
  insert into historial_cita (cita_id, evento, detalle, actor, rol) values (c.id, 'confirmo_asistir', '{"via":"enlace"}'::jsonb, null, 'paciente');
  return jsonb_build_object('estado', 'confirmada');
end $$;
grant execute on function public.enlace_usar(text, text) to anon, authenticated;

-- El paciente confirma desde la app que irá (sin enlace).
create or replace function public.confirmar_que_asistire(p_cita uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare c citas;
begin
  select * into c from citas where id = p_cita and user_id = auth.uid() for update;
  if not found then perform hd_error('cita_no_encontrada', 'No encontramos esa cita.'); end if;
  if c.estado <> 'confirmada' or c.inicio <= now() then perform hd_error('cita_cerrada', 'Esta cita ya no admite confirmación.'); end if;
  if c.confirmo_asistir is null then
    update citas set confirmo_asistir = now() where id = c.id;
    insert into historial_cita (cita_id, evento, detalle, actor, rol) values (c.id, 'confirmo_asistir', '{"via":"app"}'::jsonb, auth.uid(), 'paciente');
  end if;
  return jsonb_build_object('estado', 'confirmada');
end $$;
revoke all on function public.confirmar_que_asistire(uuid) from public, anon;
grant execute on function public.confirmar_que_asistire(uuid) to authenticated;

-- Estado de los avisos de una cita (paciente o su equipo médico), sin contenidos.
create or replace function public.avisos_de_cita(p_cita uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c citas;
begin
  select * into c from citas where id = p_cita;
  if not found or rol_en_cita(c) is null then perform hd_error('no_permiso', 'No tienes acceso a esta cita.'); end if;
  return coalesce((select jsonb_agg(jsonb_build_object('tipo', tipo, 'estado', estado, 'programada', programada,
                                                       'aceptada_en', aceptada_en, 'entregada_en', entregada_en) order by programada)
                     from notificaciones where cita_id = p_cita), '[]'::jsonb);
end $$;
revoke all on function public.avisos_de_cita(uuid) from public, anon;
grant execute on function public.avisos_de_cita(uuid) to authenticated;

-- ---------- 2. Búsquedas sin oferta: aviso cuando haya profesionales (con permiso explícito) ----------
-- No es la lista de espera de un horario: solo avisa que apareció oferta compatible. No reserva nada.
create table if not exists public.avisos_oferta (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  especialidad    text not null check (char_length(especialidad) between 3 and 80),
  modalidad       text check (modalidad is null or modalidad in ('Presencial','Videoconsulta')),
  consentimiento  timestamptz not null,
  estado          text not null default 'activo' check (estado in ('activo','avisado','cancelado')),
  creado          timestamptz not null default now(),
  avisado_en      timestamptz,
  doctor_id       text
);
create unique index if not exists avisos_oferta_unico on public.avisos_oferta(user_id, especialidad, coalesce(modalidad, ''))
  where estado = 'activo';
alter table public.avisos_oferta enable row level security;
revoke all on public.avisos_oferta from anon, authenticated;

create or replace function public.pedir_aviso_oferta(p_especialidad text, p_modalidad text, p_consentimiento boolean)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare a avisos_oferta;
begin
  if auth.uid() is null then perform hd_error('sin_sesion', 'Inicia sesión para recibir el aviso.'); end if;
  if not coalesce(p_consentimiento, false) then perform hd_error('sin_permiso', 'Necesitamos tu permiso para avisarte por correo.'); end if;
  if p_modalidad is not null and p_modalidad not in ('Presencial','Videoconsulta') then p_modalidad := null; end if;
  select * into a from avisos_oferta where user_id = auth.uid() and especialidad = btrim(p_especialidad)
     and coalesce(modalidad, '') = coalesce(p_modalidad, '') and estado = 'activo';
  if found then return to_jsonb(a); end if;
  insert into avisos_oferta (user_id, especialidad, modalidad, consentimiento)
  values (auth.uid(), btrim(p_especialidad), p_modalidad, now()) returning * into a;
  return to_jsonb(a);
end $$;
revoke all on function public.pedir_aviso_oferta(text, text, boolean) from public, anon;
grant execute on function public.pedir_aviso_oferta(text, text, boolean) to authenticated;

create or replace function public.mis_avisos_oferta() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(a) order by a.creado desc), '[]'::jsonb) from avisos_oferta a
   where a.user_id = auth.uid() and a.estado <> 'cancelado'
$$;
revoke all on function public.mis_avisos_oferta() from public, anon;
grant execute on function public.mis_avisos_oferta() to authenticated;

create or replace function public.cancelar_aviso_oferta(p_id uuid) returns void
language sql volatile security definer set search_path = public, pg_temp as $$
  update avisos_oferta set estado = 'cancelado' where id = p_id and user_id = auth.uid() and estado = 'activo'
$$;
revoke all on function public.cancelar_aviso_oferta(uuid) from public, anon;
grant execute on function public.cancelar_aviso_oferta(uuid) to authenticated;

-- Cuando un perfil real queda publicado (cédula verificada, requisito de tarjeta cumplido y sin suspensión),
-- se avisa una sola vez a quien pidió esa especialidad y modalidad.
create or replace function public.avisar_nueva_oferta() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare a avisos_oferta; antes boolean; ahora boolean;
begin
  ahora := new.verificado and tarjeta_cumple(new.tarjeta_ok) and not new.suspendido;
  antes := tg_op = 'UPDATE' and old.verificado and tarjeta_cumple(old.tarjeta_ok) and not old.suspendido;
  if not ahora or antes then return new; end if;
  for a in select * from avisos_oferta where estado = 'activo' and especialidad = new.especialidad
              and (modalidad is null or new.modos ? modalidad) for update skip locked loop
    perform encolar_aviso(a.user_id, null, 'nueva_oferta', 1, now(), ':' || a.id::text,
                          jsonb_build_object('especialidad', a.especialidad, 'modalidad', a.modalidad));
    update avisos_oferta set estado = 'avisado', avisado_en = now(), doctor_id = new.id where id = a.id;
  end loop;
  return new;
end $$;
revoke all on function public.avisar_nueva_oferta() from public, anon, authenticated;
drop trigger if exists doctores_nueva_oferta on public.doctores;
create trigger doctores_nueva_oferta after insert or update of verificado, tarjeta_ok, suspendido on public.doctores
  for each row execute function public.avisar_nueva_oferta();

-- ---------- 3. Cambio de horario propuesto por el equipo del médico ----------
-- La cita original sigue vigente hasta que el paciente acepta. La propuesta NO aparta horarios:
-- al aceptar se valida la disponibilidad en el servidor. Vence sola.
create table if not exists public.propuestas_cambio (
  id            uuid primary key default gen_random_uuid(),
  cita_id       uuid not null references public.citas(id) on delete cascade,
  propuesta_por uuid,
  quien         text not null,
  opciones      jsonb not null,           -- [{fecha, hora, modalidad}]
  mensaje       text check (mensaje is null or char_length(mensaje) <= 300),
  estado        text not null default 'pendiente'
                check (estado in ('pendiente','aceptada','rechazada','vencida','retirada')),
  vence         timestamptz not null,
  elegida       jsonb,
  respuesta_idem text,
  creada        timestamptz not null default now(),
  respondida_en timestamptz
);
create unique index if not exists propuestas_una_pendiente on public.propuestas_cambio(cita_id) where estado = 'pendiente';
alter table public.propuestas_cambio enable row level security;
revoke all on public.propuestas_cambio from anon, authenticated;

create or replace function public.proponer_cambio(p_cita uuid, p_opciones jsonb, p_mensaje text)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare c citas; d doctores; o jsonb; v jsonb; i timestamptz; f timestamptz; p propuestas_cambio; v_vence timestamptz; n int := 0;
begin
  if not bandera('propuestas_cambio') then perform hd_error('funcion_apagada', 'Las propuestas de cambio no están activas.'); end if;
  select * into c from citas where id = p_cita for update;
  if not found or not puede_agenda(c.doctor_id, 'agenda') then perform hd_error('no_permiso', 'No tienes permiso para esta cita.'); end if;
  if c.origen = 'consultorio' then perform hd_error('solo_saly', 'Las citas de consultorio se mueven directamente desde la agenda.'); end if;
  if c.estado <> 'confirmada' or c.inicio <= now() + interval '2 hours' or c.liquidada then
    perform hd_error('cita_cerrada', 'Esta cita ya no admite propuestas de cambio.');
  end if;
  if jsonb_typeof(p_opciones) <> 'array' or jsonb_array_length(p_opciones) not between 1 and 3 then
    perform hd_error('opciones_invalidas', 'Propón entre 1 y 3 horarios.');
  end if;
  select * into d from doctores where id = c.doctor_id;
  perform set_config('saly.ventana', '120', true);
  for o in select * from jsonb_array_elements(p_opciones) loop
    select a.serv, a.inicio, a.fin into v, i, f
      from validar_agenda(d, c.servicio_id, (o->>'fecha')::date, o->>'hora', coalesce(o->>'modalidad', c.modalidad)) a;
    if exists (select 1 from ocupados x where x.doctor_id = d.id and x.inicio < f and x.fin > i and coalesce(x.cita_id::text, '') <> c.id::text) then
      perform hd_error('horario_ocupado', 'Uno de los horarios propuestos ya está ocupado.');
    end if;
    n := n + 1;
  end loop;
  perform set_config('saly.ventana', '', true);
  update propuestas_cambio set estado = 'retirada', respondida_en = now() where cita_id = c.id and estado = 'pendiente';
  v_vence := least(now() + make_interval(hours => config_num('propuesta_horas', 48)::int), c.inicio - interval '2 hours');
  insert into propuestas_cambio (cita_id, propuesta_por, quien, opciones, mensaje, vence)
  values (c.id, auth.uid(), quien_agenda(c.doctor_id), p_opciones, nullif(btrim(p_mensaje), ''), v_vence) returning * into p;
  insert into historial_cita (cita_id, evento, detalle, actor, rol)
  values (c.id, 'cambio_propuesto', jsonb_build_object('propuesta', p.id, 'opciones', p_opciones, 'vence', v_vence), auth.uid(), 'equipo');
  perform anotar_agenda(c.doctor_id, 'propuso otro horario a', c.paciente);
  perform encolar_aviso(c.user_id, c.id, 'propuesta_cambio', c.version, now(), ':' || p.id::text);
  return to_jsonb(p);
end $$;
revoke all on function public.proponer_cambio(uuid, jsonb, text) from public, anon;
grant execute on function public.proponer_cambio(uuid, jsonb, text) to authenticated;

-- El paciente acepta una opción (idempotente con p_idem) o rechaza. Si el horario ya no está libre,
-- la cita original sigue igual y se devuelven las opciones que siguen libres.
create or replace function public.responder_propuesta(p_propuesta uuid, p_decision text, p_opcion int, p_idem text)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare p propuestas_cambio; c citas; d doctores; o jsonb; v jsonb; i timestamptz; f timestamptz; k text; libres jsonb := '[]'::jsonb; x jsonb;
begin
  select * into p from propuestas_cambio where id = p_propuesta for update;
  if not found then perform hd_error('no_encontrada', 'No encontramos esa propuesta.'); end if;
  select * into c from citas where id = p.cita_id for update;
  if c.user_id is distinct from auth.uid() then perform hd_error('no_permiso', 'Esta propuesta no es tuya.'); end if;
  -- Idempotencia: la misma respuesta repetida devuelve el mismo resultado.
  if p.estado = 'aceptada' and p.respuesta_idem = p_idem then return jsonb_build_object('estado', 'aceptada', 'cita', to_jsonb(c)); end if;
  if p.estado = 'rechazada' and p_decision = 'rechazar' then return jsonb_build_object('estado', 'rechazada'); end if;
  if p.estado <> 'pendiente' then return jsonb_build_object('estado', p.estado); end if;
  if p.vence < now() then
    update propuestas_cambio set estado = 'vencida' where id = p.id;
    insert into historial_cita (cita_id, evento, detalle, actor, rol) values (c.id, 'propuesta_vencida', jsonb_build_object('propuesta', p.id), null, 'sistema');
    return jsonb_build_object('estado', 'vencida');
  end if;
  if p_decision = 'rechazar' then
    update propuestas_cambio set estado = 'rechazada', respondida_en = now(), respuesta_idem = p_idem where id = p.id;
    insert into historial_cita (cita_id, evento, detalle, actor, rol) values (c.id, 'propuesta_rechazada', jsonb_build_object('propuesta', p.id), auth.uid(), 'paciente');
    perform anotar_agenda(c.doctor_id, 'el paciente rechazó el cambio de', c.paciente);
    return jsonb_build_object('estado', 'rechazada');
  end if;
  if p_decision <> 'aceptar' or p_opcion is null or p_opcion < 0 or p_opcion >= jsonb_array_length(p.opciones) then
    perform hd_error('opcion_invalida', 'Elige uno de los horarios propuestos.');
  end if;
  if c.estado <> 'confirmada' or c.inicio <= now() then perform hd_error('cita_cerrada', 'Esta cita ya no se puede cambiar.'); end if;
  o := p.opciones -> p_opcion;
  select * into d from doctores where id = c.doctor_id;
  perform set_config('saly.ventana', '120', true);
  select a.serv, a.inicio, a.fin into v, i, f from validar_agenda(d, c.servicio_id, (o->>'fecha')::date, o->>'hora', coalesce(o->>'modalidad', c.modalidad)) a;
  perform set_config('saly.ventana', '', true);
  k := d.id || '_' || (o->>'fecha') || '_' || replace(o->>'hora', ':', '');
  begin
    delete from ocupados where id = c.slot;
    insert into ocupados (id, doctor_id, fecha, hora, modalidad, tipo, user_id, inicio, fin, cita_id)
    values (k, d.id, (o->>'fecha')::date, o->>'hora', coalesce(o->>'modalidad', c.modalidad), 'cita', c.user_id, i, f, c.id);
  exception when unique_violation or exclusion_violation then
    -- El horario ya no está libre: la cita original se conserva (el bloque se revierte) y se ofrecen las que siguen libres.
    for x in select * from jsonb_array_elements(p.opciones) loop
      if not exists (select 1 from ocupados y where y.doctor_id = d.id and y.fecha = (x->>'fecha')::date and y.hora = x->>'hora') then
        libres := libres || x;
      end if;
    end loop;
    return jsonb_build_object('estado', 'ocupado', 'libres', libres);
  end;
  -- Misma cita: conserva id, servicio, precio aceptado, origen, reglas de comisión, anticipo y folio.
  update citas set fecha = (o->>'fecha')::date, hora = o->>'hora', modalidad = coalesce(o->>'modalidad', c.modalidad),
         inicio = i, fin = f, slot = k, confirmo_asistir = null where id = c.id returning * into c;
  update propuestas_cambio set estado = 'aceptada', elegida = o, respondida_en = now(), respuesta_idem = p_idem where id = p.id;
  insert into historial_cita (cita_id, evento, detalle, actor, rol) values (c.id, 'propuesta_aceptada', jsonb_build_object('propuesta', p.id, 'opcion', o), auth.uid(), 'paciente');
  perform anotar_agenda(c.doctor_id, 'el paciente aceptó el cambio de', c.paciente);
  return jsonb_build_object('estado', 'aceptada', 'cita', to_jsonb(c));
end $$;
revoke all on function public.responder_propuesta(uuid, text, int, text) from public, anon;
grant execute on function public.responder_propuesta(uuid, text, int, text) to authenticated;

create or replace function public.retirar_propuesta(p_propuesta uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare p propuestas_cambio; c citas;
begin
  select * into p from propuestas_cambio where id = p_propuesta for update;
  select * into c from citas where id = p.cita_id;
  if not found or not puede_agenda(c.doctor_id, 'agenda') then perform hd_error('no_permiso', 'No tienes permiso.'); end if;
  update propuestas_cambio set estado = 'retirada', respondida_en = now() where id = p.id and estado = 'pendiente';
end $$;
revoke all on function public.retirar_propuesta(uuid) from public, anon;
grant execute on function public.retirar_propuesta(uuid) to authenticated;

-- Programador: vence propuestas (también se revisa al responder).
create or replace function public.vencer_propuestas() returns integer
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare n int;
begin
  with v as (update propuestas_cambio set estado = 'vencida' where estado = 'pendiente' and vence < now() returning cita_id, id)
  insert into historial_cita (cita_id, evento, detalle, rol) select cita_id, 'propuesta_vencida', jsonb_build_object('propuesta', id), 'sistema' from v;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.vencer_propuestas() from public, anon, authenticated;

-- ---------- 4. Casos de soporte ligados a una cita (sin duplicados abiertos) ----------
create table if not exists public.casos_soporte (
  id          uuid primary key default gen_random_uuid(),
  cita_id     uuid references public.citas(id) on delete set null,
  cobro_id    uuid references public.cobros_medicos(id) on delete set null,
  user_id     uuid not null references auth.users(id) on delete cascade,
  rol         text not null check (rol in ('paciente','equipo')),
  doctor_id   text,
  tipo        text not null check (tipo in ('reembolso','cancelacion','cobro','asistencia','transferencia','otro')),
  mensaje     text not null check (char_length(mensaje) between 5 and 600),
  estado      text not null default 'abierto' check (estado in ('abierto','en_revision','resuelto')),
  respuesta   text check (respuesta is null or char_length(respuesta) <= 600),
  detalle     jsonb not null default '{}'::jsonb,
  creado      timestamptz not null default now(),
  actualizado timestamptz not null default now(),
  resuelto_en timestamptz
);
create unique index if not exists casos_un_abierto on public.casos_soporte(user_id, tipo, coalesce(cita_id::text, coalesce(cobro_id::text, '')))
  where estado <> 'resuelto';
alter table public.casos_soporte enable row level security;
revoke all on public.casos_soporte from anon, authenticated;

create or replace function public.abrir_caso(p_cita uuid, p_tipo text, p_mensaje text, p_cobro uuid default null)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare c citas; k casos_soporte; v_rol text; v_doc text;
begin
  if auth.uid() is null then perform hd_error('sin_sesion', 'Inicia sesión.'); end if;
  if p_cita is not null then
    select * into c from citas where id = p_cita;
    v_rol := rol_en_cita(c);
    if v_rol is null or v_rol = 'admin' then perform hd_error('no_permiso', 'No tienes acceso a esta cita.'); end if;
    v_doc := c.doctor_id;
  elsif p_cobro is not null then
    select doctor_id into v_doc from cobros_medicos where id = p_cobro;
    if v_doc is null or not puede_agenda(v_doc, 'pagos') then perform hd_error('no_permiso', 'No tienes acceso a este cobro.'); end if;
    v_rol := 'equipo';
  else perform hd_error('sin_referencia', 'Indica la cita o el cobro.'); end if;
  select * into k from casos_soporte where user_id = auth.uid() and tipo = p_tipo and estado <> 'resuelto'
     and coalesce(cita_id::text, coalesce(cobro_id::text, '')) = coalesce(p_cita::text, coalesce(p_cobro::text, ''));
  if found then return to_jsonb(k) || '{"existente":true}'::jsonb; end if;
  insert into casos_soporte (cita_id, cobro_id, user_id, rol, doctor_id, tipo, mensaje)
  values (p_cita, p_cobro, auth.uid(), v_rol, v_doc, p_tipo, btrim(p_mensaje)) returning * into k;
  if p_cita is not null then
    insert into historial_cita (cita_id, evento, detalle, actor, rol) values (p_cita, 'caso_abierto', jsonb_build_object('caso', k.id, 'tipo', p_tipo), auth.uid(), v_rol);
  end if;
  return to_jsonb(k);
end $$;
revoke all on function public.abrir_caso(uuid, text, text, uuid) from public, anon;
grant execute on function public.abrir_caso(uuid, text, text, uuid) to authenticated;

create or replace function public.mis_casos() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'cita_id', cita_id, 'cobro_id', cobro_id, 'tipo', tipo, 'estado', estado,
         'mensaje', mensaje, 'respuesta', respuesta, 'creado', creado, 'resuelto_en', resuelto_en) order by creado desc), '[]'::jsonb)
    from casos_soporte where user_id = auth.uid()
$$;
revoke all on function public.mis_casos() from public, anon;
grant execute on function public.mis_casos() to authenticated;

create or replace function public.admin_casos(p_todos boolean default false) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not es_admin() then perform hd_error('no_admin', 'Solo el equipo de Saly puede ver esto.'); end if;
  return coalesce((select jsonb_agg(to_jsonb(k) order by k.creado) from casos_soporte k where p_todos or k.estado <> 'resuelto'), '[]'::jsonb);
end $$;
revoke all on function public.admin_casos(boolean) from public, anon;
grant execute on function public.admin_casos(boolean) to authenticated;

create or replace function public.admin_resolver_caso(p_id uuid, p_estado text, p_respuesta text) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if not es_admin() then perform hd_error('no_admin', 'Solo el equipo de Saly puede hacer esto.'); end if;
  if p_estado not in ('en_revision','resuelto') then perform hd_error('estado_invalido', 'Estado no válido.'); end if;
  update casos_soporte set estado = p_estado, respuesta = nullif(btrim(p_respuesta), ''), actualizado = now(),
         resuelto_en = case when p_estado = 'resuelto' then now() end where id = p_id;
end $$;
revoke all on function public.admin_resolver_caso(uuid, text, text) from public, anon;
grant execute on function public.admin_resolver_caso(uuid, text, text) to authenticated;

-- ---------- 5. Preparación de la consulta (escrita por el profesional) ----------
alter table public.doctores add column if not exists accesibilidad text check (accesibilidad is null or char_length(accesibilidad) <= 300);
-- El médico la escribe desde su perfil (las columnas de doctores se conceden una por una desde la actualización 4).
grant insert (accesibilidad), update (accesibilidad) on public.doctores to authenticated;

create table if not exists public.indicaciones_servicio (
  doctor_id       text not null references public.doctores(id) on delete cascade,
  servicio_id     text not null,
  preparacion     text check (preparacion is null or char_length(preparacion) <= 800),
  documentos      text check (documentos is null or char_length(documentos) <= 400),
  actualizado_por text not null,
  actualizado     timestamptz not null default now(),
  primary key (doctor_id, servicio_id)
);
create table if not exists public.indicaciones_cita (
  cita_id         uuid primary key references public.citas(id) on delete cascade,
  texto           text not null check (char_length(texto) between 3 and 800),
  actualizado_por text not null,
  actualizado     timestamptz not null default now()
);
alter table public.indicaciones_servicio enable row level security;
alter table public.indicaciones_cita enable row level security;
revoke all on public.indicaciones_servicio, public.indicaciones_cita from anon, authenticated;

create or replace function public.guardar_indicaciones_servicio(p_doctor text, p_servicio text, p_preparacion text, p_documentos text)
returns void language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if not puede_agenda(p_doctor, 'agenda') then perform hd_error('no_permiso', 'No tienes permiso.'); end if;
  if not exists (select 1 from doctores d, jsonb_array_elements(d.servicios) s where d.id = p_doctor and s->>'id' = p_servicio) then
    perform hd_error('servicio_invalido', 'Ese servicio no existe.');
  end if;
  if nullif(btrim(p_preparacion), '') is null and nullif(btrim(p_documentos), '') is null then
    delete from indicaciones_servicio where doctor_id = p_doctor and servicio_id = p_servicio; return;
  end if;
  insert into indicaciones_servicio (doctor_id, servicio_id, preparacion, documentos, actualizado_por)
  values (p_doctor, p_servicio, nullif(btrim(p_preparacion), ''), nullif(btrim(p_documentos), ''), quien_agenda(p_doctor))
  on conflict (doctor_id, servicio_id) do update set preparacion = excluded.preparacion, documentos = excluded.documentos,
     actualizado_por = excluded.actualizado_por, actualizado = now();
end $$;
revoke all on function public.guardar_indicaciones_servicio(text, text, text, text) from public, anon;
grant execute on function public.guardar_indicaciones_servicio(text, text, text, text) to authenticated;

create or replace function public.indicaciones_de(p_doctor text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not puede_agenda(p_doctor, 'ver') then perform hd_error('no_permiso', 'No tienes permiso.'); end if;
  return coalesce((select jsonb_agg(to_jsonb(i)) from indicaciones_servicio i where i.doctor_id = p_doctor), '[]'::jsonb);
end $$;
revoke all on function public.indicaciones_de(text) from public, anon;
grant execute on function public.indicaciones_de(text) to authenticated;

create or replace function public.guardar_indicaciones_cita(p_cita uuid, p_texto text, p_video text)
returns void language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare c citas;
begin
  select * into c from citas where id = p_cita for update;
  if not found or not puede_agenda(c.doctor_id, 'agenda') then perform hd_error('no_permiso', 'No tienes permiso.'); end if;
  if nullif(btrim(p_texto), '') is null then delete from indicaciones_cita where cita_id = p_cita;
  else
    insert into indicaciones_cita (cita_id, texto, actualizado_por) values (p_cita, btrim(p_texto), quien_agenda(c.doctor_id))
    on conflict (cita_id) do update set texto = excluded.texto, actualizado_por = excluded.actualizado_por, actualizado = now();
  end if;
  if p_video is not null then
    if p_video <> '' and p_video !~ '^https://[^\s]{4,290}$' then perform hd_error('enlace_invalido', 'El enlace debe empezar con https://'); end if;
    update citas set video_url = nullif(p_video, '') where id = p_cita;
  end if;
end $$;
revoke all on function public.guardar_indicaciones_cita(uuid, text, text) from public, anon;
grant execute on function public.guardar_indicaciones_cita(uuid, text, text) to authenticated;

-- ---------- 6. Seguimiento indicado por el profesional ----------
create table if not exists public.seguimientos (
  id             uuid primary key default gen_random_uuid(),
  cita_id        uuid not null unique references public.citas(id) on delete cascade,
  doctor_id      text not null,
  user_id        uuid not null references auth.users(id) on delete cascade,
  requiere       boolean not null,
  periodo        text check (periodo is null or char_length(periodo) <= 60),
  fecha_sugerida date,
  servicio_id    text,
  indicaciones   text check (indicaciones is null or char_length(indicaciones) <= 600),
  estado         text not null check (estado in ('indicado','aceptado','descartado','reservado','cerrado')),
  cita_reservada uuid references public.citas(id) on delete set null,
  creado_por     text not null,
  creado         timestamptz not null default now(),
  actualizado    timestamptz not null default now()
);
alter table public.seguimientos enable row level security;
revoke all on public.seguimientos from anon, authenticated;

create or replace function public.indicar_seguimiento(p_cita uuid, p_requiere boolean, p_periodo text, p_fecha date,
                                                      p_servicio text, p_indicaciones text)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare c citas; s seguimientos;
begin
  select * into c from citas where id = p_cita;
  if not found or not puede_agenda(c.doctor_id, 'agenda') then perform hd_error('no_permiso', 'No tienes permiso.'); end if;
  if c.asistencia_medico is distinct from 'asistio' then perform hd_error('sin_atencion', 'Primero marca que el paciente asistió.'); end if;
  if c.origen = 'consultorio' then perform hd_error('solo_saly', 'El seguimiento en Saly es para pacientes con cuenta.'); end if;
  if p_servicio is not null and not exists (select 1 from doctores d, jsonb_array_elements(d.servicios) x where d.id = c.doctor_id and x->>'id' = p_servicio) then
    perform hd_error('servicio_invalido', 'Ese servicio no existe.');
  end if;
  insert into seguimientos (cita_id, doctor_id, user_id, requiere, periodo, fecha_sugerida, servicio_id, indicaciones, estado, creado_por)
  values (c.id, c.doctor_id, c.user_id, coalesce(p_requiere, false), nullif(btrim(p_periodo), ''), p_fecha, p_servicio,
          nullif(btrim(p_indicaciones), ''), case when coalesce(p_requiere, false) then 'indicado' else 'cerrado' end, quien_agenda(c.doctor_id))
  on conflict (cita_id) do update set requiere = excluded.requiere, periodo = excluded.periodo, fecha_sugerida = excluded.fecha_sugerida,
     servicio_id = excluded.servicio_id, indicaciones = excluded.indicaciones,
     estado = case when seguimientos.estado = 'reservado' then 'reservado' else excluded.estado end,
     creado_por = excluded.creado_por, actualizado = now()
  returning * into s;
  insert into historial_cita (cita_id, evento, detalle, actor, rol) values (c.id, 'seguimiento_indicado', jsonb_build_object('requiere', s.requiere), auth.uid(), 'equipo');
  return to_jsonb(s);
end $$;
revoke all on function public.indicar_seguimiento(uuid, boolean, text, date, text, text) from public, anon;
grant execute on function public.indicar_seguimiento(uuid, boolean, text, date, text, text) to authenticated;

create or replace function public.responder_seguimiento(p_id uuid, p_decision text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare s seguimientos;
begin
  if p_decision not in ('aceptado','descartado') then perform hd_error('decision_invalida', 'Respuesta no válida.'); end if;
  update seguimientos set estado = p_decision, actualizado = now()
   where id = p_id and user_id = auth.uid() and estado in ('indicado','aceptado','descartado') returning * into s;
  if not found then perform hd_error('no_encontrado', 'No encontramos ese seguimiento.'); end if;
  return to_jsonb(s);
end $$;
revoke all on function public.responder_seguimiento(uuid, text) from public, anon;
grant execute on function public.responder_seguimiento(uuid, text) to authenticated;

-- Una nueva reserva del mismo paciente con el mismo profesional cumple el seguimiento pendiente.
create or replace function public.seguimiento_reservado() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.estado = 'confirmada' and new.origen <> 'consultorio' then
    update seguimientos set estado = 'reservado', cita_reservada = new.id, actualizado = now()
     where user_id = new.user_id and doctor_id = new.doctor_id and estado in ('indicado','aceptado') and cita_id <> new.id;
  end if;
  return new;
end $$;
revoke all on function public.seguimiento_reservado() from public, anon, authenticated;
drop trigger if exists citas_seguimiento on public.citas;
create trigger citas_seguimiento after insert on public.citas for each row execute function public.seguimiento_reservado();

create or replace function public.seguimientos_de(p_doctor text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not puede_agenda(p_doctor, 'ver') then perform hd_error('no_permiso', 'No tienes permiso.'); end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'cita_id', s.cita_id, 'paciente', c.paciente, 'estado', s.estado,
           'periodo', s.periodo, 'fecha_sugerida', s.fecha_sugerida, 'servicio_id', s.servicio_id, 'cita_reservada', s.cita_reservada,
           'creado', s.creado) order by s.creado desc)
     from seguimientos s join citas c on c.id = s.cita_id where s.doctor_id = p_doctor and s.requiere), '[]'::jsonb);
end $$;
revoke all on function public.seguimientos_de(text) from public, anon;
grant execute on function public.seguimientos_de(text) to authenticated;

-- ---------- 7. Centro de cita: todo lo de una cita en una sola lectura ----------
create or replace function public.centro_cita(p_cita uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c citas; d doctores; r text; v_serv jsonb;
begin
  select * into c from citas where id = p_cita;
  if not found then perform hd_error('cita_no_encontrada', 'No encontramos esa cita.'); end if;
  r := rol_en_cita(c);
  if r is null then perform hd_error('no_permiso', 'No tienes acceso a esta cita.'); end if;
  select * into d from doctores where id = c.doctor_id;
  v_serv := coalesce(c.reglas->'servicio', '{}'::jsonb);
  return jsonb_build_object(
    'rol', r,
    'cita', jsonb_build_object('id', c.id, 'estado', c.estado, 'fecha', c.fecha, 'hora', c.hora, 'zona', c.zona_horaria,
       'modalidad', c.modalidad, 'servicio', c.servicio, 'precio', c.precio, 'anticipo', c.anticipo, 'anticipo_estado', c.anticipo_estado,
       'saldo', greatest(0, c.precio - coalesce(c.descuento, 0) - case when c.anticipo_estado = 'pagado' then c.anticipo else 0 end),
       'descuento', coalesce(c.descuento, 0), 'cubierta', c.cubierta, 'origen', c.origen, 'folio', c.folio, 'version', c.version,
       'cancelada_por', c.cancelada_por, 'cancelada_en', c.cancelada_en, 'confirmo_asistir', c.confirmo_asistir,
       'asistencia_medico', c.asistencia_medico, 'asistencia_paciente', c.asistencia_paciente,
       'lugar', c.lugar, 'sede', c.sede, 'video_url', c.video_url, 'reservada', c.creada),
    'accesibilidad', d.accesibilidad,
    'indicaciones_servicio', (select jsonb_build_object('preparacion', i.preparacion, 'documentos', i.documentos,
                                     'autor', i.actualizado_por, 'actualizado', i.actualizado)
                                from indicaciones_servicio i where i.doctor_id = c.doctor_id and i.servicio_id = c.servicio_id),
    'indicaciones_cita', (select jsonb_build_object('texto', x.texto, 'autor', x.actualizado_por, 'actualizado', x.actualizado)
                            from indicaciones_cita x where x.cita_id = c.id),
    'propuesta', (select to_jsonb(p) - 'propuesta_por' - 'respuesta_idem' from propuestas_cambio p
                   where p.cita_id = c.id order by p.creada desc limit 1),
    'seguimiento', (select to_jsonb(s) - 'user_id' from seguimientos s where s.cita_id = c.id),
    'casos', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'tipo', k.tipo, 'estado', k.estado, 'creado', k.creado, 'respuesta', k.respuesta)), '[]'::jsonb)
                from casos_soporte k where k.cita_id = c.id and (r <> 'paciente' or k.user_id = auth.uid())),
    'historial', (select coalesce(jsonb_agg(jsonb_build_object('evento', h.evento, 'rol', h.rol, 'creado', h.creado, 'detalle', h.detalle) order by h.creado), '[]'::jsonb)
                    from historial_cita h where h.cita_id = c.id)
  );
end $$;
revoke all on function public.centro_cita(uuid) from public, anon;
grant execute on function public.centro_cita(uuid) to authenticated;

-- ---------- 8. Borrador privado del alta del médico ----------
create table if not exists public.borradores_alta (
  user_id     uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  datos       jsonb not null check (pg_column_size(datos) < 20000),
  version     integer not null default 1,
  actualizado timestamptz not null default now()
);
alter table public.borradores_alta enable row level security;
revoke all on public.borradores_alta from anon, authenticated;

-- Guarda solo si la versión coincide; si otro dispositivo guardó antes, devuelve el conflicto con lo guardado.
create or replace function public.guardar_borrador_alta(p_datos jsonb, p_version int) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare b borradores_alta;
begin
  if auth.uid() is null then perform hd_error('sin_sesion', 'Inicia sesión para guardar.'); end if;
  if exists (select 1 from doctores where user_id = auth.uid()) then perform hd_error('ya_registrado', 'Tu perfil ya fue enviado.'); end if;
  select * into b from borradores_alta where user_id = auth.uid() for update;
  if not found then
    insert into borradores_alta (user_id, datos) values (auth.uid(), p_datos) returning * into b;
    return jsonb_build_object('ok', true, 'version', b.version, 'actualizado', b.actualizado);
  end if;
  if coalesce(p_version, 0) <> b.version then
    return jsonb_build_object('ok', false, 'conflicto', true, 'version', b.version, 'datos', b.datos, 'actualizado', b.actualizado);
  end if;
  update borradores_alta set datos = p_datos, version = version + 1, actualizado = now() where user_id = auth.uid() returning * into b;
  return jsonb_build_object('ok', true, 'version', b.version, 'actualizado', b.actualizado);
end $$;
revoke all on function public.guardar_borrador_alta(jsonb, int) from public, anon;
grant execute on function public.guardar_borrador_alta(jsonb, int) to authenticated;

create or replace function public.mi_borrador_alta() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select to_jsonb(b) - 'user_id' from borradores_alta b where b.user_id = auth.uid()
$$;
revoke all on function public.mi_borrador_alta() from public, anon;
grant execute on function public.mi_borrador_alta() to authenticated;

-- Al enviar el alta (crear el perfil) el borrador desaparece.
create or replace function public.borrar_borrador_alta() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin delete from borradores_alta where user_id = new.user_id; return new; end $$;
revoke all on function public.borrar_borrador_alta() from public, anon, authenticated;
drop trigger if exists doctores_borrador on public.doctores;
create trigger doctores_borrador after insert on public.doctores for each row execute function public.borrar_borrador_alta();

-- ---------- 9. Corregir asistencia (dentro de la ventana) o pedir corrección controlada ----------
create or replace function public.corregir_asistencia(p_cita uuid, p_valor text, p_motivo text, p_confirmo boolean)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare c citas; k casos_soporte; v_horas int := config_num('correccion_asistencia_horas', 72)::int;
begin
  if p_valor not in ('asistio','no_asistio') then perform hd_error('valor_invalido', 'Valor no válido.'); end if;
  if not coalesce(p_confirmo, false) then perform hd_error('sin_confirmar', 'Confirma el cambio para continuar.'); end if;
  if char_length(btrim(coalesce(p_motivo, ''))) < 5 then perform hd_error('sin_motivo', 'Escribe el motivo del cambio.'); end if;
  select * into c from citas where id = p_cita for update;
  if not found or not puede_agenda(c.doctor_id, 'agenda') then perform hd_error('no_permiso', 'No tienes permiso para esta cita.'); end if;
  if c.estado <> 'confirmada' then perform hd_error('cita_cerrada', 'Esta cita no admite asistencia.'); end if;
  if c.asistencia_medico is not distinct from p_valor then return jsonb_build_object('estado', 'sin_cambios'); end if;
  -- Fuera de la ventana o con el periodo ya cobrado: solicitud de corrección para el equipo de Saly.
  if c.liquidada or now() > c.inicio + make_interval(hours => v_horas) then
    select * into k from casos_soporte where user_id = auth.uid() and tipo = 'asistencia' and cita_id = c.id and estado <> 'resuelto';
    if not found then
      insert into casos_soporte (cita_id, user_id, rol, doctor_id, tipo, mensaje, detalle)
      values (c.id, auth.uid(), 'equipo', c.doctor_id, 'asistencia', btrim(p_motivo),
              jsonb_build_object('antes', c.asistencia_medico, 'pide', p_valor, 'periodo_cerrado', c.liquidada)) returning * into k;
      insert into historial_cita (cita_id, evento, detalle, actor, rol)
      values (c.id, 'correccion_solicitada', jsonb_build_object('caso', k.id, 'pide', p_valor), auth.uid(), 'equipo');
    end if;
    return jsonb_build_object('estado', 'solicitud', 'caso', k.id);
  end if;
  if now() < c.inicio - interval '1 hour' then perform hd_error('muy_pronto', 'La asistencia se marca desde una hora antes de la cita.'); end if;
  update citas set asistencia_medico = p_valor, asistencia_en = now() where id = c.id;
  insert into historial_cita (cita_id, evento, detalle, actor, rol)
  values (c.id, 'asistencia_corregida', jsonb_build_object('antes', c.asistencia_medico, 'despues', p_valor, 'motivo', left(btrim(p_motivo), 200),
          'quien', quien_agenda(c.doctor_id)), auth.uid(), 'equipo');
  perform anotar_agenda(c.doctor_id, 'corrigió la asistencia de', c.paciente);
  return jsonb_build_object('estado', 'corregida');
end $$;
revoke all on function public.corregir_asistencia(uuid, text, text, boolean) from public, anon;
grant execute on function public.corregir_asistencia(uuid, text, text, boolean) to authenticated;

-- ---------- 10. Dinero a favor del médico: trazabilidad honesta de una transferencia manual ----------
alter table public.cobros_medicos add column if not exists transferencia_estado text
  check (transferencia_estado is null or transferencia_estado in ('reconocido','validacion','programada','realizada','incidencia'));
alter table public.cobros_medicos add column if not exists transferencia_programada date;
alter table public.cobros_medicos add column if not exists transferencia_realizada timestamptz;
alter table public.cobros_medicos add column if not exists transferencia_ref text;
alter table public.cobros_medicos add column if not exists comprobante_path text;
alter table public.cobros_medicos add column if not exists transferencia_nota text check (transferencia_nota is null or char_length(transferencia_nota) <= 300);
update public.cobros_medicos set transferencia_estado = 'reconocido' where estado = 'a_favor_medico' and transferencia_estado is null;
update public.cobros_medicos c set transferencia_estado = 'realizada'
 where estado = 'a_favor_medico' and exists (select 1 from movimientos_medico m where m.cobro_id = c.id and m.tipo = 'transferencia');

create or replace function public.saldo_reconocido() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.estado = 'a_favor_medico' and new.transferencia_estado is null then new.transferencia_estado := 'reconocido'; end if;
  return new;
end $$;
drop trigger if exists cobros_saldo_reconocido on public.cobros_medicos;
create trigger cobros_saldo_reconocido before insert or update of estado on public.cobros_medicos
  for each row execute function public.saldo_reconocido();

-- Solo administración. «realizada» exige referencia y deja el movimiento en el libro (registrar_transferencia).
create or replace function public.admin_transferencia(p_cobro uuid, p_estado text, p_fecha date, p_referencia text, p_nota text)
returns void language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare c cobros_medicos;
begin
  if not es_admin() then perform hd_error('no_admin', 'Solo el equipo de Saly puede hacer esto.'); end if;
  select * into c from cobros_medicos where id = p_cobro and estado = 'a_favor_medico' for update;
  if not found then perform hd_error('no_es_saldo', 'Ese cobro no es un saldo a favor.'); end if;
  if c.transferencia_estado = 'realizada' then perform hd_error('ya_realizada', 'Esa transferencia ya está registrada.'); end if;
  if p_estado not in ('validacion','programada','realizada','incidencia') then perform hd_error('estado_invalido', 'Estado no válido.'); end if;
  if p_estado = 'programada' and p_fecha is null then perform hd_error('sin_fecha', 'Indica la fecha programada.'); end if;
  if p_estado = 'realizada' then
    if nullif(btrim(p_referencia), '') is null then perform hd_error('sin_referencia', 'Indica la referencia bancaria.'); end if;
    perform registrar_transferencia(c.id, btrim(p_referencia), coalesce((select email from auth.users where id = auth.uid()), 'admin'));
  end if;
  update cobros_medicos set transferencia_estado = p_estado,
         transferencia_programada = case when p_estado = 'programada' then p_fecha else transferencia_programada end,
         -- la fecha real del banco si se indica; si no, el momento del registro
         transferencia_realizada = case when p_estado = 'realizada' then coalesce(inicio_cita(p_fecha, '12:00'), now()) else transferencia_realizada end,
         transferencia_ref = case when p_estado = 'realizada' then btrim(p_referencia) else transferencia_ref end,
         transferencia_nota = nullif(btrim(p_nota), '')
   where id = c.id;
end $$;
revoke all on function public.admin_transferencia(uuid, text, date, text, text) from public, anon;
grant execute on function public.admin_transferencia(uuid, text, date, text, text) to authenticated;

-- Lista de saldos a favor por transferir (administración), con el nombre del profesional.
create or replace function public.admin_saldos_favor() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not es_admin() then perform hd_error('no_admin', 'Solo el equipo de Saly puede ver esto.'); end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'doctor_id', c.doctor_id, 'medico', d.nombre, 'periodo_inicio', c.periodo_inicio,
            'monto', -c.neto, 'transferencia_estado', c.transferencia_estado, 'transferencia_programada', c.transferencia_programada,
            'transferencia_realizada', c.transferencia_realizada, 'transferencia_ref', c.transferencia_ref, 'transferencia_nota', c.transferencia_nota)
          order by c.periodo_inicio)
     from cobros_medicos c join doctores d on d.id = c.doctor_id
    where c.estado = 'a_favor_medico' and coalesce(c.transferencia_estado, 'reconocido') <> 'realizada'), '[]'::jsonb);
end $$;
revoke all on function public.admin_saldos_favor() from public, anon;
grant execute on function public.admin_saldos_favor() to authenticated;

-- ---------- 11. Lista de espera por horario (inscripción voluntaria; nunca reserva por sí sola) ----------
create table if not exists public.espera_citas (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  doctor_id   text not null references public.doctores(id) on delete cascade,
  servicio_id text not null,
  modalidad   text not null check (modalidad in ('Presencial','Videoconsulta')),
  desde       date not null,
  hasta       date not null,
  franjas     text[] not null default '{manana,tarde,noche}',
  canal       text not null default 'correo' check (canal in ('correo')),
  consentimiento timestamptz not null,
  estado      text not null default 'activa' check (estado in ('activa','ofertada','cumplida','retirada','vencida')),
  creado      timestamptz not null default now(),
  check (hasta >= desde and hasta <= desde + 60)
);
create unique index if not exists espera_una_activa on public.espera_citas(user_id, doctor_id, servicio_id) where estado in ('activa','ofertada');
create table if not exists public.ofertas_espera (
  id         uuid primary key default gen_random_uuid(),
  espera_id  uuid not null references public.espera_citas(id) on delete cascade,
  doctor_id  text not null,
  fecha      date not null,
  hora       text not null,
  vence      timestamptz not null,
  estado     text not null default 'enviada' check (estado in ('enviada','aceptada','vencida','retirada')),
  cita_id    uuid references public.citas(id) on delete set null,
  creada     timestamptz not null default now(),
  respondida timestamptz
);
-- Un horario solo se ofrece a una persona a la vez: no hay ofertas simultáneas incompatibles.
create unique index if not exists oferta_un_horario on public.ofertas_espera(doctor_id, fecha, hora) where estado = 'enviada';
alter table public.espera_citas enable row level security;
alter table public.ofertas_espera enable row level security;
revoke all on public.espera_citas, public.ofertas_espera from anon, authenticated;

create or replace function public.franja_de(p_hora text) returns text language sql immutable as $$
  select case when p_hora < '12:00' then 'manana' when p_hora < '19:00' then 'tarde' else 'noche' end   -- igual que las franjas de la app
$$;

create or replace function public.inscribir_espera(p_doctor text, p_servicio text, p_modalidad text, p_desde date, p_hasta date,
                                                   p_franjas text[], p_consentimiento boolean)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare e espera_citas; d doctores;
begin
  if not bandera('lista_espera_citas') then perform hd_error('funcion_apagada', 'La lista de espera aún no está activa.'); end if;
  if auth.uid() is null then perform hd_error('sin_sesion', 'Inicia sesión.'); end if;
  if not coalesce(p_consentimiento, false) then perform hd_error('sin_permiso', 'Necesitamos tu permiso para avisarte.'); end if;
  d := doctor_reservable(p_doctor);
  if not exists (select 1 from jsonb_array_elements(d.servicios) s where s->>'id' = p_servicio) then perform hd_error('servicio_invalido', 'Ese servicio no existe.'); end if;
  if not (d.modos ? p_modalidad) then perform hd_error('modalidad_invalida', 'Esa modalidad no está disponible.'); end if;
  if p_desde < hoy_mx() or p_hasta < p_desde or p_hasta > p_desde + 60 then perform hd_error('fechas_invalidas', 'Revisa las fechas (máximo 60 días).'); end if;
  select * into e from espera_citas where user_id = auth.uid() and doctor_id = p_doctor and servicio_id = p_servicio and estado in ('activa','ofertada');
  if found then
    update espera_citas set modalidad = p_modalidad, desde = p_desde, hasta = p_hasta, franjas = coalesce(p_franjas, franjas) where id = e.id returning * into e;
    return to_jsonb(e);
  end if;
  insert into espera_citas (user_id, doctor_id, servicio_id, modalidad, desde, hasta, franjas, consentimiento)
  values (auth.uid(), p_doctor, p_servicio, p_modalidad, p_desde, p_hasta, coalesce(p_franjas, '{manana,tarde,noche}'), now()) returning * into e;
  return to_jsonb(e);
end $$;
revoke all on function public.inscribir_espera(text, text, text, date, date, text[], boolean) from public, anon;
grant execute on function public.inscribir_espera(text, text, text, date, date, text[], boolean) to authenticated;

create or replace function public.salir_espera(p_id uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  update ofertas_espera set estado = 'retirada', respondida = now() where espera_id = p_id and estado = 'enviada'
     and exists (select 1 from espera_citas e where e.id = p_id and e.user_id = auth.uid());
  update espera_citas set estado = 'retirada' where id = p_id and user_id = auth.uid() and estado in ('activa','ofertada');
end $$;
revoke all on function public.salir_espera(uuid) from public, anon;
grant execute on function public.salir_espera(uuid) to authenticated;

create or replace function public.mi_espera_citas() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(e) || jsonb_build_object('oferta',
     (select to_jsonb(o) from ofertas_espera o where o.espera_id = e.id and o.estado = 'enviada' limit 1)) order by e.creado desc), '[]'::jsonb)
    from espera_citas e where e.user_id = auth.uid() and e.estado in ('activa','ofertada')
$$;
revoke all on function public.mi_espera_citas() from public, anon;
grant execute on function public.mi_espera_citas() to authenticated;

-- Busca a la siguiente persona para un horario libre: orden transparente = antigüedad de inscripción.
create or replace function public.ofrecer_horario(p_doctor text, p_fecha date, p_hora text) returns uuid
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare e espera_citas; o ofertas_espera; d doctores; v_ini timestamptz;
begin
  if not bandera('lista_espera_citas') then return null; end if;
  if exists (select 1 from ocupados where doctor_id = p_doctor and fecha = p_fecha and hora = p_hora) then return null; end if;
  if exists (select 1 from ofertas_espera where doctor_id = p_doctor and fecha = p_fecha and hora = p_hora and estado = 'enviada') then return null; end if;
  v_ini := inicio_cita(p_fecha, p_hora);
  if v_ini <= now() + interval '1 hour' then return null; end if;
  select * into d from doctores where id = p_doctor;
  if not found or sede_de(d, p_fecha, p_hora) is null then return null; end if;
  select * into e from espera_citas x
   where x.doctor_id = p_doctor and x.estado = 'activa' and p_fecha between x.desde and x.hasta
     and franja_de(p_hora) = any (x.franjas) and d.modos ? x.modalidad
     and not exists (select 1 from ofertas_espera y where y.espera_id = x.id and y.fecha = p_fecha and y.hora = p_hora)
   order by x.creado limit 1 for update skip locked;
  if not found then return null; end if;
  insert into ofertas_espera (espera_id, doctor_id, fecha, hora, vence)
  values (e.id, p_doctor, p_fecha, p_hora, least(now() + make_interval(mins => config_num('oferta_espera_minutos', 120)::int), v_ini - interval '1 hour'))
  returning * into o;
  update espera_citas set estado = 'ofertada' where id = e.id;
  perform encolar_aviso(e.user_id, null, 'oferta_espera', 1, now(), ':' || o.id::text,
                        jsonb_build_object('oferta', o.id, 'fecha', p_fecha, 'hora', p_hora));
  return o.id;
end $$;
revoke all on function public.ofrecer_horario(text, date, text) from public, anon, authenticated;

-- Cuando se libera un horario de cita (cancelación o cambio), se ofrece a la lista de espera.
create or replace function public.horario_liberado() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.tipo = 'cita' then perform ofrecer_horario(old.doctor_id, old.fecha, old.hora); end if;
  return old;
end $$;
revoke all on function public.horario_liberado() from public, anon, authenticated;
drop trigger if exists ocupados_liberado on public.ocupados;
create trigger ocupados_liberado after delete on public.ocupados for each row execute function public.horario_liberado();

-- Aceptar una oferta usa la reserva normal (validación, idempotencia y bloqueo del horario).
create or replace function public.aceptar_oferta_espera(p_oferta uuid, p_paciente text, p_idem text)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare o ofertas_espera; e espera_citas; c citas;
begin
  select * into o from ofertas_espera where id = p_oferta for update;
  if not found then perform hd_error('no_encontrada', 'No encontramos esa oferta.'); end if;
  select * into e from espera_citas where id = o.espera_id;
  if e.user_id is distinct from auth.uid() then perform hd_error('no_permiso', 'Esta oferta no es tuya.'); end if;
  if o.estado = 'aceptada' then
    select * into c from citas where id = o.cita_id; return jsonb_build_object('estado', 'aceptada', 'cita', to_jsonb(c));
  end if;
  if o.estado <> 'enviada' then return jsonb_build_object('estado', o.estado); end if;
  if o.vence < now() then
    update ofertas_espera set estado = 'vencida', respondida = now() where id = o.id;
    update espera_citas set estado = 'activa' where id = e.id and estado = 'ofertada';
    perform ofrecer_horario(o.doctor_id, o.fecha, o.hora);
    return jsonb_build_object('estado', 'vencida');
  end if;
  begin
    c := reservar_cita(o.doctor_id, e.servicio_id, o.fecha, o.hora, e.modalidad, p_paciente, null, false, p_idem, 'app');
  exception when others then
    update ofertas_espera set estado = 'retirada', respondida = now() where id = o.id;
    update espera_citas set estado = 'activa' where id = e.id and estado = 'ofertada';
    return jsonb_build_object('estado', 'no_disponible', 'mensaje', sqlerrm);
  end;
  update ofertas_espera set estado = 'aceptada', respondida = now(), cita_id = c.id where id = o.id;
  update espera_citas set estado = 'cumplida' where id = e.id;
  return jsonb_build_object('estado', 'aceptada', 'cita', to_jsonb(c));
end $$;
revoke all on function public.aceptar_oferta_espera(uuid, text, text) from public, anon;
grant execute on function public.aceptar_oferta_espera(uuid, text, text) to authenticated;

create or replace function public.rechazar_oferta_espera(p_oferta uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare o ofertas_espera;
begin
  select o2.* into o from ofertas_espera o2 join espera_citas e on e.id = o2.espera_id
   where o2.id = p_oferta and e.user_id = auth.uid() and o2.estado = 'enviada' for update of o2;
  if not found then return; end if;
  update ofertas_espera set estado = 'retirada', respondida = now() where id = o.id;
  update espera_citas set estado = 'activa' where id = o.espera_id and estado = 'ofertada';
  perform ofrecer_horario(o.doctor_id, o.fecha, o.hora);
end $$;
revoke all on function public.rechazar_oferta_espera(uuid) from public, anon;
grant execute on function public.rechazar_oferta_espera(uuid) to authenticated;

-- Programador: vence ofertas y pasa el horario a la siguiente persona.
create or replace function public.vencer_ofertas_espera() returns integer
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare o ofertas_espera; n int := 0;
begin
  for o in select * from ofertas_espera where estado = 'enviada' and vence < now() for update skip locked loop
    update ofertas_espera set estado = 'vencida', respondida = now() where id = o.id;
    update espera_citas set estado = case when hasta < hoy_mx() then 'vencida' else 'activa' end where id = o.espera_id and estado = 'ofertada';
    perform ofrecer_horario(o.doctor_id, o.fecha, o.hora);
    n := n + 1;
  end loop;
  update espera_citas set estado = 'vencida' where estado = 'activa' and hasta < hoy_mx();
  return n;
end $$;
revoke all on function public.vencer_ofertas_espera() from public, anon, authenticated;

-- ---------- 12. Medición del recorrido (privada, sin datos personales ni clínicos) ----------
create table if not exists public.eventos_recorrido (
  id       bigint generated always as identity primary key,
  evento   text not null check (evento in ('busqueda_con_oferta','busqueda_sin_oferta','aviso_oferta_pedido','reserva_iniciada',
                                           'alta_iniciada','espera_inscrita')),
  sesion   text not null check (sesion ~ '^[a-z0-9]{12,40}$'),   -- aleatorio por dispositivo; no identifica a la persona
  props    jsonb not null default '{}'::jsonb,
  prueba   boolean not null default false,
  creado   timestamptz not null default now()
);
alter table public.eventos_recorrido enable row level security;
revoke all on public.eventos_recorrido from anon, authenticated;

-- Solo acepta llaves de una lista cerrada (especialidad, modalidad, filtros activos): nunca texto libre ni motivos.
create or replace function public.registrar_evento(p_evento text, p_sesion text, p_props jsonb, p_prueba boolean default false)
returns void language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v jsonb := '{}'::jsonb; k text;
begin
  foreach k in array array['especialidad','modalidad','filtros','resultados'] loop
    if p_props ? k and jsonb_typeof(p_props->k) in ('string','number') and char_length(p_props->>k) <= 60 then v := v || jsonb_build_object(k, p_props->k); end if;
  end loop;
  insert into eventos_recorrido (evento, sesion, props, prueba) values (p_evento, p_sesion, v, coalesce(p_prueba, false));
exception when check_violation then null;   -- un evento mal formado no rompe la app
end $$;
grant execute on function public.registrar_evento(text, text, jsonb, boolean) to anon, authenticated;

-- Tablero para administración. Cada indicador dice su numerador y denominador. Excluye perfiles de ejemplo
-- (no existen en la base) y eventos marcados como prueba.
create or replace function public.metricas_recorrido(p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare a timestamptz := inicio_cita(p_desde, '00:00'); b timestamptz := inicio_cita(p_hasta + 1, '00:00');
begin
  if not es_admin() then perform hd_error('no_admin', 'Solo el equipo de Saly puede ver esto.'); end if;
  return jsonb_build_object(
    'busquedas_con_oferta', (select count(*) from eventos_recorrido where evento = 'busqueda_con_oferta' and not prueba and creado >= a and creado < b),
    'busquedas_sin_oferta', (select count(*) from eventos_recorrido where evento = 'busqueda_sin_oferta' and not prueba and creado >= a and creado < b),
    'avisos_oferta_pedidos', (select count(*) from avisos_oferta where creado >= a and creado < b),
    'reservas_iniciadas', (select count(*) from eventos_recorrido where evento = 'reserva_iniciada' and not prueba and creado >= a and creado < b),
    'reservas_confirmadas', (select count(*) from citas where origen <> 'consultorio' and creada >= a and creada < b),
    'citas_atendidas', (select count(*) from citas where origen <> 'consultorio' and creada >= a and creada < b and asistencia_medico = 'asistio'),
    'cancelaciones', (select count(*) from citas where cancelada_en >= a and cancelada_en < b),
    'propuestas_enviadas', (select count(*) from propuestas_cambio where creada >= a and creada < b),
    'propuestas_aceptadas', (select count(*) from propuestas_cambio where creada >= a and creada < b and estado = 'aceptada'),
    'recordatorios', jsonb_build_object(
       'programados', (select count(*) from notificaciones where tipo = 'recordatorio' and programada >= a and programada < b),
       'aceptados', (select count(*) from notificaciones where tipo = 'recordatorio' and programada >= a and programada < b and estado in ('aceptada','entregada')),
       'entregados', (select count(*) from notificaciones where tipo = 'recordatorio' and programada >= a and programada < b and estado = 'entregada'),
       'confirmaron_asistir', (select count(*) from notificaciones n join citas c on c.id = n.cita_id where n.tipo = 'recordatorio'
                                and n.programada >= a and n.programada < b and n.estado in ('aceptada','entregada') and c.confirmo_asistir > n.aceptada_en)),
    'altas_iniciadas', (select count(*) from eventos_recorrido where evento = 'alta_iniciada' and not prueba and creado >= a and creado < b),
    'perfiles_listos', (select count(*) from doctores where creado >= a and creado < b and verificado and tarjeta_cumple(tarjeta_ok) and not suspendido),
    'seguimientos_indicados', (select count(*) from seguimientos where requiere and creado >= a and creado < b),
    'seguimientos_reservados', (select count(*) from seguimientos where requiere and creado >= a and creado < b and estado = 'reservado'),
    'horarios_recuperados_espera', (select count(*) from ofertas_espera where creada >= a and creada < b and estado = 'aceptada'),
    'casos_resueltos', (select count(*) from casos_soporte where resuelto_en >= a and resuelto_en < b),
    'horas_mediana_resolucion', (select round((percentile_cont(0.5) within group (order by extract(epoch from (resuelto_en - creado)) / 3600))::numeric, 1)
                                   from casos_soporte where resuelto_en >= a and resuelto_en < b)
  );
end $$;
revoke all on function public.metricas_recorrido(date, date) from public, anon;
grant execute on function public.metricas_recorrido(date, date) to authenticated;
