// Pruebas de servidor de la actualización 27 (recorrido) sobre Postgres local (PGlite).
// Uso:  cd tests/sql && npm install && node t27.mjs
import {base, como} from './base.mjs';

const db = await base();   // carga todas las actualizaciones en orden (27 y 28 incluidas)
const fallos = []; let n = 0;
const ok = (cond, msg) => { n++; if (!cond) { fallos.push(msg); console.log('  ✗', msg); } };
const q = async (sql, p) => (await db.query(sql, p)).rows;
const uno = async (sql, p) => (await q(sql, p))[0];
// Llama a una función como un usuario y devuelve {data} o {error: código}
async function rpc(uid, sql, p) {
  return como(db, uid, async () => {
    try { return {data: await uno(sql, p)}; }
    catch (e) { return {error: e.message, detalle: e.detail}; }
  });
}
const U = {p1: '00000000-0000-0000-0000-0000000000a1', p2: '00000000-0000-0000-0000-0000000000a2', p3: '00000000-0000-0000-0000-0000000000a3',
           m: '00000000-0000-0000-0000-0000000000b1', ad: '00000000-0000-0000-0000-0000000000c1', x: '00000000-0000-0000-0000-0000000000d1'};

// ---------- Preparación ----------
for (const [k, id] of Object.entries(U)) await q(`insert into auth.users(id, email) values ($1, $2)`, [id, k + '@prueba.test']);
for (const k of ['p1', 'p2', 'p3', 'x'])
  await q(`insert into perfiles(id, nombre, aviso_aceptado) values ($1, $2, now())`, [U[k], 'Paciente ' + k.toUpperCase()]);
await q(`insert into doctores (id, user_id, nombre, especialidad, cedula, zona, direccion, modos, dias, horas, servicios, terminos_aceptados, verificado, tarjeta_ok)
  values ('ana-lopez', $1, 'Dra. Ana López', 'Medicina General', '12345678', 'Tlalpan', 'Calzada de Tlalpan 4000',
   '["Presencial","Videoconsulta"]', '[0,1,2,3,4,5,6]', '["09:00","09:30","10:00","10:30","11:00","16:00"]',
   '[{"id":"s0","n":"Certificado médico","p":300,"min":15},{"id":"s1","n":"Consulta general","p":650,"min":30}]', now(), true, true)`, [U.m]);
await q(`update doctores set identidad_ok = true where id = 'ana-lopez'`);
await q(`insert into medicos(user_id, doctor_id) values ($1, 'ana-lopez') on conflict do nothing`, [U.m]);
await q(`insert into admins(user_id, nombre) values ($1, 'Admin prueba')`, [U.ad]);
const F = (await uno(`select (hoy_mx() + 2)::text f, (hoy_mx() + 3)::text g`));
const reservar = (uid, hora, idem, fecha = F.f, serv = 's1') => rpc(uid,
  `select * from reservar_cita('ana-lopez', $1, $2::date, $3, 'Presencial', $4, null, false, $5, 'app')`,
  [serv, fecha, hora, uid === U.p1 ? 'Paciente P1' : uid === U.p2 ? 'Paciente P2' : 'Paciente P3', idem]);

console.log('1. Reserva: doble clic y reintentos no duplican');
const r1 = await reservar(U.p1, '09:00', 'idem-p1-0001');
const r1b = await reservar(U.p1, '09:00', 'idem-p1-0001');
ok(r1.data && r1b.data && r1.data.id === r1b.data.id, 'el reintento devuelve la misma cita');
ok((await uno(`select count(*)::int n from citas where user_id = $1`, [U.p1])).n === 1, 'solo existe una cita');
ok(r1.data.precio === 650 && r1.data.servicio === 'Consulta general', 'se guarda el servicio y precio aceptados (no el primer servicio)');
const avisos1 = await q(`select tipo, estado from notificaciones where cita_id = $1 order by programada`, [r1.data.id]);
ok(avisos1.filter(a => a.tipo === 'reserva_confirmada').length === 1, 'un solo aviso de reserva confirmada');
ok(avisos1.filter(a => a.tipo === 'recordatorio').length === 2, 'dos recordatorios programados (24 h y 2 h)');

