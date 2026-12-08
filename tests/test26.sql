\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
\set A '''11111111-1111-1111-1111-111111111111'''
\set U '''33333333-3333-3333-3333-333333333333'''
\set D '''44444444-4444-4444-4444-444444444444'''
\set P '''99999999-9999-9999-9999-999999999999'''
reset role;
delete from medios_medico;
update doctores set verificado=true, suspendido=false, tarjeta_ok=true where id in ('dr-uno','dr-dos');
update doctores set sedes='[{"id":"c1","hospital":"Hospital Sur","consultorio":"12","direccion":"Calle 1","zona":"Sur","dias":[6],"horas":["18:00"]}]'::jsonb where id='dr-uno';
insert into auth.users (id, email) values (:P, 'pac@correo.com') on conflict do nothing;
\echo '--- 1 el médico sube: video, ruta en dos consultorios, lugar'
set role authenticated; select set_config('request.jwt.claim.sub',:U,false);
select 'video', medio_guardar('video','x',3,'Cómo es la primera consulta y qué traer',null,'dQw4w9WgXcQ',null) ? 'id';
select 'ruta1', medio_guardar('ruta','p',1,'Entra por la puerta principal','33333333-3333-3333-3333-333333333333/abcdefgh12.webp',null,array['sin_escalones']) ? 'id';
select 'ruta sede c1', medio_guardar('ruta','c1',1,'Entrada de Hospital Sur','33333333-3333-3333-3333-333333333333/abcdefgh13.webp',null,null) ? 'id';
select 'lugar', medio_guardar('lugar','p',2,null,'33333333-3333-3333-3333-333333333333/abcdefgh14.webp',null,array['bano_accesible']) ? 'id';
select 'el video quedó en sede p, paso 1', sede||orden from medios_medico where tipo='video';
\echo '--- 2 errores esperados'
select medio_guardar('ruta','p',1,'Entra','44444444-4444-4444-4444-444444444444/abcdefgh15.webp',null,null);
select medio_guardar('ruta','zz',1,'Entra','33333333-3333-3333-3333-333333333333/abcdefgh16.webp',null,null);
select medio_guardar('ruta','p',6,'Entra','33333333-3333-3333-3333-333333333333/abcdefgh16.webp',null,null);
select medio_guardar('lugar','p',5,null,'33333333-3333-3333-3333-333333333333/abcdefgh16.webp',null,null);
select medio_guardar('ruta','p',2,'',  '33333333-3333-3333-3333-333333333333/abcdefgh16.webp',null,null);
select medio_guardar('ruta','p',2,repeat('a',91),'33333333-3333-3333-3333-333333333333/abcdefgh16.webp',null,null);
select medio_guardar('video','p',1,'corto',null,'dQw4w9WgXcQ',null);
select medio_guardar('video','p',1,'Resumen suficiente aquí',null,'no-es-id',null);
select medio_guardar('ruta','p',2,'Pasillo','33333333-3333-3333-3333-333333333333/abcdefgh16.webp',null,array['helipuerto']);
\echo '--- 3 reemplazar lo pendiente devuelve la foto vieja para borrarla'
select 'borrar', medio_guardar('ruta','p',1,'Entra por la puerta azul','33333333-3333-3333-3333-333333333333/abcdefgh20.webp',null,null)->'borrar';
select 'pendientes del médico', count(*) from medios_medico;
\echo '--- 4 el paciente no ve nada pendiente; otro médico no ve lo ajeno'
select set_config('request.jwt.claim.sub',:P,false);
select 'paciente ve', count(*) from medios_medico;
select set_config('request.jwt.claim.sub',:D,false);
select 'otro médico ve', count(*) from medios_medico;
select medio_borrar((select id from medios_medico limit 1));
reset role; select 'otro médico no borró', count(*) from medios_medico;
\echo '--- 5 no admin no revisa; admin aprueba y rechaza'
set role authenticated; select set_config('request.jwt.claim.sub',:U,false);
select admin_medios();
reset role;
select id as lug from medios_medico where tipo='lugar' \gset
select id as rut from medios_medico where tipo='ruta' and sede='p' \gset
select id as vid from medios_medico where tipo='video' \gset
set role authenticated; select set_config('request.jwt.claim.sub',:A,false);
select 'en cola', jsonb_array_length(admin_medios());
select 'lugar sede c1', x->>'lugar' from jsonb_array_elements(admin_medios()) x where x->>'sede'='c1';
select admin_revisar_medio(:'lug', false, '');
select 'rechazo', admin_revisar_medio(:'lug', false, 'Aparece una persona');
select 'aprobar ruta', admin_revisar_medio(:'rut', true, null);
select 'aprobar video', admin_revisar_medio(:'vid', true, null);
\echo '--- 6 el paciente ve solo lo aprobado; anon también'
select set_config('request.jwt.claim.sub',:P,false);
select 'paciente ve', string_agg(tipo||':'||sede||':'||orden, ',' order by tipo) from medios_medico;
reset role; set role anon; select set_config('request.jwt.claim.sub','',false);
select 'anon ve', count(*) from medios_medico;
\echo '--- 7 foto nueva en el mismo paso: lo publicado sigue; al aprobar, se retira lo viejo'
reset role; set role authenticated; select set_config('request.jwt.claim.sub',:U,false);
select 'nueva', medio_guardar('ruta','p',1,'Entra por la puerta azul, junto a la farmacia','33333333-3333-3333-3333-333333333333/abcdefgh30.webp',null,null)->'borrar';
select set_config('request.jwt.claim.sub',:P,false);
select 'paciente sigue viendo', texto from medios_medico where tipo='ruta' and sede='p';
reset role; select id as nue from medios_medico where tipo='ruta' and sede='p' and estado='pendiente' \gset
set role authenticated; select set_config('request.jwt.claim.sub',:A,false);
select 'aprobar nueva', admin_revisar_medio(:'nue', true, null)->'borrar';
select set_config('request.jwt.claim.sub',:P,false);
select 'paciente ve la nueva', texto from medios_medico where tipo='ruta' and sede='p';
\echo '--- 8 médico oculto: no se ve su contenido'
reset role; update doctores set verificado=false where id='dr-uno';
set role authenticated; select set_config('request.jwt.claim.sub',:P,false);
select 'oculto', count(*) from medios_medico;
reset role; update doctores set verificado=true where id='dr-uno';
\echo '--- 9 el médico borra lo suyo'
set role authenticated; select set_config('request.jwt.claim.sub',:U,false);
select 'borra', medio_borrar((select id from medios_medico where tipo='lugar'));
reset role; select 'quedan', count(*) from medios_medico;
