// Pruebas de servidor de la actualización 28 (fiabilidad) sobre Postgres local (PGlite, con pgcrypto en «extensions» como Supabase).
// Cubren los casos 1–16 de la auditoría. Uso: cd tests/sql && node t28.mjs
// Esto NO sustituye la validación en un Supabase real (ver RECORRIDO.md).
import {base, como} from './base.mjs';

const db = await base();
const fallos = []; let n = 0;
const ok = (cond, msg) => { n++; if (!cond) { fallos.push(msg); console.log('  ✗', msg); } };
const q = async (sql, p) => (await db.query(sql, p)).rows;
const uno = async (sql, p) => (await q(sql, p))[0];
async function rpc(uid, sql, p) {
  return como(db, uid, async () => {
    try { return {data: await uno(sql, p)}; } catch (e) { return {error: e.message}; }
  });
}
const flag = (k, v) => q(`update config_plataforma set valor = $2::jsonb where clave = $1`, [k, JSON.stringify(v)]);
const U = {p1: '00000000-0000-0000-0000-0000000000a1', p2: '00000000-0000-0000-0000-0000000000a2',
           m: '00000000-0000-0000-0000-0000000000b1', r: '00000000-0000-0000-0000-0000000000b2',
           ad: '00000000-0000-0000-0000-0000000000c1', x: '00000000-0000-0000-0000-0000000000d1'};
for (const [k, id] of Object.entries(U)) await q(`insert into auth.users(id, email) values ($1, $2)`, [id, k + '@prueba.test']);
await q(`insert into perfiles(id, nombre, aviso_aceptado, plan, miembros) values ($1, 'Paciente P1', now(), 'familiar', '[{"nombre":"Hija P1"}]')`, [U.p1]);
for (const k of ['p2', 'x']) await q(`insert into perfiles(id, nombre, aviso_aceptado) values ($1, $2, now())`, [U[k], 'Paciente ' + k.toUpperCase()]);
await q(`insert into doctores (id, user_id, nombre, especialidad, cedula, zona, direccion, modos, dias, horas, servicios, terminos_aceptados, verificado, tarjeta_ok)
  values ('ana-lopez', $1, 'Dra. Ana López', 'Medicina General', '12345678', 'Tlalpan', 'Calzada de Tlalpan 4000',
   '["Presencial","Videoconsulta"]', '[0,1,2,3,4,5,6]', '["09:00","09:30","10:00","10:30","11:00","11:30","12:00","16:00","17:00"]',
   '[{"id":"s0","n":"Certificado médico","p":300,"min":15},{"id":"s1","n":"Consulta general","p":650,"min":30,"mem":true}]', now(), true, true)`, [U.m]);
await q(`update doctores set identidad_ok = true where id = 'ana-lopez'`);
await q(`insert into medicos(user_id, doctor_id) values ($1, 'ana-lopez') on conflict do nothing`, [U.m]);
await q(`insert into asistentes(doctor_id, user_id, nombre, permiso) values ('ana-lopez', $1, 'Recepción Laura', 'agenda')`, [U.r]);
await q(`insert into admins(user_id, nombre) values ($1, 'Admin prueba')`, [U.ad]);
const F = await uno(`select (hoy_mx() + 2)::text f, (hoy_mx() + 3)::text g, (hoy_mx() + 4)::text h, (hoy_mx() + 10)::text lejos`);
let k = 0;
const reservar = (uid, fecha, hora, serv = 's1', pac = null, mem = false) => rpc(uid,
  `select * from reservar_cita('ana-lopez', $1, $2::date, $3, 'Presencial', $4, null, $5, $6, 'app')`,
  [serv, fecha, hora, pac || (uid === U.p1 ? 'Paciente P1' : 'Paciente P2'), mem, 'idem-' + (++k).toString().padStart(6, '0')]);
const estado = async id => (await uno(`select estado, motivo from notificaciones where id = $1`, [id]));

