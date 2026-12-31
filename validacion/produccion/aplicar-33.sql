-- Aplica la actualización 33 en UNA transacción, desde el archivo fijado al commit 02db2fb y verificado por sha256.
-- Si algo falla, no queda nada aplicado. No publica avisos, no manda correos y no cambia citas, doctores ni precios.
-- Pedida por Arumi el 30 de diciembre de 2026 («que les llegue mañana a las 9 am»). Sirve igual en pruebas y en producción.
create extension if not exists http with schema extensions;
do $$
declare r record; h text := 'bf82f1784f8c41b5d3fa65f00d13cbb069f51a9c2b0887130e14960f2980e078'; v_citas int; v_docs int; v_ver int;
  u text := 'https://raw.githubusercontent.com/georgegm556-dev/Saly/02db2fb004f7169c4e65eba7fdeced3ab5cb6bee/actualizacion-33-avisos-con-hora.sql';
begin
  select count(*) into v_citas from public.citas; select count(*), count(*) filter (where verificado) into v_docs, v_ver from public.doctores;
  select status, content into r from extensions.http_get(u);
  if r.status <> 200 then raise exception 'Descarga: %', r.status; end if;
  if encode(extensions.digest(convert_to(r.content,'UTF8'),'sha256'),'hex') <> h then raise exception 'Huella distinta'; end if;
  execute r.content;
  if (select count(*) from public.citas) <> v_citas or (select count(*) from public.doctores) <> v_docs or (select count(*) from public.doctores where verificado) <> v_ver then raise exception 'Algo no cuadra'; end if;
end $$;
drop extension if exists http;
select jsonb_build_object('avisos', (select count(*) from public.avisos_saly), 'funciones', (select count(*) from pg_proc where proname = 'admin_aviso_saly_publicar'), 'anon_publica', has_function_privilege('anon','public.admin_aviso_saly_publicar(text,text,text,timestamptz)','execute'), 'vistos', (select count(*) from public.avisos_saly_vistos), 'medicos', (select count(*) from public.doctores), 'citas', (select count(*) from public.citas),
  'http', exists(select 1 from pg_extension where extname='http'), 'rls', (select bool_and(relrowsecurity) from pg_class where relname in ('avisos_saly','avisos_saly_vistos')),
  'anon_puede', has_function_privilege('anon','public.admin_avisos_saly()','execute') or has_table_privilege('authenticated','public.avisos_saly','select')) as estado;
