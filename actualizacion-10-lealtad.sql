-- =====================================================================
-- Saly · Actualización 10: Tarjeta Saly (programa de sellos)
--
-- Cómo funciona:
--   · 1 sello por cada cita agendada en Saly (no por el enlace propio del médico) y ATENDIDA (el médico la marcó como atendida,
--     o pasaron 72 h sin que nadie reportara inasistencia; lo mismo que usa el cierre).
--   · Máximo 1 sello por médico cada 7 días (evita citas repetidas para juntar sellos).
--   · Compras verificadas (e-books, estudios) valdrán 0.5 sello cuando existan pagos reales.
--   · Cada sello vence a los 12 meses. La tarjeta tiene 10 sellos; al llenarla empieza otra.
--   · Cada nivel desbloquea un cupón (vence a los 12 meses). El 10% en consulta lo paga Saly:
--     el paciente paga 10% menos en consultorio y Saly se lo acredita al médico en su cierre.
--
-- Requiere la actualización 9. Se puede correr más de una vez. No borra datos.
-- Queda APAGADO: se enciende con  update config_plataforma set valor='true' where clave='lealtad_activa';
-- =====================================================================

-- ---------- 0. Banderas ----------
insert into public.config_plataforma (clave, valor) values
  ('lealtad_activa', 'false'::jsonb),
  ('lealtad_pct_consulta', '0.10'::jsonb)
on conflict (clave) do nothing;

-- ---------- 1. Premios por nivel ----------
create or replace function public.premio_lealtad(p_nivel int)
returns table (tipo text, titulo text, disponible boolean)
language sql immutable as $$
  select x.tipo, x.titulo, x.disponible from (values
    (1,  'ebook10',     '10% en e-books',                       false),
    (2,  'lab5',        '5% en laboratorios',                    false),
    (3,  'ebook15',     '15% en e-books',                        false),
    (4,  'consulta10',  '10% en tu siguiente consulta',          true),
    (5,  'lab10',       '10% en laboratorios',                   false),
    (6,  'ebook_gratis','Un e-book de regalo',                   false),
    (7,  'consulta10',  '10% en tu siguiente consulta',          true),
    (8,  'lab15',       '15% en laboratorios',                   false),
    (9,  'ebook20',     '20% en e-books',                        false),
    (10, 'membresia50', '50% en un mes de membresía Plus',       false)
  ) as x(nivel, tipo, titulo, disponible) where x.nivel = p_nivel
$$;

-- ---------- 2. Tablas ----------
create table if not exists public.sellos_lealtad (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null references auth.users(id) on delete cascade,
  cita_id   uuid unique references public.citas(id) on delete cascade,
  doctor_id text,
  origen    text not null default 'cita' check (origen in ('cita','compra')),
  valor     numeric(3,1) not null default 1 check (valor in (0.5, 1)),
  tarjeta   integer not null default 1 check (tarjeta >= 1),
  ganado    timestamptz not null default now(),
  vence     timestamptz not null
);
create index if not exists sellos_usuario_idx on public.sellos_lealtad(user_id, tarjeta);
alter table public.sellos_lealtad enable row level security;
revoke all on public.sellos_lealtad from anon, authenticated;
grant select on public.sellos_lealtad to authenticated;
drop policy if exists "sellos: los propios" on public.sellos_lealtad;
create policy "sellos: los propios" on public.sellos_lealtad for select to authenticated using (user_id = auth.uid());

create table if not exists public.cupones_lealtad (
  id       uuid primary key default gen_random_uuid(),
  user_id  uuid not null references auth.users(id) on delete cascade,
  tarjeta  integer not null,
  nivel    integer not null check (nivel between 1 and 10),
  tipo     text not null,
  titulo   text not null,
  estado   text not null default 'disponible' check (estado in ('disponible','reservado','usado','vencido')),
  cita_id  uuid references public.citas(id) on delete set null,
  creado   timestamptz not null default now(),
  vence    timestamptz not null default now() + interval '12 months',
  unique (user_id, tarjeta, nivel)
);
alter table public.cupones_lealtad enable row level security;
revoke all on public.cupones_lealtad from anon, authenticated;
grant select on public.cupones_lealtad to authenticated;
drop policy if exists "cupones: los propios" on public.cupones_lealtad;
create policy "cupones: los propios" on public.cupones_lealtad for select to authenticated using (user_id = auth.uid());
-- Nadie los escribe desde el navegador: solo las funciones de abajo.