// ======================= Notificaciones =======================
console.log('1–2. Respuesta perdida y reintento: mismo contenido, mismo enlace, misma clave');
await flag('notificaciones_envio', true);
const c1 = (await reservar(U.p1, F.f, '09:00')).data;
const conf = await uno(`select id, clave from notificaciones where cita_id = $1 and tipo = 'reserva_confirmada'`, [c1.id]);
let t = (await uno(`select notif_tomar(50) r`)).r;
let a = t.avisos.find(x => x.id === conf.id);
ok(a && a.para === 'p1@prueba.test' && /^[0-9a-f]{48}$/.test(a.token) && a.solicitud === null, 'el primer intento trae destinatario y token, sin solicitud previa');
const sol = {para: a.para, de: 'Saly <avisos@saly.test>', asunto: 'Tu cita en Saly está confirmada', html: '<p>…#/a/' + a.token + '</p>', texto: '… ' + a.token, idem: a.clave};
const g1 = (await uno(`select notif_guardar_solicitud($1, $2::jsonb) r`, [a.id, JSON.stringify(sol)])).r;
const g2 = (await uno(`select notif_guardar_solicitud($1, $2::jsonb) r`, [a.id, JSON.stringify({...sol, asunto: 'OTRO'})])).r;
ok(g1.asunto === sol.asunto && g2.asunto === sol.asunto, 'la solicitud guardada no se reemplaza (un segundo intento recibe la primera)');
// El proveedor aceptó pero la respuesta se perdió: el trabajador no registró nada. Pasan 10 minutos.
await q(`update notificaciones set actualizada = now() - interval '11 minutes' where id = $1`, [a.id]);
t = (await uno(`select notif_tomar(50) r`)).r;
const a2 = t.avisos.find(x => x.id === conf.id);
ok(a2 && a2.token === a.token && a2.clave === a.clave, 'el reintento lleva el mismo token y la misma clave de idempotencia');
ok(a2 && a2.solicitud && a2.solicitud.html === sol.html && a2.solicitud.idem === sol.idem, 'el reintento reutiliza la solicitud exacta del primer intento');
ok((await uno(`select count(*)::int n from enlaces_accion where cita_id = $1`, [c1.id])).n === 1, 'no se crean enlaces nuevos por reintentar');
// El proveedor devuelve la misma respuesta (misma clave) → se concilia sin duplicar
ok((await uno(`select notif_resultado($1, true, 'resend', 'em-1') r`, [a.id])).r === 'aceptada', 'el reintento se concilia como aceptada');
ok((await uno(`select notif_resultado($1, true, 'resend', 'em-1') r`, [a.id])).r === 'aceptada', 'repetir el resultado no cambia nada');
// Variante: la respuesta del primer intento llega tarde, después de recuperar el aviso a la cola
const c1b = (await reservar(U.p2, F.f, '09:30')).data;
const cb = await uno(`select id from notificaciones where cita_id = $1 and tipo = 'reserva_confirmada'`, [c1b.id]);
await uno(`select notif_tomar(50) r`);
await q(`update notificaciones set estado = 'en_cola', actualizada = now() where id = $1`, [cb.id]);   // recuperado
ok((await uno(`select notif_resultado($1, true, 'resend', 'em-2') r`, [cb.id])).r === 'aceptada', 'una aceptación tardía se registra');
const cbr = await uno(`select estado, conciliar from notificaciones where id = $1`, [cb.id]);
ok(cbr.estado === 'aceptada' && cbr.conciliar === true, 'queda marcada para conciliar y no se vuelve a tomar');
ok(!(await uno(`select notif_tomar(50) r`)).r.avisos.some(x => x.id === cb.id), 'no se reenvía');
// Un 409 de idempotencia con contenido distinto no se reintenta: queda para conciliar
await q(`update notificaciones set estado = 'enviando' where id = (select id from notificaciones where cita_id = $1 and tipo = 'recordatorio' order by programada limit 1)`, [c1b.id]);
const rid = (await uno(`select id from notificaciones where cita_id = $1 and estado = 'enviando'`, [c1b.id])).id;
ok((await uno(`select notif_resultado($1, false, 'resend', null, '409 invalid_idempotent_request', false) r`, [rid])).r === 'fallida', 'un conflicto de idempotencia no se reintenta');
ok((await uno(`select conciliar from notificaciones where id = $1`, [rid])).conciliar === true, 'y queda marcado para conciliar');

console.log('3. Simulación seguida de activación real sin consumir avisos');
await flag('notificaciones_envio', false); await flag('notificaciones_prueba', true);
const c3 = (await reservar(U.p2, F.g, '09:00')).data;
const n3 = await uno(`select id from notificaciones where cita_id = $1 and tipo = 'reserva_confirmada'`, [c3.id]);
t = (await uno(`select notif_tomar(50) r`)).r;
ok(t.modo === 'simulacion' && t.avisos.some(x => x.id === n3.id && x.token === 'simulacion'), 'la simulación compone el aviso sin token real');
ok((await estado(n3.id)).estado === 'en_cola', 'la simulación no cambia el estado del aviso real');
ok((await uno(`select count(*)::int n from notif_simulaciones where notificacion_id = $1`, [n3.id])).n === 1, 'la simulación queda en su propio registro');
await uno(`select notif_tomar(50) r`);
ok((await uno(`select count(*)::int n from notif_simulaciones where notificacion_id = $1`, [n3.id])).n === 1, 'no se vuelve a simular el mismo aviso el mismo día');
await flag('notificaciones_envio', true);
t = (await uno(`select notif_tomar(50) r`)).r;
ok(t.modo === 'real' && t.avisos.some(x => x.id === n3.id), 'al activar el envío real el aviso sigue disponible');
await flag('notificaciones_prueba', false);
// Conciliación de avisos marcados «aceptados» por el modo prueba de la 27
const legacy = await uno(`insert into notificaciones (clave, user_id, cita_id, tipo, version, programada, estado, proveedor, proveedor_id, aceptada_en, caduca)
  values ('legado-1', $1, $2, 'reserva_confirmada', 1, now(), 'aceptada', 'prueba', 'prueba-1', now(), now() + interval '1 day') returning id`, [U.p2, c3.id]);
const legacy2 = await uno(`insert into notificaciones (clave, user_id, cita_id, tipo, version, programada, estado, proveedor, aceptada_en, caduca)
  values ('legado-2', $1, $2, 'reserva_confirmada', 1, now() - interval '3 days', 'aceptada', 'prueba', now(), now() - interval '2 days') returning id`, [U.p2, c3.id]);
