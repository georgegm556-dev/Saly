// El equipo de Saly revisa las fotos que sube un médico (actualización 26 con todo lo que vino después). SIMULADO sobre PGlite.
// Uso: cd tests/sql && node t31.mjs
import {base, como} from './base.mjs';
const db = await base(); const fallos = []; let n = 0;
const ok = (c, m) => { n++; if (!c) { fallos.push(m); console.log('  ✗', m); } };
const q = async (s, p) => (await db.query(s, p)).rows, uno = async (s, p) => (await q(s, p))[0];
const rpc = (uid, s, p) => como(db, uid, async () => { try { return {data: await uno(s, p)}; } catch (e) { return {error: e.message}; } });
const M = '00000000-0000-0000-0000-0000000000b1', AD = '00000000-0000-0000-0000-0000000000c1', P = '00000000-0000-0000-0000-0000000000a1';
for (const [k, id] of Object.entries({m: M, ad: AD, p: P})) await q(`insert into auth.users(id, email) values ($1, $2)`, [id, k + '@prueba.test']);
await q(`insert into doctores (id, user_id, nombre, especialidad, cedula, zona, direccion, modos, dias, horas, servicios, terminos_aceptados, verificado, tarjeta_ok)
  values ('jorge', $1, 'Dr. Jorge Prueba', 'Cardiología', '12345678', 'Tlalpan', 'Calle 1', '["Presencial"]', '[1,2,3]', '["09:00"]', '[{"id":"s0","n":"Consulta","p":900,"min":30}]', now(), true, true)`, [M]);
await q(`insert into admins(user_id, nombre) values ($1, 'Equipo')`, [AD]);
const FOTO = i => `${M}/abcdefghij${i}k.webp`;
const sube = (tipo, orden, texto, i) => rpc(M, `select medio_guardar($1,'p',$2,$3,$4,null,'{}') r`, [tipo, orden, texto, FOTO(i)]);
let i = 0;
for (const [t, o, x] of [['lugar', 1, '#con Sala de espera'], ['lugar', 2, '#pro'], ['lugar', 3, '#cir Artroscopia'], ['lugar', 4, '#eqp Ecocardiógrafo'], ['ruta', 1, '#equ Mi equipo'], ['ruta', 2, '#otr Diploma']]) {
  const r = await sube(t, o, x, ++i); ok(!r.error, `subir ${x}: ${r.error || ''}`);
}
const lista = await rpc(AD, `select admin_medios() r`); ok(!lista.error && lista.data.r.length === 6, 'el equipo ve las 6 fotos: ' + JSON.stringify(lista.error || lista.data.r.length));
ok(/no_admin/.test((await rpc(P, `select admin_medios() r`)).error || ''), 'un paciente no las ve');
for (const m of lista.data.r) { const r = await rpc(AD, `select admin_revisar_medio($1, true, null) r`, [m.id]); ok(!r.error, `aprobar ${m.texto}: ${r.error || ''}`); }
ok((await q(`select 1 from medios_medico where estado = 'aprobado'`)).length === 6, 'quedan publicadas');
// Cambiar una ya publicada: se aprueba la nueva y se devuelve la vieja para borrarla
const r2 = await sube('lugar', 1, '#con Recepción', 9); const a2 = await rpc(AD, `select admin_revisar_medio($1, true, null) r`, [r2.data.r.id]);
ok(!a2.error && a2.data.r.borrar[0] === FOTO(1), 'al aprobar la nueva se retira la anterior: ' + JSON.stringify(a2));
const r3 = await sube('lugar', 2, '#pro', 10); const a3 = await rpc(AD, `select admin_revisar_medio($1, false, 'Muy oscura o borrosa') r`, [r3.data.r.id]); ok(!a3.error, 'pedir cambio: ' + a3.error);
ok(/no_encontrado/.test((await rpc(AD, `select admin_revisar_medio($1, true, null) r`, [r3.data.r.id])).error || ''), 'no se aprueba dos veces');
console.log(fallos.length ? `${fallos.length} fallos de ${n}` : `TODO BIEN · ${n} revisiones`); process.exit(fallos.length ? 1 : 0);
