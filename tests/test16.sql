\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
\set A '''11111111-1111-1111-1111-111111111111'''
\set C '''33333333-3333-3333-3333-333333333333'''
reset role;
update doctores set verificado=true, suspendido=false, tarjeta_ok=true where id in ('dr-uno','dr-dos');
update config_plataforma set valor='true' where clave='lealtad_activa';
update config_plataforma set valor='false' where clave='ebooks_venta_activa';
insert into auth.users (id, email) values (:C, 'carla@correo.com') on conflict do nothing;
insert into perfiles (id,nombre,aviso_aceptado) values (:C,'Carla',now()) on conflict do nothing;
\echo '--- 1 sin consultas: 0 puntos, premios con costo; e-books "pronto" mientras la venta esté apagada'
set role authenticated; select set_config('request.jwt.claim.sub',:C,false);
select 'puntos', mi_lealtad()->>'puntos', 'por_consulta', mi_lealtad()->>'por_consulta';
select string_agg(x->>'tipo'||':'||(x->>'puntos')||':'||(x->>'disponible'), ', ') from jsonb_array_elements(mi_lealtad()->'premios') x;
\echo '--- 2 consultas atendidas: 3 cuentan (300 pts); no cuentan: misma semana mismo médico, cancelada, enlace propio, sin atender aún'
reset role;
insert into citas (user_id,doctor_id,fecha,hora,modalidad,paciente,precio,folio,inicio,fin,origen,asistencia_medico,estado) values
 (:C,'dr-uno',hoy_mx()-60,'09:00','Presencial','Carla',1000,'P1',inicio_cita(hoy_mx()-60,'09:00'),inicio_cita(hoy_mx()-60,'09:30'),'app','asistio','confirmada'),
 (:C,'dr-uno',hoy_mx()-58,'09:00','Presencial','Carla',1000,'P2',inicio_cita(hoy_mx()-58,'09:00'),inicio_cita(hoy_mx()-58,'09:30'),'app','asistio','confirmada'),
 (:C,'dr-uno',hoy_mx()-40,'09:00','Presencial','Carla',1000,'P3',inicio_cita(hoy_mx()-40,'09:00'),inicio_cita(hoy_mx()-40,'09:30'),'app','asistio','confirmada'),
 (:C,'dr-dos',hoy_mx()-39,'09:00','Presencial','Carla',800,'P4',inicio_cita(hoy_mx()-39,'09:00'),inicio_cita(hoy_mx()-39,'09:30'),'enlace_medico','asistio','confirmada'),
 (:C,'dr-dos',hoy_mx()-30,'09:00','Presencial','Carla',800,'P5',inicio_cita(hoy_mx()-30,'09:00'),inicio_cita(hoy_mx()-30,'09:30'),'app','asistio','confirmada'),
 (:C,'dr-dos',hoy_mx()-10,'09:00','Presencial','Carla',800,'P6',inicio_cita(hoy_mx()-10,'09:00'),inicio_cita(hoy_mx()-10,'09:30'),'app',null,'cancelada');
set role authenticated; select set_config('request.jwt.claim.sub',:C,false);
select 'puntos', mi_lealtad()->>'puntos', 'ganados', mi_lealtad()->>'ganados';
select 'otra vez no duplica', mi_lealtad()->>'puntos';
select 'ultimo', mi_lealtad()->'ultimo'->>'doctor', mi_lealtad()->'ultimo'->>'puntos';
select 'historial', jsonb_array_length(mi_lealtad()->'historial');
\echo '--- 3 canjes: no alcanza para 10% (400); premio apagado; premio inexistente'
select canjear_puntos('consulta10');
select canjear_puntos('ebook15');
select canjear_puntos('nada');
\echo '--- 4 una consulta más (400): canjea 10% y queda en 0; el cupón sirve en una cita futura'
reset role;
insert into citas (user_id,doctor_id,fecha,hora,modalidad,paciente,precio,folio,inicio,fin,origen,asistencia_medico,estado) values
 (:C,'dr-dos',hoy_mx()-20,'09:00','Presencial','Carla',800,'P7',inicio_cita(hoy_mx()-20,'09:00'),inicio_cita(hoy_mx()-20,'09:30'),'app','asistio','confirmada');
set role authenticated; select set_config('request.jwt.claim.sub',:C,false);
select 'tras canje', (canjear_puntos('consulta10'))->>'puntos';
select 'cupones', string_agg(tipo||':'||estado||':'||puntos, ', ') from cupones_lealtad;
select 'sin puntos otra vez', canjear_puntos('consulta10');
select id as cup from cupones_lealtad where tipo='consulta10' and estado='disponible' limit 1 \gset
select id as futura from reservar_cita('dr-uno','s1',hoy_mx()+8,'09:00','Presencial','Carla',null,false,'idem-p16-001') \gset
select 'descuento', precio, descuento from usar_cupon(:'futura', :'cup');
select 'historial con canje', (mi_lealtad()->'historial'->0->>'texto'), (mi_lealtad()->'historial'->0->>'puntos');
\echo '--- 5 nadie escribe puntos ni cupones desde el navegador; nadie ve los ajenos; no se llama sumar_sellos'
insert into cupones_lealtad (user_id,tarjeta,tipo,titulo,puntos) values (:C,0,'consulta10','x',0);
update sellos_lealtad set puntos=99999;
select set_config('request.jwt.claim.sub',:A,false);
select 'A ve cupones ajenos:', count(*) from cupones_lealtad;
select 'A puntos', mi_lealtad()->>'puntos';
select sumar_sellos(:C);
select saldo_puntos(:C);
\echo '--- 6 con la venta de e-books encendida, se puede canjear 15% e-book y el precio lo usa'
reset role; update config_plataforma set valor='true' where clave='ebooks_venta_activa';
insert into citas (user_id,doctor_id,fecha,hora,modalidad,paciente,precio,folio,inicio,fin,origen,asistencia_medico,estado) values
 (:C,'dr-uno',hoy_mx()-3,'09:00','Presencial','Carla',1000,'P8',inicio_cita(hoy_mx()-3,'09:00'),inicio_cita(hoy_mx()-3,'09:30'),'app','asistio','confirmada'),
 (:C,'dr-dos',hoy_mx()-2,'09:00','Presencial','Carla',1000,'P9',inicio_cita(hoy_mx()-2,'09:00'),inicio_cita(hoy_mx()-2,'09:30'),'app','asistio','confirmada'),
 (:C,'dr-uno',hoy_mx()-12,'09:00','Presencial','Carla',1000,'P10',inicio_cita(hoy_mx()-12,'09:00'),inicio_cita(hoy_mx()-12,'09:30'),'app','asistio','confirmada');
set role authenticated; select set_config('request.jwt.claim.sub',:C,false);
select 'puntos', mi_lealtad()->>'puntos';
select 'tras canjear e-book', (canjear_puntos('ebook15'))->>'puntos';
reset role; update config_plataforma set valor='false' where clave='ebooks_venta_activa';
\echo '--- 7 vencen tras 12 meses sin consultas'
reset role;
update citas set inicio = inicio - interval '400 days' where user_id=:C;
update sellos_lealtad set ganado = ganado - interval '400 days' where user_id=:C;
set role authenticated; select set_config('request.jwt.claim.sub',:C,false);
select 'puntos tras vencer', mi_lealtad()->>'puntos';
select 'historial', mi_lealtad()->'historial'->0->>'texto';
reset role; update config_plataforma set valor='false' where clave='lealtad_activa';