const inf = (await uno(`select conciliar_avisos_prueba(false) r`)).r;
ok(inf.aplicado === false && inf.vuelven_a_cola === 1 && inf.quedan_omitidos === 1, 'el informe separa los que siguen vigentes de los caducados');
ok((await estado(legacy.id)).estado === 'aceptada', 'el informe no cambia nada');
ok((await rpc(U.p1, `select conciliar_avisos_prueba(true) r`)).error === 'no_admin', 'solo administración concilia');
await rpc(U.ad, `select conciliar_avisos_prueba(true) r`);
ok((await estado(legacy.id)).estado === 'en_cola' && (await estado(legacy2.id)).estado === 'omitida', 'al aplicar: vigente vuelve a la cola, caducado queda omitido');

console.log('4. Cambio de preferencia después de crear recordatorios');
const c4 = (await reservar(U.p1, F.h, '10:00')).data;
const recs = () => q(`select id, estado, motivo, programada from notificaciones where cita_id = $1 and tipo = 'recordatorio' order by programada`, [c4.id]);
ok((await recs()).every(r => r.estado === 'en_cola'), 'dos recordatorios en cola');
await q(`update perfiles set notif = '{"recordatorios":false,"promos":false}' where id = $1`, [U.p1]);   // (en Supabase lo hace la app con su sesión)
ok((await recs()).every(r => r.estado === 'omitida' && r.motivo === 'preferencia_paciente'), 'apagar recordatorios detiene los pendientes');
// Uno de ellos ya habría pasado: al encender no debe volver
const [rA] = await recs();
await q(`update notificaciones set programada = now() - interval '1 hour' where id = $1`, [rA.id]);
await q(`update perfiles set notif = '{"recordatorios":true,"promos":false}' where id = $1`, [U.p1]);
const tras = await recs();
ok(tras.find(r => r.id === rA.id).estado === 'omitida', 'encender no programa recordatorios retroactivos');
ok(tras.filter(r => r.estado === 'en_cola').length === 1 && tras.length === 2, 'encender reactiva solo el futuro y sin duplicar');
// El trabajador revalida la preferencia justo antes de enviar
await q(`update notificaciones set programada = now() - interval '1 minute' where cita_id = $1 and tipo = 'recordatorio' and estado = 'en_cola'`, [c4.id]);
t = (await uno(`select notif_tomar(50) r`)).r;
const rec4 = t.avisos.find(x => x.tipo === 'recordatorio' && (x.fecha === F.h));
await q(`alter table perfiles disable trigger perfiles_recordatorios`);   // simula un cambio que el disparador no alcanzó
await q(`update perfiles set notif = '{"recordatorios":false}' where id = $1`, [U.p1]);
await q(`alter table perfiles enable trigger perfiles_recordatorios`);
ok(rec4 && (await uno(`select notif_antes_de_enviar($1) r`, [rec4.id])).r === 'preferencia_paciente', 'antes de enviar se revisa la preferencia vigente');
await q(`update perfiles set notif = '{"recordatorios":true}' where id = $1`, [U.p1]);

console.log('5. Incorporación repetida de citas futuras sin duplicar');
const c5 = (await reservar(U.p2, F.h, '11:00')).data;
await q(`delete from notificaciones where cita_id = $1`, [c5.id]);           // cita «anterior» al sistema de avisos
const sim = (await rpc(U.ad, `select incorporar_citas_futuras(false) r`)).data.r;
ok(sim.aplicado === false && sim.recordatorios_nuevos === 0 && sim.citas_candidatas >= 1, 'el modo informe no crea nada');
const i1 = (await rpc(U.ad, `select incorporar_citas_futuras(true) r`)).data.r;
const i2 = (await rpc(U.ad, `select incorporar_citas_futuras(true) r`)).data.r;
ok(i1.recordatorios_nuevos === 2 && i2.recordatorios_nuevos === 0, 'la segunda incorporación no duplica');
ok((await q(`select 1 from notificaciones where cita_id = $1 and tipo = 'reserva_confirmada'`, [c5.id])).length === 0, 'no se crean confirmaciones retroactivas');
await flag('cuentas_prueba', [U.p2]);
await q(`delete from notificaciones where cita_id = $1`, [c5.id]);
const i3 = (await rpc(U.ad, `select incorporar_citas_futuras(true) r`)).data.r;
ok(i3.excluidas_cuentas_prueba >= 1 && (await q(`select 1 from notificaciones where cita_id = $1`, [c5.id])).length === 0, 'las cuentas de prueba quedan fuera');
await flag('cuentas_prueba', []);
ok((await rpc(U.p1, `select incorporar_citas_futuras(true) r`)).error === 'no_admin', 'un paciente no puede incorporar');

console.log('6. Cancelación o cambio con avisos pendientes');
const c6 = (await reservar(U.p1, F.g, '10:00')).data;
await q(`update notificaciones set programada = now() - interval '1 minute' where cita_id = $1 and tipo = 'recordatorio'`, [c6.id]);
t = (await uno(`select notif_tomar(50) r`)).r;
const en6 = t.avisos.find(x => x.tipo === 'recordatorio' && x.fecha === F.g && x.hora === '10:00');
await rpc(U.p1, `select * from reprogramar_cita($1, $2::date, '10:30', 'Presencial')`, [c6.id, F.g]);
ok(en6 && (await uno(`select notif_antes_de_enviar($1) r`, [en6.id])).r === 'cita_cambiada', 'un aviso ya tomado se revalida y no sale si la cita cambió');
ok((await q(`select 1 from notificaciones where cita_id = $1 and tipo = 'recordatorio' and version = 1 and estado = 'en_cola'`, [c6.id])).length === 0, 'los pendientes de la versión anterior quedan invalidados');
await rpc(U.p1, `select * from cancelar_cita($1)`, [c6.id]);
ok((await q(`select 1 from notificaciones where cita_id = $1 and tipo = 'recordatorio' and estado = 'en_cola'`, [c6.id])).length === 0, 'cancelar invalida los recordatorios pendientes');
ok((await q(`select 1 from notificaciones where cita_id = $1 and tipo = 'cancelacion'`, [c6.id])).length === 1, 'y programa un solo aviso de cancelación');

