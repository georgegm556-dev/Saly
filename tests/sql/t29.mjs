// Pruebas de servidor de la actualización 29 sobre Postgres local (PGlite). SIMULADO: no sustituye la validación en el
// Supabase de pruebas (ver validacion/validar-29-qa.sql). Uso: cd tests/sql && node t29.mjs
import {base, como} from './base.mjs';

const db = await base();
const fallos = []; let n = 0;
const ok = (cond, msg) => { n++; if (!cond) { fallos.push(msg); console.log('  ✗', msg); } };
const q = async (sql, p) => (await db.query(sql, p)).rows;
const uno = async (sql, p) => (await q(sql, p))[0];
const rpc = (uid, sql, p) => como(db, uid, async () => { try { return {data: await uno(sql, p)}; } catch (e) { return {error: e.message}; } });
const U = {p1: '00000000-0000-0000-0000-0000000000a1', p2: '00000000-0000-0000-0000-0000000000a2', m: '00000000-0000-0000-0000-0000000000b1',
           r: '00000000-0000-0000-0000-0000000000b2', ad: '00000000-0000-0000-0000-0000000000c1', m2: '00000000-0000-0000-0000-0000000000b3'};
for (const [k, id] of Object.entries(U)) await q(`insert into auth.users(id, email) values ($1, $2)`, [id, k + '@prueba.test']);
for (const k of ['p1', 'p2']) await q(`insert into perfiles(id, nombre, aviso_aceptado) values ($1, $2, now())`, [U[k], 'Paciente ' + k.toUpperCase()]);
// Agenda con descanso: 09:00, 10:00, 11:00 | 16:00, 17:00 (paso 60) y un servicio de 60 y otro de 30 minutos
const SERV = '[{"id":"s0","n":"Consulta general","p":900,"min":30},{"id":"s1","n":"Valoración larga","p":1500,"min":60}]';
await q(`insert into doctores (id, user_id, nombre, especialidad, cedula, zona, direccion, modos, dias, horas, servicios, terminos_aceptados, verificado, tarjeta_ok)
  values ('ana', $1, 'Dra. Ana López', 'Medicina General', '12345678', 'Tlalpan', 'Calzada de Tlalpan 4000', '["Presencial","Videoconsulta"]',
  '[0,1,2,3,4,5,6]', '["09:00","09:30","10:00","10:30","11:00","16:00","16:30"]', $2, now(), true, true)`, [U.m, SERV]);
await q(`update doctores set identidad_ok = true where id = 'ana'`);
await q(`insert into medicos(user_id, doctor_id) values ($1, 'ana') on conflict do nothing`, [U.m]);
await q(`insert into asistentes(doctor_id, user_id, nombre, permiso) values ('ana', $1, 'Recepción', 'agenda')`, [U.r]);
await q(`insert into admins(user_id, nombre) values ($1, 'Admin')`, [U.ad]);
const F = (await uno(`select (hoy_mx() + 2)::text f`)).f;
let k = 0;
const reservar = (uid, hora, serv = 's0', modo = 'Presencial') => rpc(uid,
  `select * from reservar_cita('ana', $1, $2::date, $3, $4, $5, null, false, $6, 'app')`, [serv, F, hora, modo, uid === U.p1 ? 'Paciente P1' : 'Paciente P2', 'idem-29-' + (++k)]);
// Como el navegador: UPDATE sin RETURNING (el médico no tiene SELECT de columnas privadas); se lee después como servicio.
const editarServ = async (uid, s) => { const r = await rpc(uid, `update doctores set servicios = $1::jsonb where id = 'ana'`, [JSON.stringify(s)]);
  return r.error ? r : {data: await uno(`select servicios, servicios_retirados from doctores where id = 'ana'`)}; };

console.log('Banderas: capacidad por valor');
const cfg = Object.fromEntries((await q(`select clave, valor from config_plataforma where clave in ('esquema_version','recorrido_activo','propuestas_cambio')`)).map(r => [r.clave, r.valor]));
ok(cfg.esquema_version >= 29 && cfg.recorrido_activo === false, 'esquema 29 o posterior y recorrido apagado');

