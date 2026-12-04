\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
\set U '''dddddddd-0000-0000-0000-000000000001'''
reset role;
update config_plataforma set valor='true' where clave in ('lealtad_activa','ebooks_venta_activa');
insert into auth.users (id,email) values (:U,'s1@correo.com') on conflict do nothing;
delete from cupones_lealtad where user_id=:U; delete from sellos_lealtad where user_id=:U; delete from perfiles where id=:U;
insert into perfiles (id,nombre,aviso_aceptado,plan,plan_estado) values (:U,'Sara Socia',now(),'familiar','active');
insert into sellos_lealtad (user_id,origen,valor,tarjeta,vence,puntos) values (:U,'verificacion',1,1,now()+interval '1 year',60);
set role authenticated; select set_config('request.jwt.claim.sub','dddddddd-0000-0000-0000-000000000001',false);
\echo '--- 1 socia con 60 puntos no puede canjear el e-book (debe fallar)'
select canjear_puntos('ebook10') is not null;
select 'puntos siguen', mi_lealtad()->>'puntos';
\echo '--- 2 sin membresía sí puede'
reset role; update perfiles set plan=null, plan_estado=null where id=:U;
set role authenticated; select set_config('request.jwt.claim.sub','dddddddd-0000-0000-0000-000000000001',false);
select 'canjea', (canjear_puntos('ebook10')->>'puntos');
\echo '--- 3 premio de membresía'
reset role; select detalle from premios_puntos() where tipo='membresia50';
reset role; delete from cupones_lealtad where user_id=:U; delete from sellos_lealtad where user_id=:U; delete from perfiles where id=:U;
update config_plataforma set valor='false' where clave in ('lealtad_activa','ebooks_venta_activa');
