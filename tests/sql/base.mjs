// Base de prueba local (PGlite) con lo mínimo de Supabase: roles, auth.uid(), auth.users, storage y net simulados.
import {PGlite} from '@electric-sql/pglite';
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import fs from 'fs';
const R=new URL('../../', import.meta.url).pathname;
export const PRE=`
create publication supabase_realtime; create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema storage; create schema net; create schema if not exists extensions; create schema cron;
create table auth.users(id uuid primary key, email text, aud text, role text, raw_user_meta_data jsonb default '{}'::jsonb, created_at timestamptz default now());
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create or replace function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role',true),''),'anon') $$;
create or replace function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('sub',auth.uid(),'role',auth.role()) $$;
create table storage.buckets(id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, created_at timestamptz default now());
alter table storage.objects enable row level security;
create or replace function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name,'/') $$;
create or replace function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb, headers jsonb default '{}'::jsonb, timeout_milliseconds int default 5000) returns bigint language sql as $$ select 1::bigint $$;
create or replace function cron.schedule(a text,b text,c text) returns bigint language sql as $$ select 1::bigint $$;
grant usage on schema auth, storage, net to anon, authenticated, service_role;
grant select, insert, update, delete on storage.objects to anon, authenticated;   -- como en Supabase: decide RLS
-- Como en Supabase: las tablas y funciones nuevas de public se conceden por defecto a los roles de la API; luego RLS y los revoke deciden.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
grant execute on function auth.uid(), auth.role(), auth.jwt() to anon, authenticated, service_role;
`;
export function archivos(){
  const xs=fs.readdirSync(R).filter(f=>/^actualizacion-\d+.*\.sql$/.test(f)).sort((a,b)=>parseInt(a.split('-')[1])-parseInt(b.split('-')[1]));
  return ['supabase.sql',...xs];
}
export async function base({extra=[],verbose=false}={}){
  const db=new PGlite({extensions:{btree_gist,pgcrypto}});
  await db.exec('create schema if not exists extensions; create extension btree_gist; create extension pgcrypto schema extensions;');   // como en Supabase: pgcrypto en «extensions»
  await db.exec(PRE);
  for(const f of [...archivos(),...extra]){
    let sql=fs.readFileSync(f.startsWith('/')?f:R+f,'utf8');
    sql=sql.replace(/create extension[^;]*;/gi,'');
    try{await db.exec(sql); if(verbose) console.log('ok',f)}catch(e){console.log('ERROR',f,String(e.message).slice(0,240)); process.exitCode=1; throw new Error('migracion')}
  }
  return db;
}
// Ejecuta como un usuario (rol authenticated) o como servicio
export async function como(db,uid,fn){
  await db.exec(uid?`set role authenticated; select set_config('request.jwt.claim.sub','${uid}',false); select set_config('request.jwt.claim.role','authenticated',false);`:`set role anon; select set_config('request.jwt.claim.sub','',false);`);
  try{return await fn()} finally{await db.exec(`reset role; select set_config('request.jwt.claim.sub','',false);`)}
}
if(process.argv[1].endsWith('base.mjs')){const db=await base({verbose:true}); const r=await db.query("select count(*) from information_schema.tables where table_schema='public'"); console.log(r.rows)}
