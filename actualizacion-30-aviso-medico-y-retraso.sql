-- =====================================================================================
-- Saly · Actualización 30 · El médico se entera de sus citas y puede avisar que va tarde (dic 2026)
-- Requiere: 1–29. Se puede correr más de una vez. No borra datos ni columnas y no cambia citas existentes.
--
--   1. Avisos al médico: cuando alguien agenda, cambia o cancela, se forma un correo para él (sin nombre del paciente
--      ni motivo). Los forma la base; los manda la función «notificaciones» solo si el envío de correos está encendido.
--      El médico los puede apagar desde su agenda.
--   2. «Voy tarde»: el médico (o su recepción con permiso de agenda) dice cuántos minutos; lo ven los pacientes que
--      faltan ese día y su hora de salir se recorre. No mueve la cita, ni su precio, ni la asistencia.
--   Banderas: avisos_medico y retraso_citas. Para apagar cualquiera: update config_plataforma set valor='false' where clave='…'.
--
-- Reversión sin borrar datos: apagar las dos banderas y
--   drop trigger if exists citas_medico_aviso on public.citas;
-- =====================================================================================

do $$ begin
  if coalesce((select (valor #>> '{}')::int from public.config_plataforma where clave = 'esquema_version'), 0) < 29 then
    raise exception 'Falta la actualización 29. Corre antes las actualizaciones 27, 28 y 29.';
  end if;
end $$;

-- ---------- 1. Columnas nuevas ----------
alter table public.doctores add column if not exists avisos_correo boolean not null default true;   -- privada: solo la ve el médico (mi_doctor)
alter table public.citas add column if not exists retraso_min integer not null default 0;
alter table public.citas drop constraint if exists citas_retraso_check;
alter table public.citas add constraint citas_retraso_check check (retraso_min between 0 and 120);

alter table public.notificaciones drop constraint if exists notificaciones_tipo_check;
alter table public.notificaciones add constraint notificaciones_tipo_check check (tipo in
  ('reserva_confirmada','recordatorio','propuesta_cambio','cambio_aceptado','cancelacion','accion_requerida',
   'nueva_oferta','oferta_espera','transferencia','medico_cita_nueva','medico_cita_cambio','medico_cita_cancelada','retraso'));

insert into public.config_plataforma (clave, valor) values ('avisos_medico', 'true'::jsonb), ('retraso_citas', 'true'::jsonb)
on conflict (clave) do nothing;

-- ---------- 2. Reglas de la cola, con los tipos nuevos ----------
create or replace function public.caduca_aviso(p_tipo text, p_cita uuid, p_programada timestamptz, p_datos jsonb)
returns timestamptz language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_ini timestamptz;
begin
  if p_cita is not null then select inicio into v_ini from citas where id = p_cita; end if;
  return case p_tipo
    when 'recordatorio' then least(p_programada + make_interval(mins => config_num('recordatorio_tolerancia_min', 120)::int), coalesce(v_ini, 'infinity'))
    when 'reserva_confirmada' then least(p_programada + interval '24 hours', coalesce(v_ini, 'infinity'))
    when 'cambio_aceptado' then least(p_programada + interval '24 hours', coalesce(v_ini, 'infinity'))
    when 'medico_cita_nueva' then least(p_programada + interval '24 hours', coalesce(v_ini, 'infinity'))
    when 'medico_cita_cambio' then least(p_programada + interval '24 hours', coalesce(v_ini, 'infinity'))
    when 'medico_cita_cancelada' then p_programada + interval '24 hours'
    when 'retraso' then least(p_programada + interval '90 minutes', coalesce(v_ini, 'infinity') + interval '30 minutes')
    when 'propuesta_cambio' then coalesce((p_datos->>'vence')::timestamptz, p_programada + interval '48 hours')
    when 'oferta_espera' then coalesce((select vence from ofertas_espera where id = (p_datos->>'oferta')::uuid), p_programada + interval '2 hours')
    else p_programada + interval '7 days' end;
end $$;
revoke all on function public.caduca_aviso(text, uuid, timestamptz, jsonb) from public, anon, authenticated;

create or replace function public.aviso_vigente(n public.notificaciones) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c citas; v_pref boolean;
begin
  if n.caduca is not null and n.caduca < now() then return 'caducada'; end if;
  if n.cita_id is not null then
    select * into c from citas where id = n.cita_id;
    if not found then return 'cita_inexistente'; end if;
    if n.tipo in ('recordatorio','reserva_confirmada','cambio_aceptado','propuesta_cambio','medico_cita_nueva','medico_cita_cambio')
       and (c.estado <> 'confirmada' or c.version <> n.version) then return 'cita_cambiada'; end if;
    if n.tipo = 'recordatorio' and c.inicio <= now() then return 'cita_iniciada'; end if;
    -- El retraso se avisa solo si sigue siendo el mismo; si el consultorio lo corrigió, este aviso ya no sirve.
    if n.tipo = 'retraso' and (c.estado <> 'confirmada' or c.retraso_min <> coalesce((n.datos->>'min')::int, -1)) then return 'retraso_corregido'; end if;
    if n.tipo like 'medico\_%' and not exists (select 1 from doctores d where d.id = c.doctor_id and d.user_id = n.user_id and d.avisos_correo) then return 'preferencia_medico'; end if;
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
    if n.cita_id is not null and n.tipo not like 'medico\_%' then      -- al médico no se le da el enlace del paciente: entra a su agenda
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

-- ---------- 3. Avisos al médico ----------
-- Se llama después de «citas_eventos» (los disparadores corren en orden alfabético), que es quien invalida los avisos viejos.
create or replace function public.avisar_al_medico() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid; v_si boolean; v_tipo text;
begin
  if new.origen = 'consultorio' or not bandera('avisos_medico') then return new; end if;
  select user_id, avisos_correo into v_user, v_si from doctores where id = new.doctor_id;
  if v_user is null or not coalesce(v_si, true) then return new; end if;
  -- Lo que hizo el propio médico o su recepción no se le avisa.
  if auth.uid() is not null and auth.uid() is distinct from new.user_id and puede_agenda(new.doctor_id, 'ver') then return new; end if;
  if tg_op = 'INSERT' then
    -- Con anticipo pendiente todavía no es una cita firme: se avisa cuando se paga.
    if new.estado = 'confirmada' and new.anticipo_estado is distinct from 'pendiente' then v_tipo := 'medico_cita_nueva'; end if;
  elsif new.estado = 'confirmada' and old.anticipo_estado = 'pendiente' and new.anticipo_estado = 'pagado' then v_tipo := 'medico_cita_nueva';
  elsif new.estado = 'cancelada' and old.estado <> 'cancelada' and old.anticipo_estado is distinct from 'pendiente' then v_tipo := 'medico_cita_cancelada';
  elsif new.estado = 'confirmada' and (new.inicio is distinct from old.inicio or new.modalidad is distinct from old.modalidad)
        and new.anticipo_estado is distinct from 'pendiente' then v_tipo := 'medico_cita_cambio';
  end if;
  -- Un problema al formar el aviso nunca debe impedir que alguien agende o cancele.
  if v_tipo is not null then
    begin perform encolar_aviso(v_user, new.id, v_tipo, new.version, now());
    exception when others then raise warning 'aviso al medico (%): %', v_tipo, sqlerrm; end;
  end if;
  return new;
end $$;
revoke all on function public.avisar_al_medico() from public, anon, authenticated;
drop trigger if exists citas_medico_aviso on public.citas;
create trigger citas_medico_aviso after insert or update of estado, inicio, modalidad, anticipo_estado on public.citas
  for each row execute function public.avisar_al_medico();

create or replace function public.avisos_por_correo(p_si boolean) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  update doctores set avisos_correo = coalesce(p_si, true) where user_id = auth.uid();
  if not found then perform hd_error('no_medico', 'Solo el médico de esta agenda puede hacer ese cambio.'); end if;
  return coalesce(p_si, true);
end $$;
revoke all on function public.avisos_por_correo(boolean) from public, anon;
grant execute on function public.avisos_por_correo(boolean) to authenticated;

-- ---------- 4. «Voy tarde» ----------
-- Solo hoy, solo a quienes faltan (confirmadas, sin asistencia marcada y que no empezaron hace más de media hora).
create or replace function public.avisar_retraso(p_minutos integer, p_doctor text default null) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_doc text := coalesce(p_doctor, mi_doctor_id()); c record; v_n int := 0; v_prev int;
begin
  if auth.uid() is null then perform hd_error('sin_sesion', 'Inicia sesión para continuar.'); end if;
  if not bandera('retraso_citas') then perform hd_error('no_permiso', 'Esta función está apagada.'); end if;
  if v_doc is null or not puede_agenda(v_doc, 'agenda') then perform hd_error('no_permiso', 'No tienes permiso para hacer eso en esta agenda.'); end if;
  if p_minutos is null or p_minutos not between 0 and 120 then perform hd_error('retraso_invalido', 'El retraso va de 0 a 120 minutos.'); end if;
  for c in select id, user_id, version, origen, retraso_min from citas
            where doctor_id = v_doc and fecha = hoy_mx() and estado = 'confirmada' and asistencia_medico is null
              and inicio > now() - interval '30 minutes' order by inicio for update loop
    v_n := v_n + 1; v_prev := c.retraso_min;
    if v_prev = p_minutos then continue; end if;
    update citas set retraso_min = p_minutos where id = c.id;
    if p_minutos > 0 and c.origen <> 'consultorio' and c.user_id is not null then
      begin perform encolar_aviso(c.user_id, c.id, 'retraso', c.version, now(), ':' || p_minutos || ':' || to_char(now() at time zone 'America/Mexico_City', 'HH24MI'),
                                  jsonb_build_object('min', p_minutos));
      exception when others then raise warning 'aviso de retraso: %', sqlerrm; end;
    end if;
  end loop;
  perform anotar_agenda(v_doc, case when p_minutos = 0 then 'avisó que va a tiempo' else 'avisó que va ' || p_minutos || ' min tarde' end, v_n || ' citas');
  return jsonb_build_object('citas', v_n, 'minutos', p_minutos);
end $$;
revoke all on function public.avisar_retraso(integer, text) from public, anon;
grant execute on function public.avisar_retraso(integer, text) to authenticated;

insert into public.config_plataforma (clave, valor) values ('esquema_version', '30'::jsonb)
on conflict (clave) do update set valor = excluded.valor
 where coalesce((public.config_plataforma.valor #>> '{}')::int, 0) < 30;

-- ---------- Revisión ----------
select 'actualizacion 30' as que,
       (select valor from public.config_plataforma where clave = 'esquema_version') as esquema,
       (select valor from public.config_plataforma where clave = 'avisos_medico') as avisos_medico,
       (select valor from public.config_plataforma where clave = 'retraso_citas') as retraso_citas,
       (select valor from public.config_plataforma where clave = 'notificaciones_envio') as envio_de_correos;
