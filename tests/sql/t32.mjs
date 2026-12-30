// Actualización 31: el equipo se entera de lo que suben los médicos y las fotos de confianza se publican solas. SIMULADO sobre PGlite.
// Uso: cd tests/sql && node t32.mjs   ·   SIN30=1 node t32.mjs (como está producción: sin la 30)
import fs from 'fs'; import {PGlite} from '@electric-sql/pglite'; import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist'; import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import {PRE, archivos, como} from './base.mjs';
const R = new URL('../../', import.meta.url).pathname, A31 = 'actualizacion-31-avisos-al-equipo.sql';
const fallos = []; let n = 0; const ok = (c, m) => { n++; if (!c) { fallos.push(m); console.log('  ✗', m); } };
const db = new PGlite({extensions: {btree_gist, pgcrypto}});
await db.exec('create schema if not exists extensions; create extension btree_gist; create extension pgcrypto schema extensions;'); await db.exec(PRE);
const corre = async f => { try { await db.exec(fs.readFileSync(R + f, 'utf8').replace(/create extension[^;]*;/gi, '')); } catch (e) { console.log('ERROR', f, e.message); process.exit(1); } };
for (const f of archivos().filter(f => f !== A31 && !(process.env.SIN30 && /-30-/.test(f)))) await corre(f);
// Lo simulado: pg_net y pg_cron «instalados», y cada llamada queda anotada
await db.exec(`create table net.llamadas(id bigserial, url text, body jsonb); create table cron.tareas(nombre text primary key, cada text, que text);
  create or replace function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb, headers jsonb default '{}'::jsonb, timeout_milliseconds int default 5000) returns bigint language sql as $$ insert into net.llamadas(url, body) values (url, body) returning id $$;
  create or replace function cron.schedule(a text,b text,c text) returns bigint language sql as $$ insert into cron.tareas values (a,b,c) on conflict (nombre) do update set cada = excluded.cada, que = excluded.que; select 1::bigint $$;
  create or replace view pg_temp.nada as select 1;`);
const q = async (s, p) => (await db.query(s, p)).rows, uno = async (s, p) => (await q(s, p))[0];
const rpc = (uid, s, p) => como(db, uid, async () => { try { return {data: await uno(s, p)}; } catch (e) { return {error: e.message}; } });
const srv = async (s, p) => { await db.exec('set role service_role'); try { return (await uno(s, p)).r; } finally { await db.exec('reset role'); } };
const M = '00000000-0000-0000-0000-0000000000b1', N = '00000000-0000-0000-0000-0000000000b2', AD = '00000000-0000-0000-0000-0000000000c1', P = '00000000-0000-0000-0000-0000000000a1';
for (const [k, id] of Object.entries({m: M, n: N, ad: AD, p: P})) await q(`insert into auth.users(id, email) values ($1, $2)`, [id, k + '@prueba.test']);
const doc = (id, uid, nom, ced, ident) => q(`insert into doctores (id, user_id, nombre, especialidad, cedula, zona, direccion, modos, dias, horas, servicios, terminos_aceptados, verificado, identidad_ok, foto_url)
  values ($1, $2, $3, 'Cardiología', $4, 'Tlalpan', 'Calle 1', '["Presencial"]', '[1,2,3]', '["09:00"]', '[{"id":"s0","n":"Consulta","p":900,"min":30}]', now(), true, $5, $6)`, [id, uid, nom, ced, ident, `https://x.supabase.co/storage/v1/object/public/fotos-medicos/${uid}/perfil.jpg?v=1`]);
await doc('jorge', M, 'Dr. Jorge Prueba', '12345678', true); await doc('sofi', N, 'Dra. Sofía Prueba', '23456789', false);
for (const [d, p] of [['jorge', 'cedula_sep'], ['jorge', 'identidad'], ['sofi', 'cedula_sep']]) await q(`insert into verificaciones_medico (doctor_id, paso, resultado, revisor, evidencia) values ($1, $2, 'aprobado', 'Equipo', 'Revisado')`, [d, p]);
await q(`insert into admins(user_id, nombre) values ($1, 'Equipo')`, [AD]);
await q(`update config_plataforma set valor = '"https://prueba.supabase.co/functions/v1/aviso-medico"' where clave = 'aviso_medico_url'`);
const FOTO = (u, i) => `${u}/abcdefghij${String(i).padStart(2, '0')}k.webp`; let i = 0;
const sube = (u, orden, texto, mu = '{}', tipo = 'lugar') => rpc(u, `select medio_guardar($1,'p',$2,$3,$4,null,$5::text[]) r`, [tipo, orden, texto, FOTO(u, ++i), mu]);
const revisa = (id, si, mot = null) => rpc(AD, `select admin_revisar_medio($1, $2, $3) r`, [id, si, mot]);
const estado = async id => (await uno(`select estado, auto, visto is not null v, revisado_por from medios_medico where id = $1`, [id]));
// Antes de la 31: Jorge ya tenía una foto aprobada y otra esperando
const v1 = (await sube(M, 1, '#con Sala')).data.r.id; await revisa(v1, true); const v2 = (await sube(M, 2, '#pro')).data.r.id;
await corre(A31);