// ======================= Seguimientos =======================
console.log('7–9. Seguimientos ligados a su reserva');
const ayer = (await uno(`select (hoy_mx() - 1)::text d`)).d;
const pasada = async (pac, serv) => (await uno(`insert into citas (user_id, doctor_id, fecha, hora, modalidad, paciente, estado, precio, servicio, servicio_id, inicio, fin, origen, asistencia_medico, folio)
  values ($1, 'ana-lopez', $2::date, '09:00', 'Presencial', $3, 'confirmada', 650, 'Consulta', $4, inicio_cita($2::date, '09:00'), inicio_cita($2::date, '09:30'), 'app', 'asistio', 'HDP' || floor(random()*1e6)::text) returning id`, [U.p1, ayer, pac, serv])).id;
const oTit = await pasada('Paciente P1', 's1'), oHija = await pasada('Hija P1', 's1'), oCert = await pasada('Paciente P1', 's0');
const indicar = (cita, serv) => rpc(U.m, `select indicar_seguimiento($1, true, 'en 2 semanas', null, $2, null) r`, [cita, serv]);
const sTit = (await indicar(oTit, 's1')).data.r, sHija = (await indicar(oHija, 's1')).data.r, sCert = (await indicar(oCert, 's0')).data.r;
// Una reserva ordinaria del titular con el mismo médico no toca ningún seguimiento
await reservar(U.p1, F.h, '12:00');
ok((await q(`select 1 from seguimientos where estado = 'reservado'`)).length === 0, 'una reserva ordinaria no completa seguimientos');
// Reservar el de la hija: solo cambia el de la hija y la cita queda a su nombre
const rH = await rpc(U.p1, `select * from reservar_seguimiento($1, $2::date, '16:00', 'Presencial', false, 'seg-hija-01')`, [sHija.id, F.h]);
ok(rH.data && rH.data.paciente === 'Hija P1' && rH.data.servicio_id === 's1', 'la cita del seguimiento es para la familiar y el servicio indicado');
const est = async id => (await uno(`select estado, cita_reservada from seguimientos where id = $1`, [id]));
ok((await est(sHija.id)).estado === 'reservado' && (await est(sTit.id)).estado === 'indicado', 'el seguimiento del titular no cambia');
const rH2 = await rpc(U.p1, `select * from reservar_seguimiento($1, $2::date, '16:00', 'Presencial', false, 'seg-hija-01')`, [sHija.id, F.h]);
ok(rH2.data && rH2.data.id === rH.data.id, 'repetir la misma reserva devuelve la misma cita');
ok((await rpc(U.p1, `select * from reservar_seguimiento($1, $2::date, '17:00', 'Presencial', false, 'seg-hija-02')`, [sHija.id, F.h])).error === 'ya_reservado', 'otra reserva distinta para el mismo seguimiento se rechaza');
// Servicio distinto: el de certificado reserva certificado y no toca los demás
const rC = await rpc(U.p1, `select * from reservar_seguimiento($1, $2::date, '17:00', 'Presencial', false, 'seg-cert-01')`, [sCert.id, F.h]);
ok(rC.data && rC.data.servicio_id === 's0' && (await est(sTit.id)).estado === 'indicado', 'cada seguimiento reserva su propio servicio');
ok((await rpc(U.p2, `select * from reservar_seguimiento($1, $2::date, '09:30', 'Presencial', false, 'seg-ajeno-01')`, [sTit.id, F.h])).error === 'no_encontrado', 'otra cuenta no puede reservar un seguimiento ajeno');
// Reprogramar la cita del seguimiento conserva la asociación; cancelarla lo devuelve a pendiente
await rpc(U.p1, `select * from reprogramar_cita($1, $2::date, '11:30', 'Presencial')`, [rH.data.id, F.h]);
ok((await est(sHija.id)).cita_reservada === rH.data.id, 'reprogramar conserva la asociación');
await rpc(U.p1, `select * from cancelar_cita($1)`, [rH.data.id]);
const sh = await est(sHija.id);
ok(sh.estado === 'aceptado' && sh.cita_reservada === null, 'cancelar la cita devuelve el seguimiento a «pendiente de reservar»');
// Atender la cita del seguimiento lo cierra
await q(`update citas set asistencia_medico = 'asistio' where id = $1`, [rC.data.id]);
ok((await est(sCert.id)).estado === 'cerrado', 'atendida la cita, el seguimiento se cierra');
// Informe de conciliación de la regla anterior
await q(`update seguimientos set estado = 'reservado', cita_reservada = null, reservado_en = null where id = $1`, [sTit.id]);
const conc = (await rpc(U.ad, `select conciliar_seguimientos() r`)).data.r;
ok(conc.length === 1 && conc[0].motivos.includes('asociado_por_regla_anterior'), 'el informe señala seguimientos asociados por la regla anterior');
ok((await est(sTit.id)).estado === 'reservado', 'el informe no repara nada por sí solo');

