# Saly · Recorrido completo del paciente y del médico

Auditoría de fiabilidad del 15 dic 2026 (actualización 28). Puesto al día el 29 dic 2026 con la actualización 30; el detalle de la 29 y de lo aplicado está en `RECORRIDOS-QA.md`.

## 0. Estado real, por capa

| Capa | Estado | Evidencia |
|---|---|---|
| **Frontend publicado** (`main`) | Recorrido de la 27 publicado el 14 dic (`0b3358a`) y selector de consultorio (`3a472d8`). **Las correcciones de la 28 están solo en la rama `fiabilidad`**, sin publicar. Sin la 27 en la base, la app oculta lo nuevo (`recorridoOn()`). | `git log origin/main` |
| **Base de datos de pruebas** (`vysqslajstqbqivlenni`) | **Sin verificar.** Desde este entorno no hay red hacia `supabase.co` y el navegador de la app no respondió. No se aplicó ninguna migración. | Intento de conexión rechazado por la red; navegador sin respuesta |
| **Base de datos de producción** | En la **29** desde el 21 dic 2026 (con autorización). `recorrido_activo = false`. La **30 está lista y sin aplicar**: necesita permiso. | `RECORRIDOS-QA.md` §1; `tests/sql/t30.mjs`, 40 comprobaciones |
| **Funciones desplegadas** | **Sin verificar.** `notificaciones` no está desplegada desde aquí. El código pasa `deno check` (Deno 2.9.9). | `deno check supabase/functions/notificaciones/index.ts` |
| **Programador** | **Sin configurar ni verificar.** | — |
| **Proveedor de correo y webhook** | **Sin cuenta, sin claves, sin envío.** No se marca como validado. | — |
| **Banderas** | En la 27 y la 28 arrancan apagadas las externas (`notificaciones_envio`, `notificaciones_prueba`, `lista_espera_citas`); `propuestas_cambio` en `true`. Probado que cada bandera apagada tiene efecto en servidor e interfaz. | `tests/sql/t28.mjs` §17, `tests/t41.mjs` |

**Lo validado y dónde:** todas las reglas se probaron contra Postgres real en **PGlite**, con la cadena completa de migraciones 2…28 y con roles, privilegios por defecto, `auth.users`, `storage` y pgcrypto en el esquema `extensions` **imitando a Supabase**. La interfaz se probó con un **Supabase simulado** (`tests/mock5.js`). Ninguna de las dos cosas es el servicio real: la validación en el Supabase de pruebas está preparada (§4b) pero **pendiente**.

**Vista previa navegable:** el artefacto «Saly · Recorrido de citas (vista previa con datos de prueba)». Muestra la app del 14 dic con datos simulados; no incluye las correcciones de la 28.

---

## A. Auditoría de fiabilidad (actualización 28)

Migración correctiva: `actualizacion-28-fiabilidad.sql`. No edita la 27: redefine funciones con la misma firma, añade columnas opcionales y tablas privadas. Se puede aplicar más de una vez (`tests/sql/repetir.mjs`).

**Matriz de hallazgos** (commit de referencia de la auditoría: `51a5cdc`; correcciones en `fiabilidad`):