-- Descuento aplicado a la cita (lo paga Saly).
alter table public.citas add column if not exists descuento integer not null default 0 check (descuento >= 0);

-- ---------- 3. Sumar sellos (se llama al abrir la tarjeta; no necesita programador) ----------
create or replace function public.sumar_sellos(p_user uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare c record; v_tarjeta int; v_cuenta numeric; n int; pr record;
begin
  if not bandera('lealtad_activa') then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('lealtad:' || p_user::text, 0));
  for c in
    select x.* from citas x
     where x.user_id = p_user and x.estado <> 'cancelada'
       and estado_comision(x) = 'cobrable'   -- citas que llegaron por Saly (no las del enlace propio del médico)
       and x.fecha > (now() - interval '12 months')::date
       and not exists (select 1 from sellos_lealtad s where s.cita_id = x.id)
     order by x.fecha, x.hora
  loop
    -- máximo 1 sello por médico cada 7 días
    continue when exists (select 1 from sellos_lealtad s join citas y on y.id = s.cita_id
                           where s.user_id = p_user and s.doctor_id = c.doctor_id
                             and abs(y.fecha - c.fecha) < 7);
    select coalesce(max(tarjeta), 1) into v_tarjeta from sellos_lealtad where user_id = p_user;
    select coalesce(sum(valor), 0) into v_cuenta from sellos_lealtad
     where user_id = p_user and tarjeta = v_tarjeta and vence > now();
    if v_cuenta >= 10 then v_tarjeta := v_tarjeta + 1; v_cuenta := 0; end if;
    insert into sellos_lealtad (user_id, cita_id, doctor_id, origen, valor, tarjeta, vence)
    values (p_user, c.id, c.doctor_id, 'cita', 1, v_tarjeta, (c.fecha + interval '12 months'));
    v_cuenta := v_cuenta + 1;
    for n in 1 .. least(10, floor(v_cuenta)::int) loop
      select * into pr from premio_lealtad(n);
      insert into cupones_lealtad (user_id, tarjeta, nivel, tipo, titulo)
      values (p_user, v_tarjeta, n, pr.tipo, pr.titulo) on conflict do nothing;
    end loop;
  end loop;
  -- cupones de consulta: usados si la cita se atendió; de vuelta si no se realizó
  update cupones_lealtad u set estado = 'usado'
    from citas x where u.cita_id = x.id and u.user_id = p_user and u.estado = 'reservado'
     and estado_comision(x) in ('cobrable','paciente_propio');
  update cupones_lealtad u set estado = 'disponible', cita_id = null
    from citas x where u.cita_id = x.id and u.user_id = p_user and u.estado = 'reservado'
     and (x.estado = 'cancelada' or estado_comision(x) = 'no_asistio');
  update cupones_lealtad set estado = 'vencido' where user_id = p_user and estado = 'disponible' and vence <= now();
end $$;
revoke all on function public.sumar_sellos(uuid) from public, anon, authenticated;