console.log('F03 · Precios exactos en servidor');
for (const [p, debe] of [[900, true], [900.5, false], ['900', false], [-900, false], [99, false], [50001, false], [null, false]]) {
  const r = await editarServ(U.m, [{id: 's0', n: 'Consulta general', p, min: 30}, {id: 's1', n: 'Valoración larga', p: 1500, min: 60}]);
  ok(debe ? !r.error : /precio_invalido/.test(r.error || ''), `precio ${JSON.stringify(p)} → ${debe ? 'aceptado' : 'rechazado'} (${r.error || 'ok'})`);
}
console.log('F02 · A, B, C → quitar B → agregar D → quitar D = A y C; el id de B no se reutiliza');
const A = {id: 's0', n: 'Consulta general', p: 900, min: 30}, B = {id: 'sb', n: 'Servicio B', p: 500, min: 30}, C = {id: 's1', n: 'Valoración larga', p: 1500, min: 60};
await editarServ(U.m, [A, B, C]);
let r = await editarServ(U.m, [A, C]);
ok(!r.error && r.data.servicios_retirados.some(x => x.id === 'sb' && x.p === 500), 'B queda en retirados con su precio');
r = await editarServ(U.m, [A, C, {id: 'sd', n: 'Servicio D', p: 700, min: 30}]); ok(!r.error, 'agregar D');
r = await editarServ(U.m, [A, C]); ok(!r.error && r.data.servicios.map(x => x.id).join() === 's0,s1', 'quedan A y C');
r = await editarServ(U.m, [A, C, {id: 'sb', n: 'Otro con el id de B', p: 600, min: 30}]);
ok(/servicio_id_reutilizado/.test(r.error || ''), 'no se reutiliza el id de un servicio retirado');
r = await editarServ(U.m, [A, {...A}]); ok(/servicio_duplicado/.test(r.error || ''), 'ids duplicados rechazados');
r = await rpc(U.m, `update doctores set servicios_retirados = '[]' where id = 'ana'`);
ok(/permission denied/.test(r.error || '') && (await uno(`select jsonb_array_length(servicios_retirados) n from doctores where id = 'ana'`)).n > 0, 'el registro de retirados no se borra a mano');
r = await rpc(U.m, `update doctores set bio = 'Nueva presentación' where id = 'ana'`);
ok(!r.error && (await uno(`select horas from doctores where id = 'ana'`)).horas.join() === '09:00,09:30,10:00,10:30,11:00,16:00,16:30', 'editar la presentación no toca la agenda');

console.log('F35 · Intervalo completo, descanso y fin de jornada');
r = await reservar(U.p1, '10:00'); ok(!r.error, 'cita 10:00–10:30 (' + (r.error || 'ok') + ')');
r = await reservar(U.p2, '09:30', 's1'); ok(/horario_ocupado/.test(r.error || ''), '60 min a las 09:30 choca con 10:00–10:30');
r = await reservar(U.p2, '09:30', 's0'); ok(!r.error, 'F36 · 09:30–10:00 sigue libre para 30 min tras el rechazo');
r = await reservar(U.p2, '11:00', 's1'); ok(/no_cabe_en_bloque/.test(r.error || ''), '60 min a las 11:00 rebasa el fin del bloque de la mañana (11:30 no existe)');
r = await reservar(U.p2, '11:00', 's0'); ok(!r.error, '30 min a las 11:00 cabe (último horario de la mañana)');
r = await reservar(U.p2, '16:30', 's1'); ok(/no_cabe_en_bloque/.test(r.error || ''), '60 min a las 16:30 rebasa el fin de jornada');
r = await reservar(U.p2, '16:00', 's1'); ok(!r.error, '60 min a las 16:00 cabe (16:00 y 16:30)');
r = await reservar(U.p1, '16:30', 's0', 'Videoconsulta'); ok(/horario_ocupado/.test(r.error || ''), 'sin atención paralela entre modalidades');