// ======================= Permisos clínicos =======================
console.log('10. Recepción con permiso de agenda');
const c10 = (await reservar(U.p2, F.h, '09:00')).data;
const rcp = await rpc(U.r, `select guardar_indicaciones_cita($1, 'Ayuno de 8 horas', 'https://meet.example.com/x') r`, [c10.id]);
ok(!rcp.error, 'recepción puede guardar (como borrador) y poner el enlace de video');
let cen = (await rpc(U.p2, `select centro_cita($1) r`, [c10.id])).data.r;
ok(cen.indicaciones_cita === null && cen.cita.video_url === 'https://meet.example.com/x', 'el paciente no ve el borrador; sí ve el enlace de video');
ok((await rpc(U.r, `select aprobar_indicaciones_cita($1) r`, [c10.id])).error === 'solo_profesional', 'recepción no puede publicar');
ok((await rpc(U.r, `select indicar_seguimiento($1, true, 'x', null, null, null) r`, [oTit])).error === 'solo_profesional', 'recepción no puede indicar seguimientos');
await rpc(U.r, `select guardar_indicaciones_servicio('ana-lopez', 's1', 'Traer estudios', null) r`);
ok((await uno(`select publicada, preparacion, borrador_preparacion from indicaciones_servicio where servicio_id = 's1'`)).borrador_preparacion === 'Traer estudios', 'las indicaciones por servicio de recepción quedan en borrador');
const eq = (await rpc(U.r, `select indicaciones_equipo($1) r`, [c10.id])).data.r;
ok(eq.puede_publicar === false && eq.cita.borrador_texto === 'Ayuno de 8 horas', 'el equipo ve el borrador y que no puede publicar');
ok(!(await rpc(U.m, `select aprobar_indicaciones_cita($1) r`, [c10.id])).error, 'el profesional aprueba');
cen = (await rpc(U.p2, `select centro_cita($1) r`, [c10.id])).data.r;
ok(cen.indicaciones_cita && cen.indicaciones_cita.texto === 'Ayuno de 8 horas' && /preparó Recepción Laura/.test(cen.indicaciones_cita.autor), 'tras aprobar, el paciente la ve con su autoría');
const orgR = await rpc(U.r, `select proponer_cambio($1, $2::jsonb, null) r`, [c10.id, JSON.stringify([{fecha: F.h, hora: '09:30'}])]); if (orgR.error) console.log('ORG', orgR.error);
ok(!orgR.error, 'recepción sigue pudiendo organizar la agenda');

// ======================= Reprogramación y cobertura =======================
console.log('11. Reprogramación después de confirmar asistencia (todas las rutas)');
const c11 = (await reservar(U.p2, F.g, '11:00')).data;
await rpc(U.p2, `select confirmar_que_asistire($1) r`, [c11.id]);
await q(`update citas set video_url = 'https://meet.example.com/y' where id = $1`, [c11.id]);
ok((await uno(`select confirmo_asistir from citas where id = $1`, [c11.id])).confirmo_asistir !== null, 'un cambio administrativo conserva la confirmación');
await rpc(U.p2, `select * from reprogramar_cita($1, $2::date, '11:30', 'Presencial')`, [c11.id, F.g]);
ok((await uno(`select confirmo_asistir from citas where id = $1`, [c11.id])).confirmo_asistir === null, 'reprogramar (paciente) pide confirmar de nuevo');
await rpc(U.p2, `select confirmar_que_asistire($1) r`, [c11.id]);
await q(`update citas set modalidad = 'Videoconsulta' where id = $1`, [c11.id]);
ok((await uno(`select confirmo_asistir from citas where id = $1`, [c11.id])).confirmo_asistir === null, 'cambiar solo la modalidad también');
const cons = (await uno(`insert into citas (user_id, doctor_id, fecha, hora, modalidad, paciente, estado, precio, servicio, servicio_id, inicio, fin, origen, slot, confirmo_asistir, folio)
  values ('00000000-0000-0000-0000-0000000000b1', 'ana-lopez', $1::date, '12:00', 'Presencial', 'Paciente consultorio', 'confirmada', 650, 'Consulta', 's1', inicio_cita($1::date, '12:00'), inicio_cita($1::date, '12:30'), 'consultorio', 'x-slot', now(), 'HDC1') returning id`, [F.g])).id;
const mv = await rpc(U.r, `select * from agenda_mover($1, $2::date, '11:30')`, [cons, F.h]); if (mv.error) console.log('MV', mv.error);
ok((await uno(`select confirmo_asistir from citas where id = $1`, [cons])).confirmo_asistir === null, 'mover desde recepción también');

