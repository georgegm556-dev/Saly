\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
\set A '''11111111-1111-1111-1111-111111111111'''
\set B '''22222222-2222-2222-2222-222222222222'''
reset role;
update doctores set verificado=true, suspendido=false, tarjeta_ok=true, dias='[0,1,2,3,4,5,6]'::jsonb where id='dr-uno';
update perfiles set plan=null, plan_estado=null where id=:B;
\echo '--- 1 sin membresía: día 13 sí, día 14 no'
set role authenticated; select set_config('request.jwt.claim.sub',:B,false);
select 'd13', estado from reservar_cita('dr-uno','s1',hoy_mx()+13,'09:00','Presencial','Beto Paciente',null,false,'idem-m11-1');
select 'd14', estado from reservar_cita('dr-uno','s1',hoy_mx()+14,'09:00','Presencial','Beto Paciente',null,false,'idem-m11-2');
\echo '--- 2 con membresía activa: día 45 sí, día 60 no'
reset role; update perfiles set plan='individual', plan_estado='active', socio='HD-123456', renovacion=now()+interval '20 days' where id=:B;
set role authenticated; select set_config('request.jwt.claim.sub',:B,false);
select 'd45', estado from reservar_cita('dr-uno','s1',hoy_mx()+45,'10:00','Presencial','Beto Paciente',null,false,'idem-m11-3');
select 'd60', estado from reservar_cita('dr-uno','s1',hoy_mx()+60,'10:00','Presencial','Beto Paciente',null,false,'idem-m11-4');
\echo '--- 3 pago vencido: vuelve a 14 días'
reset role; update perfiles set plan_estado='past_due' where id=:B;
set role authenticated; select set_config('request.jwt.claim.sub',:B,false);
select 'd30', estado from reservar_cita('dr-uno','s1',hoy_mx()+30,'10:00','Presencial','Beto Paciente',null,false,'idem-m11-5');
\echo '--- 4 credencial: cualquiera con el QR ve nombre corto, plan y vigencia; un código inventado no sirve'
reset role; select credencial as cred from perfiles where id=:B \gset
set role anon;
select verificar_credencial(:'cred')->>'valida', verificar_credencial(:'cred')->>'vigente', verificar_credencial(:'cred')->>'nombre', verificar_credencial(:'cred')->>'plan';
select verificar_credencial(gen_random_uuid())->>'valida';
select verificar_credencial(:'cred') ? 'telefono', verificar_credencial(:'cred') ? 'email';
\echo '--- 5 nadie puede cambiar su código ni leer el de otros'
reset role; set role authenticated; select set_config('request.jwt.claim.sub',:B,false);
update perfiles set credencial=gen_random_uuid() where id=:B;
select set_config('request.jwt.claim.sub',:A,false);
select 'Ana ve credenciales ajenas:', count(*) from perfiles where id=:B;
reset role; update perfiles set plan=null, plan_estado=null, socio=null, renovacion=null where id=:B;