console.log('2. Horario ocupado durante la confirmación');
const r2 = await reservar(U.p2, '09:00', 'idem-p2-0001');
ok(r2.error === 'horario_ocupado', 'el segundo paciente recibe horario_ocupado');

console.log('3. Reprogramar invalida recordatorios anteriores');
const rp = await rpc(U.p1, `select * from reprogramar_cita($1, $2::date, '10:00', 'Presencial')`, [r1.data.id, F.f]);
ok(rp.data && rp.data.version === 2, 'la cita sube de versión');
const inval = await q(`select count(*)::int n from notificaciones where cita_id = $1 and tipo = 'recordatorio' and version = 1 and estado = 'invalidada'`, [r1.data.id]);
ok(inval[0].n === 2, 'los recordatorios de la versión anterior quedan invalidados');
ok((await q(`select 1 from notificaciones where cita_id = $1 and tipo = 'recordatorio' and version = 2 and estado = 'en_cola'`, [r1.data.id])).length === 2, 'se programan recordatorios nuevos');
ok((await q(`select 1 from notificaciones where cita_id = $1 and tipo = 'cambio_aceptado'`, [r1.data.id])).length === 1, 'se avisa el cambio');
ok((await q(`select 1 from historial_cita where cita_id = $1 and evento = 'horario_cambiado'`, [r1.data.id])).length === 1, 'el historial guarda el cambio');

console.log('4. Propuesta de cambio del médico');
await q(`update citas set anticipo = 200, anticipo_estado = 'pagado' where id = $1`, [r1.data.id]);
const antes = await uno(`select * from citas where id = $1`, [r1.data.id]);
const opciones = JSON.stringify([{fecha: F.g, hora: '09:00'}, {fecha: F.g, hora: '09:30'}]);
const sinPermiso = await rpc(U.x, `select proponer_cambio($1, $2::jsonb, 'x') r`, [r1.data.id, opciones]);
ok(sinPermiso.error === 'no_permiso', 'otra persona no puede proponer cambios');
const prop = await rpc(U.m, `select proponer_cambio($1, $2::jsonb, 'Tengo un congreso') r`, [r1.data.id, opciones]);
ok(prop.data && prop.data.r.estado === 'pendiente', 'el médico propone dos horarios');
ok((await uno(`select fecha::text, hora from citas where id = $1`, [r1.data.id])).hora === '10:00', 'la cita original sigue vigente mientras tanto');
// Alguien toma la primera opción antes de que el paciente responda
const r3 = await reservar(U.p3, '09:00', 'idem-p3-0001', F.g);
ok(!!r3.data, 'otro paciente toma el primer horario propuesto');
const conflicto = await rpc(U.p1, `select responder_propuesta($1, 'aceptar', 0, 'resp-0001') r`, [prop.data.r.id]);
ok(conflicto.data && conflicto.data.r.estado === 'ocupado' && conflicto.data.r.libres.length === 1, 'si el horario ya no está libre se ofrecen los restantes');
ok((await uno(`select hora from citas where id = $1`, [r1.data.id])).hora === '10:00', 'tras el conflicto la cita original no cambió');
const ajena = await rpc(U.p2, `select responder_propuesta($1, 'aceptar', 1, 'resp-x') r`, [prop.data.r.id]);
ok(ajena.error === 'no_permiso', 'otro paciente no puede responder');
const acepta = await rpc(U.p1, `select responder_propuesta($1, 'aceptar', 1, 'resp-0002') r`, [prop.data.r.id]);
const acepta2 = await rpc(U.p1, `select responder_propuesta($1, 'aceptar', 1, 'resp-0002') r`, [prop.data.r.id]);
ok(acepta.data && acepta.data.r.estado === 'aceptada', 'el paciente acepta la segunda opción');
ok(acepta2.data && acepta2.data.r.estado === 'aceptada', 'repetir la aceptación es idempotente');
const despues = await uno(`select * from citas where id = $1`, [r1.data.id]);
ok(despues.id === antes.id && despues.hora === '09:30' && despues.fecha.toISOString().slice(0, 10) === F.g, 'misma cita, nuevo horario');
ok(despues.precio === antes.precio && despues.origen === antes.origen && despues.folio === antes.folio, 'conserva precio, origen y folio');
ok(despues.anticipo === 200 && despues.anticipo_estado === 'pagado' && JSON.stringify(despues.reglas) === JSON.stringify(antes.reglas), 'conserva anticipo y reglas de comisión');
ok((await uno(`select count(*)::int n from ocupados where cita_id = $1`, [r1.data.id])).n === 1, 'solo ocupa un horario');
// Rechazo y vencimiento
const prop2 = await rpc(U.m, `select proponer_cambio($1, $2::jsonb, null) r`, [r1.data.id, JSON.stringify([{fecha: F.g, hora: '10:30'}])]);
const rech = await rpc(U.p1, `select responder_propuesta($1, 'rechazar', null, 'resp-0003') r`, [prop2.data.r.id]);
ok(rech.data && rech.data.r.estado === 'rechazada', 'el paciente puede rechazar');
ok((await uno(`select hora from citas where id = $1`, [r1.data.id])).hora === '09:30', 'al rechazar la cita no cambia');
const prop3 = await rpc(U.m, `select proponer_cambio($1, $2::jsonb, null) r`, [r1.data.id, JSON.stringify([{fecha: F.g, hora: '11:00'}])]);
await q(`update propuestas_cambio set vence = now() - interval '1 minute' where id = $1`, [prop3.data.r.id]);
const venc = await rpc(U.p1, `select responder_propuesta($1, 'aceptar', 0, 'resp-0004') r`, [prop3.data.r.id]);
ok(venc.data && venc.data.r.estado === 'vencida', 'una propuesta vencida no se puede aceptar');

