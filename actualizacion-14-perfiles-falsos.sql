-- =====================================================================
-- Saly · Actualización 14: protección contra perfiles falsos de médicos
-- (alguien toma nombre y cédula de una receta e inventa un perfil)
--   · Mientras NO se confirme su identidad: sin anticipos y máximo 3 citas próximas desde Saly.
--   · "Reportar este perfil" y "¿Eres este médico?" en cada perfil público. Un reporte pausa al momento
--     a un médico con identidad sin confirmar (deja de aparecer hasta que lo revises).
--   · Una cédula solo puede tener un perfil. Si alguien intenta registrar una cédula ya usada,
--     puede avisarnos ("es mía") y el perfil existente se pausa si su identidad no está confirmada.
-- Requiere la actualización 13. Se puede correr más de una vez. No borra datos.
-- =====================================================================

insert into public.config_plataforma (clave, valor) values ('citas_sin_identidad', '3'::jsonb)
on conflict (clave) do nothing;

-- ---------- 1. Una cédula, un perfil ----------
do $$
begin
  if exists (select cedula from public.doctores group by cedula having count(*) > 1) then
    raise notice 'Hay cédulas repetidas: revisa con  select cedula, count(*) from doctores group by 1 having count(*) > 1;  y vuelve a correr.';
  else
    create unique index if not exists doctores_cedula_unica on public.doctores(cedula);
  end if;
end $$;

-- ---------- 2. Reportes ----------
create table if not exists public.reportes_medico (
  id        bigint generated always as identity primary key,
  doctor_id text not null references public.doctores(id) on delete cascade,
  tipo      text not null check (tipo in ('no_es_el','datos_falsos','soy_yo','cedula_duplicada','otro')),
  mensaje   text check (mensaje is null or char_length(mensaje) <= 600),
  contacto  text check (contacto is null or char_length(contacto) <= 120),
  user_id   uuid references auth.users(id) on delete set null,
  creado    timestamptz not null default now(),
  resuelto  timestamptz,
  resuelto_por text,
  nota      text
);
create index if not exists reportes_doctor_idx on public.reportes_medico(doctor_id, creado desc);
alter table public.reportes_medico enable row level security;
revoke all on public.reportes_medico from anon, authenticated;

-- Pausa a un médico cuya identidad no está confirmada (deja de aparecer; se reactiva aprobando su cédula de nuevo).
create or replace function public.pausar_por_reporte(p_doctor text, p_motivo text) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  update doctores set verificado = false,
         verificacion_nota = 'Recibimos un reporte sobre este perfil y lo estamos revisando. Te contactaremos.'
   where id = p_doctor and not identidad_ok and verificado;
  if found then
    insert into verificaciones_medico (doctor_id, paso, resultado, revisor, evidencia)
    values (p_doctor, 'cedula_sep', 'rechazado', 'Saly (automático)', 'Pausado por reporte: ' || left(p_motivo, 200));
  end if;
end $$;
revoke all on function public.pausar_por_reporte(text, text) from public, anon, authenticated;

create or replace function public.reportar_medico(p_doctor text, p_tipo text, p_mensaje text, p_contacto text)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare d doctores; v_uid uuid := auth.uid(); v_pausa boolean := false;
begin
  if p_tipo not in ('no_es_el','datos_falsos','soy_yo','otro') then perform hd_error('tipo_invalido', 'Elige un motivo.'); end if;
  select * into d from doctores where id = p_doctor;
  if not found then perform hd_error('medico_no_encontrado', 'No encontramos ese perfil.'); end if;
  p_contacto := nullif(btrim(coalesce(p_contacto, '')), '');
  p_mensaje := nullif(btrim(coalesce(p_mensaje, '')), '');
  if p_tipo = 'soy_yo' and p_contacto is null then perform hd_error('falta_contacto', 'Déjanos un teléfono o correo para contactarte.'); end if;
  if v_uid is null and p_contacto is null then perform hd_error('falta_contacto', 'Déjanos un teléfono o correo, o inicia sesión.'); end if;
  -- límites para evitar abusos
  if (select count(*) from reportes_medico where doctor_id = p_doctor and creado > now() - interval '1 day') >= 20 then
    return jsonb_build_object('ok', true, 'pausado', false);
  end if;
  if v_uid is not null and (select count(*) from reportes_medico where user_id = v_uid and creado > now() - interval '1 day') >= 5 then
    perform hd_error('demasiados_reportes', 'Ya recibimos tus reportes de hoy. Los estamos revisando.');
  end if;
  insert into reportes_medico (doctor_id, tipo, mensaje, contacto, user_id)
  values (p_doctor, p_tipo, left(p_mensaje, 600), left(p_contacto, 120), v_uid);
  if not d.identidad_ok and d.verificado then
    perform pausar_por_reporte(p_doctor, p_tipo || coalesce(': ' || p_mensaje, ''));
    v_pausa := true;
  end if;
  return jsonb_build_object('ok', true, 'pausado', v_pausa);
