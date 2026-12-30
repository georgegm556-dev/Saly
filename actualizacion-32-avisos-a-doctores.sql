-- =====================================================================================
-- Saly · Actualización 32 · Avisos del equipo a los doctores (dic 2026)
-- Requiere: 1–29. No depende de la 30 ni de la 31. Se puede correr más de una vez. No borra datos ni toca citas, precios u horarios.
--
--   El equipo escribe un aviso en su panel y cada doctor lo ve arriba de su agenda hasta que toca «Entendido».
--   El equipo ve quién ya lo vio. Al instalarla no se publica ningún aviso y no se manda ningún correo.
--   · Le llega a los doctores registrados antes del aviso que no estén pausados; deja de salir a los 60 días o si se quita.
--   · El botón del aviso solo puede abrir partes de Saly: no acepta enlaces de fuera.
--   · Nadie lee las tablas desde el navegador: todo pasa por funciones que revisan quién es.
-- =====================================================================================

do $$ begin
  if coalesce((select (valor #>> '{}')::int from public.config_plataforma where clave = 'esquema_version'), 0) < 29 then
    raise exception 'Falta la actualización 29. Corre antes las actualizaciones 27, 28 y 29.';
  end if;
end $$;

create table if not exists public.avisos_saly (
  id         uuid primary key default gen_random_uuid(),
  titulo     text not null check (char_length(titulo) between 3 and 70),
  texto      text not null check (char_length(texto) between 10 and 400),
  destino    text check (destino in ('fotos', 'perfil', 'horarios', 'pagos')),
  creado     timestamptz not null default now(),
  creado_por text not null,
  retirado   timestamptz
);
create table if not exists public.avisos_saly_vistos (
  aviso_id  uuid not null references public.avisos_saly(id) on delete cascade,
  doctor_id text not null references public.doctores(id) on delete cascade,
  visto     timestamptz not null default now(),   -- estuvo en su pantalla
  cerrado   timestamptz,                          -- tocó «Entendido»
  primary key (aviso_id, doctor_id)
);
create index if not exists avisos_saly_vistos_doc on public.avisos_saly_vistos (doctor_id);
alter table public.avisos_saly enable row level security;
alter table public.avisos_saly_vistos enable row level security;
revoke all on public.avisos_saly, public.avisos_saly_vistos from anon, authenticated;

-- ---------- El doctor ----------
create or replace function public.mis_avisos_saly() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'titulo', x.titulo, 'texto', x.texto, 'destino', x.destino, 'creado', x.creado) order by x.creado desc), '[]'::jsonb)
    from (select a.* from doctores d join avisos_saly a on a.creado > d.creado
           where d.user_id = auth.uid() and not d.suspendido and a.retirado is null and a.creado > now() - interval '60 days'
             and not exists (select 1 from avisos_saly_vistos v where v.aviso_id = a.id and v.doctor_id = d.id and v.cerrado is not null)
           order by a.creado desc limit 3) x
$$;
revoke all on function public.mis_avisos_saly() from public, anon;
grant execute on function public.mis_avisos_saly() to authenticated;

create or replace function public.aviso_saly_visto(p_id uuid, p_cerrar boolean default false) returns void
language sql volatile security definer set search_path = public, pg_temp as $$
  insert into avisos_saly_vistos (aviso_id, doctor_id, cerrado)
  select a.id, d.id, case when p_cerrar then now() end
    from doctores d join avisos_saly a on a.id = p_id and a.creado > d.creado and a.retirado is null
   where d.user_id = auth.uid()
  on conflict (aviso_id, doctor_id) do update set cerrado = coalesce(avisos_saly_vistos.cerrado, excluded.cerrado)
$$;
revoke all on function public.aviso_saly_visto(uuid, boolean) from public, anon;
grant execute on function public.aviso_saly_visto(uuid, boolean) to authenticated;

-- ---------- El equipo ----------
create or replace function public.admin_avisos_saly() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not es_admin() then perform hd_error('no_admin', 'Solo el equipo de Saly puede ver esto.'); end if;
  return jsonb_build_object(
    'doctores', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'nombre', d.nombre) order by d.nombre)
                            from doctores d where d.user_id is not null and not d.suspendido), '[]'::jsonb),
    'avisos', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'titulo', a.titulo, 'texto', a.texto, 'destino', a.destino,
                 'creado', a.creado, 'creado_por', a.creado_por, 'retirado', a.retirado, 'vence', a.creado + interval '60 days',
                 'doctores', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'nombre', d.nombre, 'telefono', d.telefono, 'email', u.email::text,
                                         'visto', v.visto, 'cerrado', v.cerrado) order by v.visto is not null, d.nombre)
                                from doctores d left join auth.users u on u.id = d.user_id
                                left join avisos_saly_vistos v on v.aviso_id = a.id and v.doctor_id = d.id
                               where d.user_id is not null and not d.suspendido and d.creado < a.creado), '[]'::jsonb)) order by a.creado desc)
               from (select * from avisos_saly order by creado desc limit 20) a), '[]'::jsonb));
end $$;
revoke all on function public.admin_avisos_saly() from public, anon;
grant execute on function public.admin_avisos_saly() to authenticated;

create or replace function public.admin_aviso_saly_publicar(p_titulo text, p_texto text, p_destino text default null) returns uuid
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_nombre text; v_t text := btrim(coalesce(p_titulo, '')); v_x text := btrim(coalesce(p_texto, '')); v_d text := nullif(btrim(coalesce(p_destino, '')), ''); v_id uuid;
begin
  select nombre into v_nombre from admins where user_id = auth.uid();
  if v_nombre is null then perform hd_error('no_admin', 'Solo el equipo de Saly puede hacer esto.'); end if;
  if char_length(v_t) not between 3 and 70 then perform hd_error('aviso_titulo', 'El título va de 3 a 70 letras.'); end if;
  if char_length(v_x) not between 10 and 400 then perform hd_error('aviso_texto', 'El texto va de 10 a 400 letras.'); end if;
  if v_d is not null and v_d not in ('fotos', 'perfil', 'horarios', 'pagos') then perform hd_error('aviso_destino', 'Ese botón no existe.'); end if;
  -- Dos toques seguidos no publican dos veces.
  perform pg_advisory_xact_lock(hashtext('avisos_saly'));
  if exists (select 1 from avisos_saly where titulo = v_t and texto = v_x and retirado is null and creado > now() - interval '1 day') then
    perform hd_error('aviso_repetido', 'Ese aviso ya está publicado.');
  end if;
  insert into avisos_saly (titulo, texto, destino, creado_por) values (v_t, v_x, v_d, v_nombre) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.admin_aviso_saly_publicar(text, text, text) from public, anon;
grant execute on function public.admin_aviso_saly_publicar(text, text, text) to authenticated;

create or replace function public.admin_aviso_saly_retirar(p_id uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if not es_admin() then perform hd_error('no_admin', 'Solo el equipo de Saly puede hacer esto.'); end if;
  update avisos_saly set retirado = coalesce(retirado, now()) where id = p_id;
  if not found then perform hd_error('no_encontrado', 'Ese aviso ya no existe.'); end if;
end $$;
revoke all on function public.admin_aviso_saly_retirar(uuid) from public, anon;
grant execute on function public.admin_aviso_saly_retirar(uuid) to authenticated;

select 'actualización 32' as listo, (select count(*) from public.avisos_saly) as avisos;
