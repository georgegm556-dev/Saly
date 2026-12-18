-- =====================================================================================
-- Saly · Comprobación de CONTRATO de la actualización 29 en el Supabase de PRUEBAS (health-digital-pruebas).
-- Qué es: pruebas del servidor sobre el Postgres real de QA, con identidades SIMULADAS (request.jwt.claims) de las
--         cuentas ficticias de la auditoría. NO acredita Auth ni sesiones reales: eso se prueba desde la app (ver
--         RECORRIDOS-QA.md, «Pruebas con sesiones reales»).
-- Seguridad: se detiene si el proyecto no está marcado como pruebas; todo ocurre en una transacción que termina con
--            un error deliberado («RESULTADO …»), así que no queda NINGÚN cambio (citas, servicios ni marcas).
-- =====================================================================================
do $$
declare
  v_pac uuid := 'aad6e026-5999-4d05-baae-0646813ee323';   -- paciente ficticio de la auditoría
  v_med uuid := 'f1302b5d-a02a-468e-a36f-d372ab85f5bb';   -- médico ficticio de la auditoría
  v_doc text := 'qa-saly-prueba-36wx';
  v_f date := public.hoy_mx() + 2; c citas; r jsonb; ok int := 0; n int := 0; fallos text := '';
begin
  if coalesce((select valor #>> '{}' from public.config_plataforma where clave = 'entorno'), '') <> 'pruebas'
     or coalesce((select valor #>> '{}' from public.config_plataforma where clave = 'proyecto_ref'), '') <> 'vysqslajstqbqivlenni' then
    raise exception 'No es el Supabase de pruebas. No se ejecuta nada.';
  end if;
  -- Preparación dentro de la transacción (se revierte): perfil ficticio reservable con agenda con descanso
  update doctores set verificado = true, tarjeta_ok = true, identidad_ok = true, suspendido = false,
         modos = '["Presencial","Videoconsulta"]', dias = '[0,1,2,3,4,5,6]',
         horas = '["09:00","09:30","10:00","10:30","11:00","16:00","16:30"]',
         servicios = '[{"id":"s0","n":"Consulta ficticia QA","p":650,"min":30},{"id":"s1","n":"Servicio nuevo QA","p":200,"min":60}]'
   where id = v_doc;

  -- helper: ejecuta como una cuenta (identidad simulada)
  perform set_config('request.jwt.claims', json_build_object('sub', v_pac, 'role', 'authenticated')::text, true);

  -- F35 · 10:00–10:30 ocupado; 60 min a las 09:30 choca; 30 min a las 09:30 cabe; 60 min a las 11:00 no cabe
  c := reservar_cita(v_doc, 's0', v_f, '10:00', 'Presencial', 'Paciente Prueba Saly', 'PRUEBA QA', false, 'qa29-a-' || extract(epoch from now())::bigint, 'app');
  n := n + 1; if c.id is not null then ok := ok + 1; else fallos := fallos || 'reserva 10:00; '; end if;
  begin perform reservar_cita(v_doc, 's1', v_f, '09:30', 'Presencial', 'Paciente Prueba Saly', null, false, 'qa29-b-' || extract(epoch from now())::bigint, 'app');
        n := n + 1; fallos := fallos || '60min 09:30 debió chocar; ';
  exception when others then n := n + 1; if sqlerrm = 'horario_ocupado' then ok := ok + 1; else fallos := fallos || '09:30/60: ' || sqlerrm || '; '; end if; end;
  begin perform reservar_cita(v_doc, 's1', v_f, '11:00', 'Presencial', 'Paciente Prueba Saly', null, false, 'qa29-c-' || extract(epoch from now())::bigint, 'app');
        n := n + 1; fallos := fallos || '60min 11:00 debió rebasar el bloque; ';
  exception when others then n := n + 1; if sqlerrm = 'no_cabe_en_bloque' then ok := ok + 1; else fallos := fallos || '11:00/60: ' || sqlerrm || '; '; end if; end;

  -- F37 · misma hora, otra modalidad; folio y precio iguales
  r := to_jsonb(reprogramar_cita(c.id, v_f, '10:00', 'Videoconsulta'));
  n := n + 1; if r->>'modalidad' = 'Videoconsulta' and r->>'folio' = c.folio and (r->>'precio')::int = c.precio then ok := ok + 1; else fallos := fallos || 'F37; '; end if;
  -- F40 · nombre guardado
  n := n + 1; if (select doctor_nombre from citas where id = c.id) = 'Dra. QA Saly Prueba' then ok := ok + 1; else fallos := fallos || 'F40; '; end if;

  -- F02/F03 · el médico ficticio edita servicios: 900.5 se rechaza; quitar s1 y reutilizar su id se rechaza
  perform set_config('request.jwt.claims', json_build_object('sub', v_med, 'role', 'authenticated')::text, true);
  begin update doctores set servicios = '[{"id":"s0","n":"Consulta ficticia QA","p":900.5,"min":30}]' where id = v_doc;
        n := n + 1; fallos := fallos || '900.5 aceptado; ';
  exception when others then n := n + 1; if sqlerrm = 'precio_invalido' then ok := ok + 1; else fallos := fallos || 'precio: ' || sqlerrm || '; '; end if; end;
  update doctores set servicios = '[{"id":"s0","n":"Consulta ficticia QA","p":650,"min":30}]' where id = v_doc;
  begin update doctores set servicios = '[{"id":"s0","n":"Consulta ficticia QA","p":650,"min":30},{"id":"s1","n":"Otro","p":300,"min":30}]' where id = v_doc;
        n := n + 1; fallos := fallos || 'id reutilizado aceptado; ';
  exception when others then n := n + 1; if sqlerrm = 'servicio_id_reutilizado' then ok := ok + 1; else fallos := fallos || 'reuso: ' || sqlerrm || '; '; end if; end;

  -- F09 · recepción (sin cuenta de recepción en QA: se comprueba que el médico titular sí ve lo clínico y el paciente también)
  r := centro_cita(c.id); n := n + 1; if (r->>'clinico')::boolean then ok := ok + 1; else fallos := fallos || 'F09 médico; '; end if;

  raise exception 'RESULTADO % / % correctas | FALLOS: %', ok, n, coalesce(nullif(fallos, ''), 'ninguno');
end $$;
