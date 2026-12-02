-- =====================================================================
-- Saly · Actualización 15: e-books de los médicos
--   · El médico (con cédula e identidad confirmadas) sube su e-book en PDF con portada, tema y precio.
--   · El equipo de Saly lo revisa antes de publicarlo.
--   · El paciente lo compra con tarjeta (20% si es socio, o su cupón de la Tarjeta Saly: se usa el mayor),
--     lo lee en la app o lo descarga con una marca de agua con su nombre.
--   · Saly se queda 30%; el 70% del médico entra a su estado de cuenta mensual (se descuenta de sus
--     comisiones y, si sobra, se le transfiere).
-- La venta queda APAGADA: se enciende con  update config_plataforma set valor='true' where clave='ebooks_venta_activa';
-- Requiere la actualización 14. Se puede correr más de una vez. No borra datos.
-- =====================================================================

insert into public.config_plataforma (clave, valor) values
  ('ebooks_venta_activa', 'false'::jsonb),
  ('ebooks_comision_saly', '0.30'::jsonb)
on conflict (clave) do nothing;

-- ---------- 1. Archivos ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ebooks-pdf', 'ebooks-pdf', false, 31457280, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 31457280, allowed_mime_types = array['application/pdf'];
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ebooks-portadas', 'ebooks-portadas', true, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 3145728, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "ebooks pdf: subir los propios" on storage.objects;
drop policy if exists "ebooks pdf: ver los propios" on storage.objects;
drop policy if exists "ebooks pdf: equipo Saly" on storage.objects;
drop policy if exists "ebooks portadas: subir las propias" on storage.objects;
drop policy if exists "ebooks portadas: cambiar las propias" on storage.objects;
create policy "ebooks pdf: subir los propios" on storage.objects for insert to authenticated
  with check (bucket_id = 'ebooks-pdf' and (storage.foldername(name))[1] = auth.uid()::text
              and exists (select 1 from public.medicos m where m.user_id = auth.uid()));