| # | Hallazgo | Estado | Prueba local | En Supabase real |
|---|---|---|---|---|
| 2.1 | Un reintento podía mandar otro token con la misma clave de idempotencia | **Corregido**: token determinista (llave privada en el esquema `privado`), solicitud completa guardada en el primer intento y reutilizada; conciliación de aceptaciones tardías y de 409 | t28 casos 1–2; t_avisos (proveedor simulado con idempotencia) | Pendiente |
| 2.1 | Eventos del webhook duplicados o antes del resultado se perdían | **Corregido**: `notif_eventos` (deduplica por `svix-id`), resultado independiente del orden (rebote > entrega > aceptado) | t28 caso 16 | Pendiente (firma real) |
| 2.2 | El modo prueba consumía avisos reales y contaminaba métricas | **Corregido**: modo `simulacion` sin cambiar estados; métricas excluyen simulaciones y cuentas de prueba; `conciliar_avisos_prueba` (informe por defecto) | t28 caso 3 | Pendiente |
| 2.3 | La preferencia de recordatorios no se revisaba al enviar | **Corregido**: disparador al cambiar la preferencia y revalidación en `notif_tomar` y `notif_antes_de_enviar`; textos de preferencias con el canal real | t28 caso 4; t41 §1 | Pendiente |
| 2.4 | Citas futuras previas sin recordatorios | **Corregido**: `incorporar_citas_futuras(p_aplicar)` idempotente, sin confirmaciones retroactivas, excluye `cuentas_prueba` | t28 caso 5 | Pendiente |
| 2.5 | Cambios mientras un aviso está pendiente | **Corregido**: invalidación + revalidación justo antes de enviar; caducidad por tipo. Si el proveedor ya aceptó el correo, queda `aceptada` con `conciliar = true` y el aviso de cambio o cancelación informa al paciente | t28 caso 6 | Pendiente |
| 3 | `seguimiento_reservado` marcaba seguimientos ajenos | **Corregido**: se quitó el disparador amplio; `reservar_seguimiento` liga y valida (dueño, profesional, paciente, servicio, estado) en la misma transacción; cancelar devuelve a pendiente; atender cierra; `conciliar_seguimientos()` solo informa | t28 casos 7–9; t41 §3 | Pendiente |
| 4 | El permiso de agenda permitía publicar indicaciones y decidir seguimientos | **Corregido en servidor**: recepción guarda borradores (invisibles para el paciente); solo el profesional publica e indica seguimientos; recepción conserva agenda y enlace de video | t28 caso 10; t41 §5 | Pendiente |
| 5 | Reprogramar conservaba «confirmo que iré» | **Corregido** en el disparador de versión (todas las rutas); un cambio administrativo lo conserva | t28 caso 11 | Pendiente |
| 5 | Cobertura: saldo completo en consulta cubierta; aceptar propuesta sin revalidar | **Corregido**: saldo 0 si está cubierta; `responder_propuesta` usa `cobertura_disponible` y devuelve `sin_cobertura` sin tocar la cita | t28 caso 12; t41 §2 | Pendiente |
| 6 | Textos que prometían apartar el horario de la lista de espera | **Corregido** en correo, oferta, consentimiento, botón, vencimiento y resultado | t_avisos; t41 §4; t28 caso 13 | Pendiente |
| 7 | Transferencias sin aviso real; comprobante como simple ruta | **Corregido**: aviso único por cambio de estado o fecha, sin montos ni datos bancarios; bucket privado `comprobantes` (PDF/PNG/JPG, 5 MB), políticas por rol, registro solo si el archivo existe, descarga con enlace firmado de 5 min | t28 casos 14–15; t41 §6 | Pendiente (storage real) |
| 8 | Panel de métricas y textos | **Corregido**: bandeja «Métricas» con periodo, definición, numerador/denominador y exclusiones; promesas de correo según `notificaciones_envio` | t41 §7 | Pendiente |
| H13 | **Nuevo.** La 27 usaba `digest()` y `gen_random_bytes()` con `search_path = public`; en Supabase pgcrypto vive en `extensions` y fallaría | **Corregido** con `sha256()` y `gen_random_uuid()` nativos | t27 y t28 con pgcrypto en `extensions` | Pendiente |
| H14 | **Nuevo.** La validación del enlace de video de la 27 usaba `{4,290}` (Postgres admite hasta 255): fallaba con cualquier enlace | **Corregido** | t28 caso 10 | Pendiente |
| H16 | **Nuevo, anterior a la auditoría.** La política «fotos perfil: subir las propias» (26) lee `doctores.user_id`, columna sin permiso de lectura para `authenticated` desde la 7; como las políticas de INSERT de `storage.objects` se combinan, cualquier subida con sesión (fotos, comprobantes) podía fallar | **Corregido** con `soy_medico()` SECURITY DEFINER, misma regla | t28 §18; guion real (caso H16) | Pendiente: **conviene comprobar en producción si los médicos pueden subir su foto** |
| Rev. | Revisión independiente de la 28: subida de comprobantes de administración bloqueada; seguimiento ligable a una cita existente con una clave repetida; atascados sin límite de reintentos; enlaces de la 27 válidos tras reprogramar; propuesta aceptable tras reprogramar o con decisión vacía; correo del administrador en el libro del médico; queja que pisaba el motivo; secretos comparados sin tiempo constante; estado desconocido en el trabajador | **Corregidos** | t28 §18 (103/103), t_avisos, `deno check` | Pendiente |
| H15 | **Nuevo.** Faltaba declarar que `notificaciones` se llama sin sesión | **Corregido**: `supabase/config.toml` con `verify_jwt = false`; la autorización la hacen el secreto del programador y la firma Svix | Revisión de código | Pendiente |

