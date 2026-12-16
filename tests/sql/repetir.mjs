// Repetibilidad: aplicar 27 y 28 por segunda vez sobre una base ya migrada no debe fallar ni duplicar datos.
import {base} from './base.mjs';
import fs from 'fs';
const R=new URL('../../', import.meta.url).pathname;
const db=await base();
const cuenta=async()=> (await db.query(`select (select count(*) from config_plataforma)::int cfg, (select count(*) from privado.llaves)::int llaves,
  (select count(*) from pg_trigger where tgname in ('citas_version','citas_eventos','perfiles_recordatorios','citas_seguimiento_estado'))::int trig,
  (select count(*) from pg_trigger where tgname = 'citas_seguimiento')::int viejo, (select valor from privado.llaves where nombre='enlaces') k`)).rows[0];
const a=await cuenta();
for(const f of ['actualizacion-27-recorrido.sql','actualizacion-28-fiabilidad.sql']){
  let sql=fs.readFileSync(R+f,'utf8').replace(/create extension[^;]*;/gi,'');
  try{await db.exec(sql); console.log('ok (2ª vez)',f)}catch(e){console.log('ERROR',f,e.message); process.exit(1)}
}
// La 27 vuelve a crear el disparador amplio: la 28 lo quita de nuevo
const b=await cuenta();
const ok=a.cfg===b.cfg&&a.llaves===1&&b.llaves===1&&Buffer.compare(a.k,b.k)===0&&b.trig===4&&b.viejo===0;
console.log(JSON.stringify({antes:{...a,k:undefined},despues:{...b,k:undefined},misma_llave:Buffer.compare(a.k,b.k)===0}));
console.log(ok?'TODO BIEN':'FALLOS');