console.log('12. Consulta cubierta: saldo correcto y cobertura revalidada al aceptar una propuesta');
await flag('cobertura_membresia', true);
await q(`update perfiles set plan = 'individual', plan_estado = 'active', renovacion = now() + interval '5 days 6 hours' where id = $1`, [U.p2]);
const c12 = (await reservar(U.p2, F.g, '16:00', 's1', null, true)).data;
ok(c12 && c12.cubierta, 'la cita queda cubierta por la membresía');
await q(`update citas set descuento = 50 where id = $1`, [c12.id]);
cen = (await rpc(U.p2, `select centro_cita($1) r`, [c12.id])).data.r;
ok(cen.cita.saldo === 0 && cen.cita.cubierta === true && cen.cita.descuento === 0, 'cubierta: no muestra saldo ni descuento');
const pr = (await rpc(U.m, `select proponer_cambio($1, $2::jsonb, null) r`, [c12.id, JSON.stringify([{fecha: F.lejos, hora: '10:00'}, {fecha: F.h, hora: '10:30'}])])).data.r;
const fuera = (await rpc(U.p2, `select responder_propuesta($1, 'aceptar', 0, 'cob-0001') r`, [pr.id])).data.r;
ok(fuera.estado === 'sin_cobertura', 'un horario fuera del periodo pagado no se acepta en silencio');
const tras12 = await uno(`select fecha::text, hora, cubierta, precio, folio from citas where id = $1`, [c12.id]);
ok(tras12.fecha === F.g && tras12.hora === '16:00' && tras12.cubierta === true, 'la cita original se conserva cubierta');
const dentro = (await rpc(U.p2, `select responder_propuesta($1, 'aceptar', 1, 'cob-0002') r`, [pr.id])).data.r;
ok(dentro.estado === 'aceptada' && dentro.cita.cubierta === true && dentro.cita.folio === c12.folio && dentro.cita.precio === c12.precio, 'dentro de la cobertura se acepta y conserva importe, folio y cobertura');
await flag('cobertura_membresia', false);
const pr2r = await rpc(U.m, `select proponer_cambio($1, $2::jsonb, null) r`, [c12.id, JSON.stringify([{fecha: F.f, hora: '10:30'}])]); if (pr2r.error) console.log('PR2', pr2r.error); const pr2 = pr2r.data.r;
ok((await rpc(U.p2, `select responder_propuesta($1, 'aceptar', 0, 'cob-0003') r`, [pr2.id])).data.r.estado === 'sin_cobertura', 'con la cobertura apagada tampoco se convierte en consulta de pago');
const sin = (await reservar(U.p1, F.g, '17:00')).data;
await q(`update citas set descuento = 50, anticipo = 200, anticipo_estado = 'pagado' where id = $1`, [sin.id]);
ok((await rpc(U.p1, `select centro_cita($1) r`, [sin.id])).data.r.cita.saldo === 400, 'sin cobertura: precio − descuento − anticipo pagado');

// ======================= Lista de espera =======================
console.log('13. Carrera entre oferta de espera y reserva pública');
await flag('lista_espera_citas', true);
const c13 = (await reservar(U.p1, F.f, '11:00')).data;
await rpc(U.p2, `select inscribir_espera('ana-lopez', 's1', 'Presencial', hoy_mx(), hoy_mx() + 7, '{manana,tarde}', true) r`);
await rpc(U.p1, `select * from cancelar_cita($1)`, [c13.id]);
const of = await uno(`select o.id from ofertas_espera o join espera_citas e on e.id = o.espera_id where e.user_id = $1 and o.estado = 'enviada'`, [U.p2]);
ok(!!of, 'el horario liberado se ofrece a la lista');
const pub = await reservar(U.x === U.x ? U.p1 : U.p1, F.f, '11:00');
ok(pub.data && pub.data.id, 'la reserva pública no queda bloqueada por la oferta (no hay apartado)');
const acc = (await rpc(U.p2, `select aceptar_oferta_espera($1, 'Paciente P2', 'espera-0001') r`, [of.id])).data.r;
ok(acc.estado === 'no_disponible', 'quien acepta tarde recibe el resultado real');
ok((await uno(`select estado from espera_citas where user_id = $1`, [U.p2])).estado === 'activa', 'y sigue en la lista con sus preferencias');
await flag('lista_espera_citas', false);
ok((await rpc(U.p1, `select inscribir_espera('ana-lopez', 's1', 'Presencial', hoy_mx(), hoy_mx() + 7, '{manana}', true) r`)).error === 'funcion_apagada', 'con la bandera apagada el servidor no inscribe');

// ======================= Transferencias y comprobantes =======================
console.log('14. Cambios de transferencia con aviso único');
const cob = (await uno(`insert into cobros_medicos (doctor_id, periodo_inicio, periodo_fin, neto, estado) values ('ana-lopez', '2026-11-01', '2026-11-30', -540, 'a_favor_medico') returning id`)).id;
const tr = () => q(`select tipo, estado, datos from notificaciones where tipo = 'transferencia' and user_id = $1 order by id`, [U.m]);
await rpc(U.ad, `select admin_transferencia($1, 'validacion', null, null, null) r`, [cob]);
await rpc(U.ad, `select admin_transferencia($1, 'validacion', null, null, 'nota nueva') r`, [cob]);
ok((await tr()).length === 1, 'una actualización sin cambio de estado no genera otro aviso');
await rpc(U.ad, `select admin_transferencia($1, 'programada', hoy_mx() + 5, null, null) r`, [cob]);
await rpc(U.ad, `select admin_transferencia($1, 'programada', hoy_mx() + 5, null, null) r`, [cob]);
ok((await tr()).length === 2, 'programarla avisa una vez');
await rpc(U.ad, `select admin_transferencia($1, 'programada', hoy_mx() + 6, null, null) r`, [cob]);
const avs = await tr();
ok(avs.length === 3, 'cambiar la fecha programada avisa de nuevo');
ok(avs.every(x => !JSON.stringify(x.datos).match(/540|monto|clabe|cuenta|ref/i)), 'el aviso no lleva montos ni datos bancarios');
await flag('notificaciones_envio', true);
await q(`update notificaciones set programada = now() - interval '1 minute' where tipo = 'transferencia'`);
t = (await uno(`select notif_tomar(50) r`)).r;
const vivos = t.avisos.filter(x => x.tipo === 'transferencia');
ok(vivos.length === 1 && vivos[0].token === null, 'solo sale el aviso del estado vigente, sin enlace con token');

