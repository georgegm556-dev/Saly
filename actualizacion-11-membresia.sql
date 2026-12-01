-- =====================================================================
-- Saly · Actualización 11: beneficios de la membresía
--   · Agenda preferente: los socios reservan hasta 60 días antes; sin membresía, hasta 14.
--   · Credencial digital verificable: el QR abre una página que muestra nombre corto, plan y vigencia
--     (sin datos de salud, sin teléfono ni correo). Sirve en consultorios y laboratorios.
--   · 20% en e-books para socios (se calcula en la app; al abrir la venta real lo cobrará el servidor).
-- Requiere la actualización 10. Se puede correr más de una vez. No borra datos.
-- =====================================================================

insert into public.config_plataforma (clave, valor) values
  ('agenda_dias_general', '14'::jsonb),
  ('agenda_dias_socio', '60'::jsonb),
  ('ebooks_desc_socio', '0.20'::jsonb)
on conflict (clave) do nothing;

-- ¿Tiene membresía pagada y vigente?
create or replace function public.es_socio(p_uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p.plan is not null and coalesce(p.plan_estado, '') in ('active', 'trialing')
                     from perfiles p where p.id = p_uid), false)
$$;
revoke all on function public.es_socio(uuid) from public, anon, authenticated;

-- Hasta cuántos días adelante puede reservar esta persona.
create or replace function public.dias_agenda(p_uid uuid) returns integer
language sql stable security definer set search_path = public as $$
  select case when es_socio(p_uid) then config_num('agenda_dias_socio', 60) else config_num('agenda_dias_general', 14) end::int
$$;
revoke all on function public.dias_agenda(uuid) from public, anon, authenticated;

-- Misma validación de antes, con la ventana según la membresía (antes: 90 días para todos).
create or replace function public.validar_agenda(d doctores, p_servicio text, p_fecha date, p_hora text, p_modalidad text,
                                                 out serv jsonb, out inicio timestamptz, out fin timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_min int; v_dias int := dias_agenda(auth.uid());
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

-- ---------- Credencial verificable ----------
-- Código aleatorio e imposible de adivinar (no es el número de socio). Nadie lo puede cambiar desde la app.
alter table public.perfiles add column if not exists credencial uuid not null default gen_random_uuid();
create unique index if not exists perfiles_credencial_idx on public.perfiles(credencial);

-- Lo que ve quien escanea el QR: solo lo necesario para dar el beneficio.
create or replace function public.verificar_credencial(p_codigo uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare p perfiles; corto text;
begin
  select * into p from perfiles where credencial = p_codigo;
  if not found then return jsonb_build_object('valida', false); end if;
  corto := split_part(btrim(p.nombre), ' ', 1)
           || coalesce(' ' || nullif(left(split_part(btrim(p.nombre), ' ', 2), 1), '') || '.', '');
  return jsonb_build_object(
    'valida', true,
    'vigente', es_socio(p.id),
    'nombre', corto,
    'plan', case p.plan when 'familiar' then 'Familiar' when 'individual' then 'Plus' else null end,
    'socio', p.socio,
    'hasta', p.renovacion,
    'miembros', case when p.plan = 'familiar' then
       (select coalesce(jsonb_agg(split_part(btrim(m->>'nombre'), ' ', 1)), '[]'::jsonb) from jsonb_array_elements(p.miembros) m)
       else '[]'::jsonb end);
end $$;
revoke all on function public.verificar_credencial(uuid) from public;
grant execute on function public.verificar_credencial(uuid) to anon, authenticated;
