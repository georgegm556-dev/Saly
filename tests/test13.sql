\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
\set B '''22222222-2222-2222-2222-222222222222'''
\set D '''33333333-3333-3333-3333-333333333333'''
\set L '''99999999-9999-9999-9999-999999999999'''
\set X '''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'''
reset role;
insert into auth.users(id) values (:L),(:X) on conflict do nothing;
insert into medicos(user_id,doctor_id) values (:D,'dr-uno') on conflict do nothing;
update doctores set verificado=true, tarjeta_ok=true, suspendido=false where id='dr-uno';
\echo '--- 1 solo el médico invita; nombre obligatorio'
set role authenticated; select set_config('request.jwt.claim.sub',:B,false);
select invitar_asistente('Laura','agenda');
select set_config('request.jwt.claim.sub',:D,false);
select invitar_asistente('','agenda');
select invitar_asistente('Laura Recepción','agenda') as tok \gset
\echo '--- 2 cualquiera ve de quién es la invitación (sin sesión)'
set role anon; select ver_invitacion(:'tok')->>'medico', ver_invitacion(:'tok')->>'valida';
\echo '--- 3 Laura acepta; nadie más puede usar el mismo enlace'
set role authenticated; select set_config('request.jwt.claim.sub',:L,false);
select aceptar_invitacion(:'tok')->>'permiso';
select aceptar_invitacion(:'tok')->>'permiso';
select set_config('request.jwt.claim.sub',:X,false);
select aceptar_invitacion(:'tok');
select jsonb_array_length(mis_agendas());
\echo '--- 4 Laura ve la agenda pero no el motivo; X no ve nada'
reset role;
insert into citas (user_id,doctor_id,fecha,hora,modalidad,paciente,motivo,precio,folio,inicio,fin,origen) values
 (:B,'dr-uno',hoy_mx()+2,'11:00','Presencial','Beto','dolor fuerte',700,'M13',inicio_cita(hoy_mx()+2,'11:00'),inicio_cita(hoy_mx()+2,'11:30'),'app');
insert into ocupados (id,doctor_id,fecha,hora,tipo,user_id,inicio,fin,cita_id) select 'dr-uno_'||(hoy_mx()+2)::text||'_1100','dr-uno',hoy_mx()+2,'11:00','cita',:B,inicio,fin,id from citas where folio='M13';
set role authenticated; select set_config('request.jwt.claim.sub',:L,false);
select x->>'paciente', coalesce(x->>'motivo','(sin motivo)') from jsonb_array_elements(agenda_citas(hoy_mx(),hoy_mx()+5)) x where x->>'folio'='M13';
select set_config('request.jwt.claim.sub',:X,false);
select 'X ve', jsonb_array_length(agenda_citas(hoy_mx(),hoy_mx()+5));
select set_config('request.jwt.claim.sub',:D,false);
select x->>'motivo' from jsonb_array_elements(agenda_citas(hoy_mx(),hoy_mx()+5)) x where x->>'folio'='M13';
\echo '--- 5 Laura agenda a un paciente de teléfono (0% comisión), hasta 90 días adelante'
select set_config('request.jwt.claim.sub',:L,false);
select origen, contacto, precio from agenda_cita_consultorio('dr-uno','s1',hoy_mx()+3,'09:00','Presencial','Carla Teléfono','55 1234 5678');
select origen from agenda_cita_consultorio('dr-uno','s1',hoy_mx()+90,'09:00','Presencial','Lejos','');
select 'mismo horario', origen from agenda_cita_consultorio('dr-uno','s1',hoy_mx()+3,'09:00','Presencial','Otra','');
reset role; select id as cc from citas where paciente='Carla Teléfono' \gset
set role authenticated; select set_config('request.jwt.claim.sub',:L,false);
\echo '--- 6 mover la de consultorio sí; la de la app no'
select hora from agenda_mover(:'cc', hoy_mx()+3, '10:00');
reset role; select id as m13 from citas where folio='M13' \gset
set role authenticated; select set_config('request.jwt.claim.sub',:L,false);
select hora from agenda_mover(:'m13', hoy_mx()+3, '10:30');
\echo '--- 7 con permiso "ver" no puede agendar ni cancelar'
select set_config('request.jwt.claim.sub',:D,false);
select cambiar_asistente(:L,'ver');
select set_config('request.jwt.claim.sub',:L,false);
select origen from agenda_cita_consultorio('dr-uno','s1',hoy_mx()+4,'09:00','Presencial','Nadie','');
select cancelar_por_medico(:'cc');
select set_config('request.jwt.claim.sub',:D,false);
select cambiar_asistente(:L,'agenda');
select set_config('request.jwt.claim.sub',:L,false);
select cancelar_por_medico(:'cc');
reset role; select estado from citas where id=:'cc';
set role authenticated; select set_config('request.jwt.claim.sub',:L,false);
\echo '--- 8 pagos solo con permiso de pagos'
select count(*) from estado_cuenta_de('dr-uno', hoy_mx()-5, hoy_mx()+5);
\echo '--- 9 historial'
select set_config('request.jwt.claim.sub',:D,false);
select string_agg(x->>'quien'||' '||(x->>'accion'), ' | ') from jsonb_array_elements(mi_equipo()->'historial') x;
\echo '--- 10 calendario: la asistente no ve el token; el médico sí'
select mi_calendario('dr-uno')->>'token' is not null;
select set_config('request.jwt.claim.sub',:L,false);
select mi_calendario('dr-uno')->>'token' is null;
select guardar_calendario_externo('dr-uno','http://malo.com/x.ics');
select guardar_calendario_externo('dr-uno','webcal://p01-caldav.icloud.com/published/2/abc');
\echo '--- 11 eventos del calendario bloquean horarios; se juntan los encimados; una cita existente se respeta'
reset role;
select aplicar_calendario_externo('dr-uno', jsonb_build_array(
  jsonb_build_object('inicio', inicio_cita(hoy_mx()+5,'09:00'), 'fin', inicio_cita(hoy_mx()+5,'10:00')),
  jsonb_build_object('inicio', inicio_cita(hoy_mx()+5,'09:30'), 'fin', inicio_cita(hoy_mx()+5,'11:00')),
  jsonb_build_object('inicio', inicio_cita(hoy_mx()+2,'11:00'), 'fin', inicio_cita(hoy_mx()+2,'11:30'))));
select hora, tipo, fuente, fin - inicio from ocupados where doctor_id='dr-uno' and fuente='calendario' order by fecha, hora;
\echo '--- 12 un paciente ya no puede reservar en ese horario'
set role authenticated; select set_config('request.jwt.claim.sub',:B,false);
select estado from reservar_cita('dr-uno','s1',hoy_mx()+5,'10:00','Presencial','Beto Paciente',null,false,'idem-cal-13-1');
\echo '--- 13 sincronizar otra vez reemplaza (no duplica)'
reset role;
select aplicar_calendario_externo('dr-uno', '[]'::jsonb)->>'bloqueos';
select count(*) from ocupados where doctor_id='dr-uno' and fuente='calendario';
\echo '--- 14 feed del calendario con token'
select jsonb_array_length(calendario_feed((select token from calendario_doctor where doctor_id='dr-uno'))->'citas') > 0;
select calendario_feed(gen_random_uuid()) is null;
\echo '--- 15 quitar a Laura'
set role authenticated; select set_config('request.jwt.claim.sub',:D,false);
select cambiar_asistente(:L,'quitar');
select set_config('request.jwt.claim.sub',:L,false);
select jsonb_array_length(mis_agendas());
reset role;
