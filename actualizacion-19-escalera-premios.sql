-- =====================================================================
-- Saly · Actualización 19: premios en escalera (cada nivel abre algo nuevo)
--    50 puntos  → 10% en un e-book (lo paga Saly)
--   100 puntos  → 10% en tu próxima consulta, hasta $150 (lo paga Saly)
--   150 puntos  → 50% en un mes de membresía Plus (se activa cuando se vendan membresías)
-- Requiere la actualización 17. Se puede correr más de una vez. No borra datos.
-- =====================================================================
create or replace function public.premios_puntos()
returns table (tipo text, titulo text, detalle text, puntos int, disponible boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select * from (values
    ('ebook10',     '10% en un e-book', 'En cualquier e-book escrito por los médicos de Saly. Lo paga Saly.', 50, bandera('ebooks_venta_activa')),
    ('consulta10',  round(config_num('lealtad_pct_consulta', 0.10) * 100)::int || '% en tu próxima consulta',
                    'Hasta $' || config_num('lealtad_tope_consulta', 150)::int || '. Lo paga Saly: tu médico recibe su precio completo.', 100, true),
    ('membresia50', '50% en un mes de membresía Plus', 'Muy pronto.', 150, false)
  ) as x(tipo, titulo, detalle, puntos, disponible)
$$;
revoke all on function public.premios_puntos() from public, anon, authenticated;

-- Revisión: deben salir los 3 premios en orden 50, 100, 150
select tipo, puntos || ' puntos: ' || titulo as premio from public.premios_puntos() order by puntos;
