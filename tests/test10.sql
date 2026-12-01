\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
\set A '''11111111-1111-1111-1111-111111111111'''
\set B '''22222222-2222-2222-2222-222222222222'''
reset role;
update doctores set verificado=true, suspendido=false, tarjeta_ok=true where id in ('dr-uno','dr-dos');
\echo '--- 1 apagada: la tarjeta dice activa=false y no da sellos'
set role authenticated; select set_config('request.jwt.claim.sub',:B,false);
select mi_lealtad()->>'activa';
reset role; update config_plataforma set valor='true' where clave='lealtad_activa';
\echo '--- 2 citas atendidas: esperado 4 sellos (L1 L3 L5 L7); no cuentan: repetida misma semana, cancelada, enlace propio, de hace +12 meses'
insert into citas (user_id,doctor_id,fecha,hora,modalidad,paciente,precio,folio,inicio,fin,origen,asistencia_medico,estado) values
 (:B,'dr-uno',hoy_mx()-60,'09:00','Presencial','Beto',1000,'L1',inicio_cita(hoy_mx()-60,'09:00'),inicio_cita(hoy_mx()-60,'09:30'),'app','asistio','confirmada'),
 (:B,'dr-uno',hoy_mx()-58,'09:00','Presencial','Beto',1000,'L2',inicio_cita(hoy_mx()-58,'09:00'),inicio_cita(hoy_mx()-58,'09:30'),'app','asistio','confirmada'),
 (:B,'dr-uno',hoy_mx()-40,'09:00','Presencial','Beto',1000,'L3',inicio_cita(hoy_mx()-40,'09:00'),inicio_cita(hoy_mx()-40,'09:30'),'app','asistio','confirmada'),
 (:B,'dr-dos',hoy_mx()-39,'09:00','Presencial','Beto',800,'L4',inicio_cita(hoy_mx()-39,'09:00'),inicio_cita(hoy_mx()-39,'09:30'),'enlace_medico','asistio','confirmada'),
 (:B,'dr-dos',hoy_mx()-20,'09:00','Presencial','Beto',800,'L5',inicio_cita(hoy_mx()-20,'09:00'),inicio_cita(hoy_mx()-20,'09:30'),'app',null,'confirmada'),
 (:B,'dr-dos',hoy_mx()-30,'09:00','Presencial','Beto',800,'L7',inicio_cita(hoy_mx()-30,'09:00'),inicio_cita(hoy_mx()-30,'09:30'),'app','asistio','confirmada'),
 (:B,'dr-dos',hoy_mx()-10,'09:00','Presencial','Beto',800,'L6',inicio_cita(hoy_mx()-10,'09:00'),inicio_cita(hoy_mx()-10,'09:30'),'app',null,'cancelada'),
 (:B,'dr-uno',hoy_mx()-400,'09:00','Presencial','Beto',800,'VIEJA',inicio_cita(hoy_mx()-400,'09:00'),inicio_cita(hoy_mx()-400,'09:30'),'app','asistio','confirmada');
set role authenticated; select set_config('request.jwt.claim.sub',:B,false);
select 'sellos', mi_lealtad()->>'sellos', 'tarjeta', mi_lealtad()->>'tarjeta';
select 'cupones', string_agg(nivel||':'||tipo||':'||estado, ', ' order by nivel) from cupones_lealtad;
select 'llamarla otra vez no duplica', mi_lealtad()->>'sellos';
\echo '--- 3 nadie escribe sellos ni cupones desde el navegador; solo ve los suyos'
insert into sellos_lealtad (user_id,tarjeta,vence) values (:B,1,now()+interval '1 year');
update cupones_lealtad set estado='disponible';
select set_config('request.jwt.claim.sub',:A,false);
select 'Ana ve cupones ajenos:', count(*) from cupones_lealtad;
select sumar_sellos(:B);
\echo '--- 4 usar el cupón de consulta en una cita futura: 10% de descuento; no se puede usar dos veces'
select set_config('request.jwt.claim.sub',:B,false);
select id as c4 from cupones_lealtad where tipo='consulta10' and estado='disponible' limit 1 \gset
select id as futura from reservar_cita('dr-uno','s1',hoy_mx()+15,'09:00','Presencial','Beto Paciente',null,false,'idem-l10-001') \gset
select precio, descuento from usar_cupon(:'futura', :'c4');
select estado from cupones_lealtad where id=:'c4';
select descuento from usar_cupon(:'futura', :'c4');
\echo '--- 5 cupón ajeno o de otro tipo no sirve'
select set_config('request.jwt.claim.sub',:A,false);
select descuento from usar_cupon(:'futura', :'c4');
select set_config('request.jwt.claim.sub',:B,false);
select id as c1 from cupones_lealtad where nivel=1 \gset
select id as futura2 from reservar_cita('dr-uno','s1',hoy_mx()+16,'09:00','Presencial','Beto Paciente',null,false,'idem-l10-002') \gset
select descuento from usar_cupon(:'futura2', :'c1');
\echo '--- 6 si cancela, el cupón regresa'
select estado from cancelar_cita(:'futura');
select estado, cita_id is null from cupones_lealtad where id=:'c4';
\echo '--- 7 cierre del médico: Saly le acredita el descuento'
reset role;
insert into citas (user_id,doctor_id,fecha,hora,modalidad,paciente,precio,descuento,folio,inicio,fin,origen,asistencia_medico) values
 (:B,'dr-uno',hoy_mx()-90,'09:00','Presencial','Beto',1000,100,'DESC',inicio_cita(hoy_mx()-90,'09:00'),inicio_cita(hoy_mx()-90,'09:30'),'app','asistio');
select (tomar_cobro('dr-uno',hoy_mx()-91,hoy_mx()-89))->>'tomado';
select comisiones, iva, descuentos, neto from congelar_cobro((select id from cobros_medicos where doctor_id='dr-uno' and periodo_inicio=hoy_mx()-91));
reset role; update config_plataforma set valor='false' where clave='lealtad_activa';
\echo '--- 8 la cita con cupón se atiende: el cupón queda usado; con 10+ sellos empieza la tarjeta 2'
reset role; update config_plataforma set valor='true' where clave='lealtad_activa';
set role authenticated; select set_config('request.jwt.claim.sub',:B,false);
select id as futura3 from reservar_cita('dr-uno','s1',hoy_mx()+17,'09:00','Presencial','Beto Paciente',null,false,'idem-l10-003') \gset
select descuento from usar_cupon(:'futura3', :'c4');
reset role;
update citas set fecha=hoy_mx()-5, inicio=inicio_cita(hoy_mx()-5,'09:00'), fin=inicio_cita(hoy_mx()-5,'09:30'), asistencia_medico='asistio' where id=:'futura3';
insert into citas (user_id,doctor_id,fecha,hora,modalidad,paciente,precio,folio,inicio,fin,origen,asistencia_medico)
select :B, case when g%2=0 then 'dr-uno' else 'dr-dos' end, hoy_mx()-100-g*8,'10:00','Presencial','Beto',500,'R'||g,
       inicio_cita(hoy_mx()-100-g*8,'10:00'),inicio_cita(hoy_mx()-100-g*8,'10:30'),'app','asistio' from generate_series(1,8) g;
set role authenticated; select set_config('request.jwt.claim.sub',:B,false);
select 'tarjeta', mi_lealtad()->>'tarjeta', 'sellos', mi_lealtad()->>'sellos';
select estado from cupones_lealtad where id=:'c4';
select 'cupones tarjeta 1', count(*) from cupones_lealtad where tarjeta=1;
reset role; update config_plataforma set valor='false' where clave='lealtad_activa';