console.log('F37 · Cambiar solo la modalidad a la misma hora');
const c1 = await uno(`select id, folio, precio, duracion_min from citas where user_id = $1 and hora = '10:00'`, [U.p1]);
r = await rpc(U.p1, `select * from reprogramar_cita($1, $2::date, '10:00', 'Videoconsulta')`, [c1.id, F]);
ok(!r.error && r.data.modalidad === 'Videoconsulta' && r.data.folio === c1.folio && r.data.precio === c1.precio, 'misma hora, otra modalidad; folio y precio iguales');
console.log('G · Reprogramación inválida deja la cita original intacta');
r = await rpc(U.p1, `select * from reprogramar_cita($1, $2::date, '09:30', 'Videoconsulta')`, [c1.id, F]);
ok(/horario_ocupado/.test(r.error || ''), 'mover a 09:30 (ocupado por P2) falla');
const c1b = await uno(`select hora, modalidad, estado from citas where id = $1`, [c1.id]);
const ocup = await uno(`select count(*)::int n from ocupados where cita_id = $1`, [c1.id]);
ok(c1b.hora === '10:00' && c1b.estado === 'confirmada' && ocup.n === 1, 'la cita y su ocupación siguen en 10:00');

console.log('F40 · Identidad histórica');
await q(`update doctores set nombre = 'Dra. Ana L. (nuevo nombre)', suspendido = true where id = 'ana'`);
const h = await uno(`select doctor_nombre, doctor_especialidad from citas where id = $1`, [c1.id]);
ok(h.doctor_nombre === 'Dra. Ana López' && h.doctor_especialidad === 'Medicina General', 'la cita conserva el nombre con el que se reservó');
r = await rpc(U.p1, `select doctor_nombre from citas where id = $1`, [c1.id]); ok(r.data && r.data.doctor_nombre === 'Dra. Ana López', 'el paciente lo lee con su sesión');
await q(`update doctores set nombre = 'Dra. Ana López', suspendido = false where id = 'ana'`);

console.log('F09 · Recepción sin contenido clínico');
await q(`insert into indicaciones_cita (cita_id, texto, actualizado_por) values ($1, 'Ayuno de 8 horas por estudio', 'medico')`, [c1.id]).catch(e => console.log('  (indicaciones)', e.message));
const vista = async uid => (await rpc(uid, `select centro_cita($1) j`, [c1.id]));
const vp = await vista(U.p1), vm = await vista(U.m), vr = await vista(U.r), va = await vista(U.ad), vx = await vista(U.p2);
ok(vp.data && vp.data.j.clinico === true, 'paciente: vista clínica');
ok(vm.data && vm.data.j.clinico === true, 'profesional titular: vista clínica');
ok(vr.data && vr.data.j.clinico === false && !(vr.data.j.indicaciones_cita || {}).texto, 'recepción: sin texto de indicaciones');
ok(va.data && va.data.j.clinico === false, 'administración: sin contenido clínico');
ok(/no_permiso/.test(vx.error || ''), 'otro paciente: sin acceso');
r = await rpc(U.r, `select motivo from citas where id = $1`, [c1.id]); ok(!r.data, 'recepción no lee citas directamente (RLS)');
r = await rpc(U.p2, `select * from cancelar_cita($1)`, [c1.id]); ok(/cita_no_encontrada/.test(r.error || ''), 'otro paciente no cancela una cita ajena');

console.log('F41 · Solo videoconsulta sin consultorio');
r = await rpc(U.m2, `insert into doctores (id, user_id, nombre, especialidad, cedula, modos, dias, horas, servicios, terminos_aceptados) values ('psi-linea', $1, 'Psic. En Línea', 'Psicología', '87654321', '["Videoconsulta"]', '[1]', '["10:00"]', '[{"id":"s0","n":"Sesión","p":700,"min":50}]', now())`, [U.m2]);
ok(!r.error, 'perfil solo en línea sin zona ni dirección (' + (r.error || 'ok') + ')');
r = await rpc(U.m2, `update doctores set modos = '["Presencial"]' where id = 'psi-linea'`);
ok(/doctores_zona_check|check/.test(r.error || ''), 'si atiende en consultorio, zona y dirección vuelven a ser obligatorias');
console.log('Repetible: aplicar 29 otra vez');
const fs = await import('fs');
try { await db.exec(fs.readFileSync(new URL('../../actualizacion-29-recorridos.sql', import.meta.url), 'utf8')); ok(true, 'segunda aplicación'); }
catch (e) { ok(false, 'segunda aplicación: ' + e.message); }
const vr2 = await vista(U.r); ok(vr2.data && vr2.data.j.clinico === false, 'la redacción sigue tras reaplicar');

console.log(fallos.length ? `\nFALLOS ${fallos.length}/${n}` : `\nTODO BIEN ${n}/${n}`);
process.exit(fallos.length ? 1 : 0);