**Transiciones del seguimiento:** `indicado` → (`aceptado` «lo reservo después» | `descartado`) → `reservado` (solo con `reservar_seguimiento`) → `cerrado` (cita atendida). Cancelar la cita de un seguimiento lo devuelve a `aceptado`. Reprogramarla conserva el vínculo.

**Correo aceptado antes de un cambio:** no se puede retirar. Queda `aceptada` con `conciliar = true` (motivo `aceptada_tras_cambio`), y el aviso de cambio o cancelación, que tiene otra versión, se envía después.

**Idempotencia de Resend:** una clave dura 24 horas. Los 4 reintentos (5, 10, 20 y 40 min) quedan dentro de ese plazo.

## 1. Qué cambió, por prioridad

### §3 Precio y búsquedas sin oferta (máxima prioridad)
| | Antes | Ahora |
|---|---|---|
| Precio de la tarjeta, del filtro y del orden | Filtro y orden usaban `servicios[0]`. Si el primero era un certificado de $300, un médico de consulta de $900 pasaba el filtro «hasta $800». | Hay una sola fuente: `servPrincipal()` / `precioPrincipal()`. La usan la tarjeta, el filtro, el orden, el calendario y la recepción. |
| Identificador de servicio | Se regeneraba por posición (`s0, s1…`) al guardar el perfil. Quitar un servicio cambiaba el identificador de los demás. | Cada servicio conserva su identificador. «Agendar de nuevo» exige que coincidan el identificador y el nombre. |
| Búsqueda sin oferta real | Solo mostraba perfiles de ejemplo. | Explica qué falta y conserva los filtros. Ofrece alternativas reales (fechas, en línea, precio, seguro, favoritos), solo si devuelven resultados. Muestra las especialidades que sí tienen oferta. Los ejemplos no se pueden reservar. Ofrece un aviso de nueva oferta con permiso explícito, distinto de la lista de espera. |

### §4 Comunicaciones operativas
- **Cola persistente `notificaciones`.** Cubre estos tipos:
  - reserva confirmada;
  - recordatorio (24 h y 2 h, configurable);
  - propuesta de cambio;
  - cambio aceptado;
  - cancelación;
  - acción requerida.
- **Clave única por cita + tipo + versión.** Evita duplicados.
- **Reintentos limitados.** Máximo 4, con espera de 5·2ⁿ⁻¹ min. Cada error queda registrado.
- **Estados honestos:** `en_cola → enviando → aceptada → entregada | fallida`, además de `invalidada` y `omitida`. «Aceptada» significa que el proveedor la recibió. Solo el webhook de entrega la marca como «entregada».
- **Reprogramar o cancelar invalida lo pendiente.** Un disparador sube `citas.version`; la versión anterior se invalida y se programan avisos nuevos.
- **Zona horaria explícita:** «hora del centro de México».
- **Preferencias del paciente.** Si apagó los recordatorios, quedan `omitida`. La confirmación y la cancelación sí se envían porque son operativas. Nada comercial pasa por esta cola.
- **Sin información clínica.** El aviso no incluye el motivo ni el servicio.
- **Enlaces seguros.** El token va en el fragmento `#/a/<token>`; en la base se guarda solo su huella sha256. Vence, sirve una sola vez y permite una sola acción. Abrirlo solo muestra la cita; confirmar exige pulsar un botón.
- **Trabajador `supabase/functions/notificaciones`.** Tiene tres modos:
  - `apagado`;
  - `simulacion` (bandera `notificaciones_prueba`): compone los avisos sin enviarlos y **sin cambiar su estado** (registro aparte en `notif_simulaciones`);
  - `real` (bandera `notificaciones_envio`): usa Resend con `Idempotency-Key` y la solicitud guardada del primer intento. Con `notificaciones_piloto` solo envía a las cuentas de esa lista.

  Si el envío real está activo y falta una variable, la función no toma ningún aviso y responde con los nombres de lo que falta.

