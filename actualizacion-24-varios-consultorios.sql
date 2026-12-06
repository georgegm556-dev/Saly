-- =====================================================================
-- Saly · Actualización 24: médicos con más de un consultorio
--   · El consultorio principal sigue en las columnas de siempre (hospital, consultorio, dirección,
--     colonia, días y horas). Hasta 3 consultorios más van en "sedes", cada uno con sus días y horas.
--   · Un mismo día y hora no puede estar en dos consultorios.
--   · Cada cita guarda en qué consultorio es ("lugar"), para el paciente, su recordatorio y la recepción.
-- Requiere las actualizaciones 13 y 22. Se puede correr más de una vez. No borra datos.
-- =====================================================================

alter table public.doctores add column if not exists sedes jsonb not null default '[]'::jsonb;
grant select (sedes) on public.doctores to anon, authenticated;
grant insert (sedes), update (sedes) on public.doctores to authenticated;

-- ---------- 1. Revisar y limpiar los consultorios extra ----------
create or replace function public.doctores_sedes_limpia() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare s jsonb; v_out jsonb := '[]'::jsonb; v_ids text[] := '{}'; v_usados text[] := '{}'; v_dia int; v_h text; v_id text; n int := 0;
        v_hosp text; v_cons text; v_dir text; v_zona text; v_dias jsonb; v_horas jsonb;
begin
  if jsonb_typeof(coalesce(new.sedes, '[]'::jsonb)) <> 'array' then perform hd_error('sedes_invalidas', 'Revisa tus consultorios.'); end if;
  if jsonb_array_length(coalesce(new.sedes, '[]'::jsonb)) > 3 then perform hd_error('sedes_demasiadas', 'Puedes registrar hasta 4 consultorios.'); end if;
  -- los horarios del consultorio principal
  for v_dia in select (x)::int from jsonb_array_elements_text(coalesce(new.dias, '[]'::jsonb)) x loop
    for v_h in select x from jsonb_array_elements_text(coalesce(new.horas, '[]'::jsonb)) x loop
      v_usados := v_usados || (v_dia || '|' || v_h);
    end loop;
  end loop;
  for s in select * from jsonb_array_elements(coalesce(new.sedes, '[]'::jsonb)) loop
    n := n + 1;
    v_id := coalesce(nullif(s->>'id', ''), 'c' || n);
    if v_id !~ '^[a-z0-9]{1,12}$' or v_id = 'p' or v_id = any(v_ids) then v_id := 'c' || n || substr(md5(random()::text), 1, 4); end if;
    v_ids := v_ids || v_id;
    v_hosp := nullif(btrim(coalesce(s->>'hospital', '')), '');
    v_cons := btrim(coalesce(s->>'consultorio', ''));
    v_dir  := btrim(coalesce(s->>'direccion', ''));
    v_zona := btrim(coalesce(s->>'zona', ''));
    if char_length(v_cons) not between 1 and 120 or char_length(v_dir) not between 5 and 200
       or char_length(v_zona) not between 2 and 60 or char_length(coalesce(v_hosp, '')) > 120 then
      perform hd_error('sede_incompleta', 'A tu consultorio ' || (n + 1) || ' le falta el consultorio, la colonia o la dirección.');
    end if;
    select coalesce(jsonb_agg(distinct (x)::int), '[]'::jsonb) into v_dias
      from jsonb_array_elements_text(coalesce(s->'dias', '[]'::jsonb)) x where x ~ '^[0-6]$';
    select coalesce(jsonb_agg(distinct x order by x), '[]'::jsonb) into v_horas
      from jsonb_array_elements_text(coalesce(s->'horas', '[]'::jsonb)) x where x ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$';
    if jsonb_array_length(v_dias) = 0 or jsonb_array_length(v_horas) = 0 or jsonb_array_length(v_horas) > 60 then
      perform hd_error('sede_sin_horario', 'Elige los días y el horario de tu consultorio ' || (n + 1) || '.');
    end if;
    for v_dia in select (x)::int from jsonb_array_elements_text(v_dias) x loop
      for v_h in select x from jsonb_array_elements_text(v_horas) x loop
        if (v_dia || '|' || v_h) = any(v_usados) then
          perform hd_error('sedes_se_cruzan', 'Tu consultorio ' || (n + 1) || ' se cruza con otro el mismo día y hora. Cada horario debe estar en un solo consultorio.');
        end if;
        v_usados := v_usados || (v_dia || '|' || v_h);
      end loop;
    end loop;
    v_out := v_out || jsonb_build_array(jsonb_build_object('id', v_id, 'hospital', v_hosp, 'consultorio', v_cons,
               'direccion', v_dir, 'zona', v_zona, 'dias', v_dias, 'horas', v_horas));
  end loop;
  new.sedes := v_out;
  return new;
