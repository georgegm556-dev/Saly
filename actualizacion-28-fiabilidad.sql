-- =====================================================================================
-- Saly · Actualización 28 · Correcciones de fiabilidad (auditoría sobre 51a5cdc)
-- =====================================================================================
-- Correctiva y aditiva. No edita la 27: redefine funciones con la misma firma, añade columnas
-- opcionales y tablas privadas. Se puede aplicar más de una vez (idempotente).
--
--  H1  Reintentos con contenido estable (token determinista + solicitud guardada + eventos del proveedor).
--  H2  Simulación separada del envío real (nunca consume avisos reales; métricas la excluyen).
--  H3  Preferencia de recordatorios revisada al enviar; apagar/encender actúa sobre la cola.
--  H4  Incorporación idempotente de citas futuras existentes.
--  H5  Revalidación justo antes de enviar; avisos que caducan en lugar de enviarse tarde.
--  H6  Seguimiento ligado explícitamente a su reserva (reservar_seguimiento); sin asociación por médico.
--  H7  Indicaciones y seguimiento: recepción prepara borradores; publica solo el profesional.
--  H8  Un cambio de fecha, hora o modalidad pide de nuevo «confirmo que iré» (todas las rutas).
--  H9  Cobertura: saldo 0 si la consulta está cubierta; aceptar propuesta revalida la cobertura.
--  H10 Avisos de transferencias al profesional (uno por cambio de estado).
--  H11 Comprobantes privados con acceso restringido y verificación de que el archivo existe.
--  H12 Métricas sin simulaciones ni cuentas de prueba.
--  H13 (nuevo) La 27 usaba digest()/gen_random_bytes() de pgcrypto con search_path = public;
--      en Supabase pgcrypto vive en el esquema «extensions» y esas llamadas fallarían.
--      Aquí se usa sha256() y gen_random_uuid(), nativos de Postgres.
--  H16 (nuevo) Política de fotos de la 26 que leía una columna sin permiso; rompía subidas con sesión.
--  H14 (nuevo) La validación del enlace de video de la 27 usaba la repetición {4,290}; Postgres solo
--      admite hasta 255 y la función fallaba con cualquier enlace. Corregida en guardar_indicaciones_cita.
--
-- Banderas nuevas (config_plataforma):
--   notificaciones_piloto        null   → envío real a todos; un arreglo de user_id limita el envío a esas cuentas.
--   cuentas_prueba               []     → user_id de cuentas de prueba (excluidas de métricas e incorporación).
--   recordatorio_tolerancia_min  120    → un recordatorio que no salió a tiempo caduca tras estos minutos.
-- =====================================================================================

insert into public.config_plataforma (clave, valor) values
  ('notificaciones_piloto', 'null'::jsonb),
  ('cuentas_prueba', '[]'::jsonb),
  ('recordatorio_tolerancia_min', '120'::jsonb)
on conflict (clave) do nothing;

-- ---------- 0. Llave privada y huellas (sin extensiones) ----------
create schema if not exists privado;
revoke all on schema privado from public;
create table if not exists privado.llaves (nombre text primary key, valor bytea not null, creada timestamptz not null default now());
revoke all on privado.llaves from public;
insert into privado.llaves (nombre, valor)
values ('enlaces', decode(replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''), 'hex'))
on conflict (nombre) do nothing;

create or replace function public.huella_sha256(p_texto text) returns text
language sql immutable set search_path = pg_catalog as $$
  select encode(sha256(convert_to(coalesce(p_texto, ''), 'UTF8')), 'hex')
$$;
revoke all on function public.huella_sha256(text) from public, anon, authenticated;

-- Token de un aviso: siempre el mismo para el mismo aviso (los reintentos llevan el mismo enlace) e imposible
-- de adivinar sin la llave privada. En enlaces_accion solo se guarda su huella; la solicitud guardada (solo
-- legible con la llave de servicio) lo contiene mientras puede reintentarse y se redacta al cerrarse el envío.
create or replace function public.token_aviso(p_id bigint, p_clave text) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select left(encode(sha256((select valor from privado.llaves where nombre = 'enlaces')
                            || convert_to(':' || p_id::text || ':' || p_clave, 'UTF8')), 'hex'), 48)
$$;
revoke all on function public.token_aviso(bigint, text) from public, anon, authenticated;

create or replace function public.es_profesional(p_doctor text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from medicos m where m.user_id = auth.uid() and m.doctor_id = p_doctor)
$$;
revoke all on function public.es_profesional(text) from public, anon, authenticated;

create or replace function public.es_cuenta_prueba(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select valor ? p_user::text from config_plataforma where clave = 'cuentas_prueba' and jsonb_typeof(valor) = 'array'), false)
$$;
revoke all on function public.es_cuenta_prueba(uuid) from public, anon, authenticated;

-- ---------- 1. Cola: columnas, tipos y tablas privadas ----------
alter table public.enlaces_accion add column if not exists notificacion_id bigint;
alter table public.enlaces_accion add column if not exists version integer;
alter table public.notificaciones add column if not exists caduca timestamptz;
alter table public.notificaciones add column if not exists conciliar boolean not null default false;
alter table public.notificaciones add column if not exists queja boolean not null default false;
alter table public.notificaciones drop constraint if exists notificaciones_tipo_check;
alter table public.notificaciones add constraint notificaciones_tipo_check check (tipo in
  ('reserva_confirmada','recordatorio','propuesta_cambio','cambio_aceptado','cancelacion','accion_requerida',
   'nueva_oferta','oferta_espera','transferencia'));

-- Solicitud exacta del primer intento (destinatario, remitente, asunto, cuerpo, clave). Los reintentos la reutilizan.
-- Contiene el correo y el enlace: solo la llave de servicio la lee.
create table if not exists public.notif_solicitudes (
  notificacion_id bigint primary key references public.notificaciones(id) on delete cascade,
  solicitud       jsonb not null,
  huella          text not null,
  creada          timestamptz not null default now()
);
alter table public.notif_solicitudes enable row level security;
revoke all on public.notif_solicitudes from anon, authenticated;

-- Eventos del proveedor (webhook). Se guardan aunque lleguen antes que el resultado del envío,
-- se deduplican por su identificador y se aplican sin importar el orden.
create table if not exists public.notif_eventos (
  evento_id    text primary key,
  proveedor_id text not null,
  evento       text not null check (evento in ('entregado','rebotado','rechazado','fallido','retrasado')),
  ocurrido     timestamptz,
  recibido     timestamptz not null default now()
);
create index if not exists notif_eventos_prov on public.notif_eventos(proveedor_id);
alter table public.notif_eventos enable row level security;
revoke all on public.notif_eventos from anon, authenticated;

-- Simulaciones: registro aparte. Una simulación nunca cambia el estado de un aviso real.
create table if not exists public.notif_simulaciones (
  id              bigint generated always as identity primary key,
  notificacion_id bigint references public.notificaciones(id) on delete cascade,
  tipo            text not null,
  vigente         boolean not null,
  motivo          text,
  creada          timestamptz not null default now()
);
create index if not exists notif_simulaciones_idx on public.notif_simulaciones(notificacion_id, creada);
alter table public.notif_simulaciones enable row level security;
revoke all on public.notif_simulaciones from anon, authenticated;

-- ---------- 2. Caducidad de cada aviso ----------
create or replace function public.caduca_aviso(p_tipo text, p_cita uuid, p_programada timestamptz, p_datos jsonb)
returns timestamptz language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_ini timestamptz;
begin
  if p_cita is not null then select inicio into v_ini from citas where id = p_cita; end if;
  return case p_tipo
    when 'recordatorio' then least(p_programada + make_interval(mins => config_num('recordatorio_tolerancia_min', 120)::int), coalesce(v_ini, 'infinity'))
    when 'reserva_confirmada' then least(p_programada + interval '24 hours', coalesce(v_ini, 'infinity'))
    when 'cambio_aceptado' then least(p_programada + interval '24 hours', coalesce(v_ini, 'infinity'))
    when 'propuesta_cambio' then coalesce((p_datos->>'vence')::timestamptz, p_programada + interval '48 hours')
    when 'oferta_espera' then coalesce((select vence from ofertas_espera where id = (p_datos->>'oferta')::uuid), p_programada + interval '2 hours')
    else p_programada + interval '7 days' end;
end $$;
revoke all on function public.caduca_aviso(text, uuid, timestamptz, jsonb) from public, anon, authenticated;

update public.notificaciones set caduca = caduca_aviso(tipo, cita_id, programada, datos) where caduca is null;

-- Encolar (misma firma). Si el paciente vuelve a activar los recordatorios, el omitido por preferencia
-- se reactiva solo si todavía es futuro; nunca se crea uno retroactivo.
create or replace function public.encolar_aviso(p_user uuid, p_cita uuid, p_tipo text, p_version int,
                                                p_programada timestamptz, p_extra text default '', p_datos jsonb default '{}'::jsonb)