console.log('15. Comprobantes: acceso restringido y archivo verificado');
ok((await rpc(U.ad, `select admin_registrar_comprobante($1, $2) r`, [cob, cob + '/spei.pdf'])).error === 'archivo_inexistente', 'una ruta sin archivo no se registra');
await q(`insert into storage.objects (bucket_id, name) values ('comprobantes', $1)`, [cob + '/spei.pdf']);
ok(!(await rpc(U.ad, `select admin_registrar_comprobante($1, $2) r`, [cob, cob + '/spei.pdf'])).error, 'con el archivo, administración lo registra');
ok((await rpc(U.m, `select comprobante_de($1) r`, [cob])).data.r.disponible === true, 'el profesional ve que está disponible');
ok((await rpc(U.x, `select comprobante_de($1) r`, [cob])).error === 'no_permiso', 'otra cuenta no tiene acceso');
ok((await rpc(U.r, `select comprobante_de($1) r`, [cob])).error === 'no_permiso', 'recepción sin permiso de pagos tampoco');
const verX = await como(db, U.x, () => q(`select name from storage.objects where bucket_id = 'comprobantes'`));
const verM = await como(db, U.m, () => q(`select name from storage.objects where bucket_id = 'comprobantes'`));
ok(verX.length === 0 && verM.length === 1, 'el almacenamiento solo entrega el archivo a quien corresponde');
let subir; try { await como(db, U.m, () => q(`insert into storage.objects (bucket_id, name) values ('comprobantes', $1)`, [cob + '/otro.pdf'])); subir = 'permitido'; } catch { subir = 'denegado'; }
ok(subir === 'denegado', 'el profesional no puede subir comprobantes');
await q(`delete from storage.objects where name = $1`, [cob + '/spei.pdf']);
ok((await rpc(U.m, `select comprobante_de($1) r`, [cob])).data.r.disponible === false, 'si el archivo desaparece, no se anuncia como disponible');

// ======================= Webhook =======================
console.log('16. Webhook duplicado, desordenado o antes del resultado');
const c16 = (await reservar(U.p2, F.h, '16:00')).data;
const n16 = await uno(`select id from notificaciones where cita_id = $1 and tipo = 'reserva_confirmada'`, [c16.id]);
await uno(`select notif_tomar(50) r`);
ok((await uno(`select notif_evento('svix-1', 'em-16', 'entregado', now()) r`)).r === 'guardado', 'un evento que llega antes del resultado se guarda');
ok((await uno(`select notif_evento('svix-1', 'em-16', 'entregado', now()) r`)).r === 'duplicado', 'el mismo evento repetido se ignora');
await uno(`select notif_resultado($1, true, 'resend', 'em-16') r`, [n16.id]);
ok((await estado(n16.id)).estado === 'entregada', 'al registrar el resultado se aplica el evento guardado');
const c16b = (await reservar(U.p2, F.g, '12:00')).data;
const n16b = await uno(`select id from notificaciones where cita_id = $1 and tipo = 'reserva_confirmada'`, [c16b.id]);
await uno(`select notif_tomar(50) r`);
await uno(`select notif_resultado($1, true, 'resend', 'em-17') r`, [n16b.id]);
await uno(`select notif_evento('svix-3', 'em-17', 'rebotado', now()) r`);
await uno(`select notif_evento('svix-2', 'em-17', 'entregado', now() - interval '1 minute') r`);
ok((await estado(n16b.id)).estado === 'fallida', 'un rebote gana aunque la entrega llegue después');
await uno(`select notif_evento('svix-4', 'em-16', 'rechazado', now()) r`);
const q16 = await estado(n16.id);
ok(q16.estado === 'entregada' && (await uno(`select queja from notificaciones where id = $1`, [n16.id])).queja === true, 'una queja no deshace la entrega; queda anotada aparte');

console.log('17. Banderas y estado para la app');
ok((await rpc(U.p1, `select estado_avisos() r`)).data.r.correo_activo === true, 'la app sabe si el correo real está activo');
await flag('notificaciones_envio', false);
ok((await uno(`select notif_tomar(10) r`)).r.modo === 'apagado', 'con las dos banderas apagadas no se toma nada');
await flag('notificaciones_envio', true); await flag('notificaciones_piloto', [U.p1]);
await q(`update notificaciones set programada = now() - interval '1 minute', siguiente_intento = null where estado = 'en_cola'`);
t = (await uno(`select notif_tomar(100) r`)).r;
ok(t.avisos.length > 0 && t.avisos.every(x => x.user_id === U.p1), 'en piloto solo salen avisos de las cuentas autorizadas');
const met = (await rpc(U.ad, `select metricas_recorrido(hoy_mx() - 30, hoy_mx() + 30) r`)).data.r;
ok(met.excluye.simulaciones >= 1 && met.periodo.zona === 'America/Mexico_City', 'las métricas declaran periodo y lo que excluyen');