end $$;
revoke all on function public.doctores_sedes_limpia() from public, anon, authenticated;
drop trigger if exists doctores_sedes on public.doctores;
create trigger doctores_sedes before insert or update of sedes, dias, horas on public.doctores
  for each row execute function public.doctores_sedes_limpia();

-- ¿En qué consultorio cae este día y hora? (null si no está en ningún horario)
create or replace function public.sede_de(d doctores, p_fecha date, p_hora text) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select case
    when d.dias @> to_jsonb(extract(dow from p_fecha)::int) and d.horas ? p_hora then
      jsonb_build_object('id', 'p', 'hospital', d.hospital, 'consultorio', d.consultorio, 'direccion', d.direccion, 'zona', d.zona)
    else (select s from jsonb_array_elements(coalesce(d.sedes, '[]'::jsonb)) s
           where (s->'dias') @> to_jsonb(extract(dow from p_fecha)::int) and (s->'horas') ? p_hora limit 1)
  end
$$;
revoke all on function public.sede_de(doctores, date, text) from public, anon, authenticated;

-- ---------- 2. La agenda acepta los horarios de todos los consultorios ----------
create or replace function public.validar_agenda(d doctores, p_servicio text, p_fecha date, p_hora text, p_modalidad text,
                                                 out serv jsonb, out inicio timestamptz, out fin timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_min int; v_dias int := coalesce(nullif(current_setting('saly.ventana', true), '')::int, dias_agenda(auth.uid()));
begin
  select s into serv from jsonb_array_elements(d.servicios) s where s->>'id' = p_servicio limit 1;
  if serv is null then perform hd_error('servicio_invalido', 'Ese servicio no existe para este profesional.'); end if;
  if coalesce((serv->>'p')::int, -1) < 0 then perform hd_error('servicio_invalido', 'Servicio sin precio.'); end if;
  if not (d.modos ? p_modalidad) then perform hd_error('modalidad_invalida', 'El profesional no ofrece esa modalidad.'); end if;
  if p_hora !~ '^[0-9]{2}:[0-9]{2}$' then perform hd_error('fuera_de_agenda', 'Ese horario no está en la agenda.'); end if;
  if sede_de(d, p_fecha, p_hora) is null then perform hd_error('fuera_de_agenda', 'Ese horario no está en la agenda.'); end if;
  inicio := inicio_cita(p_fecha, p_hora);
  if inicio <= now() then perform hd_error('fuera_de_agenda', 'Ese horario ya pasó.'); end if;
  if p_fecha >= hoy_mx() + v_dias then
    perform hd_error('fuera_de_ventana', 'Puedes reservar hasta ' || v_dias || ' días antes.');
  end if;
  v_min := coalesce(nullif(serv->>'min', '')::int, 30);
  if v_min < 5 or v_min > 480 then v_min := 30; end if;
  fin := inicio + make_interval(mins => v_min);
end $$;
revoke all on function public.validar_agenda(doctores, text, date, text, text) from public, anon, authenticated;

-- ---------- 3. Cada cita guarda su consultorio ----------
alter table public.citas add column if not exists sede text;
alter table public.citas add column if not exists lugar text;

create or replace function public.cita_lugar() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare d doctores; s jsonb;
begin
  select * into d from doctores where id = new.doctor_id;
  if not found then return new; end if;
  s := sede_de(d, new.fecha, new.hora);
  if s is null then s := jsonb_build_object('id', 'p', 'hospital', d.hospital, 'consultorio', d.consultorio, 'direccion', d.direccion, 'zona', d.zona); end if;
  new.sede := s->>'id';
  new.lugar := case when new.modalidad = 'Videoconsulta' then null else
    nullif(concat_ws(', ', nullif(concat_ws(' · ', nullif(s->>'hospital', ''), nullif(s->>'consultorio', '')), ''), nullif(s->>'direccion', '')), '') end;
  return new;
end $$;
revoke all on function public.cita_lugar() from public, anon, authenticated;
drop trigger if exists citas_lugar on public.citas;
create trigger citas_lugar before insert or update of fecha, hora, modalidad on public.citas
  for each row execute function public.cita_lugar();

-- Citas próximas que ya existían: se les anota su consultorio.
update public.citas c set fecha = c.fecha where c.fecha >= public.hoy_mx() and c.lugar is null and c.estado <> 'cancelada';

-- ---------- 4. Recepción: ve los consultorios de la agenda y en cuál es cada cita ----------
create or replace function public.mis_agendas() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x->>'nombre'), '[]'::jsonb) from (
    select jsonb_build_object('doctor_id', d.id, 'nombre', d.nombre, 'especialidad', d.especialidad, 'permiso', 'medico',
                              'servicios', d.servicios, 'modos', d.modos, 'dias', d.dias, 'horas', d.horas, 'sedes', d.sedes,
                              'hospital', d.hospital, 'consultorio', d.consultorio, 'direccion', d.direccion, 'zona', d.zona) x
      from medicos m join doctores d on d.id = m.doctor_id where m.user_id = auth.uid()
    union all
    select jsonb_build_object('doctor_id', d.id, 'nombre', d.nombre, 'especialidad', d.especialidad, 'permiso', a.permiso,
                              'servicios', d.servicios, 'modos', d.modos, 'dias', d.dias, 'horas', d.horas, 'sedes', d.sedes,
                              'hospital', d.hospital, 'consultorio', d.consultorio, 'direccion', d.direccion, 'zona', d.zona, 'yo', a.nombre)
      from asistentes a join doctores d on d.id = a.doctor_id where a.user_id = auth.uid()
  ) s
