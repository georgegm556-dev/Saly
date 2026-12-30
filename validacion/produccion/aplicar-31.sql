-- Aplica la actualización 31 en UNA transacción, desde el archivo fijado al commit e7ac051 y verificado por sha256.
-- Si algo falla, no queda nada aplicado. No cambia citas, precios ni horarios. No depende de la 30 ni la activa.
-- Autorizada por Arumi el 30 de diciembre de 2026. Sirve igual en pruebas y en producción.
create extension if not exists http with schema extensions;
do $$
declare r record; h text := '056a5ed18150dcc6487fdf5792fbca393b6010d82d05df09f8f8386d9dcd76a8'; v_citas int; v_docs int; v_ver int; v_med int;
  u text := 'https://raw.githubusercontent.com/georgegm556-dev/Saly/e7ac051e14336193ceea34bd8fb320ea7ac99cc4/actualizacion-31-avisos-al-equipo.sql';
begin
  select count(*) into v_citas from public.citas; select count(*), count(*) filter (where verificado) into v_docs, v_ver from public.doctores; select count(*) filter (where estado = 'aprobado') into v_med from public.medios_medico;
  select status, content into r from extensions.http_get(u);
  if r.status <> 200 then raise exception 'Descarga → %', r.status; end if;
  if encode(extensions.digest(convert_to(r.content,'UTF8'),'sha256'),'hex') <> h then raise exception 'Huella distinta'; end if;
  execute r.content;
  if (select count(*) from public.citas) <> v_citas or (select count(*) from public.doctores) <> v_docs or (select count(*) from public.doctores where verificado) <> v_ver
     or (select count(*) from public.medios_medico where estado = 'aprobado') <> v_med then raise exception 'Cambió algo que no debía'; end if;
end $$;
drop extension if exists http;
select jsonb_build_object('esquema', (select valor from public.config_plataforma where clave='esquema_version'), 'avisos_equipo', (select valor from public.config_plataforma where clave='avisos_equipo'),
  'fotos_confianza', (select valor from public.config_plataforma where clave='fotos_confianza'), 'por_avisar', (select count(*) from public.avisos_equipo where enviado is null), 'ya_vistos', (select count(*) from public.avisos_equipo),
  'revisiones', (select count(*) from public.medios_revisiones), 'de_confianza', (select count(*) from public.doctores where public.medico_de_confianza(id)), 'medicos', (select count(*) from public.doctores),
  'citas', (select count(*) from public.citas), 'fotos_sin_ver', (select count(*) from public.doctores where foto_url is not null and foto_url is distinct from foto_vista),
  'tareas', (select jsonb_agg(jobname || ' ' || schedule || ' ' || active) from cron.job where jobname like 'saly%')) as estado;