### §5 Reprogramación propuesta por el médico y cancelaciones
- **El equipo propone de 1 a 3 horarios libres.**
  - La cita actual sigue vigente; los horarios no se apartan.
  - La propuesta vence a las 48 h, o 2 h antes de la cita si eso ocurre antes.
- **El paciente acepta, rechaza o ve otros horarios.**
  - Aceptar es idempotente y se hace en el servidor. Mueve **la misma cita**: conserva relación, servicio, precio, sede o modalidad, origen, comisión (`reglas`), anticipo, folio e historial.
  - Si el horario se ocupó, la cita no cambia y se muestran los horarios que siguen libres.
- **Tarjeta de cancelación.**
  - Dice quién canceló y cuándo.
  - Da el estado real del dinero; por ejemplo, «Devolución de $200 solicitada; aún no está hecha».
  - Ofrece alternativas: otro horario con el mismo profesional u otros profesionales de la especialidad.
  - «Necesito ayuda» abre un caso sin duplicados: un solo caso abierto por persona, tipo y cita.
- No se cambia de médico en automático ni se cancela y vuelve a crear la cita.

### §6 Centro de cita y preparación
- **Cada tarjeta resume tres cosas:** *Confirmado*, *Pendiente* y *Próxima acción*.
- **«Preparación y detalles»** reúne:
  - servicio, profesional, sede o modalidad, fecha, hora y zona;
  - importe, anticipo y saldo, folio, dirección y accesibilidad;
  - indicaciones del servicio con autor y fecha, más ajustes solo para esa cita;
  - enlace de videollamada, o qué hacer si aún no hay;
  - historial.
- **El médico edita en Mi perfil:**
  - indicaciones por servicio;
  - accesibilidad del consultorio.
- **En la agenda, por cita:** indicaciones y enlace de video (solo `https`).
- **«Confirmar que iré».** Un cambio de fecha, hora o modalidad (por el paciente, por una propuesta aceptada o por recepción) pide confirmar de nuevo.

### §7 Agendar de nuevo y seguimiento indicado
- **Agendar de nuevo:**
  - Conserva profesional, servicio, modalidad y paciente, si siguen vigentes.
  - Revalida el precio y lo dice («antes $900, ahora $950»).
  - Si el servicio ya no existe, pide elegir; no lo sustituye en silencio.
  - No copia el motivo.
- **Seguimiento indicado por el médico.** Solo se puede indicar si la cita se marcó como atendida.
  - Estados: indicado → aceptado / descartado → reservado → cerrado.
  - El paciente decide: reservar, «lo reservo después» o descartar.
  - No se aplican reglas comerciales.

### §8 Borrador privado del alta del médico
- **Guardado automático** con los estados *Guardando…*, *Borrador guardado hh:mm* y *Error*, más *Reintentar*.
- **Conflicto de versiones.** Ocurre si se editó en otra pestaña o dispositivo. Se puede usar la versión guardada o conservar la de la pantalla.
- **Progreso con los 10 requisitos reales.** Debajo dice qué falta.
- **Validación completa al enviar.** Al crear el perfil, el borrador se borra en el servidor.
- **Privacidad:**
  - El borrador vive en el servidor, ligado a la cuenta. Nunca se publica.
  - No pasa a otra cuenta en la misma pestaña.
  - La aceptación de términos no se guarda: se acepta en el momento.
- Se mantiene la configuración de tarjeta obligatoria u opcional (`tarjetaReq()`).

### §9 Corrección de asistencia y dinero a favor
- **Corregir asistencia** exige motivo de al menos 5 letras y confirmación explícita. Queda auditada en el historial con el valor anterior, el nuevo y el motivo.
  - Dentro de las 72 h (configurable): se aplica directamente.
  - Fuera de plazo o con el periodo cerrado: se abre una **solicitud controlada** y la cita no cambia.
- **Saldo a favor:** reconocido → en validación → programada (fecha) → realizada (fecha y referencia), o incidencia (nota).
  - Las fechas y la referencia se muestran solo cuando existen.
  - Se explica que la transferencia es manual.
  - «Pedir aclaración» abre un caso ligado al cobro.