create policy "ebooks pdf: ver los propios" on storage.objects for select to authenticated
  using (bucket_id = 'ebooks-pdf' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "ebooks pdf: equipo Saly" on storage.objects for select to authenticated
  using (bucket_id = 'ebooks-pdf' and public.es_admin());
create policy "ebooks portadas: subir las propias" on storage.objects for insert to authenticated
  with check (bucket_id = 'ebooks-portadas' and (storage.foldername(name))[1] = auth.uid()::text
              and exists (select 1 from public.medicos m where m.user_id = auth.uid()));
create policy "ebooks portadas: cambiar las propias" on storage.objects for update to authenticated
  using (bucket_id = 'ebooks-portadas' and (storage.foldername(name))[1] = auth.uid()::text);
-- Los compradores nunca reciben el PDF original: la función "ebook-descarga" les entrega una copia con su nombre.

-- ---------- 2. Tablas ----------
create table if not exists public.ebooks (
  id            uuid primary key default gen_random_uuid(),
  doctor_id     text not null references public.doctores(id) on delete cascade,
  titulo        text not null check (char_length(titulo) between 4 and 90),
  descripcion   text not null check (char_length(descripcion) between 20 and 900),
  tema          text not null check (char_length(tema) between 2 and 40),
  precio        integer not null check (precio between 29 and 1999),
  paginas       integer check (paginas is null or paginas between 1 and 2000),
  pdf_path      text not null,
  portada_url   text,
  estado        text not null default 'borrador' check (estado in ('borrador','en_revision','publicado','rechazado','retirado')),
  nota_revision text,
  revisado_por  text,
  creado        timestamptz not null default now(),
  actualizado   timestamptz not null default now(),
  publicado_en  timestamptz
);
create index if not exists ebooks_doctor_idx on public.ebooks(doctor_id);
alter table public.ebooks enable row level security;
revoke all on public.ebooks from anon, authenticated;

create table if not exists public.compras_ebook (
  id           uuid primary key default gen_random_uuid(),
  ebook_id     uuid not null references public.ebooks(id) on delete restrict,
  user_id      uuid not null references auth.users(id) on delete cascade,
  doctor_id    text not null,
  precio       integer not null,
  descuento    integer not null default 0,
  total        integer not null,
  motivo_desc  text,
  cupon_id     uuid,
  comision_pct numeric(4,3) not null,
  estado       text not null default 'pendiente' check (estado in ('pendiente','pagada','reembolsada','vencida')),
  stripe_checkout text,
  creado       timestamptz not null default now(),
  pagada_en    timestamptz
);
create unique index if not exists compras_ebook_una_pagada on public.compras_ebook(ebook_id, user_id) where estado = 'pagada';
create index if not exists compras_ebook_doctor_idx on public.compras_ebook(doctor_id, pagada_en);
alter table public.compras_ebook enable row level security;
revoke all on public.compras_ebook from anon, authenticated;

-- ---------- 3. El médico sube y maneja sus e-books ----------
create or replace function public.guardar_ebook(p_id uuid, p_titulo text, p_descripcion text, p_tema text, p_precio integer,
                                                p_paginas integer, p_pdf_path text, p_portada_url text)
returns uuid
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_doc text := mi_doctor_id(); d doctores; e ebooks; v_id uuid;
begin
  if v_doc is null then perform hd_error('no_medico', 'Solo los médicos pueden publicar e-books.'); end if;
  select * into d from doctores where id = v_doc;
  if not (d.verificado and d.identidad_ok) then
    perform hd_error('sin_verificar', 'Para publicar e-books necesitas tu cédula y tu identidad confirmadas.');
  end if;
  if p_pdf_path is null or split_part(p_pdf_path, '/', 1) <> auth.uid()::text or p_pdf_path !~ '\.pdf$' then
    perform hd_error('pdf_invalido', 'Sube tu e-book en PDF.');
  end if;
  if p_portada_url is not null and p_portada_url !~ '^https://' then p_portada_url := null; end if;
  if p_id is null then
    if (select count(*) from ebooks where doctor_id = v_doc and estado <> 'retirado') >= 20 then
      perform hd_error('demasiados_ebooks', 'Máximo 20 e-books por médico.');
    end if;
    insert into ebooks (doctor_id, titulo, descripcion, tema, precio, paginas, pdf_path, portada_url)
    values (v_doc, btrim(p_titulo), btrim(p_descripcion), btrim(p_tema), p_precio, p_paginas, p_pdf_path, p_portada_url)
    returning id into v_id;
    return v_id;
  end if;
  select * into e from ebooks where id = p_id and doctor_id = v_doc for update;
  if not found then perform hd_error('no_encontrado', 'No encontramos ese e-book.'); end if;
  -- cualquier cambio vuelve a revisión (si ya estaba publicado, sigue a la venta la versión aprobada hasta revisarlo)
  update ebooks set titulo = btrim(p_titulo), descripcion = btrim(p_descripcion), tema = btrim(p_tema), precio = p_precio,
         paginas = p_paginas, pdf_path = p_pdf_path, portada_url = coalesce(p_portada_url, portada_url),
         estado = case when estado = 'publicado' then 'en_revision' else 'borrador' end, actualizado = now()
   where id = p_id;
  return p_id;
end $$;

create or replace function public.enviar_ebook_revision(p_id uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  update ebooks set estado = 'en_revision', actualizado = now()
   where id = p_id and doctor_id = mi_doctor_id() and estado in ('borrador','rechazado','retirado');
  if not found then perform hd_error('no_encontrado', 'Ese e-book ya está en revisión o publicado.'); end if;
end $$;

create or replace function public.retirar_ebook(p_id uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  update ebooks set estado = 'retirado', actualizado = now() where id = p_id and doctor_id = mi_doctor_id();
  if not found then perform hd_error('no_encontrado', 'No encontramos ese e-book.'); end if;
end $$;

create or replace function public.mis_ebooks() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'titulo', e.titulo, 'descripcion', e.descripcion, 'tema', e.tema,
    'precio', e.precio, 'paginas', e.paginas, 'pdf_path', e.pdf_path, 'portada_url', e.portada_url, 'estado', e.estado,
    'nota', e.nota_revision, 'creado', e.creado,
    'ventas', (select count(*) from compras_ebook c where c.ebook_id = e.id and c.estado = 'pagada'),
    'ganado', (select coalesce(sum(round(c.total * (1 - c.comision_pct), 2)), 0) from compras_ebook c where c.ebook_id = e.id and c.estado = 'pagada'))
    order by e.creado desc), '[]'::jsonb)
  from ebooks e where e.doctor_id = mi_doctor_id()
