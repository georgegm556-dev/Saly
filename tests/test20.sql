\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
\set EB '''4de0acb7-3525-4de3-89b8-d9618cb880e0'''
reset role;
update config_plataforma set valor='true' where clave='lealtad_activa';
insert into auth.users (id,email) select ('bbbbbbbb-0000-0000-0000-00000000000'||g)::uuid, 'c'||g||'@correo.com' from generate_series(1,5) g on conflict do nothing;
delete from compras_ebook where user_id::text like 'bbbbbbbb%';
-- c1 paga $199 → 9 · c2 paga $49 → 2 · c3 de regalo $0 → 0 · c4 reembolsada → 0 · autor (3333) compra el suyo → 0
insert into compras_ebook (ebook_id,user_id,doctor_id,precio,descuento,total,comision_pct,estado,pagada_en) values
 (:EB,'bbbbbbbb-0000-0000-0000-000000000001','dr-uno',199,0,199,0.30,'pagada',now()-interval '1 day'),
 (:EB,'bbbbbbbb-0000-0000-0000-000000000002','dr-uno',49,0,49,0.30,'pagada',now()-interval '1 day'),
 (:EB,'bbbbbbbb-0000-0000-0000-000000000003','dr-uno',200,200,0,0.30,'pagada',now()-interval '1 day'),
 (:EB,'bbbbbbbb-0000-0000-0000-000000000004','dr-uno',200,0,200,0.30,'pagada',now()-interval '1 day');
\echo '--- 1 puntos por compra: $199 → 9, $49 → 2, regalo → 0'
set role authenticated;
select set_config('request.jwt.claim.sub','bbbbbbbb-0000-0000-0000-000000000001',false); select 'c1 $199', mi_lealtad()->>'puntos', mi_lealtad()->'historial'->0->>'texto', mi_lealtad()->'ultimo'->>'tipo';
select set_config('request.jwt.claim.sub','bbbbbbbb-0000-0000-0000-000000000002',false); select 'c2 $49', mi_lealtad()->>'puntos';
select set_config('request.jwt.claim.sub','bbbbbbbb-0000-0000-0000-000000000003',false); select 'c3 regalo', mi_lealtad()->>'puntos';
\echo '--- 2 reembolso: tenía 10, se le quitan'
select set_config('request.jwt.claim.sub','bbbbbbbb-0000-0000-0000-000000000004',false); select 'c4 antes', mi_lealtad()->>'puntos';
reset role; update compras_ebook set estado='reembolsada' where user_id='bbbbbbbb-0000-0000-0000-000000000004';
set role authenticated; select set_config('request.jwt.claim.sub','bbbbbbbb-0000-0000-0000-000000000004',false); select 'c4 tras reembolso', mi_lealtad()->>'puntos';
\echo '--- 3 el autor no gana puntos con su propio e-book'
reset role; delete from compras_ebook where user_id='33333333-3333-3333-3333-333333333333' and ebook_id=:EB and estado='pagada' and total=150;
insert into compras_ebook (ebook_id,user_id,doctor_id,precio,descuento,total,comision_pct,estado,pagada_en) values (:EB,'33333333-3333-3333-3333-333333333333','dr-uno',150,0,150,0.30,'pagada',now()) on conflict do nothing;
select 'sellos del autor por su e-book', count(*) from sellos_lealtad s join compras_ebook k on k.id=s.compra_id where s.user_id='33333333-3333-3333-3333-333333333333';
set role authenticated; select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false); select mi_lealtad() is not null;
reset role; select 'tras abrir su tarjeta', count(*) from sellos_lealtad s join compras_ebook k on k.id=s.compra_id where s.user_id='33333333-3333-3333-3333-333333333333';
\echo '--- 4 abrir otra vez no duplica'
set role authenticated; select set_config('request.jwt.claim.sub','bbbbbbbb-0000-0000-0000-000000000001',false); select 'c1 otra vez', mi_lealtad()->>'puntos';
reset role; update config_plataforma set valor='false' where clave='lealtad_activa';
