\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
\set A '''11111111-1111-1111-1111-111111111111'''
\set B '''22222222-2222-2222-2222-222222222222'''
\set D '''33333333-3333-3333-3333-333333333333'''
reset role;
insert into medicos(user_id,doctor_id) values (:D,'dr-uno') on conflict do nothing;
update doctores set verificado=true, identidad_ok=false, tarjeta_ok=true where id='dr-uno';
\echo '--- 1 sin identidad confirmada no publica'
set role authenticated; select set_config('request.jwt.claim.sub',:D,false);
select guardar_ebook(null,'Guía de la piel sana','Todo lo que necesitas saber para cuidar tu piel en casa, paso a paso.','Piel',199,40,'33333333-3333-3333-3333-333333333333/a.pdf',null);
reset role; update doctores set identidad_ok=true where id='dr-uno';
\echo '--- 2 sube, PDF ajeno no, envía a revisión'
set role authenticated; select set_config('request.jwt.claim.sub',:D,false);
select guardar_ebook(null,'Guía','Todo lo que necesitas saber para cuidar tu piel.','Piel',199,40,'otro/a.pdf',null);
select guardar_ebook(null,'Guía de la piel sana','Todo lo que necesitas saber para cuidar tu piel en casa, paso a paso.','Piel',200,40,'33333333-3333-3333-3333-333333333333/a.pdf',null) as eb \gset
select enviar_ebook_revision(:'eb');
select 'publico antes de aprobar', jsonb_array_length(ebooks_publicos());
\echo '--- 3 admin aprueba; rechazar sin nota no'
select set_config('request.jwt.claim.sub',:A,false);
select admin_revisar_ebook(:'eb', false, '');
select admin_revisar_ebook(:'eb', true, null);
set role anon; select 'publico', jsonb_array_length(ebooks_publicos()), (ebooks_publicos()->0) ? 'pdf_path';
\echo '--- 4 precio: socio 20%; con cupón ebook15 sigue 20% (el mayor); con regalo $0'
reset role; update perfiles set plan='individual', plan_estado='active' where id=:B;
select x.descuento, x.total, x.motivo from precio_ebook_para(:'eb', :B) x;
insert into cupones_lealtad (user_id,tarjeta,nivel,tipo,titulo) values (:B,9,3,'ebook15','15%');
select x.descuento, x.motivo from precio_ebook_para(:'eb', :B) x;
insert into cupones_lealtad (user_id,tarjeta,nivel,tipo,titulo) values (:B,9,6,'ebook_gratis','regalo');
select x.total, x.motivo from precio_ebook_para(:'eb', :B) x;
\echo '--- 5 compra: venta apagada; luego encendida; pagada usa el cupón; no compra dos veces'
select iniciar_compra_ebook(:B, :'eb');
update config_plataforma set valor='true' where clave='ebooks_venta_activa';
select iniciar_compra_ebook(:B, :'eb')->>'compra_id' as cp \gset
select ebook_pagado(:'cp', 'cs_test');
select estado from cupones_lealtad where user_id=:B and tipo='ebook_gratis';
select iniciar_compra_ebook(:B, :'eb');
\echo '--- 6 descarga: comprador y autor sí; otro no'
select ebook_para_descarga(:'eb', :B) is not null, ebook_para_descarga(:'eb', :D) is not null, ebook_para_descarga(:'eb', '44444444-4444-4444-4444-444444444444') is null;
\echo '--- 7 venta de $200 con 20% socio = $160 -> médico recibe 70% = 112 en su cierre'
update perfiles set plan=null, plan_estado=null where id=:B;
delete from cupones_lealtad where user_id=:B;
update compras_ebook set estado='reembolsada' where id=:'cp';
update perfiles set plan='individual', plan_estado='active' where id=:B;
select iniciar_compra_ebook(:B, :'eb')->>'total';
select ebook_pagado((select id from compras_ebook where estado='pendiente' and user_id=:B limit 1), 'cs_2');
select ventas_ebook from resumen_comisiones(hoy_mx()-1, hoy_mx()+1) where doctor_id='dr-uno';
update config_plataforma set valor='false' where clave='ebooks_venta_activa';
update perfiles set plan=null, plan_estado=null where id=:B;
