-- =====================================================================
-- Saly · Actualización 20: los e-books también dan puntos
--   · 1 punto por cada $20 que el paciente paga por un e-book (sobre lo pagado, después de descuentos).
--     Ej.: $49 → 2 puntos · $199 → 9 puntos · $499 → 24 puntos.
--   · No da puntos: un e-book de regalo ($0), la compra de un e-book propio (el autor) ni una compra
--     reembolsada (si se reembolsa, sus puntos se quitan).
--   · Comprar un e-book cuenta como actividad: los puntos vencen tras 12 meses sin consultas ni compras.
-- Requiere las actualizaciones 15 y 19. Se puede correr más de una vez. No borra datos.
-- =====================================================================

insert into public.config_plataforma (clave, valor) values ('lealtad_pesos_por_punto', '20'::jsonb)
on conflict (clave) do nothing;

alter table public.sellos_lealtad add column if not exists compra_id uuid unique references public.compras_ebook(id) on delete cascade;

-- ---------- 1. Sumar puntos de consultas y de e-books ----------
create or replace function public.sumar_sellos(p_user uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare c record; k record; v_saldo int; v_ult timestamptz; v_pts int;
begin
  if not bandera('lealtad_activa') then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('lealtad:' || p_user::text, 0));
  -- vencen si pasaron 12 meses sin actividad
  v_saldo := saldo_puntos(p_user); v_ult := ultima_actividad_puntos(p_user);
  if v_saldo > 0 and v_ult < now() - interval '12 months' then
    insert into cupones_lealtad (user_id, tarjeta, nivel, tipo, titulo, estado, puntos, vence)
    values (p_user, 0, null, 'vencimiento', 'Puntos vencidos (12 meses sin actividad)', 'vencido', v_saldo, now());
  end if;
  -- consultas atendidas (máximo 1 por médico cada 7 días)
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
    values (p_user, c.id, c.doctor_id, 'cita', 1, 1, c.fecha + interval '12 months', config_num('lealtad_puntos_consulta', 10)::int);
  end loop;
  -- e-books pagados: 1 punto por cada $20 pagados (no los propios)
  for k in
    select x.* from compras_ebook x join doctores d on d.id = x.doctor_id
     where x.user_id = p_user and x.estado = 'pagada' and x.total > 0
       and x.pagada_en > now() - interval '12 months'
       and d.user_id is distinct from p_user
       and not exists (select 1 from sellos_lealtad s where s.compra_id = x.id)
  loop
    v_pts := floor(k.total / greatest(config_num('lealtad_pesos_por_punto', 20), 1))::int;
    continue when v_pts <= 0;
    insert into sellos_lealtad (user_id, compra_id, doctor_id, origen, valor, tarjeta, vence, puntos, ganado)
    values (p_user, k.id, k.doctor_id, 'compra', 1, 1, k.pagada_en + interval '12 months', v_pts, k.pagada_en);
  end loop;
  -- compra reembolsada: se quitan sus puntos
  delete from sellos_lealtad s using compras_ebook x
   where s.compra_id = x.id and s.user_id = p_user and x.estado = 'reembolsada';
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

-- ---------- 2. Lo que ve el paciente (historial dice de dónde vino cada punto) ----------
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
    'vencen', case when v_ult is null then null else v_ult + interval '12 months' end,
    'pct_consulta', config_num('lealtad_pct_consulta', 0.10), 'monto_consulta', config_num('lealtad_monto_consulta', 50)::int,
    'tope_consulta', config_num('lealtad_tope_consulta', 150)::int,
    'ultimo', (select jsonb_build_object('puntos', coalesce(s.puntos, 10), 'doctor', d.nombre, 'fecha', coalesce(y.fecha, s.ganado::date),
                                         'tipo', case when s.compra_id is not null then 'ebook' else 'consulta' end, 'ebook', e.titulo)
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
               case when s.compra_id is not null then 'E-book: ' || coalesce(e.titulo, 'compra')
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

-- Revisión: debe salir  pesos_por_punto | 20
select 'pesos_por_punto' as que, valor::text as valor from public.config_plataforma where clave = 'lealtad_pesos_por_punto';