returns void language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_pref boolean; v_estado text := 'en_cola'; v_motivo text;
begin
  if p_user is null then return; end if;
  if p_tipo = 'recordatorio' and p_programada <= now() then return; end if;
  select coalesce((notif->>'recordatorios')::boolean, true) into v_pref from perfiles where id = p_user;
  if p_tipo = 'recordatorio' and v_pref is false then v_estado := 'omitida'; v_motivo := 'preferencia_paciente'; end if;
  insert into notificaciones (clave, user_id, cita_id, tipo, version, programada, estado, motivo, datos, caduca)
  values (coalesce(p_cita::text, 'sin-cita') || ':' || p_tipo || ':' || p_version || ':correo' || coalesce(nullif(p_extra, ''), ''),
          p_user, p_cita, p_tipo, p_version, p_programada, v_estado, v_motivo, coalesce(p_datos, '{}'::jsonb),
          caduca_aviso(p_tipo, p_cita, p_programada, p_datos))
  on conflict (clave) do update set estado = 'en_cola', motivo = null, actualizada = now()
   where notificaciones.estado = 'omitida' and notificaciones.motivo = 'preferencia_paciente'
     and excluded.estado = 'en_cola' and notificaciones.programada > now();
end $$;
revoke all on function public.encolar_aviso(uuid, uuid, text, int, timestamptz, text, jsonb) from public, anon, authenticated;

-- ---------- 3. ¿Sigue vigente este aviso? (una sola regla para tomar, revalidar y simular) ----------
create or replace function public.aviso_vigente(n public.notificaciones) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c citas; v_pref boolean;
begin
  if n.caduca is not null and n.caduca < now() then return 'caducada'; end if;
  if n.cita_id is not null then
    select * into c from citas where id = n.cita_id;
    if not found then return 'cita_inexistente'; end if;
    if n.tipo in ('recordatorio','reserva_confirmada','cambio_aceptado','propuesta_cambio')
       and (c.estado <> 'confirmada' or c.version <> n.version) then return 'cita_cambiada'; end if;
    if n.tipo = 'recordatorio' and c.inicio <= now() then return 'cita_iniciada'; end if;
  end if;
  if n.tipo = 'recordatorio' then
    select coalesce((notif->>'recordatorios')::boolean, true) into v_pref from perfiles where id = n.user_id;
    if v_pref is false then return 'preferencia_paciente'; end if;
  end if;
  if n.tipo = 'propuesta_cambio' and not exists (select 1 from propuestas_cambio p where p.cita_id = n.cita_id and p.estado = 'pendiente'
        and p.vence > now() and (n.datos->>'propuesta' is null or p.id = (n.datos->>'propuesta')::uuid)) then return 'propuesta_cerrada'; end if;
  if n.tipo = 'oferta_espera' and not exists (select 1 from ofertas_espera o where o.id = (n.datos->>'oferta')::uuid
        and o.estado = 'enviada' and o.vence > now()) then return 'oferta_cerrada'; end if;
  if n.tipo = 'transferencia' and not exists (select 1 from cobros_medicos k where k.id = (n.datos->>'cobro')::uuid
        and coalesce(k.transferencia_version, 0) = coalesce((n.datos->>'version')::int, 0)) then return 'estado_superado'; end if;
  return null;
end $$;
revoke all on function public.aviso_vigente(public.notificaciones) from public, anon, authenticated;

-- ---------- 4. Trabajador ----------
-- Modos: «apagado», «simulacion» (bandera notificaciones_prueba: compone sin enviar y sin tocar la cola)
-- y «real» (bandera notificaciones_envio). La de envío manda sobre la de prueba.
create or replace function public.notif_tomar(p_limite int default 25)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare n notificaciones; c citas; v_token text; out jsonb := '[]'::jsonb; v_modo text; v_mot text; v_sol jsonb;
        v_piloto jsonb; v_para text; v_vence timestamptz;
begin
  v_modo := case when bandera('notificaciones_envio') then 'real' when bandera('notificaciones_prueba') then 'simulacion' else null end;
  if v_modo is null then return jsonb_build_object('modo', 'apagado', 'avisos', '[]'::jsonb); end if;

  if v_modo = 'simulacion' then
    -- Lee sin bloquear ni cambiar estados. Cada aviso se simula como máximo una vez al día.
    for n in select * from notificaciones x
              where x.estado = 'en_cola' and x.programada <= now()
                and not exists (select 1 from notif_simulaciones s where s.notificacion_id = x.id and s.creada > now() - interval '1 day')
              order by x.programada limit greatest(1, least(p_limite, 100)) loop
      v_mot := aviso_vigente(n);
      insert into notif_simulaciones (notificacion_id, tipo, vigente, motivo) values (n.id, n.tipo, v_mot is null, v_mot);
      if v_mot is null then
        select * into c from citas where id = n.cita_id;
        out := out || jsonb_build_object('id', n.id, 'clave', n.clave, 'tipo', n.tipo, 'token', 'simulacion',
          'fecha', c.fecha, 'hora', c.hora, 'zona', coalesce(c.zona_horaria, 'America/Mexico_City'), 'modalidad', c.modalidad, 'datos', n.datos);
      end if;
    end loop;
    return jsonb_build_object('modo', v_modo, 'avisos', out);
  end if;

  -- Real. Recupera «enviando» atascados (el siguiente intento reutiliza la misma solicitud y clave).
  update notificaciones set estado = case when intentos >= max_intentos then 'fallida' else 'en_cola' end,
         conciliar = (intentos >= max_intentos) or conciliar,
         ultimo_error = case when intentos >= max_intentos then 'sin respuesta del trabajador tras agotar intentos' else ultimo_error end,
         actualizada = now()
   where estado = 'enviando' and actualizada < now() - interval '10 minutes';
  update notificaciones set estado = 'omitida', motivo = 'caducada', actualizada = now()
   where estado = 'en_cola' and caduca is not null and caduca < now();
  select valor into v_piloto from config_plataforma where clave = 'notificaciones_piloto';

  for n in select * from notificaciones x
            where x.estado = 'en_cola' and x.programada <= now() and coalesce(x.siguiente_intento, now()) <= now()
              and (v_piloto is null or jsonb_typeof(v_piloto) <> 'array' or v_piloto ? x.user_id::text)
            order by x.programada limit greatest(1, least(p_limite, 100)) for update skip locked loop
    v_mot := aviso_vigente(n);
    if v_mot is not null then
      update notificaciones set estado = case when v_mot = 'caducada' then 'omitida' else 'invalidada' end,
             motivo = v_mot, actualizada = now() where id = n.id;
      continue;
    end if;
    v_sol := (select solicitud from notif_solicitudes where notificacion_id = n.id);
    select * into c from citas where id = n.cita_id;      -- sin cita: queda vacío
    v_token := null;
    if n.cita_id is not null then
      v_token := token_aviso(n.id, n.clave);
      v_vence := case when n.tipo = 'recordatorio' then c.inicio else least(now() + interval '7 days', c.fin + interval '1 day') end;
      insert into enlaces_accion (huella, cita_id, user_id, accion, vence, notificacion_id, version)
      values (huella_sha256(v_token), n.cita_id, n.user_id, case when n.tipo = 'recordatorio' then 'confirmar_asistir' else 'ver' end, v_vence, n.id, n.version)
      on conflict (huella) do nothing;      -- mismo aviso → mismo enlace y misma vigencia
    end if;
    select email into v_para from auth.users where id = n.user_id;
    update notificaciones set estado = 'enviando', intentos = intentos + 1, actualizada = now() where id = n.id;
    out := out || jsonb_build_object('id', n.id, 'clave', n.clave, 'tipo', n.tipo, 'user_id', n.user_id, 'para', v_para,
      'token', v_token, 'fecha', c.fecha, 'hora', c.hora, 'zona', coalesce(c.zona_horaria, 'America/Mexico_City'),
      'modalidad', c.modalidad, 'datos', n.datos, 'solicitud', v_sol);
  end loop;
  return jsonb_build_object('modo', v_modo, 'avisos', out);
end $$;
revoke all on function public.notif_tomar(int) from public, anon, authenticated;

