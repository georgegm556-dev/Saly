-- Inventario de solo lectura del Supabase de PRUEBAS (health-digital-pruebas). No modifica nada.
-- Devuelve una sola fila JSON: esquema, funciones con firma y retorno, RLS, políticas, buckets, configuración y conteos.
select json_build_object(
 'proyecto', current_database(),
 'esquemas', (select json_agg(nspname order by nspname) from pg_namespace where nspname not like 'pg\_%' and nspname <> 'information_schema'),
 'extensiones', (select json_agg(extname||'@'||n.nspname order by extname) from pg_extension e join pg_namespace n on n.oid=e.extnamespace),
 'tablas', (select json_object_agg(c.relname, json_build_object('rls', c.relrowsecurity, 'filas_exactas', null,
      'columnas', (select json_agg(a.attname||':'||format_type(a.atttypid,a.atttypmod) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped)))
    from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r'),
 'funciones', (select json_agg(p.proname||'('||pg_get_function_identity_arguments(p.oid)||') → '||pg_get_function_result(p.oid)||case when p.prosecdef then ' [definer]' else '' end order by p.proname)
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'),
 'politicas', (select json_agg(tablename||'·'||policyname||'·'||cmd order by tablename,policyname) from pg_policies where schemaname in ('public','storage')),
 'disparadores', (select json_agg(c.relname||'·'||t.tgname order by c.relname) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and not t.tgisinternal),
 'buckets', (select json_agg(id||' publico='||public::text||' limite='||coalesce(file_size_limit::text,'-')) from storage.buckets),
 'config', (select json_object_agg(clave, valor) from public.config_plataforma),
 'conteos', json_build_object('auth_users',(select count(*) from auth.users),'doctores',(select count(*) from public.doctores),'citas',(select count(*) from public.citas))
)::text as inventario;
