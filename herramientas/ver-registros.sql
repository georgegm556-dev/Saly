-- PASO 1 · Solo mira cuántos registros hay. No borra nada.
select 'cuentas (correos registrados)' as que, count(*) as cuantos from auth.users
union all select 'perfiles de pacientes', count(*) from public.perfiles
union all select 'médicos', count(*) from public.doctores
union all select 'citas', count(*) from public.citas
union all select 'opiniones', count(*) from public.resenas
union all select 'lista de espera de membresía', count(*) from public.lista_espera
union all select 'revisiones de verificación', count(*) from public.verificaciones_medico
union all select 'cobros a médicos', count(*) from public.cobros_medicos
union all select 'configuración (NO se borra)', count(*) from public.config_plataforma;