console.log('5. Centro de cita y permisos');
const cP = await rpc(U.p1, `select centro_cita($1) r`, [r1.data.id]);
const cM = await rpc(U.m, `select centro_cita($1) r`, [r1.data.id]);
const cX = await rpc(U.x, `select centro_cita($1) r`, [r1.data.id]);
ok(cP.data && cP.data.r.rol === 'paciente' && cP.data.r.cita.saldo === 450, 'el paciente ve su cita con saldo = precio − anticipo');
ok(cM.data && cM.data.r.rol === 'equipo', 'el equipo del médico ve la cita');
ok(cX.error === 'no_permiso', 'nadie más puede verla');
const ind = await rpc(U.m, `select guardar_indicaciones_servicio('ana-lopez', 's1', 'Llega 10 minutos antes', 'Identificación') r`);
ok(!ind.error, 'el médico guarda indicaciones por servicio');
const indX = await rpc(U.x, `select guardar_indicaciones_servicio('ana-lopez', 's1', 'x', 'x') r`);
ok(indX.error === 'no_permiso', 'otra persona no puede escribir indicaciones');
const cP2 = await rpc(U.p1, `select centro_cita($1) r`, [r1.data.id]);
ok(cP2.data.r.indicaciones_servicio && cP2.data.r.indicaciones_servicio.autor === 'El médico', 'las indicaciones muestran su autoría');
let directo; try { directo = await como(db, U.p1, () => q(`select * from indicaciones_servicio`)); } catch (e) { directo = 'denegado'; }
ok(directo === 'denegado', 'las tablas nuevas no se leen directamente');

