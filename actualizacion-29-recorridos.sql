-- =====================================================================================
-- Saly · Actualización 29 · Integridad de agenda, servicios, identidad histórica y datos clínicos (dic 2026)
-- Requiere: 1–28. Se puede correr más de una vez. No borra datos ni columnas.
--
--   F02/F03  Servicios: identificadores estables que nunca se reutilizan y precios en pesos enteros (100–50,000),
--            validados en el servidor; los servicios retirados quedan registrados para que las citas los conserven.
--   F35      Agenda por intervalo completo: el servicio entero debe caber en un bloque continuo de horarios
--            (respeta descansos y fin de jornada). La exclusión de solapamientos (actualización 7) sigue intacta.
--   F40      Identidad histórica: cada cita guarda nombre y especialidad del profesional al reservarse.
--   F09      Recepción: centro_cita ya no entrega indicaciones clínicas ni el detalle del seguimiento a quien
--            no es el paciente o el profesional titular (recepción y administración ven solo lo administrativo).
--   F41      Solo videoconsulta: zona y dirección dejan de ser obligatorias si el perfil no atiende en consultorio.
--   Banderas Capacidad por VALOR: esquema_version = 29 y recorrido_activo (apagado). La sola existencia de una clave
--            ya no enciende nada. «propuestas_cambio» no se crea aquí: activarla es un paso explícito.
--
-- Reversión sin borrar datos: ver RECORRIDOS-QA.md («Reversión»).
-- =====================================================================================