-- Lo que ve el paciente en su tarjeta.
create or replace function public.mi_lealtad()
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); v_tarjeta int; v_cuenta numeric; v_prox timestamptz;
begin
  if v_uid is null then perform hd_error('sin_sesion', 'Inicia sesión.'); end if;
  if not bandera('lealtad_activa') then return jsonb_build_object('activa', false); end if;
  perform sumar_sellos(v_uid);
  select coalesce(max(tarjeta), 1) into v_tarjeta from sellos_lealtad where user_id = v_uid;
  select coalesce(sum(valor), 0), min(vence) into v_cuenta, v_prox from sellos_lealtad
   where user_id = v_uid and tarjeta = v_tarjeta and vence > now();
  if v_cuenta >= 10 and not exists (select 1 from sellos_lealtad where user_id = v_uid and tarjeta = v_tarjeta + 1) then
    null;  -- tarjeta llena: la siguiente cita empieza otra
  end if;
  return jsonb_build_object(
    'activa', true, 'tarjeta', v_tarjeta, 'sellos', v_cuenta, 'proximo_vence', v_prox,
    'pct_consulta', config_num('lealtad_pct_consulta', 0.10),
    'niveles', (select jsonb_agg(jsonb_build_object('nivel', n, 'tipo', p.tipo, 'titulo', p.titulo, 'disponible', p.disponible) order by n)
                  from generate_series(1, 10) n, lateral premio_lealtad(n) p),
    'cupones', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'nivel', u.nivel, 'tipo', u.tipo, 'titulo', u.titulo,
                          'estado', u.estado, 'vence', u.vence, 'cita_id', u.cita_id) order by u.creado)
                  from cupones_lealtad u where u.user_id = v_uid and u.estado in ('disponible','reservado')), '[]'::jsonb));
end $$;
revoke all on function public.mi_lealtad() from public, anon;
grant execute on function public.mi_lealtad() to authenticated;

-- ---------- 4. Usar un cupón de consulta en una cita futura ----------
create or replace function public.usar_cupon(p_cita uuid, p_cupon uuid) returns public.citas
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); c citas; u cupones_lealtad; v_desc int;
begin
  if v_uid is null then perform hd_error('sin_sesion', 'Inicia sesión.'); end if;
  if not bandera('lealtad_activa') then perform hd_error('lealtad_apagada', 'La Tarjeta Saly aún no está activa.'); end if;
  select * into c from citas where id = p_cita and user_id = v_uid for update;
  if not found then perform hd_error('cita_no_encontrada', 'No encontramos esa cita.'); end if;
  if c.estado <> 'confirmada' or c.inicio <= now() or c.liquidada then perform hd_error('cita_cerrada', 'Esta cita ya no admite descuentos.'); end if;
  if c.origen <> 'app' then perform hd_error('cupon_solo_app', 'El descuento aplica en citas agendadas desde Saly.'); end if;
  if c.cubierta then perform hd_error('cita_cubierta', 'Esta cita ya está cubierta por tu membresía.'); end if;
  if c.descuento > 0 then perform hd_error('ya_tiene_descuento', 'Esta cita ya tiene un descuento.'); end if;
  select * into u from cupones_lealtad where id = p_cupon and user_id = v_uid for update;
  if not found or u.tipo <> 'consulta10' or u.estado <> 'disponible' or u.vence <= now() then
    perform hd_error('cupon_invalido', 'Ese cupón no está disponible.');
  end if;
  v_desc := round(c.precio * config_num('lealtad_pct_consulta', 0.10));
  update cupones_lealtad set estado = 'reservado', cita_id = c.id where id = u.id;
  update citas set descuento = v_desc,
         anticipo = case when anticipo_estado = 'pendiente' then least(anticipo, greatest(precio - v_desc, 0)) else anticipo end,
         reglas = reglas || jsonb_build_object('cupon', u.id, 'descuento', v_desc, 'paga_descuento', 'saly')
   where id = c.id returning * into c;
  return c;
end $$;
revoke all on function public.usar_cupon(uuid, uuid) from public, anon;
grant execute on function public.usar_cupon(uuid, uuid) to authenticated;

-- Al cancelar, el cupón regresa.
create or replace function public.devolver_cupon() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.estado = 'cancelada' and old.estado is distinct from 'cancelada' then
    update cupones_lealtad set estado = 'disponible', cita_id = null where cita_id = new.id and estado = 'reservado';
  end if;
  return new;
end $$;
drop trigger if exists citas_devolver_cupon on public.citas;
create trigger citas_devolver_cupon after update of estado on public.citas
  for each row execute function public.devolver_cupon();

-- ---------- 5. Cierre del médico: Saly le acredita los descuentos ----------
drop function if exists public.resumen_comisiones(date, date);
create function public.resumen_comisiones(p_desde date, p_hasta date)
returns table (doctor_id text, consultas integer, comisiones numeric, creditos numeric, en_revision integer,
               iva numeric, anticipos numeric, descuentos numeric)
