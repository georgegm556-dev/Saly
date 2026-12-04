-- =====================================================================
-- Saly · Actualización 23: premios de puntos para quien ya tiene membresía
--   · E-book (50 puntos): quien tiene membresía (Plus o Familiar) ya tiene 20% en todos los e-books y
--     los descuentos no se suman. Ya no puede canjear ese premio (no gasta puntos en algo que no usaría);
--     sus puntos siguen juntándose para la consulta (100) y la membresía (150).
--   · Membresía (150 puntos): vale lo mismo para todos, la mitad de un mes de Plus ($75):
--     con Plus o Familiar se descuenta de su siguiente cobro; sin membresía, su primer mes de Plus a mitad.
--     Sigue "Muy pronto" hasta que se activen los cobros de membresías.
-- Requiere las actualizaciones 16 y 19. Se puede correr más de una vez. No borra datos.
-- =====================================================================

insert into public.config_plataforma (clave, valor) values ('lealtad_monto_membresia', '75'::jsonb)
on conflict (clave) do nothing;

create or replace function public.premios_puntos()
returns table (tipo text, titulo text, detalle text, puntos int, disponible boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select * from (values
    ('ebook10',     '10% en un e-book', 'En cualquier e-book escrito por los médicos de Saly. Lo paga Saly.', 50, bandera('ebooks_venta_activa')),
    ('consulta10',  round(config_num('lealtad_pct_consulta', 0.10) * 100)::int || '% en tu próxima consulta',
                    'Hasta $' || config_num('lealtad_tope_consulta', 150)::int || '. Lo paga Saly: tu médico recibe su precio completo.', 100, true),
    ('membresia50', '50% en un mes de membresía Plus',
                    'Con membresía: $' || config_num('lealtad_monto_membresia', 75)::int
                    || ' menos en tu siguiente cobro. Sin ella: tu primer mes de Plus a mitad de precio.', 150, false)
  ) as x(tipo, titulo, detalle, puntos, disponible)
$$;
revoke all on function public.premios_puntos() from public, anon, authenticated;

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
  if p.tipo like 'ebook%' and es_socio(v_uid) then
    perform hd_error('ya_tienes_descuento', 'Con tu membresía ya tienes 20% en todos los e-books. Guarda tus puntos para otro premio.');
  end if;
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

-- Revisión: debe salir el premio de membresía con "$75 menos en tu siguiente cobro"
select tipo, puntos || ' puntos: ' || detalle as premio from public.premios_puntos() where tipo = 'membresia50';
