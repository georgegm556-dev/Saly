-- =====================================================================
-- Saly · Actualización 21: la fecha de cada opinión en hora de México
-- (antes usaba la hora de Londres: de noche salía con fecha del día siguiente).
-- Se puede correr más de una vez. No borra datos.
-- =====================================================================
alter table public.resenas alter column fecha set default public.hoy_mx();

-- Revisión: debe salir  default | hoy_mx()
select 'default' as que, column_default as valor from information_schema.columns
 where table_schema = 'public' and table_name = 'resenas' and column_name = 'fecha';
