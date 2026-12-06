-- =====================================================================
-- Saly · Actualización 25: la tarjeta para comisiones deja de ser requisito para aparecer
--   · Mientras Stripe no esté instalado, un médico aparece en el directorio con solo tener su cédula aprobada.
--   · Interruptor: config_plataforma "tarjeta_requerida". Hoy está en false. Cuando Stripe esté listo:
--       update public.config_plataforma set valor = 'true' where clave = 'tarjeta_requerida';
--     y se vuelve a pedir la tarjeta para aparecer.
-- Requiere las actualizaciones 4, 7, 12, 14 y 18. Se puede correr más de una vez. No borra datos.
-- =====================================================================

insert into public.config_plataforma (clave, valor) values ('tarjeta_requerida', 'false'::jsonb)
  on conflict (clave) do nothing;

-- ¿Cumple con la tarjeta? Sí si la registró, o si hoy no se pide.
create or replace function public.tarjeta_cumple(p_ok boolean) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(p_ok, false) or not bandera('tarjeta_requerida')
$$;
revoke all on function public.tarjeta_cumple(boolean) from public;
grant execute on function public.tarjeta_cumple(boolean) to anon, authenticated;

-- Directorio público
drop policy if exists "doctores: directorio público" on public.doctores;
create policy "doctores: directorio público" on public.doctores for select to anon, authenticated
  using ((verificado and tarjeta_cumple(tarjeta_ok) and not suspendido) or user_id = auth.uid());

-- Las funciones que revisan si un médico está publicado usan la misma regla.
do $$
declare f text; v_def text; v_new text;
begin
  foreach f in array array['doctor_reservable(text)', 'admin_medicos(boolean)', 'admin_reportes(boolean)',
                           'medicos_destacados()', 'mi_destacado()'] loop
    v_def := pg_get_functiondef(('public.' || f)::regprocedure);
    v_new := replace(replace(v_def, 'not d.tarjeta_ok then', 'not tarjeta_cumple(d.tarjeta_ok) then'),
                     'd.tarjeta_ok and', 'tarjeta_cumple(d.tarjeta_ok) and');
    if v_new = v_def and position('tarjeta_cumple' in v_def) = 0 then
      raise exception 'No encontré la regla de la tarjeta en %', f;
    end if;
    if v_new <> v_def then execute v_new; end if;
  end loop;
end $$;

-- Revisión: deben salir tarjeta_requerida = false y las 5 funciones con la regla nueva
select 'tarjeta_requerida' as que, valor::text from public.config_plataforma where clave = 'tarjeta_requerida'
union all
select 'funciones con la regla nueva', count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname in ('doctor_reservable','admin_medicos','admin_reportes','medicos_destacados','mi_destacado')
   and pg_get_functiondef(p.oid) like '%tarjeta_cumple(d.tarjeta_ok)%';