console.log('Al instalarla'); ok((await uno(`select count(*)::int c from avisos_equipo where enviado is null`)).c === 0, 'no manda de golpe lo que ya existía');
ok((await q(`select nombre from cron.tareas`)).length === 0, 'sin pg_cron no truena'); ok((await uno(`select medico_de_confianza('jorge') r`)).r && !(await uno(`select medico_de_confianza('sofi') r`)).r, 'lo ya aprobado cuenta para la confianza');
await db.exec(`insert into pg_extension(oid, extname, extowner, extnamespace, extrelocatable, extversion) select 90001 + row_number() over (), x, 10, 2200, false, '1' from unnest(array['pg_net','pg_cron']) x`).catch(async () => { await db.exec(`set allow_system_table_mods = on; insert into pg_extension(oid, extname, extowner, extnamespace, extrelocatable, extversion) select 90001 + row_number() over (), x, 10, 2200, false, '1' from unnest(array['pg_net','pg_cron']) x`); });
await corre(A31); ok((await q(`select nombre from cron.tareas order by 1`)).map(x => x.nombre).join() === 'saly-avisos-equipo,saly-recordatorio-equipo', 'programa las dos tareas'); ok((await uno(`select count(*)::int c from medios_revisiones`)).c === 1, 'repetirla no duplica');

console.log('Fotos de confianza');
let r = await sube(M, 3, '#con Recepción'); ok(r.data?.r.publicada === true, 'se publica sola: ' + JSON.stringify(r)); const a1 = r.data.r.id; let s = await estado(a1); ok(s.estado === 'aprobado' && s.auto && !s.v, 'queda marcada para que alguien la vea');
ok((await rpc(null, `select auto, visto from medios_medico where id = $1`, [a1])).data?.auto === true, 'el público la ve y sabe que nadie la revisó');
for (const [t, mu, tipo, o] of [['#cir Artroscopia', '{}', 'lugar', 4], ['#otr Diploma', '{}', 'ruta', 1], ['#con Entrada', '{elevador}', 'ruta', 2], ['#con Consulta $500', '{}', 'ruta', 2], ['#eqp Llama al 55 1234 5678', '{}', 'ruta', 2], ['#con Promoción de enero', '{}', 'ruta', 2], ['#pro Mi paciente Ana', '{}', 'ruta', 2], ['Da vuelta a la derecha', '{}', 'ruta', 3], ['#tec www.miconsultorio.mx', '{}', 'ruta', 2]]) { r = await sube(M, o, t, mu, tipo); ok(r.data && r.data.r.publicada === false, `«${t}» ${mu} espera revisión: ` + JSON.stringify(r.error || r.data)); }
for (const t of ['#tec Ultrasonido Doppler', '#cur Congreso Nacional 2026', '#pro Curso y curaduría']) { r = await sube(M, 4, t, '{}', 'ruta'); ok(r.data?.r.publicada === true, `«${t}» sí se publica: ` + JSON.stringify(r)); }
ok((await rpc(M, `select medio_guardar('video','p',1,'1. Cómo es la consulta',null,'abcdefghijk','{}') r`)).data?.r.publicada === false, 'un video siempre espera');
r = await sube(N, 1, '#con Sala'); ok(r.data?.r.publicada === false, 'sin identidad confirmada espera'); await revisa(r.data.r.id, true); r = await sube(N, 2, '#con Sala 2'); ok(r.data?.r.publicada === false, 'sin identidad confirmada espera aunque ya tenga una aprobada');
r = await sube(M, 1, '#con Sala nueva'); ok(r.data?.r.publicada && r.data.r.borrar.includes(FOTO(M, 1)), 'al cambiar una publicada, se retira la anterior: ' + JSON.stringify(r));
let L = (await rpc(AD, `select admin_medios() r`)).data.r; ok(L.filter(x => x.auto).length === 3 && L.findIndex(x => x.auto) > L.findLastIndex(x => !x.auto), 'el equipo ve primero las que esperan y luego las publicadas solas: ' + L.map(x => +x.auto).join(''));
ok(/no_admin/.test((await revisaComo(P, a1)).error || '') && /no_admin/.test((await revisaComo(M, a1)).error || ''), 'ni el médico ni un paciente pueden revisar');
async function revisaComo(u, id) { return rpc(u, `select admin_revisar_medio($1, true, null) r`, [id]); }
r = await revisa(a1, true); s = await estado(a1); ok(!r.error && s.estado === 'aprobado' && s.v, '«Está bien» la quita de la lista'); ok(/no_encontrado/.test((await revisa(a1, false, 'Muy oscura')).error || ''), 'ya vista, no se vuelve a revisar');
const a2 = L.find(x => x.auto && x.id !== a1).id; ok(/falta_nota/.test((await revisa(a2, false)).error || ''), 'para quitarla pide el motivo'); r = await revisa(a2, false, 'Se reconoce a un paciente'); s = await estado(a2); ok(!r.error && s.estado === 'rechazado', 'se quita del perfil');
ok(!(await rpc(null, `select id from medios_medico where id = $1`, [a2])).data, 'el público ya no la ve');
r = await sube(M, 4, '#tec Otra', '{}', 'ruta'); ok(r.data?.r.publicada === false, 'después de quitar una, la siguiente espera'); await revisa(r.data.r.id, true); r = await sube(M, 4, '#tec Otra más', '{}', 'ruta'); ok(r.data?.r.publicada === true, 'y al aprobarla recupera la confianza');
await q(`update config_plataforma set valor = 'false' where clave = 'fotos_confianza'`); r = await sube(M, 5, '#tec X', '{}', 'ruta'); ok(r.data?.r.publicada === false, 'apagado, todo espera'); await q(`update config_plataforma set valor = 'true' where clave = 'fotos_confianza'`);
await q(`update doctores set suspendido = true where id = 'jorge'`); r = await sube(M, 5, '#tec X', '{}', 'ruta'); ok(r.data?.r.publicada === false, 'pausado, espera'); await q(`update doctores set suspendido = false where id = 'jorge'`);