console.log('6. Cola de avisos: modo apagado, prueba, fallos y reintentos');
const apagado = await uno(`select notif_tomar(10) r`);
ok(apagado.r.modo === 'apagado' && apagado.r.avisos.length === 0, 'con las banderas apagadas no se toma nada');
// (Desde la 28 el modo simulación no toca la cola; la mecánica de reintentos se prueba en modo real sin proveedor: ver t28.)
await q(`update config_plataforma set valor = 'true' where clave = 'notificaciones_envio'`);
const t1 = await uno(`select notif_tomar(50) r`);
ok(t1.r.modo === 'real' && t1.r.avisos.length >= 1, 'en modo real se toman los avisos listos');
ok(t1.r.avisos.every(a => !('motivo' in a) && !JSON.stringify(a).includes('Dolor') && !('servicio' in a)), 'los avisos no llevan motivo ni servicio');
const a0 = t1.r.avisos[0];
ok((await uno(`select estado from notificaciones where id = $1`, [a0.id])).estado === 'enviando', 'queda «enviando»');
const f1 = await uno(`select notif_resultado($1, false, 'prueba', null, 'timeout', true) r`, [a0.id]);
const f1b = await uno(`select notif_resultado($1, false, 'prueba', null, 'timeout', true) r`, [a0.id]);
ok(f1.r === 'reintento' && f1b.r === 'en_cola', 'un fallo programa un reintento; repetir el resultado no duplica');
ok((await uno(`select notif_tomar(50) r`)).r.avisos.every(a => a.id !== a0.id), 'no se reenvía antes de su siguiente intento');
await q(`update notificaciones set siguiente_intento = now() - interval '1 second' where id = $1`, [a0.id]);
const t2 = await uno(`select notif_tomar(50) r`);
ok(t2.r.avisos.some(a => a.id === a0.id), 'se reintenta cuando toca');
await q(`update notificaciones set intentos = max_intentos where id = $1`, [a0.id]);
ok((await uno(`select notif_resultado($1, false, 'prueba', null, 'rechazado', true) r`, [a0.id])).r === 'fallida', 'al agotar intentos queda «fallida»');
const b0 = t1.r.avisos.find(a => a.id !== a0.id);
ok((await uno(`select notif_resultado($1, true, 'prueba', 'prov-1') r`, [b0.id])).r === 'aceptada', 'aceptada por el proveedor');
ok((await uno(`select estado from notificaciones where id = $1`, [b0.id])).estado === 'aceptada', 'aceptada ≠ entregada');
await uno(`select notif_entrega('prov-1', 'entregado')`);
ok((await uno(`select estado from notificaciones where id = $1`, [b0.id])).estado === 'entregada', 'solo el evento del proveedor la marca entregada');

console.log('7. Enlaces: la vista previa no cambia nada; vencidos no sirven');
// Un recordatorio vigente con su enlace
await q(`update notificaciones set programada = now() - interval '1 minute' where cita_id = $1 and tipo = 'recordatorio' and estado = 'en_cola' and version = (select version from citas where id = $1)`, [r1.data.id]);
const t3 = await uno(`select notif_tomar(50) r`);
const rec = t3.r.avisos.find(a => a.tipo === 'recordatorio');
ok(!!rec && /^[0-9a-f]{48}$/.test(rec.token), 'el recordatorio trae un enlace de un solo uso');
const ver = await rpc(null, `select enlace_ver($1) r`, [rec.token]);
ok(ver.data.r.estado === 'vigente' && ver.data.r.accion === 'confirmar_asistir', 'abrir el enlace solo lee');
ok((await uno(`select confirmo_asistir from citas where id = $1`, [r1.data.id])).confirmo_asistir === null, 'la vista previa no confirmó nada');
ok((await rpc(null, `select enlace_usar($1, 'ver') r`, [rec.token])).error === 'accion_no_permitida', 'el enlace solo permite su acción');
const usar = await rpc(null, `select enlace_usar($1, 'confirmar_asistir') r`, [rec.token]);
const usar2 = await rpc(null, `select enlace_usar($1, 'confirmar_asistir') r`, [rec.token]);
ok(usar.data.r.estado === 'confirmada' && usar2.data.r.estado === 'ya_confirmada', 'confirmar es explícito y de un solo uso');
ok((await q(`select 1 from enlaces_accion where huella = $1`, [rec.token])).length === 0, 'el token no se guarda en claro');
await q(`update enlaces_accion set vence = now() - interval '1 minute'`);
ok((await rpc(null, `select enlace_ver($1) r`, [rec.token])).data.r.estado === 'vencido', 'un enlace vencido se reporta como vencido');

