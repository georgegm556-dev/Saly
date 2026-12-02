\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
\set A '''11111111-1111-1111-1111-111111111111'''
\set B '''22222222-2222-2222-2222-222222222222'''
\set D '''33333333-3333-3333-3333-333333333333'''
reset role;
update doctores set verificado=true, tarjeta_ok=true, suspendido=false, identidad_ok=false where id='dr-uno';
update config_plataforma set valor='true' where clave='anticipo_activo';
delete from citas where doctor_id='dr-uno' and fecha > hoy_mx(); delete from ocupados where doctor_id='dr-uno' and fecha > hoy_mx();
\echo '--- 1 sin identidad: sin anticipo y máximo 3 citas'
set role authenticated; select set_config('request.jwt.claim.sub',:B,false);
select anticipo, anticipo_estado from reservar_cita('dr-uno','s1',hoy_mx()+2,'09:00','Presencial','Beto Paciente',null,false,'idem-14-001');
select estado from reservar_cita('dr-uno','s1',hoy_mx()+2,'09:30','Presencial','Beto Paciente',null,false,'idem-14-002');
select estado from reservar_cita('dr-uno','s1',hoy_mx()+2,'10:00','Presencial','Beto Paciente',null,false,'idem-14-003');
select estado from reservar_cita('dr-uno','s1',hoy_mx()+2,'10:30','Presencial','Beto Paciente',null,false,'idem-14-004');
\echo '--- 2 con identidad confirmada: sí hay anticipo y no hay límite'
reset role; update doctores set identidad_ok=true where id='dr-uno';
set role authenticated; select set_config('request.jwt.claim.sub',:B,false);
select anticipo>0, anticipo_estado from reservar_cita('dr-uno','s1',hoy_mx()+2,'10:30','Presencial','Beto Paciente',null,false,'idem-14-005');
\echo '--- 3 reporte sin sesión necesita contacto; con identidad confirmada no pausa'
set role anon; select set_config('request.jwt.claim.sub','',false);
select reportar_medico('dr-uno','no_es_el','No es el doctor',null);
select reportar_medico('dr-uno','no_es_el','No es el doctor','55 1111 2222')->>'pausado';
\echo '--- 4 sin identidad: un reporte lo pausa (deja de aparecer)'
reset role; update doctores set identidad_ok=false, verificado=true where id='dr-uno';
set role anon; select reportar_medico('dr-uno','soy_yo','Soy el Dr. real, alguien usa mi cédula','drreal@correo.mx')->>'pausado';
select 'anon lo ve', count(*) from doctores where id='dr-uno';
\echo '--- 5 cédula repetida: no se puede; reclamar la pausa'
reset role; update doctores set verificado=true where id='dr-uno';
insert into auth.users(id) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb') on conflict do nothing;
insert into doctores (id,user_id,nombre,especialidad,cedula,zona,direccion,modos,dias,horas,servicios,terminos_aceptados)
values ('dr-copia','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','Dra. Copia','Dermatología','12345678','Roma','Calle Falsa 999, Roma, CDMX','["Presencial"]','[1]','["09:00"]','[{"id":"s1","n":"C","p":1,"min":30}]',now());
set role authenticated; select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',false);
select reclamar_cedula('12345678','Dra. Real','5512345678','Es mía');
reset role; select verificado from doctores where id='dr-uno';
\echo '--- 6 panel'
set role authenticated; select set_config('request.jwt.claim.sub',:A,false);
select count(*) from jsonb_array_elements(admin_reportes()) x;
select admin_resolver_reporte((select (x->>'id')::bigint from jsonb_array_elements(admin_reportes()) x limit 1),'Llamé al consultorio');
select count(*) from jsonb_array_elements(admin_reportes()) x;
select set_config('request.jwt.claim.sub',:B,false);
select admin_reportes();
reset role; update config_plataforma set valor='false' where clave='anticipo_activo'; update doctores set verificado=true, identidad_ok=true where id='dr-uno';