- **Bandeja nueva «Casos y saldos» para administración.** Permite responder y resolver casos, y registrar cada paso de una transferencia. «Realizada» exige referencia y la anota en el libro del médico.

### §10 Lista de espera (bandera `lista_espera_citas`, apagada)
- **Inscripción voluntaria.** Se eligen médico, servicio, modalidad, fechas (máximo 60 días) y franjas; el canal es correo. Requiere permiso explícito.
- **Orden transparente** por antigüedad de inscripción.
- **Una oferta por horario.** Un índice único impide ofertas simultáneas; el aviso vence a los 120 min (configurable). **No aparta el horario:** la disponibilidad se confirma al completar la reserva y otra persona puede reservarlo antes.
- **Aceptar pasa por `reservar_cita`.** Así no se sobrevende y, si el horario ya se tomó, sale `no_disponible`.
- Rechazar mantiene a la persona en la lista. Salir de la lista es un clic.
- **Nunca reserva sola.**

### §11 Seguridad y privacidad
- Migración **aditiva**. Tablas nuevas con RLS y sin acceso directo; todo pasa por funciones con permisos verificados.
- Secretos solo en el servidor.
- Sin datos clínicos en analítica, URLs, avisos ni registros.
- **Ayuda de calendario externo:** para iCloud recomienda un calendario aparte que solo diga «ocupado», nunca el personal ni uno con pacientes. El enlace del feed de Saly advierte que contiene nombres y teléfonos.
- **Banderas independientes.** Si la base aún no tiene la actualización 27, la app oculta todo lo nuevo (`recorridoOn()`), así el orden de publicación no rompe nada.

### §12 Métricas
`metricas_recorrido(desde, hasta)` es solo para administración. Cada número tiene un numerador y un denominador claros:
- búsquedas con y sin oferta;
- reservas iniciadas y confirmadas;
- atendidas y cancelaciones;
- propuestas enviadas y aceptadas;
- recordatorios programados, aceptados, entregados y con confirmación posterior;
- altas iniciadas y perfiles listos;
- seguimientos indicados y reservados;
- horarios recuperados por lista de espera;
- casos resueltos y mediana de horas para resolverlos.

Los eventos llevan solo claves permitidas (especialidad, modalidad, filtros, resultados) y una sesión aleatoria por dispositivo. Se excluyen los eventos marcados como prueba (ruta `/pruebas/`). Los perfiles de ejemplo no existen en la base.

---

## 2. Inventario

| Pieza | Estado |
|---|---|
| `reservar_cita`, `reprogramar_cita`, `cancelar_*`, cobros, anticipo, comisión | **Existente, sin cambios** |
| Tarjeta de cita, «Agendar de nuevo», agenda del médico, Pagos, alta en etapas, ayuda de calendario, filtro y orden por precio | **Ampliado** |
| Actualización 27, cola de avisos, trabajador y webhook, enlaces de acción, propuestas, casos, indicaciones, seguimiento, borrador, corrección de asistencia, traza de transferencias, lista de espera, aviso de oferta, métricas, bandeja «Casos y saldos» | **Nuevo** |
| Comprobantes privados (subida, verificación y descarga firmada) y panel de métricas | **Nuevo en la 28** |
| Logo de la clínica, geolocalización real | **Pendiente** |

## 3. Migraciones y configuración

**Archivos, en orden:**
1. `actualizacion-27-recorrido.sql`
2. `actualizacion-28-fiabilidad.sql`
3. `actualizacion-29-recorridos.sql`
4. `actualizacion-30-aviso-medico-y-retraso.sql` (nueva, sin aplicar)

Ambas se aplican en el editor SQL de Supabase, primero en **pruebas** (`vysqslajstqbqivlenni`). Se pueden repetir. Si alguna vez se vuelve a ejecutar la 27 después de la 28, hay que volver a ejecutar la 28: la 27 reescribe funciones que la 28 corrige.

**Actualización 30 (29 dic 2026) · el doctor se entera y puede avisar que va tarde**