console.log('8. Cancelar invalida lo pendiente y avisa');
await q(`update notificaciones set programada = now() + interval '1 hour' where cita_id = $1 and estado = 'aceptada'`, [r1.data.id]);
const canc = await rpc(U.p1, `select * from cancelar_cita($1)`, [r1.data.id]);
ok(canc.data && canc.data.estado === 'cancelada' && canc.data.anticipo_estado === 'reembolso_pendiente', 'cancelada con reembolso pendiente del anticipo');
ok((await uno(`select count(*)::int n from notificaciones where cita_id = $1 and estado = 'en_cola' and tipo = 'recordatorio'`, [r1.data.id])).n === 0, 'no quedan recordatorios pendientes');
ok((await q(`select 1 from notificaciones where cita_id = $1 and tipo = 'cancelacion'`, [r1.data.id])).length === 1, 'se avisa la cancelación');
const caso = await rpc(U.p1, `select abrir_caso($1, 'reembolso', 'Quiero saber cuándo me devuelven') r`, [r1.data.id]);
const caso2 = await rpc(U.p1, `select abrir_caso($1, 'reembolso', 'Otra vez') r`, [r1.data.id]);
ok(caso.data && caso2.data && caso.data.r.id === caso2.data.r.id && caso2.data.r.existente, 'el caso de soporte no se duplica');
ok((await rpc(U.x, `select abrir_caso($1, 'otro', 'mensaje ajeno') r`, [r1.data.id])).error === 'no_permiso', 'nadie más abre casos de esa cita');

console.log('9. Borrador del alta: privado y con control de versiones');
const b1 = await rpc(U.p2, `select guardar_borrador_alta('{"nombre":"Dra. Prueba"}'::jsonb, 0) r`);
const b2 = await rpc(U.p2, `select guardar_borrador_alta('{"nombre":"Dra. Prueba 2"}'::jsonb, 1) r`);
const b3 = await rpc(U.p2, `select guardar_borrador_alta('{"nombre":"Otro dispositivo"}'::jsonb, 1) r`);
ok(b1.data.r.ok && b2.data.r.ok && b2.data.r.version === 2, 'guarda y sube de versión');
ok(b3.data.r.conflicto && b3.data.r.datos.nombre === 'Dra. Prueba 2', 'una versión vieja recibe el conflicto con lo guardado');
ok((await rpc(U.x, `select mi_borrador_alta() r`)).data.r === null, 'otra cuenta no ve el borrador');
let bd; try { bd = await como(db, U.x, () => q(`select * from borradores_alta`)); } catch (e) { bd = 'denegado'; }
ok(bd === 'denegado', 'la tabla de borradores no se lee directamente');