console.log('Avisos'); const avisa = async () => (await uno(`select equipo_avisar() r`)).r, llamadas = async () => (await uno(`select count(*)::int c from net.llamadas where body ? 'equipo'`)).c, envejece = m => q(`update avisos_equipo set creado = creado - make_interval(mins => $1), tomado = tomado - make_interval(mins => $1)`, [m]);
const l0 = await llamadas(); ok(await avisa() === 'espera' && await llamadas() === l0, 'mientras sigue subiendo, espera para juntarlo'); await envejece(3); ok(await avisa() === 'pedido' && await llamadas() === l0 + 1, 'luego pide un solo correo');
let t = await srv(`select equipo_tomar() r`); const tipos = x => x.map(z => z.tipo).sort().join(); ok(t.length > 5 && t.every(x => x.medico) && t.some(x => x.tipo === 'foto_sola') && t.some(x => x.tipo === 'video'), 'trae todo junto con el nombre del médico: ' + tipos(t));
ok((await srv(`select equipo_tomar() r`)).length === 0, 'dos llamadas seguidas no lo mandan dos veces'); ok(await avisa() === 'nada', 'ni lo vuelve a pedir enseguida'); await envejece(11); ok(await avisa() === 'pedido', 'si el correo no salió, lo reintenta'); t = await srv(`select equipo_tomar() r`);
ok(await srv(`select equipo_enviado($1) r`, [t.map(x => x.clave)]) === t.length, 'se marca como enviado'); await envejece(20); ok(await avisa() === 'nada', 'y no se repite');
await q(`insert into storage.objects(bucket_id, name) values ('documentos-medicos', $1), ('documentos-medicos', $2)`, [M + '/especialidad-1.pdf', P + '/especialidad-2.pdf']); await q(`update doctores set foto_url = replace(foto_url, 'v=1', 'v=2') where id = 'sofi'`);
await q(`insert into reportes_medico(doctor_id, tipo) values ('sofi', 'no_es_el')`); r = await rpc(M, `update doctores set especialidad = 'Pediatría' where id = 'jorge' returning id`); ok(!r.error, 'cambia su especialidad: ' + r.error); await avisa(); await envejece(3); await avisa(); t = await srv(`select equipo_tomar() r`);
ok(tipos(t) === 'cambio,documento,perfil,reporte', 'documento, foto de perfil, cambio de especialidad y reporte: ' + tipos(t)); await srv(`select equipo_enviado($1) r`, [t.map(x => x.clave)]);
L = (await rpc(AD, `select admin_medios() r`)).data.r; let pf = L.filter(x => x.tipo === 'perfil'); ok(pf.length === 1 && pf[0].doctor_id === 'sofi' && /v=2/.test(pf[0].foto_url), 'solo la foto de perfil que cambió está por ver: ' + JSON.stringify(pf));
const perf = (u, si, mot = null, f = pf[0].foto_url) => rpc(u, `select admin_revisar_perfil('sofi', $1, $2, $3)`, [f, si, mot]); ok((await perf(N, true)).error && (await perf(P, false, 'Porque sí')).error, 'solo el equipo la revisa'); ok(/falta_nota/.test((await perf(AD, false)).error || ''), 'para quitarla pide el motivo'); ok(/no_encontrado/.test((await perf(AD, false, 'No eres tú', 'https://otra')).error || ''), 'si ya la cambió, no quita la nueva');
ok(!(await perf(AD, true)).error && !(await rpc(AD, `select admin_medios() r`)).data.r.some(x => x.tipo === 'perfil'), '«Está bien» la da por vista'); await q(`update doctores set foto_url = replace(foto_url, 'v=2', 'v=3') where id = 'sofi'`); r = await perf(AD, false, 'No se ve tu cara', pf[0].foto_url.replace('v=2', 'v=3')); s = await uno(`select foto_url, verificacion_nota, verificado from doctores where id = 'sofi'`); ok(!r.error && !s.foto_url && /No se ve tu cara/.test(s.verificacion_nota) && s.verificado, 'al quitarla el médico sabe por qué y sigue visible: ' + JSON.stringify([r.error, s]));
ok(!(await rpc(null, `select foto_vista from doctores limit 1`)).data, 'el público no lee foto_vista');
let D = (await rpc(AD, `select admin_medicos(false) r`)).data.r; ok(D.find(x => x.id === 'jorge')?.docs_nuevos.length === 1, 'el panel lo muestra con su documento sin revisar');
await q(`update storage.objects set created_at = now() - interval '1 hour'`); for (const p of ['cedula_sep', 'identidad', 'especialidad']) r = await rpc(AD, `select admin_verificar('jorge', $1, 'aprobado', 'SEP: coincide') r`, [p]); D = (await rpc(AD, `select admin_medicos(false) r`)).data.r; ok(!D.find(x => x.id === 'jorge'), 'ya revisado, sale de pendientes: ' + JSON.stringify(r.error || ''));
const f5 = (await sube(M, 5, '#cir Y', '{}', 'ruta')).data.r.id; await avisa(); await envejece(3); await avisa(); await revisa(f5, true); ok(!(await srv(`select equipo_tomar() r`)).some(x => x.clave === 'medio:' + f5), 'si ya lo revisaste, no te avisa');
for (const [u, quien] of [[M, 'médico'], [P, 'paciente'], [AD, 'equipo desde el navegador'], [null, 'sin sesión']]) for (const f of ['equipo_tomar()', 'equipo_avisar()', 'equipo_recordatorio()', `equipo_enviado('{}')`, 'equipo_novedades()', `equipo_llamar('{}')`, 'documentos_sin_revisar(null)', `medico_de_confianza('jorge')`]) ok((await rpc(u, `select ${f}`)).error, `${quien} no puede llamar ${f}`);
for (const tb of ['avisos_equipo', 'medios_revisiones']) for (const u of [M, AD, null]) ok((await rpc(u, `select * from ${tb}`)).error, `nadie lee ${tb} desde el navegador`);

