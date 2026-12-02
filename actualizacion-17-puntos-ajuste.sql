-- =====================================================================
-- Saly · Actualización 17: ajuste de los Puntos Saly
--   · 10 puntos por consulta atendida (antes 100). Los puntos que ya existían se dividen entre 10,
--     así nadie gana ni pierde.
--   · Premio de consulta: 10% en la próxima consulta, con tope de $150, a los 100 puntos (10 consultas).
--     Lo paga Saly. Como la comisión también es 10%, Saly nunca pierde dinero en ninguna cita.
--   · Premio de e-book: 10% a los 50 puntos. Lo paga Saly: el médico autor siempre cobra el 70%
--     del precio completo del e-book, aunque el paciente use un descuento (de puntos o de socio).
--   · Membresía: 25% en un mes de Plus a los 100 puntos (se activará cuando se vendan membresías).
--   · Ya no se ofrecen "15% en e-book" ni "e-book de regalo". Los que alguien ya haya canjeado
--     se siguen respetando.
-- Requiere la actualización 16. Se puede correr más de una vez. No borra datos.
-- =====================================================================

insert into public.config_plataforma (clave, valor) values ('lealtad_monto_consulta', '50'::jsonb), ('lealtad_tope_consulta', '150'::jsonb)
on conflict (clave) do nothing;
update public.config_plataforma set valor = '10'::jsonb where clave = 'lealtad_puntos_consulta';

-- ---------- 1. Pasar los puntos existentes a la nueva escala (solo una vez) ----------
do $$
begin
  if not exists (select 1 from public.config_plataforma where clave = 'puntos_escala_10') then
    update public.sellos_lealtad set puntos = round(coalesce(puntos, valor * 100) / 10.0);
    update public.cupones_lealtad set puntos = round(puntos / 10.0) where puntos is not null;
    insert into public.config_plataforma (clave, valor) values ('puntos_escala_10', 'true'::jsonb);
  end if;
end $$;

-- Saldo y totales ya no suponen 100 por sello antiguo.
create or replace function public.saldo_puntos(p_user uuid) returns integer
language sql stable security definer set search_path = public, pg_temp as $$
  select (coalesce((select sum(coalesce(puntos, round(valor * 10))) from sellos_lealtad where user_id = p_user), 0)
        - coalesce((select sum(puntos) from cupones_lealtad where user_id = p_user and puntos is not null), 0))::int
$$;
revoke all on function public.saldo_puntos(uuid) from public, anon, authenticated;