end $$;
revoke all on function public.reportar_medico(text, text, text, text) from public;
grant execute on function public.reportar_medico(text, text, text, text) to anon, authenticated;

-- "Esa cédula es mía": quien intenta registrarse con una cédula ya usada nos avisa.
create or replace function public.reclamar_cedula(p_cedula text, p_nombre text, p_telefono text, p_mensaje text)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare d doctores; v_uid uuid := auth.uid();
begin
  if v_uid is null then perform hd_error('sin_sesion', 'Inicia sesión.'); end if;
  select * into d from doctores where cedula = btrim(p_cedula);
  if not found then perform hd_error('medico_no_encontrado', 'Esa cédula no está registrada. Intenta registrarte de nuevo.'); end if;
  if d.user_id = v_uid then perform hd_error('es_tuyo', 'Ese perfil ya es tuyo.'); end if;
  if exists (select 1 from reportes_medico where doctor_id = d.id and user_id = v_uid and tipo = 'cedula_duplicada' and resuelto is null) then
    return jsonb_build_object('ok', true);
  end if;
  insert into reportes_medico (doctor_id, tipo, mensaje, contacto, user_id)
  values (d.id, 'cedula_duplicada', left(btrim(coalesce(p_nombre, '')) || coalesce(' · ' || nullif(btrim(p_mensaje), ''), ''), 600),
          left(nullif(btrim(coalesce(p_telefono, '')), ''), 120), v_uid);
  if not d.identidad_ok then perform pausar_por_reporte(d.id, 'otra persona dice que la cédula es suya'); end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.reclamar_cedula(text, text, text, text) from public, anon;
grant execute on function public.reclamar_cedula(text, text, text, text) to authenticated;

-- ---------- 3. Límites mientras no se confirme la identidad ----------
create or replace function public.limite_sin_identidad() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare d doctores;
begin
  if new.origen <> 'app' then return new; end if;   -- su enlace propio y el consultorio no cuentan
  select * into d from doctores where id = new.doctor_id;
  if d.identidad_ok then return new; end if;
  -- sin anticipos
  new.anticipo := 0; new.anticipo_estado := 'no_requerido';
  -- máximo N citas próximas
  if (select count(*) from citas c where c.doctor_id = new.doctor_id and c.origen = 'app' and c.estado = 'confirmada'
        and c.inicio > now()) >= config_num('citas_sin_identidad', 3)::int then
    perform hd_error('limite_identidad', 'Este médico está terminando de verificar su identidad y por ahora no tiene más horarios en Saly. Intenta en unos días.');
  end if;
  return new;
end $$;
drop trigger if exists citas_limite_identidad on public.citas;
create trigger citas_limite_identidad before insert on public.citas for each row execute function public.limite_sin_identidad();

-- ---------- 4. Panel: reportes en la revisión ----------
create or replace function public.admin_reportes(p_todos boolean default false) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not es_admin() then perform hd_error('no_admin', 'Solo el equipo de Saly puede ver esto.'); end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'doctor_id', r.doctor_id, 'medico', d.nombre, 'cedula', d.cedula,
           'tipo', r.tipo, 'mensaje', r.mensaje, 'contacto', r.contacto, 'creado', r.creado, 'resuelto', r.resuelto,
           'identidad_ok', d.identidad_ok, 'visible', d.verificado and d.tarjeta_ok and not d.suspendido,
           'quien', coalesce((select u.email::text from auth.users u where u.id = r.user_id), 'Sin cuenta'))
           order by r.creado desc)
    from reportes_medico r join doctores d on d.id = r.doctor_id
   where p_todos or r.resuelto is null), '[]'::jsonb);
end $$;
revoke all on function public.admin_reportes(boolean) from public, anon;
grant execute on function public.admin_reportes(boolean) to authenticated;

create or replace function public.admin_resolver_reporte(p_id bigint, p_nota text) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_nombre text;
begin
  select nombre into v_nombre from admins where user_id = auth.uid();
  if v_nombre is null then perform hd_error('no_admin', 'Solo el equipo de Saly puede hacer esto.'); end if;
  update reportes_medico set resuelto = now(), resuelto_por = v_nombre, nota = left(nullif(btrim(coalesce(p_nota, '')), ''), 300)
   where id = p_id and resuelto is null;
  if not found then perform hd_error('no_encontrado', 'Ese reporte ya estaba resuelto.'); end if;
end $$;
revoke all on function public.admin_resolver_reporte(bigint, text) from public, anon;
grant execute on function public.admin_resolver_reporte(bigint, text) to authenticated;