$$;

-- ---------- 4. Tienda (pública) ----------
create or replace function public.ebooks_publicos() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'titulo', e.titulo, 'descripcion', e.descripcion, 'tema', e.tema,
    'precio', e.precio, 'paginas', e.paginas, 'portada_url', e.portada_url, 'doctor_id', d.id, 'autor', d.nombre,
    'especialidad', d.especialidad, 'foto', d.foto_url, 'publicado_en', e.publicado_en) order by e.publicado_en desc), '[]'::jsonb)
  from ebooks e join doctores d on d.id = e.doctor_id
  where e.estado = 'publicado' and d.verificado and not d.suspendido
$$;

create or replace function public.mis_compras_ebook() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(ebook_id), '[]'::jsonb) from compras_ebook where user_id = auth.uid() and estado = 'pagada'
$$;

-- Precio para esta persona: 20% si es socio o el cupón de e-books de su Tarjeta Saly. Se usa el mayor; no se suman.
create or replace function public.precio_ebook_para(p_ebook uuid, p_user uuid)
returns table (precio integer, descuento integer, total integer, motivo text, cupon_id uuid)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare e ebooks; v_soc numeric := 0; u record; v_cup numeric := 0; v_cup_id uuid;
begin
  select * into e from ebooks where id = p_ebook;
  if es_socio(p_user) then v_soc := config_num('ebooks_desc_socio', 0.20); end if;
  for u in select * from cupones_lealtad c where c.user_id = p_user and c.estado = 'disponible' and c.vence > now()
             and c.tipo in ('ebook10','ebook15','ebook20','ebook_gratis') loop
    if (case u.tipo when 'ebook10' then 0.10 when 'ebook15' then 0.15 when 'ebook20' then 0.20 else 1 end) > v_cup then
      v_cup := case u.tipo when 'ebook10' then 0.10 when 'ebook15' then 0.15 when 'ebook20' then 0.20 else 1 end; v_cup_id := u.id;
    end if;
  end loop;
  precio := e.precio;
  if v_cup > v_soc then
    descuento := round(e.precio * v_cup); motivo := case when v_cup = 1 then 'E-book de regalo de tu Tarjeta Saly' else round(v_cup * 100) || '% de tu Tarjeta Saly' end; cupon_id := v_cup_id;
  elsif v_soc > 0 then
    descuento := round(e.precio * v_soc); motivo := round(v_soc * 100) || '% por ser socio'; cupon_id := null;
  else descuento := 0; motivo := null; cupon_id := null; end if;
  total := greatest(precio - descuento, 0);
  return next;
end $$;
revoke all on function public.precio_ebook_para(uuid, uuid) from public, anon, authenticated;