-- ---------- 2. Premios ----------
create or replace function public.premios_puntos()
returns table (tipo text, titulo text, detalle text, puntos int, disponible boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select * from (values
    ('consulta10',  round(config_num('lealtad_pct_consulta', 0.10) * 100)::int || '% en tu próxima consulta',
                    'Hasta $' || config_num('lealtad_tope_consulta', 150)::int || '. Lo paga Saly: tu médico recibe su precio completo.', 100, true),
    ('ebook10',     '10% en un e-book', 'En cualquier e-book escrito por los médicos de Saly. Lo paga Saly.', 50, bandera('ebooks_venta_activa')),
    ('membresia25', '25% en un mes de membresía Plus', 'Muy pronto.', 100, false)
  ) as x(tipo, titulo, detalle, puntos, disponible)
$$;
revoke all on function public.premios_puntos() from public, anon, authenticated;

-- ---------- 3. Usar el premio en una cita: 10% con tope de $150 ----------
create or replace function public.usar_cupon(p_cita uuid, p_cupon uuid) returns public.citas
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); c citas; u cupones_lealtad; v_desc int;
begin
  if v_uid is null then perform hd_error('sin_sesion', 'Inicia sesión.'); end if;
  if not bandera('lealtad_activa') then perform hd_error('lealtad_apagada', 'Los puntos Saly aún no están activos.'); end if;
  select * into c from citas where id = p_cita and user_id = v_uid for update;
  if not found then perform hd_error('cita_no_encontrada', 'No encontramos esa cita.'); end if;
  if c.estado <> 'confirmada' or c.inicio <= now() or c.liquidada then perform hd_error('cita_cerrada', 'Esta cita ya no admite descuentos.'); end if;
  if c.origen <> 'app' then perform hd_error('cupon_solo_app', 'El descuento aplica en citas agendadas desde Saly.'); end if;
  if c.cubierta then perform hd_error('cita_cubierta', 'Esta cita ya está cubierta por tu membresía.'); end if;
  if c.descuento > 0 then perform hd_error('ya_tiene_descuento', 'Esta cita ya tiene un descuento.'); end if;
  select * into u from cupones_lealtad where id = p_cupon and user_id = v_uid for update;
  if not found or u.tipo not in ('consulta10','consulta50') or u.estado <> 'disponible' or u.vence <= now() then
    perform hd_error('cupon_invalido', 'Ese cupón no está disponible.');
  end if;
  v_desc := case u.tipo when 'consulta50' then least(config_num('lealtad_monto_consulta', 50)::int, c.precio)
                        else least(round(c.precio * config_num('lealtad_pct_consulta', 0.10)), config_num('lealtad_tope_consulta', 150)::int) end;
  update cupones_lealtad set estado = 'reservado', cita_id = c.id where id = u.id;
  update citas set descuento = v_desc,
         anticipo = case when anticipo_estado = 'pendiente' then least(anticipo, greatest(precio - v_desc, 0)) else anticipo end,
         reglas = reglas || jsonb_build_object('cupon', u.id, 'descuento', v_desc, 'paga_descuento', 'saly')
   where id = c.id returning * into c;
  return c;
end $$;
revoke all on function public.usar_cupon(uuid, uuid) from public, anon;
grant execute on function public.usar_cupon(uuid, uuid) to authenticated;

-- ---------- 4. E-books: el autor cobra el 70% del precio completo; el descuento lo absorbe Saly ----------
-- Se ajusta la fórmula dentro de las tres funciones que calculan lo del autor (sin reescribirlas).
do $$
declare f text; def text; nuevo text;
begin
  foreach f in array array['public.mis_ebooks()', 'public.resumen_comisiones(date,date)', 'public.mis_ventas_ebook(date,date)'] loop
    def := pg_get_functiondef(f::regprocedure);
    nuevo := regexp_replace(def, '(\w+)\.total \* \(1 - \1\.comision_pct\)', '\1.precio * (1 - \1.comision_pct)', 'g');
    if nuevo <> def then execute nuevo; end if;
  end loop;
end $$;

-- ---------- 5. Lo que ve el paciente: agrega el monto del premio de consulta ----------
do $$
declare def text;
begin
  def := pg_get_functiondef('public.mi_lealtad()'::regprocedure);
  if position('tope_consulta' in def) = 0 then
    def := replace(def, $a$, 'monto_consulta', config_num('lealtad_monto_consulta', 50)::int$a$, '');
    execute replace(replace(def,
      $a$'pct_consulta', config_num('lealtad_pct_consulta', 0.10),$a$,
      $a$'pct_consulta', config_num('lealtad_pct_consulta', 0.10), 'monto_consulta', config_num('lealtad_monto_consulta', 50)::int, 'tope_consulta', config_num('lealtad_tope_consulta', 150)::int,$a$),
      $a$coalesce(puntos, round(valor * 100))$a$, $a$coalesce(puntos, round(valor * 10))$a$);
  end if;
end $$;

-- Revisión: deben salir 4 renglones (10 por consulta y los 3 premios)
select 'por_consulta' as que, valor::text as valor from public.config_plataforma where clave = 'lealtad_puntos_consulta'
union all select tipo, puntos || ' puntos: ' || titulo || ' · ' || detalle from public.premios_puntos();
