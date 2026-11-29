-- =====================================================================
-- PASO 2 · BORRA TODOS LOS REGISTROS DE PERSONAS. NO SE PUEDE DESHACER.
--
-- Borra: cuentas (correos y contraseñas), perfiles de pacientes, médicos,
-- citas, horarios ocupados, opiniones, verificaciones, cobros y movimientos
-- de comisiones, lista de espera y eventos de pagos.
--
-- NO borra: la estructura de la base, las reglas de seguridad, las funciones
-- ni la configuración (anticipo, membresías: siguen como estaban).
--
-- Después de correrlo, cualquiera puede registrarse de cero, incluso con el
-- mismo correo.
-- =====================================================================
begin;

truncate table
  public.citas,
  public.ocupados,
  public.resenas,
  public.revisiones_asistencia,
  public.movimientos_medico,
  public.cobros_medicos,
  public.verificaciones_medico,
  public.lista_espera,
  public.senales,
  public.stripe_eventos,
  public.doctores,
  public.medicos,
  public.perfiles
restart identity cascade;

delete from auth.users;

commit;

-- Comprobación: todo debe salir en 0, menos la configuración.
select 'cuentas' as que, count(*) as cuantos from auth.users
union all select 'perfiles', count(*) from public.perfiles
union all select 'médicos', count(*) from public.doctores
union all select 'citas', count(*) from public.citas
union all select 'configuración (se conserva)', count(*) from public.config_plataforma;