create or replace function public.precio_ebook(p_ebook uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(x) from precio_ebook_para(p_ebook, auth.uid()) x
$$;

-- Lo llama la función "pagos" (llave de servicio) antes de abrir Stripe.
create or replace function public.iniciar_compra_ebook(p_user uuid, p_ebook uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare e ebooks; x record; c compras_ebook;
begin
  if not bandera('ebooks_venta_activa') then perform hd_error('venta_apagada', 'La venta de e-books abre muy pronto.'); end if;
  select * into e from ebooks where id = p_ebook and estado = 'publicado';
  if not found then perform hd_error('no_encontrado', 'Ese e-book ya no está a la venta.'); end if;
  if exists (select 1 from compras_ebook where ebook_id = p_ebook and user_id = p_user and estado = 'pagada') then
    perform hd_error('ya_comprado', 'Ya tienes este e-book.');
  end if;
  select * into x from precio_ebook_para(p_ebook, p_user);
  update compras_ebook set estado = 'vencida' where ebook_id = p_ebook and user_id = p_user and estado = 'pendiente';
  insert into compras_ebook (ebook_id, user_id, doctor_id, precio, descuento, total, motivo_desc, cupon_id, comision_pct)
  values (p_ebook, p_user, e.doctor_id, x.precio, x.descuento, x.total, x.motivo, x.cupon_id, config_num('ebooks_comision_saly', 0.30))
  returning * into c;
  return jsonb_build_object('compra_id', c.id, 'total', c.total, 'titulo', e.titulo);
end $$;
revoke all on function public.iniciar_compra_ebook(uuid, uuid) from public, anon, authenticated;

-- Lo llama el webhook de Stripe al confirmar el pago (o "pagos" si el total es $0 por un cupón de regalo).
create or replace function public.ebook_pagado(p_compra uuid, p_checkout text) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare c compras_ebook;
begin
  select * into c from compras_ebook where id = p_compra for update;
  if not found or c.estado = 'pagada' then return; end if;
  update compras_ebook set estado = 'pagada', pagada_en = now(), stripe_checkout = p_checkout where id = p_compra;
  if c.cupon_id is not null then
    update cupones_lealtad set estado = 'usado' where id = c.cupon_id and estado = 'disponible';
  end if;
end $$;
revoke all on function public.ebook_pagado(uuid, text) from public, anon, authenticated;

-- Para la función "ebook-descarga": ¿puede esta persona bajar este e-book? (comprador, autor o equipo Saly)
create or replace function public.ebook_para_descarga(p_ebook uuid, p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when e.id is null then null
    when exists (select 1 from compras_ebook c where c.ebook_id = e.id and c.user_id = p_user and c.estado = 'pagada')
      or exists (select 1 from medicos m where m.user_id = p_user and m.doctor_id = e.doctor_id)
      or exists (select 1 from admins a where a.user_id = p_user)
    then jsonb_build_object('pdf_path', e.pdf_path, 'titulo', e.titulo, 'autor', d.nombre,
           'comprador', coalesce((select p.nombre from perfiles p where p.id = p_user), ''),
           'correo', (select u.email::text from auth.users u where u.id = p_user))
    end
  from ebooks e join doctores d on d.id = e.doctor_id where e.id = p_ebook
$$;
revoke all on function public.ebook_para_descarga(uuid, uuid) from public, anon, authenticated;

-- ---------- 5. Revisión (equipo Saly) ----------
create or replace function public.admin_ebooks(p_todos boolean default false) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not es_admin() then perform hd_error('no_admin', 'Solo el equipo de Saly puede ver esto.'); end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'titulo', e.titulo, 'descripcion', e.descripcion, 'tema', e.tema,
     'precio', e.precio, 'paginas', e.paginas, 'pdf_path', e.pdf_path, 'portada_url', e.portada_url, 'estado', e.estado,
     'autor', d.nombre, 'especialidad', d.especialidad, 'actualizado', e.actualizado) order by e.actualizado)
    from ebooks e join doctores d on d.id = e.doctor_id where p_todos or e.estado = 'en_revision'), '[]'::jsonb);
end $$;

create or replace function public.admin_revisar_ebook(p_id uuid, p_aprobar boolean, p_nota text) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_nombre text;
begin
  select nombre into v_nombre from admins where user_id = auth.uid();
  if v_nombre is null then perform hd_error('no_admin', 'Solo el equipo de Saly puede hacer esto.'); end if;
  if not p_aprobar and char_length(coalesce(btrim(p_nota), '')) < 5 then
    perform hd_error('falta_nota', 'Escribe qué debe corregir el médico.');
  end if;
  update ebooks set estado = case when p_aprobar then 'publicado' else 'rechazado' end,
         publicado_en = case when p_aprobar then coalesce(publicado_en, now()) else publicado_en end,
         nota_revision = nullif(left(btrim(coalesce(p_nota, '')), 400), ''), revisado_por = v_nombre, actualizado = now()
   where id = p_id and estado = 'en_revision';
  if not found then perform hd_error('no_encontrado', 'Ese e-book ya no está en revisión.'); end if;
end $$;

-- ---------- 6. Ventas en el estado de cuenta del médico ----------
alter table public.cobros_medicos add column if not exists ventas_ebook numeric(10,2) not null default 0;
alter table public.movimientos_medico drop constraint if exists movimientos_medico_tipo_check;
alter table public.movimientos_medico add constraint movimientos_medico_tipo_check
  check (tipo in ('comision','iva','credito_membresia','anticipo','credito_lealtad','venta_ebook','arrastre','pago','transferencia','ajuste'));