console.log('10. Corregir asistencia');
const rc = await reservar(U.p2, '11:00', 'idem-p2-0002');
await q(`update citas set inicio = now() - interval '3 hours', fin = now() - interval '150 minutes', asistencia_medico = 'no_asistio' where id = $1`, [rc.data.id]);
ok((await rpc(U.m, `select corregir_asistencia($1, 'asistio', 'x', true) r`, [rc.data.id])).error === 'sin_motivo', 'pide motivo');
ok((await rpc(U.m, `select corregir_asistencia($1, 'asistio', 'Me equivoqué al marcar', false) r`, [rc.data.id])).error === 'sin_confirmar', 'pide confirmación explícita');
const corr = await rpc(U.m, `select corregir_asistencia($1, 'asistio', 'Me equivoqué al marcar', true) r`, [rc.data.id]);
ok(corr.data && corr.data.r.estado === 'corregida', 'dentro de la ventana se corrige');
ok((await q(`select 1 from historial_cita where cita_id = $1 and evento = 'asistencia_corregida' and actor = $2`, [rc.data.id, U.m])).length === 1, 'queda quién, qué y cuándo');
await q(`update citas set inicio = now() - interval '100 hours', fin = now() - interval '99 hours' where id = $1`, [rc.data.id]);
const sol = await rpc(U.m, `select corregir_asistencia($1, 'no_asistio', 'El paciente nunca llegó', true) r`, [rc.data.id]);
ok(sol.data && sol.data.r.estado === 'solicitud', 'fuera de la ventana se crea una solicitud');
ok((await uno(`select asistencia_medico from citas where id = $1`, [rc.data.id])).asistencia_medico === 'asistio', 'la asistencia no cambió');
ok((await rpc(U.x, `select corregir_asistencia($1, 'no_asistio', 'intento ajeno', true) r`, [rc.data.id])).error === 'no_permiso', 'sin permiso no se corrige');

console.log('11. Seguimiento indicado por el profesional');
const seg = await rpc(U.m, `select indicar_seguimiento($1, true, 'en 3 meses', null, 's1', 'Traer estudios') r`, [rc.data.id]);
ok(seg.data && seg.data.r.estado === 'indicado', 'el médico indica seguimiento tras la atención');
const segP = await rpc(U.p2, `select responder_seguimiento($1, 'aceptado') r`, [seg.data.r.id]);
ok(segP.data && segP.data.r.estado === 'aceptado', 'el paciente lo acepta');
// Desde la 28: una reserva ordinaria NO cumple el seguimiento; se reserva con reservar_seguimiento.
const rnew = await reservar(U.p2, '16:00', 'idem-p2-0003', F.g);
ok((await uno(`select estado from seguimientos where id = $1`, [seg.data.r.id])).estado === 'aceptado', 'una reserva ordinaria no marca el seguimiento');
const rseg = await rpc(U.p2, `select * from reservar_seguimiento($1, $2::date, '11:00', 'Presencial', false, 'idem-seg-0001')`, [seg.data.r.id, F.g]);
ok((await uno(`select estado, cita_reservada from seguimientos where id = $1`, [seg.data.r.id])).cita_reservada === rseg.data.id, 'al reservar el seguimiento queda «reservado» y ligado a esa cita');

console.log('12. Dinero a favor: reconocido ≠ transferido');
await q(`insert into cobros_medicos (doctor_id, periodo_inicio, periodo_fin, neto, estado) values ('ana-lopez', '2026-11-01', '2026-11-30', -540, 'a_favor_medico')`);
const cb = await uno(`select * from cobros_medicos where doctor_id = 'ana-lopez'`);
ok(cb.transferencia_estado === 'reconocido', 'un saldo a favor empieza como «reconocido»');
ok((await rpc(U.m, `select admin_transferencia($1, 'realizada', null, 'REF1', null) r`, [cb.id])).error === 'no_admin', 'el médico no puede marcarla');
ok((await rpc(U.ad, `select admin_transferencia($1, 'realizada', null, '', null) r`, [cb.id])).error === 'sin_referencia', '«realizada» exige referencia');
await rpc(U.ad, `select admin_transferencia($1, 'programada', $2::date, null, null) r`, [cb.id, F.g]);
ok((await uno(`select transferencia_estado from cobros_medicos where id = $1`, [cb.id])).transferencia_estado === 'programada', 'programada con fecha');
ok((await q(`select 1 from movimientos_medico where cobro_id = $1 and tipo = 'transferencia'`, [cb.id])).length === 0, 'programada no es pagada');
const ls1 = await rpc(U.ad, `select admin_saldos_favor() r`);
ok(ls1.data && ls1.data.r.length === 1 && Number(ls1.data.r[0].monto) === 540 && ls1.data.r[0].medico, 'administración ve el saldo pendiente con médico y monto');
ok((await rpc(U.m, `select admin_saldos_favor() r`)).error === 'no_admin', 'el médico no ve la lista de saldos');
await rpc(U.ad, `select admin_transferencia($1, 'realizada', '2026-12-03'::date, 'SPEI-123', null) r`, [cb.id]);
const cb2 = await uno(`select * from cobros_medicos where id = $1`, [cb.id]);
ok(cb2.transferencia_estado === 'realizada' && cb2.transferencia_ref === 'SPEI-123' && cb2.transferencia_realizada, 'realizada con referencia y fecha');
ok(new Date(cb2.transferencia_realizada).toISOString().startsWith('2026-12-03'), 'la fecha realizada es la del banco cuando se indica');
ok((await rpc(U.ad, `select admin_saldos_favor() r`)).data.r.length === 0, 'una vez realizada sale de la lista');
ok((await q(`select 1 from movimientos_medico where cobro_id = $1 and tipo = 'transferencia'`, [cb.id])).length === 1, 'queda en el libro de movimientos');

