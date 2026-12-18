-- =====================================================================================
-- Saly · Validación de las actualizaciones 27 y 28 en el Supabase DE PRUEBAS
-- =====================================================================================
-- Cómo usarlo (editor SQL del proyecto de pruebas, vysqslajstqbqivlenni):
--   1. Solo la primera vez, y SOLO en el proyecto de pruebas (comprueba la URL del panel):
--        insert into public.config_plataforma (clave, valor) values ('entorno', '"pruebas"')
--        on conflict (clave) do update set valor = '"pruebas"';
--   2. Pega y ejecuta este archivo completo.
--
-- Qué hace: crea usuarios, médico, citas y avisos SINTÉTICOS, ejecuta los casos críticos con los
-- roles reales (authenticated) y al final lanza un error a propósito con el resultado. Ese error
-- deshace TODO: no queda ningún dato de prueba. El mensaje de error ES el informe:
--   «RESULTADO n/n correctas | FALLOS: …»
-- Si el proyecto no está marcado como pruebas, se detiene sin tocar nada.
-- No envía correos: no llama a la función ni al proveedor (eso se valida aparte, ver RECORRIDO.md).
-- =====================================================================================
do $validar$
declare
  p1 uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); m uuid := gen_random_uuid();
  r uuid := gen_random_uuid(); ad uuid := gen_random_uuid(); x uuid := gen_random_uuid();
  doc text := 'validacion-' || substr(md5(gen_random_uuid()::text), 1, 8);
  f date; g date; h date; ayer date;
  n int := 0; bien int := 0; fallos text[] := '{}';
  c1 citas; c2 citas; c3 citas; c4 citas; cx citas; v jsonb; v2 jsonb; t1 jsonb; t2 jsonb; s text; k int; id1 bigint;
  sTit uuid; sHija uuid; oTit uuid; oHija uuid; cob uuid;