console.log('Recordatorio'); await q(`delete from avisos_equipo where enviado is null`); await sube(M, 5, '#cir Z', '{}', 'ruta'); await avisa(); await envejece(60 * 21); const def = (await uno(`select pg_get_functiondef('public.equipo_recordatorio()'::regprocedure) d`)).d;
const aLas = async h => db.exec(def.replace(/v_hora int := [^;]+;/, `v_hora int := ${h};`)); await aLas(3); ok((await srv(`select equipo_recordatorio() r`)).length === 0, 'de madrugada no'); await aLas(9); t = await srv(`select equipo_recordatorio() r`); ok(t.length >= 1 && t.every(x => !['foto_sola', 'perfil'].includes(x.tipo)), 'a las 9 recuerda lo que espera: ' + tipos(t)); ok((await srv(`select equipo_recordatorio() r`)).length === 0, 'una sola vez al día'); await db.exec(def);
await q(`update config_plataforma set valor = 'false' where clave = 'avisos_equipo'`); ok(await avisa() === 'apagado' && (await srv(`select equipo_tomar() r`)).length === 0, 'se puede apagar'); await corre(A31); ok(await avisa() === 'apagado', 'repetir la actualización respeta lo apagado');
console.log(fallos.length ? `FALLAN ${fallos.length} de ${n}` : `TODO BIEN · ${n} comprobaciones`); process.exit(fallos.length ? 1 : 0);
