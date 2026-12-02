-- =====================================================================
-- Saly · Actualización 16: Puntos Saly (reemplaza los 10 sellos)
--
-- Cómo funciona:
--   · 100 puntos por cada consulta agendada en Saly y ATENDIDA (mismas reglas que los sellos:
--     no cuentan las del enlace propio del médico ni las canceladas; máximo 1 por médico cada 7 días).
--   · El paciente canjea sus puntos por el premio que quiera (ya no se desbloquean solos por nivel).
--   · Los puntos vencen si pasan 12 meses sin consultas atendidas en Saly.
--   · El 10% en consulta lo sigue pagando Saly (se acredita al médico en su cierre, igual que antes).
-- Requiere las actualizaciones 10 y 15. Se puede correr más de una vez. No borra datos.
-- =====================================================================

insert into public.config_plataforma (clave, valor) values ('lealtad_puntos_consulta', '100'::jsonb)
on conflict (clave) do nothing;

-- Cada consulta guarda cuántos puntos dio (por si un día cambia la regla).
alter table public.sellos_lealtad add column if not exists puntos integer;
update public.sellos_lealtad set puntos = round(valor * 100) where puntos is null;

-- Los canjes se guardan como cupones con su costo en puntos (sin nivel).
alter table public.cupones_lealtad alter column nivel drop not null;
alter table public.cupones_lealtad add column if not exists puntos integer check (puntos is null or puntos >= 0);

-- ---------- 1. Premios ----------
create or replace function public.premios_puntos()
returns table (tipo text, titulo text, detalle text, puntos int, disponible boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select * from (values
    ('consulta10',  '10% en una consulta',              'En cualquier cita agendada en Saly. Lo paga Saly: tu médico recibe su precio completo.', 400, true),
    ('ebook15',     '15% en un e-book',                 'En cualquier e-book escrito por los médicos de Saly.', 250, bandera('ebooks_venta_activa')),
    ('ebook_gratis','Un e-book de regalo',              'El que tú elijas de la tienda de Saly.', 900, bandera('ebooks_venta_activa')),
    ('membresia50', '50% en un mes de membresía Plus',  'Muy pronto.', 1200, false)
  ) as x(tipo, titulo, detalle, puntos, disponible)
$$;
revoke all on function public.premios_puntos() from public, anon, authenticated;

-- Saldo: puntos ganados − puntos canjeados o vencidos.
create or replace function public.saldo_puntos(p_user uuid) returns integer
language sql stable security definer set search_path = public, pg_temp as $$
  select (coalesce((select sum(coalesce(puntos, round(valor * 100))) from sellos_lealtad where user_id = p_user), 0)
        - coalesce((select sum(puntos) from cupones_lealtad where user_id = p_user and puntos is not null), 0))::int
$$;
revoke all on function public.saldo_puntos(uuid) from public, anon, authenticated;

-- Última consulta que dio puntos (para el vencimiento de 12 meses).
create or replace function public.ultima_actividad_puntos(p_user uuid) returns timestamptz
language sql stable security definer set search_path = public, pg_temp as $$
  select max(coalesce(y.inicio, s.ganado)) from sellos_lealtad s left join citas y on y.id = s.cita_id where s.user_id = p_user
$$;
revoke all on function public.ultima_actividad_puntos(uuid) from public, anon, authenticated;

-- ---------- 2. Sumar puntos (se llama al abrir la tarjeta) ----------
create or replace function public.sumar_sellos(p_user uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare c record; v_saldo int; v_ult timestamptz;
begin
  if not bandera('lealtad_activa') then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('lealtad:' || p_user::text, 0));
  -- vencen si pasaron 12 meses sin consultas
  v_saldo := saldo_puntos(p_user); v_ult := ultima_actividad_puntos(p_user);
  if v_saldo > 0 and v_ult < now() - interval '12 months' then
    insert into cupones_lealtad (user_id, tarjeta, nivel, tipo, titulo, estado, puntos, vence)
    values (p_user, 0, null, 'vencimiento', 'Puntos vencidos (12 meses sin consultas)', 'vencido', v_saldo, now());
  end if;
  for c in
    select x.* from citas x
     where x.user_id = p_user and x.estado <> 'cancelada'
       and estado_comision(x) = 'cobrable'
       and x.fecha > (now() - interval '12 months')::date
       and not exists (select 1 from sellos_lealtad s where s.cita_id = x.id)
     order by x.fecha, x.hora
  loop
    continue when exists (select 1 from sellos_lealtad s join citas y on y.id = s.cita_id
                           where s.user_id = p_user and s.doctor_id = c.doctor_id and abs(y.fecha - c.fecha) < 7);
    insert into sellos_lealtad (user_id, cita_id, doctor_id, origen, valor, tarjeta, vence, puntos)
    values (p_user, c.id, c.doctor_id, 'cita', 1, 1, c.fecha + interval '12 months', config_num('lealtad_puntos_consulta', 100)::int);
  end loop;
  -- cupones de consulta: usados si la cita se atendió; de vuelta si no se realizó
  update cupones_lealtad u set estado = 'usado'
    from citas x where u.cita_id = x.id and u.user_id = p_user and u.estado = 'reservado'
     and estado_comision(x) in ('cobrable','paciente_propio');
  update cupones_lealtad u set estado = 'disponible', cita_id = null
    from citas x where u.cita_id = x.id and u.user_id = p_user and u.estado = 'reservado'
     and (x.estado = 'cancelada' or estado_comision(x) = 'no_asistio');
  update cupones_lealtad set estado = 'vencido' where user_id = p_user and estado = 'disponible' and vence <= now();
end $$;
revoke all on function public.sumar_sellos(uuid) from public, anon, authenticated;

-- ---------- 3. Lo que ve el paciente ----------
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
    'ganados', coalesce((select sum(coalesce(puntos, round(valor * 100))) from sellos_lealtad where user_id = v_uid), 0)::int,
    'por_consulta', config_num('lealtad_puntos_consulta', 100)::int,
    'vencen', case when v_ult is null then null else v_ult + interval '12 months' end,
    'pct_consulta', config_num('lealtad_pct_consulta', 0.10),
    'ultimo', (select jsonb_build_object('puntos', coalesce(s.puntos, 100), 'doctor', d.nombre, 'fecha', y.fecha)
                 from sellos_lealtad s left join citas y on y.id = s.cita_id left join doctores d on d.id = s.doctor_id
                where s.user_id = v_uid order by s.ganado desc, y.fecha desc nulls last limit 1),
    'premios', (select jsonb_agg(jsonb_build_object('tipo', p.tipo, 'titulo', p.titulo, 'detalle', p.detalle, 'puntos', p.puntos, 'disponible', p.disponible)
                 order by p.puntos) from premios_puntos() p),
    'cupones', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'tipo', u.tipo, 'titulo', u.titulo, 'estado', u.estado,
                          'vence', u.vence, 'cita_id', u.cita_id, 'puntos', u.puntos) order by u.creado)
                 from cupones_lealtad u where u.user_id = v_uid and u.estado in ('disponible','reservado')), '[]'::jsonb),
    'historial', coalesce((select jsonb_agg(jsonb_build_object('fecha', z.f, 'puntos', z.pts, 'texto', z.t) order by z.f desc) from (
        select coalesce(y.inicio, s.ganado) as f, coalesce(s.puntos, 100) as pts, 'Consulta con ' || coalesce(d.nombre, 'tu médico') as t
          from sellos_lealtad s left join citas y on y.id = s.cita_id left join doctores d on d.id = s.doctor_id
         where s.user_id = v_uid
        union all
        select u.creado, -u.puntos, case when u.tipo = 'vencimiento' then u.titulo else 'Canjeaste: ' || u.titulo end
          from cupones_lealtad u where u.user_id = v_uid and u.puntos is not null
        order by 1 desc limit 15) z), '[]'::jsonb));
