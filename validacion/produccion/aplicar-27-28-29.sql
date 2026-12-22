-- Aplica 27, 28 y 29 en PRODUCCIÓN (kzajozfetwfmbxojgnol) en UNA transacción, desde archivos fijados al commit 946c5ea y verificados por sha256.
-- Si algo falla, no queda nada aplicado. Todo lo nuevo queda apagado. Se quita la clave propuestas_cambio (la app anterior encendía el recorrido por su sola existencia).
create extension if not exists http with schema extensions;
do $$
declare f text; r record; base text := 'https://raw.githubusercontent.com/georgegm556-dev/Saly/946c5ea446cf6ce9b3e7c66a3edfd8123f9b4cd5/';
begin
  if coalesce((select valor #>> '{}' from public.config_plataforma where clave='aviso_medico_url'),'') not like 'https://kzajozfetwfmbxojgnol.supabase.co/%' then raise exception 'No es el proyecto de producción esperado'; end if;
  if exists (select 1 from public.config_plataforma where clave in ('entorno','esquema_version','propuestas_cambio')) then raise exception 'Estado inesperado: ya hay marcas de 27+ o de pruebas'; end if;
  if to_regclass('public.notificaciones') is not null or to_regclass('public.historial_cita') is not null then raise exception 'Estado inesperado: ya existen tablas de la 27/28'; end if;
  foreach f in array array['actualizacion-27-recorrido:3239f0164e738db49b6979c9b35220472e3f201921ea1e9dcd64f68c0058437e','actualizacion-28-fiabilidad:1dc6f8aeed5ddc6a52f388236fc90523cb4053d65fb5bf597f167d051bc587a4','actualizacion-29-recorridos:c475619de994446531205413fecd100e210e0b069a028353bd3d5d5d4fdb57a1'] loop
    select status, content into r from extensions.http_get(base || split_part(f,':',1) || '.sql');
    if r.status <> 200 then raise exception 'Descarga % → %', split_part(f,':',1), r.status; end if;
    if encode(extensions.digest(convert_to(r.content,'UTF8'),'sha256'),'hex') <> split_part(f,':',2) then raise exception 'Huella distinta en %', split_part(f,':',1); end if;
    execute r.content;
    raise notice 'aplicada %', split_part(f,':',1);
  end loop;
  delete from public.config_plataforma where clave='propuestas_cambio';
end $$;
drop extension if exists http;
select jsonb_build_object('esquema',(select valor from public.config_plataforma where clave='esquema_version'),'recorrido',(select valor from public.config_plataforma where clave='recorrido_activo'),'propuestas',(select count(*) from public.config_plataforma where clave='propuestas_cambio'),'correo',(select valor from public.config_plataforma where clave='notificaciones_envio'),'espera',(select valor from public.config_plataforma where clave='lista_espera_citas'),'anticipo',(select valor from public.config_plataforma where clave='anticipo_activo'),'lealtad',(select valor from public.config_plataforma where clave='lealtad_activa'),'tarjeta',(select valor from public.config_plataforma where clave='tarjeta_requerida'),'citas_sin_nombre',(select count(*) from public.citas where doctor_nombre is null),'n',jsonb_build_object('doctores',(select count(*) from public.doctores),'citas',(select count(*) from public.citas),'users',(select count(*) from auth.users)),'http',(select count(*) from pg_extension where extname='http'))::text as resultado;