language sql stable security definer set search_path = public as $$
  select d.id,
         count(*) filter (where estado_comision(c) = 'cobrable')::int,
         coalesce(sum(round(c.precio * d.comision, 2)) filter (where estado_comision(c) = 'cobrable' and not c.cubierta), 0),
         coalesce(sum(round(c.precio * (1 - d.comision), 2)) filter (where estado_comision(c) = 'cobrable' and c.cubierta), 0),
         count(*) filter (where estado_comision(c) = 'en_revision')::int,
         round(coalesce(sum(round(c.precio * d.comision, 2)) filter (where estado_comision(c) = 'cobrable' and not c.cubierta), 0)
               * config_num('iva_comision', 0.16), 2),
         coalesce(sum(c.anticipo) filter (where c.anticipo_estado = 'pagado'), 0),
         coalesce(sum(c.descuento) filter (where estado_comision(c) in ('cobrable','paciente_propio')), 0)
    from doctores d
    join citas c on c.doctor_id = d.id
   where c.fecha between p_desde and p_hasta
   group by d.id
$$;
revoke all on function public.resumen_comisiones(date, date) from public, anon, authenticated;

alter table public.cobros_medicos add column if not exists descuentos numeric(10,2) not null default 0;
alter table public.movimientos_medico drop constraint if exists movimientos_medico_tipo_check;
alter table public.movimientos_medico add constraint movimientos_medico_tipo_check
  check (tipo in ('comision','iva','credito_membresia','anticipo','credito_lealtad','arrastre','pago','transferencia','ajuste'));
drop index if exists public.movimientos_unicos;
create unique index if not exists movimientos_unicos on public.movimientos_medico(cobro_id, tipo, coalesce(nota, ''))
  where tipo in ('comision','iva','credito_membresia','anticipo','credito_lealtad','pago','arrastre','transferencia');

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
  update cobros_medicos set consultas = coalesce(r.consultas, 0), comisiones = coalesce(r.comisiones, 0),
         iva = coalesce(r.iva, 0), creditos = coalesce(r.creditos, 0), anticipos = coalesce(r.anticipos, 0),
         descuentos = coalesce(r.descuentos, 0), saldo_anterior = v_saldo,
         neto = round(coalesce(r.comisiones, 0) + coalesce(r.iva, 0) - coalesce(r.creditos, 0) - coalesce(r.anticipos, 0)
                      - coalesce(r.descuentos, 0) + v_saldo, 2),
         congelado = true, estado = 'pendiente', error = null
   where id = c.id returning * into c;
  update citas set liquidada = true
   where doctor_id = c.doctor_id and fecha between c.periodo_inicio and c.periodo_fin and estado <> 'cancelada';
  return c;
end $$;
revoke all on function public.congelar_cobro(uuid) from public, anon, authenticated;

drop function if exists public.estado_cuenta(date, date);
create function public.estado_cuenta(p_desde date, p_hasta date)
returns table (cita_id uuid, fecha date, hora text, paciente text, servicio text, precio integer, cubierta boolean,
               estado text, comision numeric, credito numeric, origen text, anticipo integer, descuento integer)
language sql stable security definer set search_path = public as $$
  select c.id, c.fecha, c.hora, c.paciente, c.servicio, c.precio, c.cubierta, estado_comision(c),
         case when estado_comision(c) = 'cobrable' and not c.cubierta then round(c.precio * d.comision, 2) else 0 end,
         case when estado_comision(c) = 'cobrable' and c.cubierta then round(c.precio * (1 - d.comision), 2) else 0 end,
         c.origen, case when c.anticipo_estado = 'pagado' then c.anticipo else 0 end,
         case when estado_comision(c) in ('cobrable','paciente_propio') then c.descuento else 0 end
    from citas c
    join medicos m on m.doctor_id = c.doctor_id and m.user_id = auth.uid()
    join doctores d on d.id = c.doctor_id
   where c.fecha between p_desde and p_hasta
   order by c.fecha, c.hora
$$;
revoke all on function public.estado_cuenta(date, date) from public, anon;
grant execute on function public.estado_cuenta(date, date) to authenticated;