end $$;
revoke all on function public.mi_lealtad() from public, anon;
grant execute on function public.mi_lealtad() to authenticated;

-- ---------- 4. Canjear ----------
create or replace function public.canjear_puntos(p_tipo text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); p record;
begin
  if v_uid is null then perform hd_error('sin_sesion', 'Inicia sesión.'); end if;
  if not bandera('lealtad_activa') then perform hd_error('lealtad_apagada', 'Los puntos Saly aún no están activos.'); end if;
  perform sumar_sellos(v_uid);   -- toma el candado del usuario: dos canjes al mismo tiempo no gastan doble
  select * into p from premios_puntos() x where x.tipo = p_tipo;
  if not found then perform hd_error('premio_invalido', 'Ese premio no existe.'); end if;
  if not p.disponible then perform hd_error('premio_no_disponible', 'Ese premio estará disponible muy pronto.'); end if;
  if saldo_puntos(v_uid) < p.puntos then perform hd_error('puntos_insuficientes', 'Aún no tienes puntos suficientes para ese premio.'); end if;
  if (select count(*) from cupones_lealtad where user_id = v_uid and tipo = p_tipo and estado in ('disponible','reservado')) >= 2 then
    perform hd_error('demasiados_cupones', 'Ya tienes 2 de ese premio sin usar. Úsalos antes de canjear otro.');
  end if;
  insert into cupones_lealtad (user_id, tarjeta, nivel, tipo, titulo, puntos, vence)
  values (v_uid, 0, null, p.tipo, p.titulo, p.puntos, now() + interval '12 months');
  return mi_lealtad();
end $$;
revoke all on function public.canjear_puntos(text) from public, anon;
grant execute on function public.canjear_puntos(text) to authenticated;