insert into public.config_plataforma (clave, valor) values ('esquema_version', '29'::jsonb)
on conflict (clave) do update set valor = excluded.valor
 where coalesce((public.config_plataforma.valor #>> '{}')::int, 0) < 29;
insert into public.config_plataforma (clave, valor) values ('recorrido_activo', 'false'::jsonb)
on conflict (clave) do nothing;

-- ---------- 1. Servicios: identificadores estables y precios exactos (F02, F03) ----------
alter table public.doctores add column if not exists servicios_retirados jsonb not null default '[]'::jsonb;

create or replace function public.validar_servicios() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare s jsonb; v_ids text[] := '{}'; v_id text; v_p jsonb; v_ret jsonb := '[]'::jsonb;
begin
  if tg_op = 'INSERT' then new.servicios_retirados := '[]'::jsonb;
  else
    v_ret := coalesce(old.servicios_retirados, '[]'::jsonb);
    new.servicios_retirados := v_ret;                  -- nadie lo edita a mano
    if new.servicios is not distinct from old.servicios then return new; end if;
  end if;
  if jsonb_typeof(new.servicios) <> 'array' or jsonb_array_length(new.servicios) = 0 then
    perform hd_error('servicio_invalido', 'Agrega al menos un servicio con su precio.');
  end if;
  if jsonb_array_length(new.servicios) > 8 then perform hd_error('servicio_invalido', 'Máximo 8 servicios.'); end if;
  for s in select x from jsonb_array_elements(new.servicios) x loop
    v_id := s->>'id';
    if v_id is null or v_id !~ '^s[0-9a-z]{1,24}$' then perform hd_error('servicio_invalido', 'Un servicio no tiene identificador válido.'); end if;
    if v_id = any(v_ids) then perform hd_error('servicio_duplicado', 'Dos servicios tienen el mismo identificador.'); end if;
    v_ids := v_ids || v_id;
    if char_length(btrim(coalesce(s->>'n', ''))) not between 3 and 120 then perform hd_error('servicio_invalido', 'Cada servicio necesita un nombre de 3 a 120 caracteres.'); end if;
    v_p := s->'p';
    -- Pesos enteros: 900 sí; 900.5, "900", nulos o negativos no. No se reinterpreta nada.
    if v_p is null or jsonb_typeof(v_p) <> 'number' or (v_p::text)::numeric <> trunc((v_p::text)::numeric)
       or (v_p::text)::numeric not between 100 and 50000 then
      perform hd_error('precio_invalido', 'El precio debe ser un número entero de pesos entre 100 y 50,000.');
    end if;
    -- Sin «min» vale 30 (como en la agenda); si viene, debe ser una duración del catálogo.
    if s ? 'min' and coalesce(nullif(s->>'min', '')::int, 0) not in (15, 20, 30, 40, 45, 50, 60, 90) then perform hd_error('servicio_invalido', 'Duración de servicio no válida.'); end if;
    if tg_op = 'UPDATE' and v_ret @> jsonb_build_array(jsonb_build_object('id', v_id))
       and not (old.servicios @> jsonb_build_array(jsonb_build_object('id', v_id))) then
      perform hd_error('servicio_id_reutilizado', 'Ese identificador perteneció a un servicio retirado y no se reutiliza.');
    end if;
  end loop;
  -- Los servicios que desaparecen quedan registrados (las citas y seguimientos conservan su nombre y precio propios).
  if tg_op = 'UPDATE' then
    for s in select x from jsonb_array_elements(coalesce(old.servicios, '[]'::jsonb)) x loop
      if not (s->>'id' = any(v_ids)) and not (v_ret @> jsonb_build_array(jsonb_build_object('id', s->>'id'))) then
        v_ret := v_ret || jsonb_build_array(jsonb_build_object('id', s->>'id', 'n', s->>'n', 'p', s->'p', 'min', s->'min', 'retirado', now()));
      end if;
    end loop;
    new.servicios_retirados := v_ret;
  end if;
  return new;
end $$;
revoke all on function public.validar_servicios() from public, anon, authenticated;
drop trigger if exists doctores_servicios on public.doctores;
create trigger doctores_servicios before insert or update on public.doctores
  for each row execute function public.validar_servicios();

-- ---------- 2. Agenda por intervalo completo (F35) ----------
-- El servicio [hora, hora + duración) debe quedar dentro de un bloque continuo de la lista de horarios del consultorio
-- que atiende ese día y hora. El paso del bloque es la menor separación entre horarios (30 min si solo hay uno).
create or replace function public.bloque_cubre(d doctores, p_fecha date, p_hora text, p_min int) returns boolean
language plpgsql stable set search_path = public, pg_temp as $$
declare s jsonb; hs jsonb; ms int[]; v_paso int; h int; t int;
begin
  s := sede_de(d, p_fecha, p_hora);
  if s is null then return false; end if;
  hs := case when s->>'id' = 'p' then d.horas else s->'horas' end;
  select array_agg(m order by m) into ms from (
    select distinct split_part(x, ':', 1)::int * 60 + split_part(x, ':', 2)::int as m
      from jsonb_array_elements_text(coalesce(hs, '[]'::jsonb)) x where x ~ '^[0-9]{2}:[0-9]{2}$') z;
  if ms is null then return false; end if;
  select min(b - a) into v_paso from (select ms[i] a, ms[i + 1] b from generate_subscripts(ms, 1) i where i < array_length(ms, 1)) z where b > a;
  v_paso := coalesce(v_paso, 30);
  h := split_part(p_hora, ':', 1)::int * 60 + split_part(p_hora, ':', 2)::int;
  t := h;
  while t < h + p_min loop
    if not (t = any(ms)) then return false; end if;
    t := t + v_paso;
  end loop;
  return true;
end $$;
revoke all on function public.bloque_cubre(doctores, date, text, int) from public, anon, authenticated;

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
  if not bloque_cubre(d, p_fecha, p_hora, v_min) then
    perform hd_error('no_cabe_en_bloque', 'El servicio dura más que el horario continuo disponible a esa hora.');
  end if;
  fin := inicio + make_interval(mins => v_min);
end $$;
revoke all on function public.validar_agenda(doctores, text, date, text, text) from public, anon, authenticated;

-- ---------- 3. Identidad histórica de la cita (F40) ----------
alter table public.citas add column if not exists doctor_nombre text;
alter table public.citas add column if not exists doctor_especialidad text;

create or replace function public.cita_identidad() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.doctor_nombre is null then
    select d.nombre, d.especialidad into new.doctor_nombre, new.doctor_especialidad from doctores d where d.id = new.doctor_id;
  end if;
  return new;
end $$;
revoke all on function public.cita_identidad() from public, anon, authenticated;
drop trigger if exists citas_identidad on public.citas;
create trigger citas_identidad before insert on public.citas for each row execute function public.cita_identidad();

-- Backfill: citas anteriores toman el nombre y especialidad ACTUALES del perfil (se documenta: si el profesional los cambió
-- antes de esta actualización, la cita mostrará el dato vigente hoy). Solo se llenan vacíos; nunca se sobrescribe.
update public.citas c set doctor_nombre = d.nombre, doctor_especialidad = d.especialidad
  from public.doctores d where d.id = c.doctor_id and c.doctor_nombre is null;

-- ---------- 4. Recepción sin datos clínicos (F09) ----------
-- centro_cita (28) responde a paciente, equipo y administración. El equipo incluye recepción con permiso de «ver».
-- Se conserva la función completa como centro_cita_completo y centro_cita entrega lo clínico solo al paciente y al
-- profesional titular. Recepción y administración ven si hay indicaciones o seguimiento, no su contenido.
do $$
declare v_def text;
begin
  select pg_get_functiondef('public.centro_cita(uuid)'::regprocedure) into v_def;
  if position('centro_cita_completo' in v_def) = 0 then
    drop function if exists public.centro_cita_completo(uuid);
    alter function public.centro_cita(uuid) rename to centro_cita_completo;
  end if;
end $$;
revoke all on function public.centro_cita_completo(uuid) from public, anon, authenticated;

create or replace function public.centro_cita(p_cita uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare j jsonb; v_doc text; v_clin boolean;
begin
  j := centro_cita_completo(p_cita);            -- aplica sus propios permisos
  select doctor_id into v_doc from citas where id = p_cita;
  v_clin := j->>'rol' = 'paciente' or es_profesional(v_doc);
  if v_clin then return j || jsonb_build_object('clinico', true); end if;
  return (j - 'indicaciones_cita' - 'seguimiento') || jsonb_build_object(
    'clinico', false,
    'indicaciones_cita', case when jsonb_typeof(j->'indicaciones_cita') = 'object' then jsonb_build_object('restringido', true) end,
    'seguimiento', case when jsonb_typeof(j->'seguimiento') = 'object'
                        then jsonb_build_object('estado', j#>'{seguimiento,estado}', 'fecha_sugerida', j#>'{seguimiento,fecha_sugerida}', 'restringido', true) end);
end $$;
revoke all on function public.centro_cita(uuid) from public, anon;
grant execute on function public.centro_cita(uuid) to authenticated;


-- ---------- 5. Solo videoconsulta: sin consultorio obligatorio (F41) ----------
-- Zona y dirección siguen obligatorias para quien atiende en consultorio; un perfil solo en línea puede no tenerlas.
alter table public.doctores alter column zona drop not null;
alter table public.doctores alter column direccion drop not null;
alter table public.doctores drop constraint if exists doctores_zona_check;
alter table public.doctores drop constraint if exists doctores_direccion_check;
alter table public.doctores add constraint doctores_zona_check
  check ((zona is null and not (modos ? 'Presencial')) or coalesce(char_length(zona) between 2 and 80, false));
alter table public.doctores add constraint doctores_direccion_check
  check ((direccion is null and not (modos ? 'Presencial')) or coalesce(char_length(direccion) between 5 and 200, false));

-- ---------- Revisión ----------
select 'actualizacion 29' as que,
       (select valor from public.config_plataforma where clave = 'esquema_version') as esquema,
       (select valor from public.config_plataforma where clave = 'recorrido_activo') as recorrido_activo,
       (select count(*) from public.citas where doctor_nombre is null) as citas_sin_nombre;
