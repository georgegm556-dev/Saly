-- =====================================================================
-- Saly · Actualización 18: "Médico destacado"
--   · El médico gana 1 punto por cada paciente NUEVO para Saly que agenda con su enlace y asiste
--     (el médico marca "asistió" y el paciente no dijo lo contrario). Cuentan los últimos 90 días.
--   · Con 3 puntos es Destacado: sale en el carrusel de Inicio (si tiene foto), primero en las búsquedas
--     de su especialidad y con insignia en su perfil.
--   · "Nuevo para Saly" = esa cita es la primera que el paciente agenda en Saly. Así no cuenta mandar
--     el enlace a pacientes que ya usan la app. No cuentan el propio médico ni sus asistentes.
--   · El equipo de Saly puede quitarle el destacado a un médico si detecta abuso.
-- Requiere la actualización 13. Se puede correr más de una vez. No borra datos.
-- =====================================================================

insert into public.config_plataforma (clave, valor) values ('destacado_meta', '3'::jsonb), ('destacado_dias', '90'::jsonb)
on conflict (clave) do nothing;

alter table public.doctores add column if not exists destacado_bloqueado boolean not null default false;

-- Pacientes nuevos que trajo el médico con su enlace, dentro de la ventana.
create or replace function public.traidos_por(p_doctor text)
returns table (user_id uuid, fecha date)
language sql stable security definer set search_path = public, pg_temp as $$
  select distinct on (c.user_id) c.user_id, c.fecha
    from citas c join doctores d on d.id = c.doctor_id
   where c.doctor_id = p_doctor
     and c.origen = 'enlace_medico' and c.estado <> 'cancelada'
     and c.asistencia_medico = 'asistio' and c.asistencia_paciente is distinct from 'no_asistio'
     and c.fecha between hoy_mx() - config_num('destacado_dias', 90)::int and hoy_mx()
     and c.user_id is distinct from d.user_id
     and not exists (select 1 from asistentes a where a.doctor_id = p_doctor and a.user_id = c.user_id)
     and not exists (select 1 from citas o where o.user_id = c.user_id and o.id <> c.id
                       and o.origen in ('app','enlace_medico') and o.creada <= c.creada)
   order by c.user_id, c.fecha desc
$$;
revoke all on function public.traidos_por(text) from public, anon, authenticated;

-- Lista pública: ids de los médicos destacados (visibles y sin bloqueo), los que más pacientes trajeron primero.
create or replace function public.medicos_destacados()
returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x.id order by x.n desc, x.id), '[]'::jsonb) from (
    select d.id, (select count(*) from traidos_por(d.id)) n
      from doctores d
     where d.verificado and d.tarjeta_ok and not d.suspendido and not d.destacado_bloqueado
  ) x where x.n >= config_num('destacado_meta', 3)
$$;
revoke all on function public.medicos_destacados() from public;
grant execute on function public.medicos_destacados() to anon, authenticated;

-- Lo que ve el médico en su panel.
create or replace function public.mi_destacado()
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare d doctores; v_meta int := config_num('destacado_meta', 3)::int; v_dias int := config_num('destacado_dias', 90)::int;
        v_n int; v_vence date;
begin
  select * into d from doctores where user_id = auth.uid();
  if not found then perform hd_error('no_medico', 'Esta cuenta no es de médico.'); end if;
  select count(*) into v_n from traidos_por(d.id);
  -- el día en que dejaría de serlo si no trae a nadie más: cuando salga de la ventana el paciente número "meta"
  select t.fecha + v_dias into v_vence from traidos_por(d.id) t order by t.fecha desc offset v_meta - 1 limit 1;
  return jsonb_build_object('puntos', v_n, 'meta', v_meta, 'dias', v_dias,
    'destacado', v_n >= v_meta and not d.destacado_bloqueado and d.verificado and d.tarjeta_ok and not d.suspendido,
    'bloqueado', d.destacado_bloqueado, 'tiene_foto', d.foto_url is not null,
    'hasta', case when v_n >= v_meta then v_vence end);
end $$;
revoke all on function public.mi_destacado() from public, anon;
grant execute on function public.mi_destacado() to authenticated;

-- Panel de Saly: quitar o devolver el destacado.
create or replace function public.admin_destacado(p_doctor text, p_bloquear boolean) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if not es_admin() then perform hd_error('no_admin', 'Solo el equipo de Saly puede hacer esto.'); end if;
  update doctores set destacado_bloqueado = p_bloquear where id = p_doctor;
  if not found then perform hd_error('medico_no_encontrado', 'No encontramos ese médico.'); end if;
end $$;
revoke all on function public.admin_destacado(text, boolean) from public, anon;
grant execute on function public.admin_destacado(text, boolean) to authenticated;

-- Revisión: debe salir  meta | 3  y  destacados | (número de médicos destacados hoy)
select 'meta' as que, valor::text as valor from public.config_plataforma where clave = 'destacado_meta'
union all select 'destacados', jsonb_array_length(public.medicos_destacados())::text;
