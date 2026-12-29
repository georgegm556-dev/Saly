-- Aplica la actualización 30 en PRODUCCIÓN (kzajozfetwfmbxojgnol) en UNA transacción, desde el archivo fijado al commit 56a5a31 y verificado por sha256.
-- Si algo falla, no queda nada aplicado. No cambia citas, precios ni horarios. No manda correos: notificaciones_envio sigue apagado.
-- Requiere permiso de Arumi. Se pega en el editor SQL del proyecto de producción.
create extension if not exists http with schema extensions;
do $$
declare r record; f text := 'actualizacion-30-aviso-medico-y-retraso'; h text := '3c63d1331a98205b377f701067f9b846674f89950e270b2dd61304eb1ccb53aa';
  base text := 'https://raw.githubusercontent.com/georgegm556-dev/Saly/56a5a31580f437097076aa596827358995a22994/'; v_citas int; v_docs int;
begin
  if coalesce((select valor #>> '{}' from public.config_plataforma where clave='aviso_medico_url'),'') not like 'https://kzajozfetwfmbxojgnol.supabase.co/%' then raise exception 'No es el proyecto de producción'; end if;
  if (select valor #>> '{}' from public.config_plataforma where clave='esquema_version') is distinct from '29' then raise exception 'Se esperaba la versión 29'; end if;
  select count(*) into v_citas from public.citas; select count(*) into v_docs from public.doctores;
  select status, content into r from extensions.http_get(base || f || '.sql');
  if r.status <> 200 then raise exception 'Descarga % → %', f, r.status; end if;
  if encode(extensions.digest(convert_to(r.content,'UTF8'),'sha256'),'hex') <> h then raise exception 'Huella distinta en %', f; end if;
  execute r.content;
  if (select count(*) from public.citas) <> v_citas or (select count(*) from public.doctores) <> v_docs then raise exception 'Cambió el número de citas o de médicos'; end if;
  raise notice 'aplicada %', f;
end $$;
drop extension if exists http;
select jsonb_build_object('esquema',(select valor from public.config_plataforma where clave='esquema_version'),'avisos_medico',(select valor from public.config_plataforma where clave='avisos_medico'),
  'retraso_citas',(select valor from public.config_plataforma where clave='retraso_citas'),'envio_de_correos',(select valor from public.config_plataforma where clave='notificaciones_envio'),
  'recorrido',(select valor from public.config_plataforma where clave='recorrido_activo'),'citas',(select count(*) from public.citas),'medicos',(select count(*) from public.doctores),
  'con_retraso',(select count(*) from public.citas where retraso_min<>0)) as estado;