console.log('13. Lista de espera: competencia por el último horario');
ok((await rpc(U.p2, `select inscribir_espera('ana-lopez', 's1', 'Presencial', hoy_mx(), hoy_mx() + 10, null, true) r`)).error === 'funcion_apagada', 'apagada por bandera');
await q(`update config_plataforma set valor = 'true' where clave = 'lista_espera_citas'`);
const e2 = await rpc(U.p2, `select inscribir_espera('ana-lopez', 's1', 'Presencial', hoy_mx(), hoy_mx() + 10, null, true) r`);
const ex = await rpc(U.x, `select inscribir_espera('ana-lopez', 's1', 'Presencial', hoy_mx(), hoy_mx() + 10, null, true) r`);
ok(e2.data && ex.data, 'dos personas se inscriben');
ok((await q(`select 1 from citas where user_id = $1 and doctor_id = 'ana-lopez' and fecha = $2::date and hora = '10:00'`, [U.p2, F.f])).length === 0, 'inscribirse no reserva nada');
const r4 = await reservar(U.p3, '10:00', 'idem-p3-0002');
await rpc(U.p3, `select * from cancelar_cita($1)`, [r4.data.id]);
const ofs = await q(`select * from ofertas_espera where fecha = $1::date and hora = '10:00'`, [F.f]);
ok(ofs.length === 1 && ofs[0].espera_id === e2.data.r.id, 'el horario liberado se ofrece a una sola persona, en orden de inscripción');
// Alguien reserva el horario directamente antes de que P2 acepte
await reservar(U.p1, '10:00', 'idem-p1-0003');
const acep = await rpc(U.p2, `select aceptar_oferta_espera($1, 'Paciente P2', 'idem-p2-esp1') r`, [ofs[0].id]);
ok(acep.data && acep.data.r.estado === 'no_disponible', 'si otro lo tomó, la oferta se retira sin sobreventa');
ok((await uno(`select count(*)::int n from ocupados where doctor_id = 'ana-lopez' and fecha = $1::date and hora = '10:00'`, [F.f])).n === 1, 'el horario sigue ocupado una sola vez');
// Nuevo horario liberado: oferta para P2, acepta y no se duplica
const r5 = await reservar(U.p3, '10:30', 'idem-p3-0003');
await rpc(U.p3, `select * from cancelar_cita($1)`, [r5.data.id]);
const of2 = await uno(`select * from ofertas_espera where fecha = $1::date and hora = '10:30' and estado = 'enviada'`, [F.f]);
const ac2 = await rpc(U.p2, `select aceptar_oferta_espera($1, 'Paciente P2', 'idem-p2-esp2') r`, [of2.id]);
const ac3 = await rpc(U.p2, `select aceptar_oferta_espera($1, 'Paciente P2', 'idem-p2-esp2') r`, [of2.id]);
ok(ac2.data.r.estado === 'aceptada' && ac3.data.r.estado === 'aceptada' && ac2.data.r.cita.id === ac3.data.r.cita.id, 'aceptar crea una sola reserva');
ok((await q(`select 1 from notificaciones where tipo = 'oferta_espera'`)).length >= 2, 'cada oferta genera un aviso');

