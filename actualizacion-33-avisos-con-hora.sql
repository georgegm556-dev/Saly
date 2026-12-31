-- =====================================================================================
-- Saly · Actualización 33 · Avisos a los doctores con día y hora (dic 2026)
-- Requiere: 32. No depende de la 30 ni de la 31. Se puede correr más de una vez. No borra datos ni toca citas, precios u horarios.
--
--   El equipo puede dejar un aviso listo para que salga otro día. Antes de esa hora ningún doctor lo ve y se puede cancelar.
--   Al instalarla no se publica ni se programa ningún aviso y no se manda ningún correo.
--   · Un aviso sin fecha sale en ese momento, igual que antes. La fecha puede ser de hasta 60 días después.
--   · Los 60 días que dura un aviso se cuentan desde que sale.
--   Si algún día se vuelve a correr la 32, hay que correr otra vez esta.
-- =====================================================================================

do $$ begin
  if to_regclass('public.avisos_saly') is null then raise exception 'Falta la actualización 32.'; end if;
end $$;

alter table public.avisos_saly add column if not exists sale timestamptz;      -- desde cuándo lo ven los doctores
update public.avisos_saly set sale = creado where sale is null;
alter table public.avisos_saly alter column sale set default now(), alter column sale set not null;

-- ---------- El doctor ----------
create or replace function public.mis_avisos_saly() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'titulo', x.titulo, 'texto', x.texto, 'destino', x.destino, 'creado', x.sale) order by x.sale desc), '[]'::jsonb)
    from (select a.* from doctores d join avisos_saly a on a.sale > d.creado
           where d.user_id = auth.uid() and not d.suspendido and a.retirado is null and a.sale <= now() and a.sale > now() - interval '60 days'
             and not exists (select 1 from avisos_saly_vistos v where v.aviso_id = a.id and v.doctor_id = d.id and v.cerrado is not null)
           order by a.sale desc limit 3) x
$$;
revoke all on function public.mis_avisos_saly() from public, anon;
grant execute on function public.mis_avisos_saly() to authenticated;

create or replace function public.aviso_saly_visto(p_id uuid, p_cerrar boolean default false) returns void
language sql volatile security definer set search_path = public, pg_temp as $$
  insert into avisos_saly_vistos (aviso_id, doctor_id, cerrado)
  select a.id, d.id, case when p_cerrar then now() end
    from doctores d join avisos_saly a on a.id = p_id and a.sale > d.creado and a.sale <= now() and a.retirado is null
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
                 'creado', a.creado, 'sale', a.sale, 'creado_por', a.creado_por, 'retirado', a.retirado, 'vence', a.sale + interval '60 days',
                 'doctores', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'nombre', d.nombre, 'telefono', d.telefono, 'email', u.email::text,
                                         'visto', v.visto, 'cerrado', v.cerrado) order by v.visto is not null, d.nombre)
                                from doctores d left join auth.users u on u.id = d.user_id
                                left join avisos_saly_vistos v on v.aviso_id = a.id and v.doctor_id = d.id
                               where d.user_id is not null and not d.suspendido and d.creado < a.sale), '[]'::jsonb)) order by a.sale desc)
               from (select * from avisos_saly order by sale desc limit 20) a), '[]'::jsonb));
end $$;
revoke all on function public.admin_avisos_saly() from public, anon;
grant execute on function public.admin_avisos_saly() to authenticated;

-- La de tres datos se quita para que no haya dos iguales; llamarla con tres datos sigue funcionando.
drop function if exists public.admin_aviso_saly_publicar(text, text, text);
create or replace function public.admin_aviso_saly_publicar(p_titulo text, p_texto text, p_destino text default null, p_sale timestamptz default null) returns uuid
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_nombre text; v_t text := btrim(coalesce(p_titulo, '')); v_x text := btrim(coalesce(p_texto, '')); v_d text := nullif(btrim(coalesce(p_destino, '')), ''); v_id uuid;
begin
  select nombre into v_nombre from admins where user_id = auth.uid();
  if v_nombre is null then perform hd_error('no_admin', 'Solo el equipo de Saly puede hacer esto.'); end if;
  if char_length(v_t) not between 3 and 70 then perform hd_error('aviso_titulo', 'El título va de 3 a 70 letras.'); end if;
  if char_length(v_x) not between 10 and 400 then perform hd_error('aviso_texto', 'El texto va de 10 a 400 letras.'); end if;
  if v_d is not null and v_d not in ('fotos', 'perfil', 'horarios', 'pagos') then perform hd_error('aviso_destino', 'Ese botón no existe.'); end if;
  if p_sale is not null and not (p_sale > now() and p_sale <= now() + interval '60 days') then
    perform hd_error('aviso_fecha', 'Elige una hora que no haya pasado, dentro de los próximos 60 días.');
  end if;
  -- Dos toques seguidos no publican dos veces.
  perform pg_advisory_xact_lock(hashtext('avisos_saly'));
  if exists (select 1 from avisos_saly where titulo = v_t and texto = v_x and retirado is null and greatest(creado, sale) > now() - interval '1 day') then
    perform hd_error('aviso_repetido', 'Ese aviso ya está publicado o programado.');
  end if;
  insert into avisos_saly (titulo, texto, destino, creado_por, sale) values (v_t, v_x, v_d, v_nombre, coalesce(p_sale, now())) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.admin_aviso_saly_publicar(text, text, text, timestamptz) from public, anon;
grant execute on function public.admin_aviso_saly_publicar(text, text, text, timestamptz) to authenticated;

select 'actualización 33' as listo, (select count(*) from public.avisos_saly) as avisos;