console.log('18. Revisión independiente');
// (a) administración sube comprobantes con su propio rol (la política no puede leer cobros_medicos directamente)
let subeAdm; try { await como(db, U.ad, () => q(`insert into storage.objects (bucket_id, name) values ('comprobantes', $1)`, [cob + '/admin.pdf'])); subeAdm = 'ok'; } catch (e) { subeAdm = e.message; }
ok(subeAdm === 'ok', 'administración puede subir un comprobante con su sesión');
let subeMal; try { await como(db, U.ad, () => q(`insert into storage.objects (bucket_id, name) values ('comprobantes', $1)`, ['00000000-0000-0000-0000-000000000000/x.pdf'])); subeMal = 'ok'; } catch (e) { subeMal = 'denegado'; }
ok(subeMal === 'denegado', 'no se sube a la carpeta de un cobro inexistente');
// (b) un seguimiento no puede ligarse a una cita existente reutilizando una clave
const o2 = await pasada('Paciente P1', 's1');
const s2 = (await indicar(o2, 's1')).data.r;
const vieja = (await reservar(U.p1, F.h, '09:30')).data;
const reuse = await rpc(U.p1, `select * from reservar_seguimiento($1, $2::date, '09:30', 'Presencial', false, $3)`, [s2.id, F.h, vieja.idem_key]);
ok(reuse.error === 'reserva_no_coincide' && (await est(s2.id)).estado === 'indicado', 'reutilizar la clave de otra cita no marca el seguimiento');
// (c) un aviso atascado con los intentos agotados no se reenvía para siempre
await flag('notificaciones_piloto', null);
const c18 = (await reservar(U.p2, F.f, '10:00')).data;
const n18 = await uno(`select id from notificaciones where cita_id = $1 and tipo = 'reserva_confirmada'`, [c18.id]);
await q(`update notificaciones set estado = 'enviando', intentos = max_intentos, actualizada = now() - interval '11 minutes' where id = $1`, [n18.id]);
await uno(`select notif_tomar(50) r`);
const e18 = await uno(`select estado, conciliar from notificaciones where id = $1`, [n18.id]);
ok(e18.estado === 'fallida' && e18.conciliar === true, 'atascado sin intentos: queda fallida para conciliar');
// (d) un enlace de una versión anterior no confirma el horario nuevo
const c19 = (await reservar(U.p2, F.g, '09:30')).data;
await q(`update notificaciones set programada = now() - interval '1 minute' where cita_id = $1 and tipo = 'recordatorio'`, [c19.id]);
const t19 = (await uno(`select notif_tomar(50) r`)).r.avisos.find(x => x.tipo === 'recordatorio' && x.fecha === F.g && x.hora === '09:30');
await rpc(U.p2, `select * from reprogramar_cita($1, $2::date, '10:30', 'Presencial')`, [c19.id, F.g]);
ok(t19 && (await rpc(null, `select enlace_usar($1, 'confirmar_asistir') r`, [t19.token])).error === 'cita_cambiada', 'el enlace del horario anterior no confirma el nuevo');
// (e) una propuesta queda superada si el paciente reprogramó después
const c20 = (await reservar(U.p2, F.f, '12:00')).data;
const p20 = (await rpc(U.m, `select proponer_cambio($1, $2::jsonb, null) r`, [c20.id, JSON.stringify([{fecha: F.f, hora: '17:00'}])])).data.r;
await rpc(U.p2, `select * from reprogramar_cita($1, $2::date, '16:00', 'Presencial')`, [c20.id, F.f]);
const r20 = (await rpc(U.p2, `select responder_propuesta($1, 'aceptar', 0, 'sup-1') r`, [p20.id])).data.r;
ok(r20.estado === 'retirada' && (await uno(`select hora from citas where id = $1`, [c20.id])).hora === '16:00', 'una propuesta anterior a una reprogramación ya no aplica');
ok((await rpc(U.p2, `select responder_propuesta($1, null, 0, 'sup-2') r`, [p20.id])).error === 'decision_invalida', 'una decisión vacía se rechaza');
// (f) el libro del médico no guarda el correo del administrador; la solicitud se redacta al cerrarse
await rpc(U.ad, `select admin_transferencia($1, 'realizada', null, 'SPEI-9', null) r`, [cob]);
ok(!JSON.stringify(await q(`select * from movimientos_medico where cobro_id = $1`, [cob])).includes('@'), 'el movimiento no guarda el correo del administrador');
const red = await uno(`select solicitud from notif_solicitudes where notificacion_id = $1`, [conf.id]);
ok(red && red.solicitud.redactada && !('html' in red.solicitud) && !('para' in red.solicitud), 'la solicitud cerrada ya no guarda enlace ni destinatario');

console.log(`\n${n - fallos.length}/${n} comprobaciones correctas`);
console.log(fallos.length ? 'FALLOS ' + JSON.stringify(fallos) : 'TODO BIEN');
