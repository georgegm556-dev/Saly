\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
reset role;
delete from citas where idem_key like 'idem-t24%';
update doctores set sedes='[]', hospital='Hospital Uno', consultorio='Consultorio 1', direccion='Calle Uno 100, Roma', zona='Roma' where id='dr-uno';
set role authenticated; select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false);
\echo '--- 1 el médico agrega un segundo consultorio (lun y mié por la tarde)'
update doctores set sedes='[{"hospital":"Torre Médica Sur","consultorio":"Consultorio 402","direccion":"Av. Sur 200, Coyoacán","zona":"Coyoacán","dias":[1,3],"horas":["16:00","16:30","16:00","25:00"]}]' where id='dr-uno';
select 'sedes', jsonb_array_length(sedes), sedes->0->>'id', sedes->0->'horas' from doctores where id='dr-uno';
\echo '--- 2 se cruza con el horario principal (debe fallar)'
update doctores set sedes='[{"consultorio":"Otro","direccion":"Calle Dos 22","zona":"Del Valle","dias":[1],"horas":["09:00"]}]' where id='dr-uno';
\echo '--- 3 dos consultorios extra que se cruzan entre sí (debe fallar)'
update doctores set sedes='[{"consultorio":"A","direccion":"Calle A 1, CDMX","zona":"Roma","dias":[1],"horas":["17:00"]},{"consultorio":"B","direccion":"Calle B 2, CDMX","zona":"Roma","dias":[1],"horas":["17:00"]}]' where id='dr-uno';
\echo '--- 4 más de 4 consultorios (debe fallar) y uno incompleto (debe fallar)'
update doctores set sedes=(select jsonb_agg(jsonb_build_object('consultorio','C'||i,'direccion','Calle '||i||' 10','zona','Roma','dias',jsonb_build_array(i),'horas','["20:00"]'::jsonb)) from generate_series(0,3) i) where id='dr-uno';
update doctores set sedes='[{"consultorio":"","direccion":"x","zona":"","dias":[2],"horas":["18:00"]}]' where id='dr-uno';
select 'sigue igual', jsonb_array_length(sedes), sedes->0->>'consultorio' from doctores where id='dr-uno';
\echo '--- 5 el paciente agenda en cada consultorio: cada cita guarda su lugar'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
select 'principal', lugar, sede from reservar_cita('dr-uno','s1',(select d from generate_series(hoy_mx()+1,hoy_mx()+8,'1 day') d where extract(dow from d)=1 limit 1)::date,'09:00','Presencial','Ana Paciente',null,false,'idem-t24-001');
select 'segundo', lugar, sede from reservar_cita('dr-uno','s1',(select d from generate_series(hoy_mx()+1,hoy_mx()+8,'1 day') d where extract(dow from d)=3 limit 1)::date,'16:30','Presencial','Ana Paciente',null,false,'idem-t24-002');
select 'video', coalesce(lugar,'(sin lugar)'), sede from reservar_cita('dr-uno','s1',(select d from generate_series(hoy_mx()+1,hoy_mx()+8,'1 day') d where extract(dow from d)=1 limit 1)::date,'16:00','Videoconsulta','Ana Paciente',null,false,'idem-t24-003');
\echo '--- 6 un horario que no está en ningún consultorio (debe fallar)'
select reservar_cita('dr-uno','s1',(select d from generate_series(hoy_mx()+1,hoy_mx()+8,'1 day') d where extract(dow from d)=2 limit 1)::date,'16:00','Presencial','Ana Paciente',null,false,'idem-t24-004') is not null;
\echo '--- 7 la recepción ve el lugar de cada cita'
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false);
select 'agenda', string_agg((x->>'hora')||' '||coalesce(x->>'lugar','video'),' ; ' order by x->>'inicio') from jsonb_array_elements(agenda_citas(hoy_mx(),hoy_mx()+8)) x where x->>'folio' in (select folio from citas where idem_key like 'idem-t24%');
select 'mis_agendas', jsonb_array_length((mis_agendas()->0)->'sedes');
reset role; delete from citas where idem_key like 'idem-t24%'; delete from ocupados where cita_id is null and id like 'dr-uno_%' and tipo='cita';
update doctores set sedes='[]' where id='dr-uno';