console.log('14. Aviso de nueva oferta (no es lista de espera)');
ok((await rpc(U.p1, `select pedir_aviso_oferta('Cardiología', null, false) r`)).error === 'sin_permiso', 'exige permiso explícito');
const av = await rpc(U.p1, `select pedir_aviso_oferta('Cardiología', 'Videoconsulta', true) r`);
const av2 = await rpc(U.p1, `select pedir_aviso_oferta('Cardiología', 'Videoconsulta', true) r`);
ok(av.data && av2.data && av.data.r.id === av2.data.r.id, 'pedirlo dos veces no lo duplica');
await q(`insert into auth.users(id) values ('00000000-0000-0000-0000-0000000000e1')`);
await q(`insert into doctores (id, user_id, nombre, especialidad, cedula, zona, direccion, modos, servicios, terminos_aceptados, verificado, tarjeta_ok)
  values ('beto-cardio', '00000000-0000-0000-0000-0000000000e1', 'Dr. Beto', 'Cardiología', '87654321', 'Coyoacán', 'Av. Universidad 1',
  '["Videoconsulta"]', '[{"id":"s0","n":"Consulta","p":900}]', now(), false, true)`);
ok((await q(`select 1 from notificaciones where tipo = 'nueva_oferta'`)).length === 0, 'un perfil sin verificar no dispara el aviso');
await q(`update doctores set verificado = true where id = 'beto-cardio'`);
ok((await q(`select 1 from notificaciones where tipo = 'nueva_oferta' and user_id = $1`, [U.p1])).length === 1, 'al publicarse se avisa una vez');
ok((await uno(`select estado from avisos_oferta where id = $1`, [av.data.r.id])).estado === 'avisado', 'el aviso queda «avisado»');

console.log('15. Medición sin datos personales');
await rpc(null, `select registrar_evento('busqueda_sin_oferta', 'abc123def456ghi', '{"especialidad":"Cardiología","motivo":"dolor de pecho","nombre":"Ana"}'::jsonb) r`);
const ev = await uno(`select props from eventos_recorrido order by id desc limit 1`);
ok(ev.props.especialidad === 'Cardiología' && !('motivo' in ev.props) && !('nombre' in ev.props), 'solo se guardan llaves permitidas');
ok((await rpc(U.p1, `select metricas_recorrido(hoy_mx() - 1, hoy_mx() + 1) r`)).error === 'no_admin', 'solo administración ve las métricas');
const met = await rpc(U.ad, `select metricas_recorrido(hoy_mx() - 1, hoy_mx() + 1) r`);
ok(met.data && met.data.r.reservas_confirmadas >= 4 && met.data.r.propuestas_aceptadas === 1, 'métricas con numeradores claros');

console.log('15. Columnas nuevas y franjas');
{const ra = await como(db, U.m, async () => { try { await q(`update doctores set accesibilidad = 'Elevador' where id = 'ana-lopez'`); return {}; } catch (e) { return {error: e.message}; } });
 ok(!ra.error && (await uno(`select accesibilidad a from doctores where id = 'ana-lopez'`)).a === 'Elevador', 'el médico puede escribir la accesibilidad (sin pedir permisos de lectura extra)'); if (ra.error) console.log(ra);}
ok((await uno(`select franja_de('18:30') f`)).f === 'tarde', '18:30 es «tarde», como en la app');

console.log(`\n${n - fallos.length}/${n} comprobaciones correctas`);
if (fallos.length) { console.log('FALLOS', fallos); process.exitCode = 1; } else console.log('TODO BIEN');
