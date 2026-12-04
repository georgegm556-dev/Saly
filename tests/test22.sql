\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
\set U '''cccccccc-0000-0000-0000-000000000001'''
\set V '''cccccccc-0000-0000-0000-000000000002'''
reset role;
update config_plataforma set valor='true' where clave='lealtad_activa';
insert into auth.users (id,email) values (:U,'v1@correo.com'),(:V,'v2@correo.com') on conflict do nothing;
delete from citas where user_id in (:U,:V); delete from sellos_lealtad where user_id in (:U,:V);
delete from storage.objects where bucket_id='fotos-pacientes'; delete from perfiles where id in (:U,:V);
set role authenticated; select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000001',false);
insert into perfiles (id,nombre,telefono,aviso_aceptado) values (:U,'Lucía',null,now());
\echo '--- 1 perfil incompleto: dice qué falta'
select 'faltan', verificar_mi_perfil()->'faltan';
\echo '--- 2 el paciente no puede marcarse verificado él mismo (debe fallar)'
update perfiles set verificado_en=now() where id=:U;
\echo '--- 3 foto de otra cuenta y fecha futura (deben fallar)'
update perfiles set foto_path='cccccccc-0000-0000-0000-000000000002/perfil.jpg' where id=:U;
update perfiles set nacimiento=current_date+10 where id=:U;
\echo '--- 4 datos completos pero sin subir la foto: falta foto'
update perfiles set nombre='Lucía Pérez Gómez', telefono='5512345678', nacimiento='1990-05-04', foto_path='cccccccc-0000-0000-0000-000000000001/perfil.jpg' where id=:U;
select 'faltan', verificar_mi_perfil()->'faltan';
reset role; insert into storage.objects (bucket_id,name) values ('fotos-pacientes','cccccccc-0000-0000-0000-000000000001/perfil.jpg');
set role authenticated; select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000001',false);
\echo '--- 5 se verifica y gana 10 puntos; la segunda vez ya no'
select 'verifica', verificar_mi_perfil();
select 'otra vez', verificar_mi_perfil()->>'puntos';
select 'puntos', mi_lealtad()->>'puntos', mi_lealtad()->'historial'->0->>'texto', mi_lealtad()->'ultimo'->>'tipo', mi_lealtad()->>'por_verificacion';
\echo '--- 6 citas: la suya lleva foto; la de un familiar solo la insignia; la del consultorio nada'
reset role;
insert into citas (user_id,doctor_id,fecha,hora,modalidad,paciente,precio,folio,origen) values
 (:U,'dr-uno',current_date+3,'10:00','Presencial','Lucía Pérez Gómez',500,'T22A','app'),
 (:U,'dr-uno',current_date+4,'10:00','Presencial','Mateo Pérez',500,'T22B','app'),
 (:U,'dr-uno',current_date+5,'10:00','Presencial','Lucía Pérez Gómez',500,'T22C','consultorio');
select folio, paciente_verificado, coalesce(paciente_foto,'-') from citas where user_id=:U order by folio;
\echo '--- 7 quién ve la foto: el médico de la cita sí, otro médico no, otro paciente no'
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false); select 'dr-uno', puede_ver_foto_paciente('cccccccc-0000-0000-0000-000000000001/perfil.jpg');
select 'agenda dr-uno', (select string_agg((x->>'paciente')||'='||(x->>'verificado')||'/'||coalesce(x->>'foto','-'),' ; ') from jsonb_array_elements(agenda_citas(current_date,current_date+7)) x where x->>'folio' like 'T22%');
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false); select 'dr-dos', puede_ver_foto_paciente('cccccccc-0000-0000-0000-000000000001/perfil.jpg');
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false); select 'otro paciente', puede_ver_foto_paciente('cccccccc-0000-0000-0000-000000000001/perfil.jpg');
\echo '--- 8 borra su foto: pierde la insignia (y sus citas próximas), conserva los puntos'
select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000001',false);
update perfiles set foto_path=null where id=:U;
select 'verificado_en', verificado_en is not null from perfiles where id=:U;
select 'puntos', mi_lealtad()->>'puntos';
reset role; select folio, paciente_verificado, coalesce(paciente_foto,'-') from citas where user_id=:U and folio in ('T22A','T22B') order by folio;
\echo '--- 9 vuelve a subirla: se verifica otra vez sin puntos extra'
set role authenticated; select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000001',false);
update perfiles set foto_path='cccccccc-0000-0000-0000-000000000001/perfil.jpg' where id=:U;
select 'reverifica', verificar_mi_perfil()->>'verificado', verificar_mi_perfil()->>'puntos', mi_lealtad()->>'puntos';
reset role; select folio, paciente_verificado, coalesce(paciente_foto,'-') from citas where user_id=:U and folio='T22A';
\echo '--- 10 con la lealtad apagada se verifica pero no suma puntos'
set role authenticated; select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000002',false);
reset role; update config_plataforma set valor='false' where clave='lealtad_activa';
insert into perfiles (id,nombre,telefono,nacimiento,foto_path,aviso_aceptado) values (:V,'Raúl Soto','5598765432','1985-01-01','cccccccc-0000-0000-0000-000000000002/perfil.jpg',now());
insert into storage.objects (bucket_id,name) values ('fotos-pacientes','cccccccc-0000-0000-0000-000000000002/perfil.jpg');
set role authenticated; select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000002',false);
select 'sin lealtad', verificar_mi_perfil();
reset role; select 'sellos de verificación de V', count(*) from sellos_lealtad where user_id=:V;
delete from citas where user_id in (:U,:V); delete from sellos_lealtad where user_id in (:U,:V);
delete from storage.objects where bucket_id='fotos-pacientes'; delete from perfiles where id in (:U,:V);