drop index if exists public.movimientos_unicos;
create unique index if not exists movimientos_unicos on public.movimientos_medico(cobro_id, tipo, coalesce(nota, ''))
  where tipo in ('comision','iva','credito_membresia','anticipo','credito_lealtad','venta_ebook','pago','arrastre','transferencia');

-- Ahora también entran médicos que solo vendieron e-books en el periodo.
drop function if exists public.resumen_comisiones(date, date);
create function public.resumen_comisiones(p_desde date, p_hasta date)
returns table (doctor_id text, consultas integer, comisiones numeric, creditos numeric, en_revision integer,
               iva numeric, anticipos numeric, descuentos numeric, ventas_ebook numeric)
language sql stable security definer set search_path = public as $$
  with c as (
    select d.id,
           count(*) filter (where estado_comision(x) = 'cobrable')::int consultas,
           coalesce(sum(round(x.precio * d.comision, 2)) filter (where estado_comision(x) = 'cobrable' and not x.cubierta), 0) comisiones,
           coalesce(sum(round(x.precio * (1 - d.comision), 2)) filter (where estado_comision(x) = 'cobrable' and x.cubierta), 0) creditos,
           count(*) filter (where estado_comision(x) = 'en_revision')::int en_revision,
           coalesce(sum(x.anticipo) filter (where x.anticipo_estado = 'pagado'), 0) anticipos,
           coalesce(sum(x.descuento) filter (where estado_comision(x) in ('cobrable','paciente_propio')), 0) descuentos
      from doctores d join citas x on x.doctor_id = d.id
     where x.fecha between p_desde and p_hasta group by d.id
  ), v as (
    select k.doctor_id id, coalesce(sum(round(k.total * (1 - k.comision_pct), 2)), 0) ventas
      from compras_ebook k
     where k.estado = 'pagada' and (k.pagada_en at time zone 'America/Mexico_City')::date between p_desde and p_hasta
     group by k.doctor_id
  )
  select coalesce(c.id, v.id), coalesce(c.consultas, 0), coalesce(c.comisiones, 0), coalesce(c.creditos, 0), coalesce(c.en_revision, 0),
         round(coalesce(c.comisiones, 0) * config_num('iva_comision', 0.16), 2), coalesce(c.anticipos, 0), coalesce(c.descuentos, 0),
         coalesce(v.ventas, 0)
    from c full join v on v.id = c.id
$$;
revoke all on function public.resumen_comisiones(date, date) from public, anon, authenticated;