begin
  -- 0. Identificación positiva del proyecto de pruebas
  if not exists (select 1 from config_plataforma where clave = 'entorno' and valor = '"pruebas"'::jsonb) then
    raise exception 'DETENIDO: este proyecto no está marcado como pruebas (config_plataforma.entorno). No se tocó nada.';
  end if;
  if to_regprocedure('public.reservar_seguimiento(uuid,date,text,text,boolean,text)') is null then
    raise exception 'DETENIDO: falta la actualización 28 (reservar_seguimiento no existe).';
  end if;
  f := hoy_mx() + 2; g := hoy_mx() + 3; h := hoy_mx() + 4; ayer := hoy_mx() - 1;

  -- Datos sintéticos
  insert into auth.users (id, email, aud, role) values
    (p1, 'p1-' || p1 || '@validacion.test', 'authenticated', 'authenticated'), (p2, 'p2-' || p2 || '@validacion.test', 'authenticated', 'authenticated'),
    (m, 'm-' || m || '@validacion.test', 'authenticated', 'authenticated'), (r, 'r-' || r || '@validacion.test', 'authenticated', 'authenticated'),
    (ad, 'ad-' || ad || '@validacion.test', 'authenticated', 'authenticated'), (x, 'x-' || x || '@validacion.test', 'authenticated', 'authenticated');
  insert into perfiles (id, nombre, aviso_aceptado, plan, miembros) values (p1, 'Paciente P1', now(), 'familiar', '[{"nombre":"Hija P1"}]');
  insert into perfiles (id, nombre, aviso_aceptado) values (p2, 'Paciente P2', now()), (x, 'Paciente X', now());
  insert into doctores (id, user_id, nombre, especialidad, cedula, zona, direccion, modos, dias, horas, servicios, terminos_aceptados, verificado, tarjeta_ok)
  values (doc, m, 'Dra. Validación', 'Medicina General', '87654321', 'Tlalpan', 'Calle de prueba 1',
          '["Presencial","Videoconsulta"]', '[0,1,2,3,4,5,6]', '["09:00","09:30","10:00","10:30","11:00","11:30","12:00","16:00","17:00"]',
          '[{"id":"s0","n":"Certificado","p":300,"min":15},{"id":"s1","n":"Consulta","p":650,"min":30,"mem":true}]', now(), true, true);
  update doctores set identidad_ok = true where id = doc;
  insert into medicos (user_id, doctor_id) values (m, doc) on conflict do nothing;
  insert into asistentes (doctor_id, user_id, nombre, permiso) values (doc, r, 'Recepción Validación', 'agenda');
  insert into admins (user_id, nombre) values (ad, 'Admin validación');
  update config_plataforma set valor = 'true' where clave = 'notificaciones_envio';
  update config_plataforma set valor = 'false' where clave = 'notificaciones_prueba';
  update config_plataforma set valor = 'null' where clave = 'notificaciones_piloto';

  -- Paciente 1 reserva con su sesión (rol authenticated real)
  perform set_config('request.jwt.claim.sub', p1::text, true); perform set_config('request.jwt.claims', json_build_object('sub', p1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  c1 := reservar_cita(doc, 's1', f, '09:00', 'Presencial', 'Paciente P1', null, false, 'val-' || p1 || '-1', 'app');
  begin perform 1 from notificaciones limit 1; s := 'leido'; exception when insufficient_privilege then s := 'denegado'; end;
  execute 'reset role';
  n := n + 1; if s = 'denegado' then bien := bien + 1; else fallos := fallos || 'RLS: un paciente leyó la tabla de avisos'; end if;

  -- H13 + reintento estable: token con huella nativa, solicitud guardada, recuperación
  t1 := notif_tomar(100);
  v := (select a from jsonb_array_elements(t1->'avisos') a where (a->>'tipo') = 'reserva_confirmada' and (a->>'clave') like c1.id::text || '%');
  n := n + 1; if v is not null and (v->>'token') ~ '^[0-9a-f]{48}$' and (enlace_ver(v->>'token')->>'estado') = 'vigente' then bien := bien + 1;
    else fallos := fallos || 'H13: el enlace del aviso no se pudo crear o leer'; end if;
  perform notif_guardar_solicitud((v->>'id')::bigint, jsonb_build_object('para', v->>'para', 'asunto', 'A', 'html', v->>'token', 'idem', v->>'clave'));
  update notificaciones set actualizada = now() - interval '11 minutes' where id = (v->>'id')::bigint;
  t2 := notif_tomar(100);
  v2 := (select a from jsonb_array_elements(t2->'avisos') a where (a->>'id') = (v->>'id'));
  n := n + 1; if v2 is not null and v2->>'token' = v->>'token' and v2->>'clave' = v->>'clave' and v2->'solicitud'->>'html' = v->>'token' then bien := bien + 1;
    else fallos := fallos || 'Caso 1–2: el reintento no conserva token, clave o solicitud'; end if;
  perform notif_resultado((v->>'id')::bigint, true, 'resend', 'val-em-1'); s := notif_resultado((v->>'id')::bigint, true, 'resend', 'val-em-1');
  n := n + 1; if s = 'aceptada' then bien := bien + 1; else fallos := fallos || 'Caso 1: el resultado repetido no concilia'; end if;

  -- Caso 16: webhook antes del resultado, duplicado y desordenado
  perform set_config('request.jwt.claim.sub', p2::text, true); execute 'set local role authenticated';
  c2 := reservar_cita(doc, 's1', f, '09:30', 'Presencial', 'Paciente P2', null, false, 'val-' || p2 || '-1', 'app');
  execute 'reset role';
  t1 := notif_tomar(100);
  id1 := (select (a->>'id')::bigint from jsonb_array_elements(t1->'avisos') a where (a->>'clave') like c2.id::text || ':reserva_confirmada%');
  s := notif_evento('val-svix-1', 'val-em-2', 'entregado', now());
  n := n + 1; if s = 'guardado' and notif_evento('val-svix-1', 'val-em-2', 'entregado', now()) = 'duplicado' then bien := bien + 1; else fallos := fallos || 'Caso 16: evento anticipado o duplicado mal tratado'; end if;
  perform notif_resultado(id1, true, 'resend', 'val-em-2');
  n := n + 1; if (select estado from notificaciones where id = id1) = 'entregada' then bien := bien + 1; else fallos := fallos || 'Caso 16: el evento guardado no se aplicó'; end if;
  perform notif_evento('val-svix-2', 'val-em-2', 'rebotado', now());
  n := n + 1; if (select estado from notificaciones where id = id1) = 'fallida' then bien := bien + 1; else fallos := fallos || 'Caso 16: un rebote posterior no se reflejó'; end if;

  -- Caso 3: simulación sin consumir
  update config_plataforma set valor = 'false' where clave = 'notificaciones_envio';
  update config_plataforma set valor = 'true' where clave = 'notificaciones_prueba';
  perform set_config('request.jwt.claim.sub', p2::text, true); execute 'set local role authenticated';
  c3 := reservar_cita(doc, 's1', g, '09:00', 'Presencial', 'Paciente P2', null, false, 'val-' || p2 || '-2', 'app');
  execute 'reset role';
  t1 := notif_tomar(100);
  n := n + 1; if t1->>'modo' = 'simulacion' and (select estado from notificaciones where cita_id = c3.id and tipo = 'reserva_confirmada') = 'en_cola' then bien := bien + 1;
    else fallos := fallos || 'Caso 3: la simulación consumió un aviso real'; end if;
  update config_plataforma set valor = 'true' where clave = 'notificaciones_envio';
  update config_plataforma set valor = 'false' where clave = 'notificaciones_prueba';

  -- Caso 4: preferencia
  perform set_config('request.jwt.claim.sub', p1::text, true); execute 'set local role authenticated';
  c4 := reservar_cita(doc, 's1', h, '10:00', 'Presencial', 'Paciente P1', null, false, 'val-' || p1 || '-2', 'app');
  update perfiles set notif = '{"recordatorios":false,"promos":false}' where id = p1;     -- como la app, con la sesión del paciente
  execute 'reset role';
  n := n + 1; if not exists (select 1 from notificaciones where cita_id = c4.id and tipo = 'recordatorio' and estado = 'en_cola') then bien := bien + 1;
    else fallos := fallos || 'Caso 4: apagar recordatorios no detuvo los pendientes'; end if;
  perform set_config('request.jwt.claim.sub', p1::text, true); execute 'set local role authenticated';
  update perfiles set notif = '{"recordatorios":true,"promos":false}' where id = p1;
  execute 'reset role';
  n := n + 1; if (select count(*) from notificaciones where cita_id = c4.id and tipo = 'recordatorio' and estado = 'en_cola') = 2 then bien := bien + 1;
    else fallos := fallos || 'Caso 4: encender no reprogramó los recordatorios futuros'; end if;

  -- Caso 5: incorporación idempotente (como administración)
  delete from notificaciones where cita_id = c3.id;
  perform set_config('request.jwt.claim.sub', ad::text, true); execute 'set local role authenticated';
  v := incorporar_citas_futuras(true); v2 := incorporar_citas_futuras(true);
  execute 'reset role';
  n := n + 1; if (select count(*) from notificaciones where cita_id = c3.id and tipo = 'recordatorio') = 2 and (v2->>'recordatorios_nuevos')::int = 0
     and not exists (select 1 from notificaciones where cita_id = c3.id and tipo = 'reserva_confirmada') then bien := bien + 1;
    else fallos := fallos || 'Caso 5: la incorporación duplica o crea confirmaciones'; end if;

  -- Caso 6 y 11: cambio invalida y pide confirmar de nuevo
  perform set_config('request.jwt.claim.sub', p2::text, true); execute 'set local role authenticated';
  perform confirmar_que_asistire(c3.id);
  perform reprogramar_cita(c3.id, g, '09:30', 'Presencial');
  execute 'reset role';
  n := n + 1; if (select confirmo_asistir from citas where id = c3.id) is null then bien := bien + 1; else fallos := fallos || 'Caso 11: reprogramar conservó la confirmación'; end if;
  n := n + 1; if not exists (select 1 from notificaciones x where x.cita_id = c3.id and x.tipo = 'recordatorio' and x.estado = 'en_cola' and x.version < (select version from citas where id = c3.id))
    then bien := bien + 1; else fallos := fallos || 'Caso 6: quedaron recordatorios de la versión anterior'; end if;

  -- Casos 7–9: seguimientos de dos familiares
  insert into citas (user_id, doctor_id, fecha, hora, modalidad, paciente, estado, precio, servicio, servicio_id, inicio, fin, origen, asistencia_medico, folio)
  values (p1, doc, ayer, '09:00', 'Presencial', 'Paciente P1', 'confirmada', 650, 'Consulta', 's1', inicio_cita(ayer, '09:00'), inicio_cita(ayer, '09:30'), 'app', 'asistio', 'VAL1') returning id into oTit;
  insert into citas (user_id, doctor_id, fecha, hora, modalidad, paciente, estado, precio, servicio, servicio_id, inicio, fin, origen, asistencia_medico, folio)
  values (p1, doc, ayer, '10:00', 'Presencial', 'Hija P1', 'confirmada', 650, 'Consulta', 's1', inicio_cita(ayer, '10:00'), inicio_cita(ayer, '10:30'), 'app', 'asistio', 'VAL2') returning id into oHija;
  perform set_config('request.jwt.claim.sub', r::text, true); execute 'set local role authenticated';
  begin perform indicar_seguimiento(oTit, true, 'x', null, 's1', null); s := 'permitido'; exception when others then s := sqlerrm; end;
  execute 'reset role';
  n := n + 1; if s = 'solo_profesional' then bien := bien + 1; else fallos := fallos || ('Caso 10: recepción indicó un seguimiento (' || s || ')'); end if;
  perform set_config('request.jwt.claim.sub', m::text, true); execute 'set local role authenticated';
  sTit := (indicar_seguimiento(oTit, true, 'en 2 semanas', null, 's1', null)->>'id')::uuid;
  sHija := (indicar_seguimiento(oHija, true, 'en 2 semanas', null, 's1', null)->>'id')::uuid;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', p1::text, true); execute 'set local role authenticated';
  cx := reservar_cita(doc, 's1', h, '12:00', 'Presencial', 'Paciente P1', null, false, 'val-' || p1 || '-3', 'app');
  cx := reservar_seguimiento(sHija, h, '16:00', 'Presencial', false, 'val-seg-' || p1);
  execute 'reset role';
  n := n + 1; if cx.paciente = 'Hija P1' and (select estado from seguimientos where id = sHija) = 'reservado' and (select estado from seguimientos where id = sTit) = 'indicado'
    then bien := bien + 1; else fallos := fallos || 'Casos 7–8: el seguimiento se asoció a otra persona o reserva'; end if;
  perform set_config('request.jwt.claim.sub', p1::text, true); execute 'set local role authenticated';
  perform cancelar_cita(cx.id);
  execute 'reset role';
  n := n + 1; if (select estado from seguimientos where id = sHija) = 'aceptado' then bien := bien + 1; else fallos := fallos || 'Caso 9: cancelar no devolvió el seguimiento a pendiente'; end if;

  -- Caso 10: recepción prepara, no publica; H14: enlace de video válido
  perform set_config('request.jwt.claim.sub', r::text, true); execute 'set local role authenticated';
  begin perform guardar_indicaciones_cita(c2.id, 'Ayuno de 8 horas', 'https://meet.example.com/validacion'); s := 'ok'; exception when others then s := sqlerrm; end;
  execute 'reset role';
  n := n + 1; if s = 'ok' and (select video_url from citas where id = c2.id) = 'https://meet.example.com/validacion' then bien := bien + 1;
    else fallos := fallos || ('H14/Caso 10: recepción no pudo guardar borrador o enlace (' || s || ')'); end if;
  perform set_config('request.jwt.claim.sub', p2::text, true); execute 'set local role authenticated';
  v := centro_cita(c2.id);
  execute 'reset role';
  n := n + 1; if v->'indicaciones_cita' = 'null'::jsonb or v->'indicaciones_cita' is null then bien := bien + 1; else fallos := fallos || 'Caso 10: el paciente vio un borrador'; end if;

  -- Caso 12: cubierta → saldo 0
  update citas set cubierta = true, descuento = 50 where id = c2.id;
  perform set_config('request.jwt.claim.sub', p2::text, true); execute 'set local role authenticated';
  v := centro_cita(c2.id);
  execute 'reset role';
  n := n + 1; if (v->'cita'->>'saldo')::int = 0 then bien := bien + 1; else fallos := fallos || 'Caso 12: una consulta cubierta muestra saldo'; end if;

  -- Caso 14: transferencias con aviso único
  insert into cobros_medicos (doctor_id, periodo_inicio, periodo_fin, neto, estado) values (doc, '2026-11-01', '2026-11-30', -540, 'a_favor_medico') returning id into cob;
  perform set_config('request.jwt.claim.sub', ad::text, true); execute 'set local role authenticated';
  perform admin_transferencia(cob, 'validacion', null, null, null); perform admin_transferencia(cob, 'validacion', null, null, 'otra nota');
  perform admin_transferencia(cob, 'programada', hoy_mx() + 5, null, null);
  execute 'reset role';
  n := n + 1; if (select count(*) from notificaciones where tipo = 'transferencia' and user_id = m) = 2 then bien := bien + 1; else fallos := fallos || 'Caso 14: avisos de transferencia duplicados o faltantes'; end if;

  -- Caso 15: comprobante privado
  -- H16: administración sube con su propia sesión (antes, la política de fotos podía bloquear toda subida)
  perform set_config('request.jwt.claim.sub', ad::text, true); execute 'set local role authenticated';
  begin insert into storage.objects (bucket_id, name) values ('comprobantes', cob || '/validacion.pdf'); s := 'ok'; exception when others then s := sqlerrm; end;
  if s <> 'ok' then execute 'reset role'; insert into storage.objects (bucket_id, name) values ('comprobantes', cob || '/validacion.pdf');
    perform set_config('request.jwt.claim.sub', ad::text, true); execute 'set local role authenticated'; end if;
  n := n + 1; if s = 'ok' then bien := bien + 1; else fallos := fallos || ('H16: administración no pudo subir un comprobante (' || s || ')'); end if;
  perform admin_registrar_comprobante(cob, cob || '/validacion.pdf');
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', x::text, true); execute 'set local role authenticated';
  k := (select count(*) from storage.objects where bucket_id = 'comprobantes' and name like cob || '/%');
  begin perform comprobante_de(cob); s := 'acceso'; exception when others then s := sqlerrm; end;
  execute 'reset role';
  n := n + 1; if k = 0 and s = 'no_permiso' then bien := bien + 1; else fallos := fallos || 'Caso 15: otra cuenta alcanzó el comprobante'; end if;
  perform set_config('request.jwt.claim.sub', m::text, true); execute 'set local role authenticated';
  k := (select count(*) from storage.objects where bucket_id = 'comprobantes' and name like cob || '/%');
  execute 'reset role';
  n := n + 1; if k = 1 then bien := bien + 1; else fallos := fallos || 'Caso 15: el profesional no ve su comprobante'; end if;

  -- Caso 13: carrera de lista de espera
  update config_plataforma set valor = 'true' where clave = 'lista_espera_citas';
  perform set_config('request.jwt.claim.sub', p2::text, true); execute 'set local role authenticated';
  perform inscribir_espera(doc, 's1', 'Presencial', hoy_mx(), hoy_mx() + 7, '{manana,tarde}', true);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', p1::text, true); execute 'set local role authenticated';
  perform cancelar_cita(c1.id);                          -- libera 09:00 → oferta a P2
  cx := reservar_cita(doc, 's1', f, '09:00', 'Presencial', 'Paciente P1', null, false, 'val-' || p1 || '-4', 'app');   -- reserva pública gana
  execute 'reset role';
  sTit := (select o.id from ofertas_espera o join espera_citas e on e.id = o.espera_id where e.user_id = p2 order by o.creada desc limit 1);
  perform set_config('request.jwt.claim.sub', p2::text, true); execute 'set local role authenticated';
  v := aceptar_oferta_espera(sTit, 'Paciente P2', 'val-espera-1');
  execute 'reset role';
  n := n + 1; if v->>'estado' = 'no_disponible' and (select estado from espera_citas where user_id = p2) = 'activa' then bien := bien + 1;
    else fallos := fallos || 'Caso 13: la oferta bloqueó la reserva pública o sacó de la lista'; end if;

  raise exception 'RESULTADO %/% correctas | FALLOS: % | (todo se deshizo: este error es intencional)', bien, n,
    case when array_length(fallos, 1) is null then 'ninguno' else array_to_string(fallos, ' ; ') end;
end $validar$;