- **Aviso al médico:** cuando un paciente agenda, cambia o cancela, la base forma un correo para el médico, sin nombre del paciente ni motivo. No se forma por lo que hace él mismo o su recepción, ni mientras falte pagar un anticipo. Él lo apaga desde su agenda (`avisos_por_correo`). Si el aviso falla, la cita se guarda igual.
- **«Voy tarde»** (`avisar_retraso`, 0 a 120 minutos): lo usan el médico y la recepción con permiso de agenda. Lo ven los pacientes que faltan hoy y su hora de salir se recorre. No mueve la cita, ni el precio, ni la asistencia.
- **Banderas:** `avisos_medico` y `retraso_citas` (nacen en `true`). La app no enseña nada de esto mientras no existan.
- **Cómo se aplica en producción (con permiso):** pegar `validacion/produccion/aplicar-30.sql` en el editor SQL. Va en una transacción, revisa que sea el proyecto y la versión 29, baja el archivo del commit fijado y compara su huella. Ensayado en local: se niega a repetirse y a correr un archivo distinto.
- **Qué falta para que salgan los correos:** aplicar la 30; dominio propio verificado en Resend; secretos `RESEND_API_KEY` y `AVISO_DE`; volver a desplegar la función `notificaciones` (trae las plantillas nuevas) y los pasos 2 a 4 de la §6. Mientras tanto, el médico ve «Entraron N citas» al abrir su agenda y puede activar sonido y avisos en su aparato.
- **Para apagarla sin borrar datos:** las dos banderas en `false` y `drop trigger if exists citas_medico_aviso on public.citas;`.

**Banderas** (`config_plataforma`):

| Clave | Inicio | Efecto en servidor | Efecto en la app |
|---|---|---|---|
| `notificaciones_prueba` | false | Simulación: compone sin enviar ni cambiar estados | — |
| `notificaciones_envio` | false | Envío real (manda sobre la de prueba) | Promesas de correo y texto de preferencias |
| `notificaciones_piloto` | null | Si es un arreglo de `user_id`, solo esas cuentas reciben correo | — |
| `cuentas_prueba` | [] | Fuera de métricas e incorporación | — |
| `recordatorio_horas` | [24,2] | Horas antes de la cita | Texto de preferencias |
| `recordatorio_tolerancia_min` | 120 | Un recordatorio atrasado caduca | — |
| `propuestas_cambio` | true | Permite proponer | Muestra «Proponer otro horario» |
| `lista_espera_citas` | false | Inscripción y ofertas | Muestra la lista |
| `propuesta_horas` / `oferta_espera_minutos` / `correccion_asistencia_horas` | 48 / 120 / 72 | Plazos | Textos |
| `entorno` | (no existe) | Solo en pruebas: `"pruebas"` habilita `validacion/validar-pruebas.sql` | — |

**Función `notificaciones`:**
- "Verify JWT" **apagado** (`supabase/config.toml`). La llaman el programador y Resend sin sesión.
- La autorización la dan `x-saly-cron` y la firma Svix. No hay que quitar esas comprobaciones.

**Secretos** (Supabase → Edge Functions → Secrets; nunca en el chat ni en el repositorio). Solo nombres:
- `CRON_SECRETO` (24 caracteres o más)
- `APP_URL`
- `RESEND_API_KEY`
- `AVISO_DE` (remitente de un dominio verificado)
- `RESEND_WEBHOOK_SECRET`

Las variables `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` las pone Supabase.

**Almacenamiento:**
- La 28 crea el bucket privado `comprobantes` (PDF, PNG y JPG, máximo 5 MB) y sus políticas.
- Leen administración, el profesional y recepción con permiso de pagos.
- Solo administración sube y borra.

**Programador** (cada 5 minutos, con el secreto en Vault):
```sql
select cron.schedule('saly-notificaciones', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://<proyecto>.supabase.co/functions/v1/notificaciones',
    headers := jsonb_build_object('x-saly-cron', (select decrypted_secret from vault.decrypted_secrets where name = 'CRON_SECRETO')),
    body := '{}'::jsonb) $$);
```

**Webhook de Resend:**
- URL: `https://<proyecto>.supabase.co/functions/v1/notificaciones?webhook=resend`
- Eventos: `email.delivered`, `email.bounced`, `email.complained`, `email.failed` y `email.delivery_delayed`.

## 4. Pruebas