create or replace function public.congelar_cobro(p_cobro uuid) returns public.cobros_medicos
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare c cobros_medicos; r record; v_saldo numeric := 0;
begin
  select * into c from cobros_medicos where id = p_cobro for update;
  if c.congelado then return c; end if;
  select * into r from resumen_comisiones(c.periodo_inicio, c.periodo_fin) x where x.doctor_id = c.doctor_id;
  if coalesce(r.en_revision, 0) > 0 then
    update cobros_medicos set estado = 'en_revision', consultas = coalesce(r.consultas, 0),
           error = r.en_revision || ' consulta(s) en revisión: se cobra al resolverlas'
     where id = c.id returning * into c;
    return c;
  end if;
  insert into movimientos_medico (doctor_id, cobro_id, tipo, monto, nota)
  select o.doctor_id, c.id, 'arrastre', o.neto, o.id::text from cobros_medicos o
   where o.doctor_id = c.doctor_id and o.periodo_inicio < c.periodo_inicio and o.estado in ('arrastrado','a_favor_medico')
     and not exists (select 1 from movimientos_medico m where m.nota = o.id::text and m.tipo in ('arrastre','transferencia'));
  select coalesce(sum(monto), 0) into v_saldo from movimientos_medico where cobro_id = c.id and tipo = 'arrastre';
  if coalesce(r.comisiones, 0) <> 0 then
    insert into movimientos_medico (doctor_id, cobro_id, tipo, monto) values (c.doctor_id, c.id, 'comision', r.comisiones) on conflict do nothing;
  end if;
  if coalesce(r.iva, 0) <> 0 then
    insert into movimientos_medico (doctor_id, cobro_id, tipo, monto) values (c.doctor_id, c.id, 'iva', r.iva) on conflict do nothing;
  end if;
  if coalesce(r.creditos, 0) <> 0 then
    insert into movimientos_medico (doctor_id, cobro_id, tipo, monto) values (c.doctor_id, c.id, 'credito_membresia', -r.creditos) on conflict do nothing;
  end if;
  if coalesce(r.anticipos, 0) <> 0 then
    insert into movimientos_medico (doctor_id, cobro_id, tipo, monto, nota) values (c.doctor_id, c.id, 'anticipo', -r.anticipos, 'Anticipos cobrados por la plataforma') on conflict do nothing;
  end if;
  if coalesce(r.descuentos, 0) <> 0 then
    insert into movimientos_medico (doctor_id, cobro_id, tipo, monto, nota) values (c.doctor_id, c.id, 'credito_lealtad', -r.descuentos, 'Descuentos de la Tarjeta Saly (los paga Saly)') on conflict do nothing;
  end if;
  if coalesce(r.ventas_ebook, 0) <> 0 then
    insert into movimientos_medico (doctor_id, cobro_id, tipo, monto, nota) values (c.doctor_id, c.id, 'venta_ebook', -r.ventas_ebook, 'Tus ventas de e-books (70%)') on conflict do nothing;
  end if;
  update cobros_medicos set consultas = coalesce(r.consultas, 0), comisiones = coalesce(r.comisiones, 0),
         iva = coalesce(r.iva, 0), creditos = coalesce(r.creditos, 0), anticipos = coalesce(r.anticipos, 0),
         descuentos = coalesce(r.descuentos, 0), ventas_ebook = coalesce(r.ventas_ebook, 0), saldo_anterior = v_saldo,
         neto = round(coalesce(r.comisiones, 0) + coalesce(r.iva, 0) - coalesce(r.creditos, 0) - coalesce(r.anticipos, 0)
                      - coalesce(r.descuentos, 0) - coalesce(r.ventas_ebook, 0) + v_saldo, 2),
         congelado = true, estado = 'pendiente', error = null
   where id = c.id returning * into c;
  update citas set liquidada = true
   where doctor_id = c.doctor_id and fecha between c.periodo_inicio and c.periodo_fin and estado <> 'cancelada';
  return c;
end $$;
revoke all on function public.congelar_cobro(uuid) from public, anon, authenticated;

-- Ventas del médico (para su pantalla de Pagos).
create or replace function public.mis_ventas_ebook(p_desde date, p_hasta date) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('fecha', (k.pagada_en at time zone 'America/Mexico_City')::date, 'titulo', e.titulo,
           'total', k.total, 'para_ti', round(k.total * (1 - k.comision_pct), 2)) order by k.pagada_en), '[]'::jsonb)
    from compras_ebook k join ebooks e on e.id = k.ebook_id
   where k.doctor_id = mi_doctor_id() and k.estado = 'pagada'
     and (k.pagada_en at time zone 'America/Mexico_City')::date between p_desde and p_hasta
$$;

-- ---------- 7. Permisos ----------
revoke all on function public.guardar_ebook(uuid, text, text, text, integer, integer, text, text), public.enviar_ebook_revision(uuid),
  public.retirar_ebook(uuid), public.mis_ebooks(), public.mis_compras_ebook(), public.precio_ebook(uuid),
  public.admin_ebooks(boolean), public.admin_revisar_ebook(uuid, boolean, text), public.mis_ventas_ebook(date, date) from public, anon;
grant execute on function public.guardar_ebook(uuid, text, text, text, integer, integer, text, text), public.enviar_ebook_revision(uuid),
  public.retirar_ebook(uuid), public.mis_ebooks(), public.mis_compras_ebook(), public.precio_ebook(uuid),
  public.admin_ebooks(boolean), public.admin_revisar_ebook(uuid, boolean, text), public.mis_ventas_ebook(date, date) to authenticated;
revoke all on function public.ebooks_publicos() from public;
grant execute on function public.ebooks_publicos() to anon, authenticated;
