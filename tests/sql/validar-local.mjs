// Ensaya validacion/validar-pruebas.sql en PGlite (para que el script esté probado antes de llevarlo a Supabase).
import {base} from './base.mjs';
import fs from 'fs';
const R=new URL('../../', import.meta.url).pathname;
const db=await base();
const sql=fs.readFileSync(R+'validacion/validar-pruebas.sql','utf8');
try{await db.exec(sql); console.log('ERROR: debía terminar con el informe')}catch(e){console.log('Sin marca →',e.message.slice(0,120))}
await db.exec(`insert into config_plataforma (clave, valor) values ('entorno','"pruebas"') on conflict (clave) do update set valor='"pruebas"'`);
const antes=(await db.query(`select (select count(*) from citas)::int c, (select count(*) from notificaciones)::int n, (select count(*) from auth.users)::int u`)).rows[0];
let msg='';try{await db.exec(sql)}catch(e){msg=e.message}
console.log(msg);
const despues=(await db.query(`select (select count(*) from citas)::int c, (select count(*) from notificaciones)::int n, (select count(*) from auth.users)::int u`)).rows[0];
console.log('se deshizo todo:',JSON.stringify(antes)===JSON.stringify(despues));
console.log(/FALLOS: ninguno/.test(msg)&&JSON.stringify(antes)===JSON.stringify(despues)?'TODO BIEN':'REVISAR');
