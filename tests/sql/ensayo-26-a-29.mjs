import {PGlite} from '@electric-sql/pglite';
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import {PRE, archivos} from '/home/claude/health-digital/tests/sql/base.mjs';
import fs from 'fs';
const R='/home/claude/health-digital/';
const db=new PGlite({extensions:{btree_gist,pgcrypto}});
await db.exec('create schema if not exists extensions; create extension btree_gist; create extension pgcrypto schema extensions;');
await db.exec(PRE);
const xs=archivos(); const hasta26=xs.filter(f=>f==='supabase.sql'||parseInt(f.split('-')[1])<=26), nuevas=xs.filter(f=>f!=='supabase.sql'&&parseInt(f.split('-')[1])>=27);
for(const f of hasta26){await db.exec(fs.readFileSync(R+f,'utf8').replace(/create extension[^;]*;/gi,''))}
// datos parecidos a producción: config de lealtad encendida, un médico y citas
await db.exec(`update config_plataforma set valor='true' where clave='lealtad_activa'; insert into config_plataforma(clave,valor) values('tarjeta_requerida','false') on conflict (clave) do update set valor='false';
insert into auth.users(id,email) values ('11111111-1111-1111-1111-111111111111','m@x'),('22222222-2222-2222-2222-222222222222','p@x');
insert into doctores(id,user_id,nombre,especialidad,cedula,zona,direccion,modos,dias,horas,servicios,verificado,tarjeta_ok,terminos_aceptados) values ('d-uno','11111111-1111-1111-1111-111111111111','Dra. Uno','Medicina General','1234567','Roma','Calle 1 #2, CDMX','["Presencial"]','[1,2,3,4,5]','["09:00","09:30"]','[{"id":"s0","n":"Consulta","p":600}]',true,true,now());`);
console.log('estado 26 listo:', nuevas.join(', '));
const t0=Date.now();
await db.exec('begin');
try{
  for(const f of nuevas){await db.exec(fs.readFileSync(R+f,'utf8').replace(/create extension[^;]*;/gi,''))}
  await db.exec("delete from config_plataforma where clave='propuestas_cambio'");
  await db.exec('commit');
}catch(e){await db.exec('rollback'); console.log('FALLO', e.message); process.exit(1)}
const r=await db.query(`select (select jsonb_object_agg(clave,valor) from config_plataforma where clave in ('esquema_version','recorrido_activo','propuestas_cambio','lealtad_activa','tarjeta_requerida','notificaciones_envio','lista_espera_citas','anticipo_activo')) cfg, (select servicios_retirados from doctores where id='d-uno') ret`);
console.log('OK en', Date.now()-t0,'ms', JSON.stringify(r.rows[0]));
// servicio heredado sin "min" sigue siendo editable
try{await db.exec(`update doctores set bio='x' where id='d-uno'`); console.log('servicio legado editable: ok')}catch(e){console.log('servicio legado: FALLO',e.message)}