-- Guarda la solicitud del primer intento. Si ya existía (otro intento llegó antes), devuelve la guardada.
create or replace function public.notif_guardar_solicitud(p_id bigint, p_solicitud jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v jsonb;
begin
  insert into notif_solicitudes (notificacion_id, solicitud, huella)
  values (p_id, p_solicitud, huella_sha256(p_solicitud::text))
  on conflict (notificacion_id) do nothing;
  select solicitud into v from notif_solicitudes where notificacion_id = p_id;
  return v;
end $$;
revoke all on function public.notif_guardar_solicitud(bigint, jsonb) from public, anon, authenticated;

-- Al cerrarse un envío ya no hace falta el cuerpo con el enlace: queda solo lo necesario para conciliar.
create or replace function public.notif_redactar(p_id bigint) returns void
language sql volatile security definer set search_path = public, pg_temp as $$
  update notif_solicitudes set solicitud = (solicitud - 'html' - 'texto' - 'para') || jsonb_build_object('redactada', now())
   where notificacion_id = p_id and not solicitud ? 'redactada'
$$;
revoke all on function public.notif_redactar(bigint) from public, anon, authenticated;

-- Última revisión justo antes de llamar al proveedor.
create or replace function public.notif_antes_de_enviar(p_id bigint) returns text
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare n notificaciones; v_mot text;
begin
  select * into n from notificaciones where id = p_id for update;
  if not found then return 'no_existe'; end if;
  if n.estado <> 'enviando' then return n.estado; end if;
  v_mot := aviso_vigente(n);
  if v_mot is not null then
    update notificaciones set estado = case when v_mot = 'caducada' then 'omitida' else 'invalidada' end, motivo = v_mot, actualizada = now() where id = p_id;
    return v_mot;
  end if;
  return 'ok';
end $$;
revoke all on function public.notif_antes_de_enviar(bigint) from public, anon, authenticated;

-- Aplica los eventos guardados de un envío. El resultado no depende del orden de llegada:
-- rebote/fallo > entregado > aceptado. Una queja no deshace la entrega; queda anotada.
create or replace function public.notif_aplicar_eventos(p_proveedor_id text) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_fallo text; v_entregado timestamptz; v_queja boolean;
begin
  if p_proveedor_id is null then return; end if;
  select max(evento) filter (where evento in ('rebotado','fallido')),
         min(coalesce(ocurrido, recibido)) filter (where evento = 'entregado'),
         bool_or(evento = 'rechazado')
    into v_fallo, v_entregado, v_queja
    from notif_eventos where proveedor_id = p_proveedor_id;
  if v_fallo is not null then
    update notificaciones set estado = 'fallida', ultimo_error = v_fallo, actualizada = now()
     where proveedor_id = p_proveedor_id and estado in ('aceptada','entregada');
  elsif v_entregado is not null then
    update notificaciones set estado = 'entregada', entregada_en = v_entregado, actualizada = now()
     where proveedor_id = p_proveedor_id and estado = 'aceptada';
  end if;
  if coalesce(v_queja, false) then
    update notificaciones set queja = true, actualizada = now() where proveedor_id = p_proveedor_id and not queja;
  end if;
end $$;
revoke all on function public.notif_aplicar_eventos(text) from public, anon, authenticated;

-- Resultado del envío (misma firma). «aceptada» = el proveedor la recibió; la entrega la confirma el webhook.
-- Si el proveedor aceptó un aviso que mientras tanto se invalidó o se recuperó de «enviando», se registra la
-- verdad: salió (aceptada) y queda marcado para conciliar; el aviso del cambio posterior informa al paciente.
create or replace function public.notif_resultado(p_id bigint, p_ok boolean, p_proveedor text, p_proveedor_id text,
                                                  p_error text default null, p_reintentable boolean default true)
returns text language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare n notificaciones;
begin
  select * into n from notificaciones where id = p_id for update;
  if not found then return 'no_existe'; end if;
  if p_ok then
    if n.estado in ('aceptada','entregada') then return n.estado; end if;       -- reintento ya conciliado
    update notificaciones set estado = 'aceptada', proveedor = p_proveedor, proveedor_id = p_proveedor_id,
           aceptada_en = coalesce(aceptada_en, now()), ultimo_error = null,
           conciliar = (n.estado <> 'enviando'),
           motivo = case when n.estado = 'invalidada' then 'aceptada_tras_cambio' else motivo end,
           actualizada = now() where id = p_id;
    perform notif_aplicar_eventos(p_proveedor_id);
    perform notif_redactar(p_id);
    return 'aceptada';
  end if;
  if n.estado <> 'enviando' then return n.estado; end if;
  if p_reintentable and n.intentos < n.max_intentos then
    update notificaciones set estado = 'en_cola', ultimo_error = left(p_error, 300),
           siguiente_intento = now() + make_interval(mins => (5 * power(2, n.intentos - 1))::int), actualizada = now() where id = p_id;
    return 'reintento';
  end if;
  update notificaciones set estado = 'fallida', ultimo_error = left(p_error, 300),
         conciliar = coalesce(p_error, '') ilike '%idempot%', actualizada = now() where id = p_id;
  perform notif_redactar(p_id);
  return 'fallida';
end $$;
revoke all on function public.notif_resultado(bigint, boolean, text, text, text, boolean) from public, anon, authenticated;

-- Webhook: guarda el evento (deduplicado por su id) y lo aplica.
create or replace function public.notif_evento(p_evento_id text, p_proveedor_id text, p_evento text, p_ocurrido timestamptz default null)
returns text language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if p_evento not in ('entregado','rebotado','rechazado','fallido','retrasado') then return 'ignorado'; end if;
  insert into notif_eventos (evento_id, proveedor_id, evento, ocurrido) values (p_evento_id, p_proveedor_id, p_evento, p_ocurrido)
  on conflict (evento_id) do nothing;
  if not found then return 'duplicado'; end if;
  perform notif_aplicar_eventos(p_proveedor_id);
  return case when exists (select 1 from notificaciones where proveedor_id = p_proveedor_id) then 'aplicado' else 'guardado' end;
end $$;
revoke all on function public.notif_evento(text, text, text, timestamptz) from public, anon, authenticated;

-- Compatibilidad con la 27 (misma firma): pasa por el registro de eventos.
create or replace function public.notif_entrega(p_proveedor_id text, p_evento text)
returns text language sql volatile security definer set search_path = public, pg_temp as $$
  select notif_evento('compat:' || p_proveedor_id || ':' || p_evento, p_proveedor_id, p_evento, now())
$$;
revoke all on function public.notif_entrega(text, text) from public, anon, authenticated;

-- ---------- 5. Enlaces con huella nativa (H13) ----------
create or replace function public.enlace_ver(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare e enlaces_accion; c citas;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{48}$' then return jsonb_build_object('estado', 'invalido'); end if;
  select * into e from enlaces_accion where huella = huella_sha256(p_token);
  if not found then return jsonb_build_object('estado', 'invalido'); end if;
  if e.vence < now() then return jsonb_build_object('estado', 'vencido'); end if;
  select * into c from citas where id = e.cita_id;
  return jsonb_build_object('estado', case when e.usado_en is not null then 'usado' else 'vigente' end, 'accion', e.accion,
    'cita', case when c.id is null then null else jsonb_build_object('id', c.id, 'fecha', c.fecha, 'hora', c.hora,
      'estado', c.estado, 'modalidad', c.modalidad, 'confirmo_asistir', c.confirmo_asistir is not null) end);
end $$;
grant execute on function public.enlace_ver(text) to anon, authenticated;

create or replace function public.enlace_usar(p_token text, p_accion text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare e enlaces_accion; c citas;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{48}$' then perform hd_error('enlace_invalido', 'Este enlace no es válido.'); end if;
  select * into e from enlaces_accion where huella = huella_sha256(p_token) for update;
  if not found then perform hd_error('enlace_invalido', 'Este enlace no es válido.'); end if;
  if e.vence < now() then perform hd_error('enlace_vencido', 'Este enlace ya venció. Entra a Saly para ver tu cita.'); end if;
  if p_accion <> e.accion or e.accion <> 'confirmar_asistir' then perform hd_error('accion_no_permitida', 'Este enlace no permite esa acción.'); end if;
  if e.usado_en is not null then return jsonb_build_object('estado', 'ya_confirmada'); end if;
  select * into c from citas where id = e.cita_id for update;
  if c.estado <> 'confirmada' or c.inicio <= now() then perform hd_error('cita_cerrada', 'Esta cita ya no admite confirmación.'); end if;
  -- El enlace es de una versión concreta: si la cita cambió, hay que confirmar el nuevo horario desde la app.
  if (e.version is not null and e.version <> c.version)
     -- Enlaces de la 27 (sin versión): no valen si la cita cambió de horario después de crearlos.
     or (e.version is null and exists (select 1 from historial_cita h where h.cita_id = c.id and h.evento = 'horario_cambiado' and h.creado > e.creado)) then
    perform hd_error('cita_cambiada', 'Tu cita cambió de horario. Confirma el nuevo horario desde Saly.');
  end if;
  update citas set confirmo_asistir = coalesce(confirmo_asistir, now()) where id = c.id;
  update enlaces_accion set usado_en = now() where huella = e.huella;
  insert into historial_cita (cita_id, evento, detalle, actor, rol) values (c.id, 'confirmo_asistir', '{"via":"enlace"}'::jsonb, null, 'paciente');
  return jsonb_build_object('estado', 'confirmada');
end $$;
grant execute on function public.enlace_usar(text, text) to anon, authenticated;

-- ---------- 6. Preferencias: apagar detiene; encender programa solo lo futuro ----------
create or replace function public.preferencia_recordatorios() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare a boolean := coalesce((old.notif->>'recordatorios')::boolean, true);
        b boolean := coalesce((new.notif->>'recordatorios')::boolean, true); c citas;
begin
  if a = b then return new; end if;
  if not b then
    update notificaciones set estado = 'omitida', motivo = 'preferencia_paciente', actualizada = now()
     where user_id = new.id and tipo = 'recordatorio' and estado = 'en_cola';
  else
    for c in select * from citas where user_id = new.id and estado = 'confirmada' and inicio > now() and origen <> 'consultorio' loop
      perform encolar_recordatorios(c);
    end loop;
  end if;
  return new;
end $$;
revoke all on function public.preferencia_recordatorios() from public, anon, authenticated;
drop trigger if exists perfiles_recordatorios on public.perfiles;
create trigger perfiles_recordatorios after update of notif on public.perfiles
  for each row execute function public.preferencia_recordatorios();

-- ---------- 7. Incorporar citas futuras existentes (idempotente; solo recordatorios) ----------
-- Por defecto solo cuenta (p_aplicar = false). No crea confirmaciones retroactivas ni recordatorios pasados.
create or replace function public.incorporar_citas_futuras(p_aplicar boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare c citas; v_cand int := 0; v_prueba int := 0; v_antes int; v_despues int;
begin
  if auth.uid() is not null and not es_admin() then perform hd_error('no_admin', 'Solo el equipo de Saly puede hacer esto.'); end if;
  select count(*) into v_antes from notificaciones where tipo = 'recordatorio';
  for c in select * from citas where estado = 'confirmada' and inicio > now() and origen <> 'consultorio' and user_id is not null loop
    if es_cuenta_prueba(c.user_id) then v_prueba := v_prueba + 1; continue; end if;
    v_cand := v_cand + 1;
    if p_aplicar then perform encolar_recordatorios(c); end if;
  end loop;
  select count(*) into v_despues from notificaciones where tipo = 'recordatorio';
  return jsonb_build_object('aplicado', p_aplicar, 'citas_candidatas', v_cand, 'excluidas_cuentas_prueba', v_prueba,
                            'recordatorios_nuevos', v_despues - v_antes);
end $$;
revoke all on function public.incorporar_citas_futuras(boolean) from public, anon;
grant execute on function public.incorporar_citas_futuras(boolean) to authenticated;

-- ---------- 8. Conciliación de avisos «aceptados» por el modo prueba de la 27 ----------
-- Solo informa por defecto. Con p_aplicar = true: los que siguen teniendo sentido vuelven a la cola;
-- los que ya no, quedan omitidos. Nunca reenvía en bloque lo caducado.
create or replace function public.conciliar_avisos_prueba(p_aplicar boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare n notificaciones; v_mot text; v_rec int := 0; v_omit int := 0;
begin
  if auth.uid() is not null and not es_admin() then perform hd_error('no_admin', 'Solo el equipo de Saly puede hacer esto.'); end if;
  for n in select * from notificaciones where proveedor = 'prueba' and estado in ('aceptada','entregada') for update loop
    v_mot := aviso_vigente(n);
    if v_mot is null then
      v_rec := v_rec + 1;
      if p_aplicar then update notificaciones set estado = 'en_cola', proveedor = null, proveedor_id = null, aceptada_en = null,
                               intentos = 0, siguiente_intento = null, motivo = 'reencolada_tras_simulacion', actualizada = now() where id = n.id; end if;
    else
      v_omit := v_omit + 1;
      if p_aplicar then update notificaciones set estado = 'omitida', motivo = 'simulacion_antigua', actualizada = now() where id = n.id; end if;
    end if;
  end loop;
  return jsonb_build_object('aplicado', p_aplicar, 'vuelven_a_cola', v_rec, 'quedan_omitidos', v_omit);
end $$;
revoke all on function public.conciliar_avisos_prueba(boolean) from public, anon;
grant execute on function public.conciliar_avisos_prueba(boolean) to authenticated;

-- ---------- 9. Versión y confirmación de asistencia (todas las rutas) ----------
-- Un cambio efectivo de fecha, hora o modalidad sube la versión y pide confirmar de nuevo.
-- Un cambio administrativo (sin cambio de horario ni modalidad) conserva la confirmación.
create or replace function public.citas_version() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.inicio is distinct from old.inicio or new.modalidad is distinct from old.modalidad or new.estado is distinct from old.estado then
    new.version := old.version + 1;
  end if;
  if new.inicio is distinct from old.inicio or new.modalidad is distinct from old.modalidad then
    new.confirmo_asistir := null;
  end if;
  return new;
end $$;

-- El aviso de cambio también se dispara si solo cambia la modalidad.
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
  if (new.inicio is distinct from old.inicio or new.modalidad is distinct from old.modalidad) and new.estado = 'confirmada' then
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
  if new.estado = 'cancelada' and old.estado <> 'cancelada' then
    insert into historial_cita (cita_id, evento, detalle, actor, rol)
    values (new.id, 'cancelada', jsonb_build_object('por', new.cancelada_por, 'anticipo', new.anticipo_estado), auth.uid(), v_rol);
    update notificaciones set estado = 'invalidada', motivo = 'cita_cancelada', actualizada = now()
     where cita_id = new.id and estado = 'en_cola';
    if new.origen <> 'consultorio' then
      perform encolar_aviso(new.user_id, new.id, 'cancelacion', new.version, now());
    end if;
  end if;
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

-- La propuesta guarda su id y vencimiento en el aviso (para revalidarlo al enviar).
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
  perform encolar_aviso(c.user_id, c.id, 'propuesta_cambio', c.version, now(), ':' || p.id::text,
                        jsonb_build_object('propuesta', p.id, 'vence', v_vence));
  return to_jsonb(p);
end $$;
revoke all on function public.proponer_cambio(uuid, jsonb, text) from public, anon;
grant execute on function public.proponer_cambio(uuid, jsonb, text) to authenticated;

-- ---------- 10. Aceptar propuesta con las mismas reglas de cobertura que reprogramar_cita ----------
create or replace function public.responder_propuesta(p_propuesta uuid, p_decision text, p_opcion int, p_idem text)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare p propuestas_cambio; c citas; d doctores; o jsonb; v jsonb; i timestamptz; f timestamptz; k text; libres jsonb := '[]'::jsonb; x jsonb;
begin
  if p_decision is null or p_decision not in ('aceptar','rechazar') then perform hd_error('decision_invalida', 'Respuesta no válida.'); end if;
  if auth.uid() is null then perform hd_error('sin_sesion', 'Inicia sesión.'); end if;
  perform pg_advisory_xact_lock(hashtextextended('titular:' || auth.uid()::text, 0));   -- igual que reprogramar_cita
  select * into p from propuestas_cambio where id = p_propuesta for update;
  if not found then perform hd_error('no_encontrada', 'No encontramos esa propuesta.'); end if;
  select * into c from citas where id = p.cita_id for update;
  if c.user_id is distinct from auth.uid() then perform hd_error('no_permiso', 'Esta propuesta no es tuya.'); end if;
  if p.estado = 'aceptada' and p.respuesta_idem = p_idem then return jsonb_build_object('estado', 'aceptada', 'cita', to_jsonb(c)); end if;
  -- Si la cita cambió de horario después de la propuesta, la propuesta ya no aplica.
  if p.estado = 'pendiente' and exists (select 1 from historial_cita h where h.cita_id = c.id and h.evento = 'horario_cambiado' and h.creado > p.creada) then
    update propuestas_cambio set estado = 'retirada', respondida_en = now() where id = p.id;
    return jsonb_build_object('estado', 'retirada');
  end if;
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
  if c.estado <> 'confirmada' or c.inicio <= now() or c.liquidada then perform hd_error('cita_cerrada', 'Esta cita ya no se puede cambiar.'); end if;
  o := p.opciones -> p_opcion;
  d := doctor_reservable(c.doctor_id);
  perform set_config('saly.ventana', '120', true);
  select a.serv, a.inicio, a.fin into v, i, f from validar_agenda(d, c.servicio_id, (o->>'fecha')::date, o->>'hora', coalesce(o->>'modalidad', c.modalidad)) a;
  perform set_config('saly.ventana', '', true);
  -- Misma regla que reprogramar_cita: una consulta cubierta no se convierte en silencio en consulta de pago.
  if c.cubierta and not cobertura_disponible(c.user_id, v, i, c.id) then
    return jsonb_build_object('estado', 'sin_cobertura',
      'mensaje', 'Ese horario queda fuera de lo que cubre tu membresía. Tu cita sigue igual; puedes elegir otro horario o hablar con tu profesional.');
  end if;
  k := d.id || '_' || (o->>'fecha') || '_' || replace(o->>'hora', ':', '');
  begin
    delete from ocupados where id = c.slot;
    insert into ocupados (id, doctor_id, fecha, hora, modalidad, tipo, user_id, inicio, fin, cita_id)
    values (k, d.id, (o->>'fecha')::date, o->>'hora', coalesce(o->>'modalidad', c.modalidad), 'cita', c.user_id, i, f, c.id);
  exception when unique_violation or exclusion_violation then
    for x in select * from jsonb_array_elements(p.opciones) loop
      if not exists (select 1 from ocupados y where y.doctor_id = d.id and y.fecha = (x->>'fecha')::date and y.hora = x->>'hora') then
        libres := libres || x;
      end if;
    end loop;
    return jsonb_build_object('estado', 'ocupado', 'libres', libres);
  end;
  update citas set fecha = (o->>'fecha')::date, hora = o->>'hora', modalidad = coalesce(o->>'modalidad', c.modalidad),
         inicio = i, fin = f, slot = k where id = c.id returning * into c;
  update propuestas_cambio set estado = 'aceptada', elegida = o, respondida_en = now(), respuesta_idem = p_idem where id = p.id;
  insert into historial_cita (cita_id, evento, detalle, actor, rol) values (c.id, 'propuesta_aceptada', jsonb_build_object('propuesta', p.id, 'opcion', o), auth.uid(), 'paciente');
  perform anotar_agenda(c.doctor_id, 'el paciente aceptó el cambio de', c.paciente);
  return jsonb_build_object('estado', 'aceptada', 'cita', to_jsonb(c));
end $$;
revoke all on function public.responder_propuesta(uuid, text, int, text) from public, anon;
grant execute on function public.responder_propuesta(uuid, text, int, text) to authenticated;

-- ---------- 11. Indicaciones: recepción prepara, el profesional publica (H7) ----------
alter table public.indicaciones_servicio add column if not exists borrador_preparacion text check (borrador_preparacion is null or char_length(borrador_preparacion) <= 800);
alter table public.indicaciones_servicio add column if not exists borrador_documentos text check (borrador_documentos is null or char_length(borrador_documentos) <= 400);
alter table public.indicaciones_servicio add column if not exists borrador_por text;
alter table public.indicaciones_servicio add column if not exists borrador_en timestamptz;
alter table public.indicaciones_servicio add column if not exists publicada boolean not null default true;
alter table public.indicaciones_cita alter column texto drop not null;
alter table public.indicaciones_cita add column if not exists borrador_texto text check (borrador_texto is null or char_length(borrador_texto) between 3 and 800);
alter table public.indicaciones_cita add column if not exists borrador_por text;
alter table public.indicaciones_cita add column if not exists borrador_en timestamptz;

create or replace function public.guardar_indicaciones_servicio(p_doctor text, p_servicio text, p_preparacion text, p_documentos text)
returns void language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_prof boolean := es_profesional(p_doctor);
begin
  if not v_prof and not puede_agenda(p_doctor, 'agenda') then perform hd_error('no_permiso', 'No tienes permiso.'); end if;
  if not exists (select 1 from doctores d, jsonb_array_elements(d.servicios) s where d.id = p_doctor and s->>'id' = p_servicio) then
    perform hd_error('servicio_invalido', 'Ese servicio no existe.');
  end if;
  if not v_prof then
    -- Recepción: queda como borrador, invisible para pacientes, hasta que el profesional lo publique.
    insert into indicaciones_servicio (doctor_id, servicio_id, actualizado_por, publicada, borrador_preparacion, borrador_documentos, borrador_por, borrador_en)
    values (p_doctor, p_servicio, quien_agenda(p_doctor), false, nullif(btrim(p_preparacion), ''), nullif(btrim(p_documentos), ''), quien_agenda(p_doctor), now())
    on conflict (doctor_id, servicio_id) do update set borrador_preparacion = excluded.borrador_preparacion,
       borrador_documentos = excluded.borrador_documentos, borrador_por = excluded.borrador_por, borrador_en = now();
    return;
  end if;
  if nullif(btrim(p_preparacion), '') is null and nullif(btrim(p_documentos), '') is null then
    delete from indicaciones_servicio where doctor_id = p_doctor and servicio_id = p_servicio; return;
  end if;
  insert into indicaciones_servicio (doctor_id, servicio_id, preparacion, documentos, actualizado_por, publicada)
  values (p_doctor, p_servicio, nullif(btrim(p_preparacion), ''), nullif(btrim(p_documentos), ''), quien_agenda(p_doctor), true)
  on conflict (doctor_id, servicio_id) do update set preparacion = excluded.preparacion, documentos = excluded.documentos,
     actualizado_por = excluded.actualizado_por, actualizado = now(), publicada = true,
     borrador_preparacion = null, borrador_documentos = null, borrador_por = null, borrador_en = null;
end $$;

create or replace function public.aprobar_indicaciones_servicio(p_doctor text, p_servicio text) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare i indicaciones_servicio;
begin
  if not es_profesional(p_doctor) then perform hd_error('solo_profesional', 'Solo el profesional puede publicar indicaciones.'); end if;
  select * into i from indicaciones_servicio where doctor_id = p_doctor and servicio_id = p_servicio for update;
  if not found or i.borrador_en is null then perform hd_error('sin_borrador', 'No hay un borrador pendiente.'); end if;
  update indicaciones_servicio set preparacion = borrador_preparacion, documentos = borrador_documentos,
         actualizado_por = 'El médico (preparó ' || coalesce(borrador_por, 'recepción') || ')', actualizado = now(), publicada = true,
         borrador_preparacion = null, borrador_documentos = null, borrador_por = null, borrador_en = null
   where doctor_id = p_doctor and servicio_id = p_servicio;
end $$;
revoke all on function public.aprobar_indicaciones_servicio(text, text) from public, anon;
grant execute on function public.aprobar_indicaciones_servicio(text, text) to authenticated;

create or replace function public.guardar_indicaciones_cita(p_cita uuid, p_texto text, p_video text)
returns void language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare c citas; v_prof boolean;
begin
  select * into c from citas where id = p_cita for update;
  if not found or not puede_agenda(c.doctor_id, 'agenda') then perform hd_error('no_permiso', 'No tienes permiso.'); end if;
  v_prof := es_profesional(c.doctor_id);
  if p_texto is not null then
    if v_prof then
      if nullif(btrim(p_texto), '') is null then delete from indicaciones_cita where cita_id = p_cita;
      else
        insert into indicaciones_cita (cita_id, texto, actualizado_por) values (p_cita, btrim(p_texto), quien_agenda(c.doctor_id))
        on conflict (cita_id) do update set texto = excluded.texto, actualizado_por = excluded.actualizado_por, actualizado = now(),
           borrador_texto = null, borrador_por = null, borrador_en = null;
      end if;
    elsif nullif(btrim(p_texto), '') is not null then
      insert into indicaciones_cita (cita_id, texto, actualizado_por, borrador_texto, borrador_por, borrador_en)
      values (p_cita, null, quien_agenda(c.doctor_id), btrim(p_texto), quien_agenda(c.doctor_id), now())
      on conflict (cita_id) do update set borrador_texto = excluded.borrador_texto, borrador_por = excluded.borrador_por, borrador_en = now();
    end if;
  end if;
  -- El enlace de videollamada es logístico: recepción puede ponerlo.
  if p_video is not null then
    -- (La 27 usaba {4,290}: Postgres no admite repeticiones mayores a 255 y la validación fallaba siempre.)
    if p_video <> '' and (p_video !~ '^https://[^[:space:]]+$' or char_length(p_video) not between 12 and 300) then
      perform hd_error('enlace_invalido', 'El enlace debe empezar con https:// y tener máximo 300 caracteres.');
    end if;
    update citas set video_url = nullif(p_video, '') where id = p_cita;
  end if;
end $$;

create or replace function public.aprobar_indicaciones_cita(p_cita uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare c citas; x indicaciones_cita;
begin
  select * into c from citas where id = p_cita;
  if not found or not es_profesional(c.doctor_id) then perform hd_error('solo_profesional', 'Solo el profesional puede publicar indicaciones.'); end if;
  select * into x from indicaciones_cita where cita_id = p_cita for update;
  if not found or x.borrador_texto is null then perform hd_error('sin_borrador', 'No hay un borrador pendiente.'); end if;
  update indicaciones_cita set texto = borrador_texto, actualizado_por = 'El médico (preparó ' || coalesce(borrador_por, 'recepción') || ')',
         actualizado = now(), borrador_texto = null, borrador_por = null, borrador_en = null where cita_id = p_cita;
end $$;
revoke all on function public.aprobar_indicaciones_cita(uuid) from public, anon;
grant execute on function public.aprobar_indicaciones_cita(uuid) to authenticated;

-- Lectura para el equipo: incluye borradores (el paciente nunca los ve).
create or replace function public.indicaciones_equipo(p_cita uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c citas;
begin
  select * into c from citas where id = p_cita;
  if not found or not puede_agenda(c.doctor_id, 'ver') then perform hd_error('no_permiso', 'No tienes permiso.'); end if;
  return jsonb_build_object('puede_publicar', es_profesional(c.doctor_id), 'video_url', c.video_url,
    'cita', (select to_jsonb(x) from indicaciones_cita x where x.cita_id = p_cita),
    'servicio', (select to_jsonb(i) from indicaciones_servicio i where i.doctor_id = c.doctor_id and i.servicio_id = c.servicio_id));
end $$;
revoke all on function public.indicaciones_equipo(uuid) from public, anon;
grant execute on function public.indicaciones_equipo(uuid) to authenticated;

-- ---------- 12. Seguimiento: solo el profesional lo indica; la reserva se liga explícitamente (H6, H7) ----------
alter table public.seguimientos add column if not exists paciente text;
alter table public.seguimientos add column if not exists reservado_en timestamptz;
update public.seguimientos s set paciente = c.paciente from citas c where c.id = s.cita_id and s.paciente is null;

drop trigger if exists citas_seguimiento on public.citas;      -- la asociación amplia por médico deja de existir
create unique index if not exists seguimientos_una_cita on public.seguimientos(cita_reservada) where cita_reservada is not null and reservado_en is not null;

create or replace function public.indicar_seguimiento(p_cita uuid, p_requiere boolean, p_periodo text, p_fecha date,
                                                      p_servicio text, p_indicaciones text)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare c citas; s seguimientos;
begin
  select * into c from citas where id = p_cita;
  if not found or not puede_agenda(c.doctor_id, 'ver') then perform hd_error('no_permiso', 'No tienes permiso.'); end if;
  if not es_profesional(c.doctor_id) then perform hd_error('solo_profesional', 'Solo el profesional puede indicar un seguimiento.'); end if;
  if c.asistencia_medico is distinct from 'asistio' then perform hd_error('sin_atencion', 'Primero marca que el paciente asistió.'); end if;
  if c.origen = 'consultorio' then perform hd_error('solo_saly', 'El seguimiento en Saly es para pacientes con cuenta.'); end if;
  if p_servicio is not null and not exists (select 1 from doctores d, jsonb_array_elements(d.servicios) x where d.id = c.doctor_id and x->>'id' = p_servicio) then
    perform hd_error('servicio_invalido', 'Ese servicio no existe.');
  end if;
  insert into seguimientos (cita_id, doctor_id, user_id, paciente, requiere, periodo, fecha_sugerida, servicio_id, indicaciones, estado, creado_por)
  values (c.id, c.doctor_id, c.user_id, c.paciente, coalesce(p_requiere, false), nullif(btrim(p_periodo), ''), p_fecha, p_servicio,
          nullif(btrim(p_indicaciones), ''), case when coalesce(p_requiere, false) then 'indicado' else 'cerrado' end, quien_agenda(c.doctor_id))
  on conflict (cita_id) do update set requiere = excluded.requiere, periodo = excluded.periodo, fecha_sugerida = excluded.fecha_sugerida,
     servicio_id = excluded.servicio_id, indicaciones = excluded.indicaciones,
     estado = case when seguimientos.estado = 'reservado' then 'reservado' else excluded.estado end,
     creado_por = excluded.creado_por, actualizado = now()
  returning * into s;
  insert into historial_cita (cita_id, evento, detalle, actor, rol) values (c.id, 'seguimiento_indicado', jsonb_build_object('requiere', s.requiere), auth.uid(), 'equipo');
  return to_jsonb(s);
end $$;

-- Transiciones del paciente: indicado ↔ aceptado («lo reservo después») ↔ descartado.
create or replace function public.responder_seguimiento(p_id uuid, p_decision text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare s seguimientos;
begin
  if p_decision not in ('aceptado','descartado') then perform hd_error('decision_invalida', 'Respuesta no válida.'); end if;
  update seguimientos set estado = p_decision, actualizado = now()
   where id = p_id and user_id = auth.uid() and requiere and estado in ('indicado','aceptado','descartado') returning * into s;
  if not found then perform hd_error('no_encontrado', 'No encontramos ese seguimiento o ya está reservado.'); end if;
  return to_jsonb(s);
end $$;

-- Reserva un seguimiento concreto. Reutiliza reservar_cita (disponibilidad, idempotencia, cobertura, anticipo,
-- origen y comisión) y liga ambas cosas en la misma transacción. Mismo paciente (titular o familiar) y
-- mismo servicio que indicó el profesional; mismo profesional.
create or replace function public.reservar_seguimiento(p_seguimiento uuid, p_fecha date, p_hora text, p_modalidad text,
                                                       p_usar_membresia boolean, p_idem text)
returns public.citas language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare s seguimientos; o citas; c citas; v_serv text;
begin
  if auth.uid() is null then perform hd_error('sin_sesion', 'Inicia sesión.'); end if;
  select * into s from seguimientos where id = p_seguimiento for update;
  if not found or s.user_id <> auth.uid() then perform hd_error('no_encontrado', 'No encontramos ese seguimiento.'); end if;
  if s.estado = 'reservado' then
    select * into c from citas where id = s.cita_reservada and idem_key = p_idem;
    if found then return c; end if;                                  -- reintento de la misma reserva
    perform hd_error('ya_reservado', 'Este seguimiento ya tiene una cita.');
  end if;
  if not s.requiere or s.estado not in ('indicado','aceptado') then perform hd_error('seguimiento_cerrado', 'Este seguimiento ya no está pendiente.'); end if;
  select * into o from citas where id = s.cita_id;
  v_serv := coalesce(s.servicio_id, o.servicio_id);
  c := reservar_cita(s.doctor_id, v_serv, p_fecha, p_hora, p_modalidad, coalesce(s.paciente, o.paciente), null,
                     coalesce(p_usar_membresia, false), p_idem, 'app');
  -- reservar_cita devuelve una cita existente si la clave se repite: debe ser una cita nueva, de este horario,
  -- no la de origen ni una ya ligada a otro seguimiento.
  if c.id = s.cita_id or c.fecha <> p_fecha or c.hora <> p_hora or c.estado <> 'confirmada'
     or c.creada < now()                                -- now() = inicio de esta transacción: la cita debe nacer aquí
     or exists (select 1 from seguimientos z where z.cita_reservada = c.id and z.id <> s.id) then
    perform hd_error('reserva_no_coincide', 'La reserva no coincide con el seguimiento indicado.');
  end if;
  if c.doctor_id <> s.doctor_id or c.servicio_id <> v_serv or c.paciente <> coalesce(s.paciente, o.paciente) then
    perform hd_error('reserva_no_coincide', 'La reserva no coincide con el seguimiento indicado.');
  end if;
  update seguimientos set estado = 'reservado', cita_reservada = c.id, reservado_en = now(), actualizado = now() where id = s.id;
  insert into historial_cita (cita_id, evento, detalle, actor, rol)
  values (c.id, 'seguimiento_reservado', jsonb_build_object('seguimiento', s.id, 'cita_origen', s.cita_id), auth.uid(), 'paciente');
  return c;
end $$;
revoke all on function public.reservar_seguimiento(uuid, date, text, text, boolean, text) from public, anon;
grant execute on function public.reservar_seguimiento(uuid, date, text, text, boolean, text) to authenticated;

-- Si se cancela la cita del seguimiento, vuelve a «pendiente de reservar»; si se atiende, se cierra.
-- Reprogramar la misma cita no cambia la asociación.
create or replace function public.seguimiento_por_cita() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.estado = 'cancelada' and old.estado <> 'cancelada' then
    update seguimientos set estado = 'aceptado', cita_reservada = null, reservado_en = null, actualizado = now()
     where cita_reservada = new.id and estado = 'reservado';
  elsif new.asistencia_medico = 'asistio' and old.asistencia_medico is distinct from 'asistio' then
    update seguimientos set estado = 'cerrado', actualizado = now() where cita_reservada = new.id and estado = 'reservado';
  end if;
  return new;
end $$;
revoke all on function public.seguimiento_por_cita() from public, anon, authenticated;
drop trigger if exists citas_seguimiento_estado on public.citas;
create trigger citas_seguimiento_estado after update of estado, asistencia_medico on public.citas
  for each row execute function public.seguimiento_por_cita();

-- Informe (no repara): seguimientos «reservados» que pudo marcar la regla anterior sin coincidir.
create or replace function public.conciliar_seguimientos() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and not es_admin() then perform hd_error('no_admin', 'Solo el equipo de Saly puede ver esto.'); end if;
  return coalesce((select jsonb_agg(jsonb_build_object('seguimiento', s.id, 'cita_origen', s.cita_id, 'cita_reservada', s.cita_reservada,
            'motivos', array_remove(array[
               case when s.reservado_en is null then 'asociado_por_regla_anterior' end,
               case when r.id is not null and r.paciente <> coalesce(s.paciente, o.paciente) then 'otro_paciente' end,
               case when r.id is not null and s.servicio_id is not null and r.servicio_id <> s.servicio_id then 'otro_servicio' end,
               case when r.id is not null and r.estado = 'cancelada' then 'cita_cancelada' end], null)))
     from seguimientos s join citas o on o.id = s.cita_id left join citas r on r.id = s.cita_reservada
    where s.estado = 'reservado'
      and (s.reservado_en is null or r.paciente <> coalesce(s.paciente, o.paciente)
           or (s.servicio_id is not null and r.servicio_id <> s.servicio_id) or r.estado = 'cancelada')), '[]'::jsonb);
end $$;
revoke all on function public.conciliar_seguimientos() from public, anon;
grant execute on function public.conciliar_seguimientos() to authenticated;

-- ---------- 13. Centro de cita: saldo según cobertura; solo indicaciones publicadas (H9, H7) ----------
create or replace function public.centro_cita(p_cita uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c citas; d doctores; r text; v_ant int; v_saldo int;
begin
  select * into c from citas where id = p_cita;
  if not found then perform hd_error('cita_no_encontrada', 'No encontramos esa cita.'); end if;
  r := rol_en_cita(c);
  if r is null then perform hd_error('no_permiso', 'No tienes acceso a esta cita.'); end if;
  select * into d from doctores where id = c.doctor_id;
  v_ant := case when c.anticipo_estado = 'pagado' then coalesce(c.anticipo, 0) else 0 end;
  -- Cubierta: el paciente no paga en consulta (Saly acredita al profesional). Si no: precio − descuento − anticipo pagado.
  v_saldo := case when c.cubierta then 0 else greatest(0, c.precio - coalesce(c.descuento, 0) - v_ant) end;
  return jsonb_build_object(
    'rol', r,
    'cita', jsonb_build_object('id', c.id, 'estado', c.estado, 'fecha', c.fecha, 'hora', c.hora, 'zona', c.zona_horaria,
       'modalidad', c.modalidad, 'servicio', c.servicio, 'precio', c.precio, 'anticipo', c.anticipo, 'anticipo_estado', c.anticipo_estado,
       'saldo', v_saldo, 'descuento', case when c.cubierta then 0 else coalesce(c.descuento, 0) end,
       'cubierta', c.cubierta, 'origen', c.origen, 'folio', c.folio, 'version', c.version,
       'cancelada_por', c.cancelada_por, 'cancelada_en', c.cancelada_en, 'confirmo_asistir', c.confirmo_asistir,
       'asistencia_medico', c.asistencia_medico, 'asistencia_paciente', c.asistencia_paciente,
       'lugar', c.lugar, 'sede', c.sede, 'video_url', c.video_url, 'reservada', c.creada),
    'accesibilidad', d.accesibilidad,
    'indicaciones_servicio', (select jsonb_build_object('preparacion', i.preparacion, 'documentos', i.documentos,
                                     'autor', i.actualizado_por, 'actualizado', i.actualizado)
                                from indicaciones_servicio i where i.doctor_id = c.doctor_id and i.servicio_id = c.servicio_id
                                 and i.publicada and (i.preparacion is not null or i.documentos is not null)),
    'indicaciones_cita', (select jsonb_build_object('texto', x.texto, 'autor', x.actualizado_por, 'actualizado', x.actualizado)
                            from indicaciones_cita x where x.cita_id = c.id and x.texto is not null),
    'propuesta', (select to_jsonb(p) - 'propuesta_por' - 'respuesta_idem' from propuestas_cambio p
                   where p.cita_id = c.id order by p.creada desc limit 1),
    'seguimiento', (select to_jsonb(s) - 'user_id' from seguimientos s where s.cita_id = c.id),
    'casos', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'tipo', k.tipo, 'estado', k.estado, 'creado', k.creado, 'respuesta', k.respuesta)), '[]'::jsonb)
                from casos_soporte k where k.cita_id = c.id and (r <> 'paciente' or k.user_id = auth.uid())),
    'historial', (select coalesce(jsonb_agg(jsonb_build_object('evento', h.evento, 'rol', h.rol, 'creado', h.creado, 'detalle', h.detalle) order by h.creado), '[]'::jsonb)
                    from historial_cita h where h.cita_id = c.id)
  );
end $$;

-- ---------- 14. Transferencias: aviso por cambio de estado y comprobantes privados (H10, H11) ----------
alter table public.cobros_medicos add column if not exists transferencia_version integer not null default 0;
alter table public.cobros_medicos add column if not exists comprobante_subido_por uuid;
alter table public.cobros_medicos add column if not exists comprobante_subido_en timestamptz;

create or replace function public.admin_transferencia(p_cobro uuid, p_estado text, p_fecha date, p_referencia text, p_nota text)
returns void language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare c cobros_medicos; v_user uuid; v_cambio boolean;
begin
  if not es_admin() then perform hd_error('no_admin', 'Solo el equipo de Saly puede hacer esto.'); end if;
  select * into c from cobros_medicos where id = p_cobro and estado = 'a_favor_medico' for update;
  if not found then perform hd_error('no_es_saldo', 'Ese cobro no es un saldo a favor.'); end if;
  if c.transferencia_estado = 'realizada' then perform hd_error('ya_realizada', 'Esa transferencia ya está registrada.'); end if;
  if p_estado not in ('validacion','programada','realizada','incidencia') then perform hd_error('estado_invalido', 'Estado no válido.'); end if;
  if p_estado = 'programada' and p_fecha is null then perform hd_error('sin_fecha', 'Indica la fecha programada.'); end if;
  if p_estado = 'realizada' then
    if nullif(btrim(p_referencia), '') is null then perform hd_error('sin_referencia', 'Indica la referencia bancaria.'); end if;
    perform registrar_transferencia(c.id, btrim(p_referencia), 'admin:' || auth.uid()::text);   -- sin el correo del administrador
  end if;
  -- Relevante: cambia el estado, o cambia la fecha programada.
  v_cambio := c.transferencia_estado is distinct from p_estado
              or (p_estado = 'programada' and c.transferencia_programada is distinct from p_fecha);
  update cobros_medicos set transferencia_estado = p_estado,
         transferencia_programada = case when p_estado = 'programada' then p_fecha else transferencia_programada end,
         transferencia_realizada = case when p_estado = 'realizada' then coalesce(inicio_cita(p_fecha, '12:00'), now()) else transferencia_realizada end,
         transferencia_ref = case when p_estado = 'realizada' then btrim(p_referencia) else transferencia_ref end,
         transferencia_nota = nullif(btrim(p_nota), ''),
         transferencia_version = transferencia_version + case when v_cambio then 1 else 0 end
   where id = c.id returning * into c;
  if v_cambio then
    select d.user_id into v_user from doctores d where d.id = c.doctor_id;
    -- Sin datos bancarios ni montos en el aviso: solo el estado y la fecha.
    perform encolar_aviso(v_user, null, 'transferencia', c.transferencia_version, now(), ':' || c.id::text,
                          jsonb_build_object('cobro', c.id, 'estado', p_estado, 'version', c.transferencia_version,
                                             'fecha', case when p_estado = 'programada' then p_fecha end));
  end if;
end $$;
revoke all on function public.admin_transferencia(uuid, text, date, text, text) from public, anon;
grant execute on function public.admin_transferencia(uuid, text, date, text, text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprobantes', 'comprobantes', false, 5242880, array['application/pdf','image/png','image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['application/pdf','image/png','image/jpeg'];

-- ¿Puede esta persona ver el comprobante de esta ruta? (carpeta = id del cobro)
create or replace function public.puede_ver_comprobante(p_nombre text) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_cobro uuid; v_doc text;
begin
  begin v_cobro := split_part(p_nombre, '/', 1)::uuid; exception when others then return false; end;
  select doctor_id into v_doc from cobros_medicos where id = v_cobro;
  if not found then return false; end if;
  return es_admin() or es_profesional(v_doc) or puede_agenda(v_doc, 'pagos');
end $$;
revoke all on function public.puede_ver_comprobante(text) from public, anon;
grant execute on function public.puede_ver_comprobante(text) to authenticated;

-- La política corre con el rol de quien sube: la comprobación del cobro va en una función SECURITY DEFINER
-- (administración no lee cobros_medicos directamente).
create or replace function public.puede_subir_comprobante(p_nombre text) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not es_admin() then return false; end if;
  return exists (select 1 from cobros_medicos c where c.id::text = split_part(p_nombre, '/', 1));
end $$;
revoke all on function public.puede_subir_comprobante(text) from public, anon;
grant execute on function public.puede_subir_comprobante(text) to authenticated;

-- H16 (nuevo, anterior a esta auditoría): la política «fotos perfil: subir las propias» de la 26 lee
-- doctores.user_id, columna que la 7 dejó sin permiso de lectura para authenticated. Las políticas de INSERT
-- de storage.objects se combinan, así que cualquier subida con sesión podía fallar con «permission denied
-- for table doctores». Se reescribe con una función SECURITY DEFINER, misma regla.
create or replace function public.soy_medico() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from doctores d where d.user_id = auth.uid())
$$;
revoke all on function public.soy_medico() from public, anon;
grant execute on function public.soy_medico() to authenticated;
drop policy if exists "fotos perfil: subir las propias" on storage.objects;
create policy "fotos perfil: subir las propias" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos-perfil' and (storage.foldername(name))[1] = auth.uid()::text and public.soy_medico());

drop policy if exists "comprobantes: leer autorizados" on storage.objects;
create policy "comprobantes: leer autorizados" on storage.objects for select to authenticated
  using (bucket_id = 'comprobantes' and public.puede_ver_comprobante(name));
drop policy if exists "comprobantes: subir administración" on storage.objects;
create policy "comprobantes: subir administración" on storage.objects for insert to authenticated
  with check (bucket_id = 'comprobantes' and public.puede_subir_comprobante(name));
drop policy if exists "comprobantes: reemplazar administración" on storage.objects;
create policy "comprobantes: reemplazar administración" on storage.objects for update to authenticated
  using (bucket_id = 'comprobantes' and public.es_admin())
  with check (bucket_id = 'comprobantes' and public.puede_subir_comprobante(name));
drop policy if exists "comprobantes: borrar administración" on storage.objects;
create policy "comprobantes: borrar administración" on storage.objects for delete to authenticated
  using (bucket_id = 'comprobantes' and public.es_admin());

-- Registra el comprobante solo si el archivo existe en el almacenamiento privado y pertenece a ese cobro.
create or replace function public.admin_registrar_comprobante(p_cobro uuid, p_path text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if not es_admin() then perform hd_error('no_admin', 'Solo el equipo de Saly puede hacer esto.'); end if;
  if p_path is null or split_part(p_path, '/', 1) <> p_cobro::text or p_path !~ '\.(pdf|png|jpe?g)$' then
    perform hd_error('ruta_invalida', 'El archivo debe ser PDF, PNG o JPG y estar en la carpeta del cobro.');
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'comprobantes' and name = p_path) then
    perform hd_error('archivo_inexistente', 'No encontramos el archivo. Vuelve a subirlo.');
  end if;
  update cobros_medicos set comprobante_path = p_path, comprobante_subido_por = auth.uid(), comprobante_subido_en = now()
   where id = p_cobro and estado = 'a_favor_medico';
  if not found then perform hd_error('no_es_saldo', 'Ese cobro no es un saldo a favor.'); end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.admin_registrar_comprobante(uuid, text) from public, anon;
grant execute on function public.admin_registrar_comprobante(uuid, text) to authenticated;

-- ¿Hay un comprobante descargable? Una ruta sin archivo no cuenta.
create or replace function public.comprobante_de(p_cobro uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c cobros_medicos;
begin
  select * into c from cobros_medicos where id = p_cobro;
  if not found or not puede_ver_comprobante(p_cobro::text || '/x') then perform hd_error('no_permiso', 'No tienes acceso.'); end if;
  return jsonb_build_object('disponible', c.comprobante_path is not null
           and exists (select 1 from storage.objects o where o.bucket_id = 'comprobantes' and o.name = c.comprobante_path),
         'path', c.comprobante_path, 'subido_en', c.comprobante_subido_en);
end $$;
revoke all on function public.comprobante_de(uuid) from public, anon;
grant execute on function public.comprobante_de(uuid) to authenticated;

-- ---------- 15. Métricas sin simulaciones ni cuentas de prueba (H12) ----------
create or replace function public.metricas_recorrido(p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare a timestamptz := inicio_cita(p_desde, '00:00'); b timestamptz := inicio_cita(p_hasta + 1, '00:00');
begin
  if not es_admin() then perform hd_error('no_admin', 'Solo el equipo de Saly puede ver esto.'); end if;
  return jsonb_build_object(
    'periodo', jsonb_build_object('desde', p_desde, 'hasta', p_hasta, 'zona', 'America/Mexico_City'),
    'excluye', jsonb_build_object('eventos_prueba', (select count(*) from eventos_recorrido where prueba and creado >= a and creado < b),
                                  'simulaciones', (select count(*) from notif_simulaciones where creada >= a and creada < b),
                                  'cuentas_prueba', (select coalesce(jsonb_array_length(valor), 0) from config_plataforma where clave = 'cuentas_prueba' and jsonb_typeof(valor) = 'array')),
    'busquedas_con_oferta', (select count(*) from eventos_recorrido where evento = 'busqueda_con_oferta' and not prueba and creado >= a and creado < b),
    'busquedas_sin_oferta', (select count(*) from eventos_recorrido where evento = 'busqueda_sin_oferta' and not prueba and creado >= a and creado < b),
    'avisos_oferta_pedidos', (select count(*) from avisos_oferta where creado >= a and creado < b and not es_cuenta_prueba(user_id)),
    'reservas_iniciadas', (select count(*) from eventos_recorrido where evento = 'reserva_iniciada' and not prueba and creado >= a and creado < b),
    'reservas_confirmadas', (select count(*) from citas where origen <> 'consultorio' and creada >= a and creada < b and not es_cuenta_prueba(user_id)),
    'citas_atendidas', (select count(*) from citas where origen <> 'consultorio' and creada >= a and creada < b and asistencia_medico = 'asistio' and not es_cuenta_prueba(user_id)),
    'cancelaciones', (select count(*) from citas where cancelada_en >= a and cancelada_en < b and not es_cuenta_prueba(user_id)),
    'propuestas_enviadas', (select count(*) from propuestas_cambio p join citas c on c.id = p.cita_id where p.creada >= a and p.creada < b and not es_cuenta_prueba(c.user_id)),
    'propuestas_aceptadas', (select count(*) from propuestas_cambio p join citas c on c.id = p.cita_id where p.creada >= a and p.creada < b and p.estado = 'aceptada' and not es_cuenta_prueba(c.user_id)),
    'recordatorios', (select jsonb_build_object(
         'programados', count(*),
         'aceptados', count(*) filter (where estado in ('aceptada','entregada')),
         'entregados', count(*) filter (where estado = 'entregada'),
         'confirmaron_asistir', count(*) filter (where estado in ('aceptada','entregada')
                                  and exists (select 1 from citas c where c.id = n.cita_id and c.confirmo_asistir > n.aceptada_en)))
       from notificaciones n where tipo = 'recordatorio' and programada >= a and programada < b
        and coalesce(proveedor, '') <> 'prueba' and not es_cuenta_prueba(user_id)),
    'altas_iniciadas', (select count(*) from eventos_recorrido where evento = 'alta_iniciada' and not prueba and creado >= a and creado < b),
    'perfiles_listos', (select count(*) from doctores where creado >= a and creado < b and verificado and tarjeta_cumple(tarjeta_ok) and not suspendido),
    'seguimientos_indicados', (select count(*) from seguimientos where requiere and creado >= a and creado < b and not es_cuenta_prueba(user_id)),
    'seguimientos_reservados', (select count(*) from seguimientos where requiere and creado >= a and creado < b and estado in ('reservado','cerrado')
                                  and reservado_en is not null and not es_cuenta_prueba(user_id)),
    'horarios_recuperados_espera', (select count(*) from ofertas_espera o join espera_citas e on e.id = o.espera_id
                                      where o.creada >= a and o.creada < b and o.estado = 'aceptada' and not es_cuenta_prueba(e.user_id)),
    'casos_resueltos', (select count(*) from casos_soporte where resuelto_en >= a and resuelto_en < b and not es_cuenta_prueba(user_id)),
    'horas_mediana_resolucion', (select round((percentile_cont(0.5) within group (order by extract(epoch from (resuelto_en - creado)) / 3600))::numeric, 1)
                                   from casos_soporte where resuelto_en >= a and resuelto_en < b and not es_cuenta_prueba(user_id))
  );
end $$;
revoke all on function public.metricas_recorrido(date, date) from public, anon;
grant execute on function public.metricas_recorrido(date, date) to authenticated;

-- ---------- 16. Estado del sistema para la app (sin secretos) ----------
-- La app usa esto para no prometer correos cuando el envío real está apagado.
create or replace function public.estado_avisos() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('correo_activo', bandera('notificaciones_envio'),
                            'piloto', coalesce((select jsonb_typeof(valor) = 'array' from config_plataforma where clave = 'notificaciones_piloto'), false))
$$;
grant execute on function public.estado_avisos() to anon, authenticated;
