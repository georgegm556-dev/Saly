\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
\set A '''11111111-1111-1111-1111-111111111111'''
\set B '''22222222-2222-2222-2222-222222222222'''
reset role;
alter table storage.objects add column if not exists created_at timestamptz default now();
insert into admins (user_id,nombre) values (:A,'Arumi') on conflict do nothing;
update doctores set verificado=false, identidad_ok=false, tarjeta_ok=true, suspendido=false where id='dr-dos';
delete from verificaciones_medico where doctor_id='dr-dos';
\echo '--- 1 no admin: no ve el panel ni aprueba'
set role authenticated; select set_config('request.jwt.claim.sub',:B,false);
select es_admin();
select admin_medicos();
select admin_verificar('dr-dos','cedula_sep','aprobado','SEP ok');
\echo '--- 2 admin ve a dr-dos pendiente'
select set_config('request.jwt.claim.sub',:A,false);
select es_admin();
select x->>'nombre', x->>'cedula_sep', x->>'identidad', x->>'publicado' from jsonb_array_elements(admin_medicos()) x where x->>'id'='dr-dos';
\echo '--- 3 sin evidencia no deja'
select admin_verificar('dr-dos','cedula_sep','aprobado','ok');
\echo '--- 4 aprueba cédula: aparece en el directorio con identidad por confirmar'
select admin_verificar('dr-dos','cedula_sep','aprobado','SEP: Médico Cirujano, UNAM 2010')->>'verificado';
set role anon;
select 'anon ve a dr-dos', count(*), bool_and(identidad_ok) from doctores where id='dr-dos';
\echo '--- 5 aprueba identidad'
set role authenticated; select set_config('request.jwt.claim.sub',:A,false);
select admin_verificar('dr-dos','identidad','aprobado','Videollamada, INE coincide')->>'verificado';
select identidad_ok from doctores where id='dr-dos';
select x->>'revisor' from jsonb_array_elements((select y->'historial' from jsonb_array_elements(admin_medicos(true)) y where y->>'id'='dr-dos')) x limit 1;
\echo '--- 6 el médico no puede marcarse identidad ni aviso'
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false);
update doctores set identidad_ok=true where id='dr-dos';
update doctores set aviso_enviado=true where id='dr-dos';
\echo '--- 7 si cambia su nombre, se vuelve a revisar todo'
reset role; update doctores set nombre='Dr. Otro Nombre' where id='dr-dos'; select verificado, identidad_ok from doctores where id='dr-dos';
\echo '--- 8 registrar un médico sin URL de aviso no falla'
insert into auth.users(id) values ('77777777-7777-7777-7777-777777777777') on conflict do nothing;
insert into doctores (id,user_id,nombre,especialidad,cedula,zona,direccion,modos,dias,horas,servicios,terminos_aceptados)
values ('dr-cinco','77777777-7777-7777-7777-777777777777','Dra. Cinco','Alergología','5555555','Tlalpan','Calle 5','["Presencial"]','[1]','["09:00"]','[{"id":"s1","n":"Consulta","p":600,"min":30}]',now());
update config_plataforma set valor='"https://ejemplo.invalid/functions/v1/aviso-medico"' where clave='aviso_medico_url';
insert into auth.users(id) values ('88888888-8888-8888-8888-888888888888') on conflict do nothing;
insert into doctores (id,user_id,nombre,especialidad,cedula,zona,direccion,modos,dias,horas,servicios,terminos_aceptados)
values ('dr-seis','88888888-8888-8888-8888-888888888888','Dr. Seis','Alergología','6666666','Tlalpan','Calle 6','["Presencial"]','[1]','["09:00"]','[{"id":"s1","n":"Consulta","p":600,"min":30}]',now());
select count(*) from doctores where id in ('dr-cinco','dr-seis');
update config_plataforma set valor='null' where clave='aviso_medico_url';
