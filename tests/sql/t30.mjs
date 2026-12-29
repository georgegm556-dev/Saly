// Pruebas de servidor de la actualización 30 (avisos al médico y «Voy tarde») sobre Postgres local (PGlite).
// SIMULADO: no sustituye la validación en el Supabase de pruebas. Uso: cd tests/sql && node t30.mjs
import {base, como} from './base.mjs';
const db = await base(); const fallos = []; let n = 0;
const ok = (cond, msg) => { n++; if (!cond) { fallos.push(msg); console.log('  ✗', msg); } };
const q = async (sql, p) => (await db.query(sql, p)).rows, uno = async (sql, p) => (await q(sql, p))[0];
const rpc = (uid, sql, p) => como(db, uid, async () => { try { return {data: await uno(sql, p)}; } catch (e) { return {error: e.message}; } });
const U = {p1: '00000000-0000-0000-0000-0000000000a1', p2: '00000000-0000-0000-0000-0000000000a2', m: '00000000-0000-0000-0000-0000000000b1',
           r: '00000000-0000-0000-0000-0000000000b2', v: '00000000-0000-0000-0000-0000000000b4', m2: '00000000-0000-0000-0000-0000000000b3'};
for (const [k, id] of Object.entries(U)) await q(`insert into auth.users(id, email) values ($1, $2)`, [id, k + '@prueba.test']);
for (const k of ['p1', 'p2']) await q(`insert into perfiles(id, nombre, aviso_aceptado) values ($1, $2, now())`, [U[k], 'Paciente ' + k.toUpperCase()]);
const HORAS = []; for (let m = 0; m < 24 * 60; m += 30) HORAS.push(String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'));
const SERV = '[{"id":"s0","n":"Consulta general","p":900,"min":30}]';
for (const [id, u] of [['ana', U.m], ['luis', U.m2]]) {
  await q(`insert into doctores (id, user_id, nombre, especialidad, cedula, zona, direccion, modos, dias, horas, servicios, terminos_aceptados, verificado, tarjeta_ok)
    values ($1, $2, $3, 'Medicina General', $4, 'Tlalpan', 'Calzada de Tlalpan 4000', '["Presencial","Videoconsulta"]', '[0,1,2,3,4,5,6]', $5::jsonb, $6, now(), true, true)`,
    [id, u, 'Dra. ' + id, id === 'ana' ? '12345678' : '87654321', JSON.stringify(HORAS), SERV]);
  await q(`update doctores set identidad_ok = true where id = $1`, [id]);
  await q(`insert into medicos(user_id, doctor_id) values ($1, $2) on conflict do nothing`, [u, id]);
}
await q(`insert into asistentes(doctor_id, user_id, nombre, permiso) values ('ana', $1, 'Recepción', 'agenda'), ('ana', $2, 'Solo ver', 'ver')`, [U.r, U.v]);
let k = 0; const F = (await uno(`select (hoy_mx() + 2)::text f`)).f;
const reservar = (uid, fecha, hora, doc = 'ana', origen = 'app') => rpc(uid, `select * from reservar_cita($1, 's0', $2::date, $3, 'Presencial', $6, null, false, $4, $5)`, [doc, fecha, hora, 'idem-30-' + (++k), origen, uid === U.p1 ? 'Paciente P1' : 'Paciente P2']);
const avisos = async (cita, tipo) => q(`select * from notificaciones where cita_id = $1 and tipo = $2 order by id`, [cita, tipo]);

console.log('Banderas');
const cfg = Object.fromEntries((await q(`select clave, valor from config_plataforma where clave in ('esquema_version','avisos_medico','retraso_citas','notificaciones_envio')`)).map(r => [r.clave, r.valor]));
ok(cfg.esquema_version === 30 && cfg.avisos_medico === true && cfg.retraso_citas === true, 'esquema 30 con las dos banderas: ' + JSON.stringify(cfg));
ok(cfg.notificaciones_envio !== true, 'la actualización no enciende el envío de correos');

console.log('Avisos al médico');
const c1 = (await reservar(U.p1, F, '09:00')).data; ok(c1 && c1.id, 'se reservó');
let a = await avisos(c1.id, 'medico_cita_nueva');
ok(a.length === 1 && a[0].user_id === U.m && a[0].estado === 'en_cola', 'al reservar se forma un aviso para el médico');
ok(!/Paciente|900|motivo/i.test(JSON.stringify(a[0].datos)), 'el aviso no lleva datos del paciente');
ok((await avisos(c1.id, 'reserva_confirmada')).length === 1, 'el del paciente sigue igual');
const r2 = await rpc(U.p1, `select * from reprogramar_cita($1, $2::date, '10:00', 'Presencial')`, [c1.id, F]);
ok(!r2.error, 'el paciente cambia la hora: ' + r2.error);
a = await avisos(c1.id, 'medico_cita_cambio'); ok(a.length === 1 && a[0].estado === 'en_cola', 'al cambiar la hora se avisa el cambio');
ok((await avisos(c1.id, 'medico_cita_nueva'))[0].estado === 'invalidada', 'el aviso viejo sin mandar se invalida');
const x = await rpc(U.p1, `select cancelar_cita($1)`, [c1.id]); ok(!x.error, 'el paciente cancela: ' + x.error);
a = await avisos(c1.id, 'medico_cita_cancelada'); ok(a.length === 1 && a[0].estado === 'en_cola', 'al cancelar el paciente se avisa al médico y no se invalida solo');
const c2 = (await reservar(U.p2, F, '11:00')).data; await rpc(U.m, `select cancelar_por_medico($1)`, [c2.id]);
ok((await avisos(c2.id, 'medico_cita_cancelada')).length === 0, 'si cancela el médico no se le avisa a él mismo');
ok((await avisos(c2.id, 'cancelacion')).length === 1, 'y al paciente sí');
ok((await rpc(U.p1, `select avisos_por_correo(false)`)).error, 'un paciente no puede tocar esa preferencia');
ok(!(await rpc(U.m, `select avisos_por_correo(false)`)).error, 'el médico apaga sus correos');
const c3 = (await reservar(U.p1, F, '12:00')).data; ok((await avisos(c3.id, 'medico_cita_nueva')).length === 0, 'apagados: no se forma ninguno');
await rpc(U.m, `select avisos_por_correo(true)`);
const priv = await rpc(U.p1, `select avisos_correo from doctores where id = 'ana'`); ok(priv.error, 'la preferencia no es pública');
ok((await rpc(U.m, `select avisos_correo from mi_doctor()`)).data.avisos_correo === true, 'el médico sí ve su preferencia');

console.log('Trabajador');
await q(`update config_plataforma set valor = 'true' where clave = 'notificaciones_envio'`);
await q(`insert into config_plataforma(clave, valor) values ('notificaciones_envio', 'true') on conflict (clave) do update set valor = 'true'`);
const c4 = (await reservar(U.p2, F, '13:00')).data;
const tom = (await uno(`select notif_tomar(100) r`)).r; const m4 = tom.avisos.find(z => z.tipo === 'medico_cita_nueva' && z.clave.startsWith(c4.id)), p4 = tom.avisos.find(z => z.tipo === 'reserva_confirmada' && z.clave.startsWith(c4.id));
ok(m4 && m4.para === 'm@prueba.test' && !m4.token, 'el correo del médico va a su cuenta y sin el enlace del paciente');
ok(p4 && p4.para === 'p2@prueba.test' && p4.token, 'el del paciente conserva su enlace');
await q(`update doctores set avisos_correo = false where id = 'ana'`);
ok((await uno(`select notif_antes_de_enviar($1) r`, [m4.id])).r === 'preferencia_medico', 'si lo apaga antes de salir, no se manda');
await q(`update doctores set avisos_correo = true where id = 'ana'`);

console.log('Voy tarde');
// Citas de hoy: se mueven a mano para no depender de la hora en que corre la prueba.
const hoy = async (uid, min, est = {}) => { const c = (await reservar(uid, F, est.h)).data; await q(`update citas set fecha = hoy_mx(), inicio = now() + make_interval(mins => $2), fin = now() + make_interval(mins => $2 + 30), asistencia_medico = $3 where id = $1`, [c.id, min, est.asis || null]); return c.id; };
const h1 = await hoy(U.p1, 60, {h: '14:00'}), h2 = await hoy(U.p2, 180, {h: '15:00'}), pas = await hoy(U.p1, -90, {h: '16:00'}), aten = await hoy(U.p2, -10, {h: '17:00', asis: 'asistio'});
const otra = (await reservar(U.p1, F, '18:00')).data.id;
let r = await rpc(U.m, `select avisar_retraso(15) r`); ok(r.data && r.data.r.citas === 2 && r.data.r.minutos === 15, 'cuenta a las 2 que faltan: ' + JSON.stringify(r));
const ret = Object.fromEntries((await q(`select id, retraso_min from citas`)).map(z => [z.id, z.retraso_min]));
ok(ret[h1] === 15 && ret[h2] === 15 && ret[pas] === 0 && ret[aten] === 0 && ret[otra] === 0, 'solo cambian las de hoy que faltan');
ok((await avisos(h1, 'retraso')).length === 1 && (await avisos(h1, 'retraso'))[0].datos.min === 15, 'se forma el aviso al paciente');
ok((await uno(`select version from citas where id = $1`, [h1])).version === (await avisos(h1, 'retraso'))[0].version, 'el retraso no cambia la versión de la cita');
ok((await rpc(U.p1, `select retraso_min from citas where id = $1`, [h1])).data.retraso_min === 15, 'el paciente lo ve en su cita');
r = await rpc(U.r, `select avisar_retraso(30, 'ana') r`); ok(r.data && r.data.r.citas === 2, 'la recepción con permiso también puede');
ok((await rpc(U.v, `select avisar_retraso(30, 'ana')`)).error, 'quien solo ve la agenda no puede');
ok((await rpc(U.m2, `select avisar_retraso(30, 'ana')`)).error, 'otro médico no puede');
ok((await rpc(U.p1, `select avisar_retraso(30, 'ana')`)).error && (await rpc(U.p1, `select avisar_retraso(30)`)).error, 'un paciente no puede');
ok((await rpc(null, `select avisar_retraso(30, 'ana')`)).error, 'sin sesión no se puede');
ok((await rpc(U.m, `select avisar_retraso(500)`)).error && (await rpc(U.m, `select avisar_retraso(-5)`)).error, 'fuera de 0 a 120 no se acepta');
const directo = await rpc(U.p1, `update citas set retraso_min = 60 where id = $1 returning retraso_min`, [h1]); ok(directo.error || !directo.data, 'el paciente no puede escribirlo directo');
ok((await uno(`select notif_antes_de_enviar(id) r from notificaciones where cita_id = $1 and tipo = 'retraso' and (datos->>'min') = '15'`, [h1])).r !== 'ok', 'el aviso de 15 ya no sale si ahora son 30');
r = await rpc(U.m, `select avisar_retraso(0) r`); ok((await uno(`select sum(retraso_min)::int s from citas`)).s === 0, '«Ya voy a tiempo» lo quita');
await q(`update config_plataforma set valor = 'false' where clave = 'retraso_citas'`); ok((await rpc(U.m, `select avisar_retraso(15)`)).error, 'apagado no funciona');
await q(`update config_plataforma set valor = 'false' where clave = 'avisos_medico'`); const c5 = (await reservar(U.p1, F, '19:00')).data; ok(c5 && (await avisos(c5.id, 'medico_cita_nueva')).length === 0, 'apagado no se forman avisos y la reserva sigue funcionando');

console.log('Si el aviso falla, la cita no');
await q(`update config_plataforma set valor = 'true' where clave in ('avisos_medico', 'retraso_citas')`);
const defAviso = (await uno(`select pg_get_functiondef('public.encolar_aviso(uuid,uuid,text,int,timestamptz,text,jsonb)'::regprocedure) d`)).d;
await db.exec(`create or replace function public.encolar_aviso(p_user uuid, p_cita uuid, p_tipo text, p_version int, p_programada timestamptz, p_sufijo text default '', p_datos jsonb default '{}'::jsonb) returns void language plpgsql security definer set search_path = public, pg_temp as $f$ begin if p_tipo like 'medico%' or p_tipo = 'retraso' then raise exception 'fallo simulado'; end if; end $f$;`).catch(async e => { await db.exec(defAviso.replace(/begin/i, `begin if p_tipo like 'medico%' or p_tipo = 'retraso' then raise exception 'fallo simulado'; end if; `)); });
const c6 = await reservar(U.p2, F, '20:00'); ok(c6.data && c6.data.id && !c6.error, 'el paciente agenda aunque el aviso al médico falle: ' + JSON.stringify(c6.error || ''));
await db.exec(defAviso);
await q(`update config_plataforma set valor = 'false' where clave in ('avisos_medico', 'retraso_citas')`);

console.log('Repetible'); const fs = await import('fs'); const sql = fs.readFileSync(new URL('../../actualizacion-30-aviso-medico-y-retraso.sql', import.meta.url), 'utf8');
try { await db.exec(sql); ok(true, ''); } catch (e) { ok(false, 'no se puede correr dos veces: ' + e.message); }
ok((await uno(`select valor from config_plataforma where clave = 'retraso_citas'`)).valor === false, 'repetirla respeta lo que se apagó a mano');
console.log(fallos.length ? `FALLAN ${fallos.length} de ${n}` : `TODO BIEN · ${n} comprobaciones`); process.exit(fallos.length ? 1 : 0);