Todas se ejecutaron sobre el commit de la rama `fiabilidad` indicado en el PR, en este entorno: Linux, Node 22, Chromium de Playwright, PGlite 0.6.3 y Deno 2.9.9.

| Conjunto | Entorno | Resultado |
|---|---|---|
| `tests/sql/t28.mjs` (16 casos de la auditoría, banderas y revisión independiente) | PGlite con migraciones 2…28 | **103/103** |
| `tests/sql/t27.mjs` (recorrido de la 27, ajustado a la 28) | PGlite | **101/101** |
| `tests/sql/repetir.mjs` (volver a aplicar 27 y 28) | PGlite | Sin errores ni duplicados; misma llave privada |
| `tests/sql/validar-local.mjs` (ensayo del guion de Supabase) | PGlite | **24/24**, sin residuos |
| `tests/t_avisos.mjs` | Node y Deno | TODO BIEN (firma inválida rechazada, idempotencia simulada, textos sin apartado) |
| `deno check supabase/functions/notificaciones/index.ts` | Deno 2.9.9 | Sin errores de tipos |
| `tests/t41.mjs` (interfaz de las correcciones) | Supabase simulado; 390 px claro y 1280 px oscuro | TODO BIEN |
| Regresión t16–t40 (reservas, anticipo, cancelación, recepción, borrador, «Agendar de nuevo», varios consultorios) | Supabase simulado | TODO BIEN (t31 y t39 actualizadas al selector de consultorio y al nuevo texto de la oferta) |

**Correspondencia con las 16 pruebas pedidas:** casos 1–6 y 16 → t28 (+ t_avisos); 7–9 → t28 y t41 §3; 10 → t28 y t41 §5; 11 → t28; 12 → t28 y t41 §2; 13 → t28 y t41 §4; 14 → t28; 15 → t28 y t41 §6.

**Capturas** de los recorridos afectados: `capturas/fiabilidad/`. Son de la interfaz con datos simulados.

**Concurrencia real** (dos sesiones a la vez): no se puede probar en PGlite, que usa una sola conexión. Queda en la validación real (§4b).

## 4b. Validación en el Supabase de pruebas (preparada, pendiente)

1. Abrir el panel del proyecto y comprobar que la URL dice `vysqslajstqbqivlenni`.
2. Marcar el proyecto como pruebas:
   ```sql
   insert into public.config_plataforma (clave, valor) values ('entorno', '"pruebas"')
   on conflict (clave) do update set valor = '"pruebas"';
   ```
3. Ejecutar `actualizacion-27-recorrido.sql` y después `actualizacion-28-fiabilidad.sql`.
4. Ejecutar `validacion/validar-pruebas.sql`:
   - Crea usuarios y citas sintéticos y prueba 24 puntos con el rol `authenticated` real.
   - Termina con un error intencional que **deshace todo**.
   - El mensaje debe decir `RESULTADO 24/24 correctas | FALLOS: ninguno`.
5. Desplegar `notificaciones` con "Verify JWT" apagado y configurar los secretos.
   - Llamar sin `x-saly-cron` → **401**.
   - Llamar con el envío real activo y sin `RESEND_API_KEY` → **503** con los nombres que faltan.
6. Proveedor (solo con un correo de prueba propio):
   - Activar `notificaciones_piloto` con esa cuenta y reservar una cita de prueba.
   - Comprobar: aceptación → `aceptada`; webhook `email.delivered` → `entregada`.
   - Reenviar el webhook desde Resend → `duplicado`.
   - Webhook con firma alterada → **401**.
7. Concurrencia: en dos pestañas del editor SQL, reservar el mismo horario dentro de transacciones abiertas. Solo una debe confirmar.

## 5. Dependencias externas y costo de operación

| Servicio | Uso | Costo |
|---|---|---|
| Resend | Correo operativo | Gratis hasta 3,000 correos al mes, con un tope de 100 al día. El plan Pro cuesta US$20 al mes por 50,000. |
| Supabase pg_cron y pg_net | Programador | Incluidos en el plan actual |

Estimación: con unas 30 citas al día habría hasta 4 correos por cita (confirmación y 2 recordatorios, más un cambio ocasional), unos 120 al día. Eso **rebasa el tope diario del plan gratis**, así que conviene el Pro o bajar a un solo recordatorio (`recordatorio_horas = [24]`).