$$;

create or replace function public.agenda_citas(p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then perform hd_error('sin_sesion', 'Inicia sesión.'); end if;
  if p_hasta < p_desde or p_hasta - p_desde > 62 then perform hd_error('rango_invalido', 'Rango de fechas no válido.'); end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', c.id, 'doctor_id', c.doctor_id, 'fecha', c.fecha, 'hora', c.hora, 'inicio', c.inicio, 'fin', c.fin,
      'modalidad', c.modalidad, 'paciente', c.paciente, 'servicio', c.servicio, 'estado', c.estado, 'origen', c.origen,
      'contacto', c.contacto, 'asistencia', c.asistencia_medico, 'precio', c.precio, 'descuento', coalesce(c.descuento, 0),
      'cubierta', c.cubierta, 'anticipo', case when c.anticipo_estado = 'pagado' then c.anticipo else 0 end,
      'folio', c.folio, 'verificado', c.paciente_verificado, 'foto', c.paciente_foto, 'sede', c.sede, 'lugar', c.lugar,
      -- el motivo es información clínica: solo lo ve el médico
      'motivo', case when exists (select 1 from medicos m where m.user_id = auth.uid() and m.doctor_id = c.doctor_id) then c.motivo end)
      order by c.inicio)
    from citas c
   where c.fecha between p_desde and p_hasta and puede_agenda(c.doctor_id, 'ver')), '[]'::jsonb);
end $$;

-- Revisión: debe salir  columna sedes | jsonb
select 'columna sedes' as que, data_type as valor from information_schema.columns
 where table_schema = 'public' and table_name = 'doctores' and column_name = 'sedes';
