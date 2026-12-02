\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
\set M '''44444444-4444-4444-4444-444444444444'''
reset role;
insert into auth.users (id,email) select ('aaaaaaaa-0000-0000-0000-00000000000'||g)::uuid, 'p'||g||'@correo.com' from generate_series(1,7) g on conflict do nothing;
delete from citas where folio like 'D%';
-- p1, p2: nuevos, por enlace, asistieron -> cuentan
-- p3: nuevo, por enlace, pero el médico marcó no asistió -> no cuenta
-- p4: ya tenía una cita en Saly antes (app) -> no cuenta
-- p5: nuevo por enlace pero canceló -> no cuenta
-- p6: nuevo por enlace pero hace 120 días -> fuera de la ventana
-- p1 otra vez con el mismo médico -> no cuenta doble
insert into citas (user_id,doctor_id,fecha,hora,modalidad,paciente,precio,folio,inicio,fin,origen,asistencia_medico,estado,creada) values
 ('aaaaaaaa-0000-0000-0000-000000000001','dr-dos',hoy_mx()-10,'09:00','Presencial','P1',800,'D1',inicio_cita(hoy_mx()-10,'09:00'),inicio_cita(hoy_mx()-10,'09:30'),'enlace_medico','asistio','confirmada',now()-interval '12 days'),
 ('aaaaaaaa-0000-0000-0000-000000000001','dr-dos',hoy_mx()-3,'09:00','Presencial','P1',800,'D1b',inicio_cita(hoy_mx()-3,'09:00'),inicio_cita(hoy_mx()-3,'09:30'),'enlace_medico','asistio','confirmada',now()-interval '5 days'),
 ('aaaaaaaa-0000-0000-0000-000000000002','dr-dos',hoy_mx()-20,'10:00','Presencial','P2',800,'D2',inicio_cita(hoy_mx()-20,'10:00'),inicio_cita(hoy_mx()-20,'10:30'),'enlace_medico','asistio','confirmada',now()-interval '22 days'),
 ('aaaaaaaa-0000-0000-0000-000000000003','dr-dos',hoy_mx()-15,'11:00','Presencial','P3',800,'D3',inicio_cita(hoy_mx()-15,'11:00'),inicio_cita(hoy_mx()-15,'11:30'),'enlace_medico','no_asistio','confirmada',now()-interval '16 days'),
 ('aaaaaaaa-0000-0000-0000-000000000004','dr-uno',hoy_mx()-50,'11:00','Presencial','P4',800,'D4a',inicio_cita(hoy_mx()-50,'11:00'),inicio_cita(hoy_mx()-50,'11:30'),'app','asistio','confirmada',now()-interval '52 days'),
 ('aaaaaaaa-0000-0000-0000-000000000004','dr-dos',hoy_mx()-8,'12:00','Presencial','P4',800,'D4',inicio_cita(hoy_mx()-8,'12:00'),inicio_cita(hoy_mx()-8,'12:30'),'enlace_medico','asistio','confirmada',now()-interval '9 days'),
 ('aaaaaaaa-0000-0000-0000-000000000005','dr-dos',hoy_mx()-6,'12:00','Presencial','P5',800,'D5',inicio_cita(hoy_mx()-6,'12:00'),inicio_cita(hoy_mx()-6,'12:30'),'enlace_medico',null,'cancelada',now()-interval '7 days'),
 ('aaaaaaaa-0000-0000-0000-000000000006','dr-dos',hoy_mx()-120,'12:00','Presencial','P6',800,'D6',inicio_cita(hoy_mx()-120,'12:00'),inicio_cita(hoy_mx()-120,'12:30'),'enlace_medico','asistio','confirmada',now()-interval '121 days');
\echo '--- 1 cuentan solo P1 y P2 (2 de 3): aún no es destacado'
select 'traidos', string_agg(right(user_id::text,1), ',' order by user_id) from traidos_por('dr-dos');
select 'destacados', medicos_destacados();
set role authenticated; select set_config('request.jwt.claim.sub',:M,false);
select 'mi_destacado', mi_destacado();
\echo '--- 2 llega P7 (nuevo, asistió): ya es destacado y aparece en la lista pública'
reset role;
insert into citas (user_id,doctor_id,fecha,hora,modalidad,paciente,precio,folio,inicio,fin,origen,asistencia_medico,estado,creada) values
 ('aaaaaaaa-0000-0000-0000-000000000007','dr-dos',hoy_mx()-1,'13:00','Presencial','P7',800,'D7',inicio_cita(hoy_mx()-1,'13:00'),inicio_cita(hoy_mx()-1,'13:30'),'enlace_medico','asistio','confirmada',now()-interval '2 days');
set role anon; select 'publico (anon)', medicos_destacados();
set role authenticated; select set_config('request.jwt.claim.sub',:M,false);
select 'mi_destacado', mi_destacado();
\echo '--- 3 nadie más puede ver quiénes son los pacientes ni bloquear'
select traidos_por('dr-dos');
select admin_destacado('dr-dos', true);
\echo '--- 4 el admin le quita el destacado'
reset role; insert into admins (user_id, nombre) values ('11111111-1111-1111-1111-111111111111','Admin') on conflict do nothing;
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
select admin_destacado('dr-dos', true);
select 'tras bloqueo', medicos_destacados();
select admin_destacado('dr-dos', false);
select 'devuelto', medicos_destacados();
reset role;