## 6. Activación gradual

| Paso | Requisitos | Éxito si… | Detener o revertir si… |
|---|---|---|---|
| 1. Migraciones en pruebas | 27 + 28 aplicadas en `vysqslajstqbqivlenni` | `validar-pruebas.sql` da 24/24 | Cualquier fallo: no seguir; corregir en una 29 |
| 2. Función sin envío real | `notificaciones` desplegada, "Verify JWT" apagado, `CRON_SECRETO`, programador; `notificaciones_prueba = true` | La función responde `modo: simulacion`, los avisos siguen `en_cola` y aparecen en `notif_simulaciones` | Avisos que cambian de estado en simulación, o 5xx repetidos |
| 3. Correo con cuentas de prueba | `RESEND_API_KEY`, `AVISO_DE` verificado, `APP_URL`, webhook; `notificaciones_piloto = ["<user_id de prueba>"]`; `notificaciones_envio = true` | Aceptado → entregado; reintento sin duplicado; firma inválida → 401 | Correos duplicados, `conciliar = true` inesperado o rebotes: `notificaciones_envio = false` |
| 4. Piloto controlado (producción) | Pasos 1–3 en verde; 27 + 28 en producción; `incorporar_citas_futuras(false)` revisado; `conciliar_avisos_prueba(false)` = 0 o revisado; piloto con pocas cuentas reales | Durante una semana: sin quejas ni rebotes anómalos; métricas coherentes | Cualquier queja o error: `notificaciones_envio = false` |
| 5. Ampliación | Plan de Resend adecuado al volumen (§5); `notificaciones_piloto = null`; `incorporar_citas_futuras(true)` | Recordatorios entregados/aceptados estables; sin `conciliar` | Igual que el paso 4 |
| 6. Lista de espera | Médicos con agenda llena; `lista_espera_citas = true` | Ofertas aceptadas sin conflictos; textos sin apartado | `lista_espera_citas = false` (las inscripciones se conservan) |

La app puede publicarse antes o después de cada paso: sin la 27 oculta lo nuevo, y con las banderas apagadas no promete correos.

## 7. Reversión (sin borrar datos)

1. **Apagar banderas**:
   - `notificaciones_envio`
   - `notificaciones_prueba`
   - `lista_espera_citas`
   - `propuestas_cambio`

   Con eso se detienen los envíos y las funciones nuevas; las citas, el historial, los avisos y los seguimientos se conservan.
2. **Detener el programador**: `select cron.unschedule('saly-notificaciones');`.
3. **Volver a la app compatible**: publicar el commit anterior de `main`. La app ignora columnas y tablas que no conoce.
4. **Solo si hiciera falta desactivar comportamientos automáticos** (sin borrar nada):
   ```sql
   alter table citas disable trigger citas_eventos;
   alter table citas disable trigger citas_seguimiento_estado;
   alter table perfiles disable trigger perfiles_recordatorios;
   alter table ocupados disable trigger ocupados_liberado;
   ```
   Se vuelven a activar con `enable trigger`.

**No se borran tablas** como parte de la reversión normal. Las tablas y columnas nuevas son opcionales para las funciones anteriores.

## 8. Limitaciones pendientes (verificables)

- **Supabase real:** no se aplicó ninguna migración ni se ejecutó el guion de validación.
  - Este entorno no tiene red hacia `supabase.co`, y el navegador de la app de escritorio no respondió.
  - Todo lo marcado «Pendiente» en la matriz espera ese paso.
- **Proveedor:** sin cuenta, claves ni envío real. No se verificaron aceptación, entrega ni webhook con Resend. Solo hay pruebas con un proveedor simulado y firmas generadas localmente.
- **Programador** sin configurar.
- **Función:** pasa `deno check`, pero no se desplegó ni se llamó.
- **Concurrencia** entre sesiones reales: sin probar (§4b, paso 7).
- **Capturas:** son de la interfaz con datos simulados, no de un entorno real.
- **Rama `fiabilidad`:** no está publicada en `main` (la publicación en producción quedó fuera del encargo).
- **Avisos de respuesta a casos de ayuda:** no existen. La app ya no promete correo para eso; las respuestas se ven dentro de Saly.
