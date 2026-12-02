\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
\set C '''33333333-3333-3333-3333-333333333333'''
reset role;
\echo '--- 1 escala: los puntos se dividieron entre 10 (C tenía 700 ganados, 400+250+50 gastados)'
select 'C ganados', sum(puntos) from sellos_lealtad where user_id=:C;
select 'C gastados', string_agg(tipo||':'||puntos, ', ' order by tipo) from cupones_lealtad where user_id=:C and puntos is not null;
select 'C saldo', saldo_puntos(:C);
update config_plataforma set valor='true' where clave='lealtad_activa';
update config_plataforma set valor='false' where clave='ebooks_venta_activa';
\echo '--- 2 premios y por consulta'
set role authenticated; select set_config('request.jwt.claim.sub',:C,false);
select 'por_consulta', mi_lealtad()->>'por_consulta', 'monto', mi_lealtad()->>'monto_consulta';
select string_agg(x->>'tipo'||':'||(x->>'puntos')||':'||(x->>'titulo')||':'||(x->>'disponible'), ' | ') from jsonb_array_elements(mi_lealtad()->'premios') x;
\echo '--- 3 nueva consulta atendida suma 10; con 100 canjea 10% (tope $150)'
reset role;
delete from cupones_lealtad where user_id=:C and tipo='vencimiento';
insert into citas (user_id,doctor_id,fecha,hora,modalidad,paciente,precio,folio,inicio,fin,origen,asistencia_medico,estado) values
 (:C,'dr-uno',hoy_mx()-1,'09:00','Presencial','Carla',1000,'Q1',inicio_cita(hoy_mx()-1,'09:00'),inicio_cita(hoy_mx()-1,'09:30'),'app','asistio','confirmada');
insert into sellos_lealtad (user_id,cita_id,doctor_id,origen,valor,tarjeta,vence,puntos)
select :C, x.id, x.doctor_id, 'cita', 1, 1, now()+interval '1 year', 10 from citas x where x.user_id=:C and x.folio like 'Q%' and not exists (select 1 from sellos_lealtad s where s.cita_id=x.id);
insert into citas (user_id,doctor_id,fecha,hora,modalidad,paciente,precio,folio,inicio,fin,origen,asistencia_medico,estado)
select :C,'dr-dos',hoy_mx()-60-g*8,'09:00','Presencial','Carla',800,'R'||g,inicio_cita(hoy_mx()-60-g*8,'09:00'),inicio_cita(hoy_mx()-60-g*8,'09:30'),'app','asistio','confirmada' from generate_series(1,9) g;
set role authenticated; select set_config('request.jwt.claim.sub',:C,false);
select 'puntos (10 consultas nuevas)', mi_lealtad()->>'puntos';
select 'canje 10%', (canjear_puntos('consulta10'))->>'puntos';
select 'otra vez sin puntos', canjear_puntos('consulta10');
select 'ebook apagado', canjear_puntos('ebook10');
select 'viejo ya no se ofrece', canjear_puntos('consulta50');
select id as cup from cupones_lealtad where tipo='consulta10' and estado='disponible' and puntos=100 limit 1 \gset
reset role;
insert into citas (user_id,doctor_id,fecha,hora,modalidad,paciente,precio,folio,inicio,fin,origen,estado) values (:C,'dr-dos',hoy_mx()+20,'09:00','Presencial','Carla',500,'F1',inicio_cita(hoy_mx()+20,'09:00'),inicio_cita(hoy_mx()+20,'09:30'),'app','confirmada');
select id as futura from citas where folio='F1' \gset
set role authenticated; select set_config('request.jwt.claim.sub',:C,false);
select 'descuento 10% de $500', precio, descuento from usar_cupon(:'futura', :'cup');
\echo '--- 3b tope: en una consulta de $2,000 el 10% se queda en $150'
reset role;
insert into cupones_lealtad (user_id,tarjeta,tipo,titulo,puntos,vence) values (:C,0,'consulta10','prueba tope',0,now()+interval '1 year');
select id as cup2 from cupones_lealtad where titulo='prueba tope' and estado='disponible' limit 1 \gset
insert into citas (user_id,doctor_id,fecha,hora,modalidad,paciente,precio,folio,inicio,fin,origen,estado) values (:C,'dr-uno',hoy_mx()+21,'09:00','Presencial','Carla',2000,'F2',inicio_cita(hoy_mx()+21,'09:00'),inicio_cita(hoy_mx()+21,'09:30'),'app','confirmada');
select id as cara from citas where folio='F2' \gset
set role authenticated; select set_config('request.jwt.claim.sub',:C,false);
select 'descuento con tope', precio, descuento from usar_cupon(:'cara', :'cup2');
\echo '--- 4 e-book con 20% de descuento: el autor cobra 70% del precio completo'
reset role;
select id as eb, doctor_id as autor from ebooks limit 1 \gset
insert into compras_ebook (ebook_id,user_id,doctor_id,precio,descuento,total,comision_pct,estado,pagada_en)
values (:'eb',:C,:'autor',200,40,160,0.30,'pagada',now());
select 'ventas autor (mes)', ventas_ebook from resumen_comisiones(hoy_mx()-40, hoy_mx()+1) where doctor_id=:'autor';
set role authenticated; select set_config('request.jwt.claim.sub',(select user_id::text from doctores where id=:'autor'),false);
select 'por venta (pago -> para el autor)', (select string_agg(x->>'total'||'->'||(x->>'para_ti'), ', ') from jsonb_array_elements(mis_ventas_ebook(hoy_mx()-40, hoy_mx()+1)) x);
reset role;
update config_plataforma set valor='false' where clave='lealtad_activa';
