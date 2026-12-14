# Saly · Recorrido completo del paciente y del médico

**Rama:** `recorrido` (desde `main` bf1d6fa). **Producción:** sin cambios. La migración no se aplicó en ninguna base, no se envió ningún correo y no hubo cobros, transferencias ni reservas reales.

**Vista previa navegable:** el artefacto «Saly · Recorrido de citas (vista previa con datos de prueba)». Es la app real de esta rama conectada a un Supabase falso con datos de prueba. Tiene una barra para cambiar entre *Paciente* y *Médica*, y un botón *Reiniciar*.

---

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
  - `prueba`: procesa la cola sin enviar nada;
  - `real`: usa Resend con `Idempotency-Key`.

  Si falta una credencial, el aviso queda como fallo reintentable y se nombra qué variable falta.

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
- **«Confirmar que iré».**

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
- **Una oferta por horario.** Un índice único impide ofertas simultáneas; la oferta vence a los 120 min (configurable).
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
| Subir el comprobante de transferencia (hoy solo se registra la ruta), logo de la clínica, geolocalización real, tablero visual de métricas (hoy se consultan con la función) | **Pendiente** |

## 3. Migración y configuración

**Archivo:** `actualizacion-27-recorrido.sql` (1,222 líneas). Se aplica después de la 26, en el editor SQL de Supabase. Primero en el proyecto de **pruebas** (`vysqslajstqbqivlenni`).

**Banderas** (`config_plataforma`):

| Clave | Inicio | Para qué |
|---|---|---|
| `notificaciones_prueba` | false | El trabajador procesa la cola sin enviar nada |
| `notificaciones_envio` | false | Envío real (requiere Resend) |
| `propuestas_cambio` | true | El equipo puede proponer otro horario |
| `lista_espera_citas` | false | Lista de espera |
| `recordatorio_horas` | [24,2] | Horas antes de la cita |
| `propuesta_horas` | 48 | Vigencia de una propuesta |
| `oferta_espera_minutos` | 120 | Vigencia de una oferta |
| `correccion_asistencia_horas` | 72 | Ventana para corregir sin solicitud |

**Secretos de la función `notificaciones`** (Supabase → Edge Functions → Secrets; nunca en el chat ni en el repositorio):

| Secreto | Para qué |
|---|---|
| `CRON_SECRETO` | 24 caracteres o más |
| `APP_URL` | Por ejemplo `https://georgegm556-dev.github.io/Saly/`; en pruebas, la ruta `/pruebas/` |
| `RESEND_API_KEY` | Clave de Resend |
| `AVISO_DE` | Remitente con dominio verificado en Resend |
| `RESEND_WEBHOOK_SECRET` | Firma del webhook de entregas |

**Programador** (cada 5 minutos). Ejemplo con pg_cron + pg_net, con el secreto guardado en Vault:
```sql
select cron.schedule('saly-notificaciones', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://<proyecto>.supabase.co/functions/v1/notificaciones',
    headers := jsonb_build_object('x-saly-cron', (select decrypted_secret from vault.decrypted_secrets where name = 'CRON_SECRETO')),
    body := '{}'::jsonb) $$);
```

**Webhook de Resend:** `https://<proyecto>.supabase.co/functions/v1/notificaciones?webhook=resend`, con los eventos `email.delivered`, `email.bounced` y `email.complained`.

## 4. Pruebas

| Conjunto | Resultado |
|---|---|
| `tests/sql/t27.mjs` (Postgres real en PGlite, con la migración 2…27 completa) | **100/100** |
| `tests/t_avisos.mjs` (redacción de avisos, firma del webhook, reintentos) | TODO BIEN |
| t35 precio y sin oferta · t36 centro de cita · t37 equipo · t38 borrador · t39 espera, enlaces y saldo | TODO BIEN (390 px claro y 1280 px oscuro) |
| Regresión t16–t34 | TODO BIEN, sin errores de página |
| Calidad (contraste, desborde y foco a 320, 390 y 1280, claro y oscuro) | Sin hallazgos |

**Correspondencia con las 14 pruebas del encargo:**

| # | Prueba | Dónde |
|---|---|---|
| 1 | Filtro de precio | t35 |
| 2 | Sesión y recarga durante la reserva | t27 SQL (idempotencia) y t16 |
| 3 | Doble clic, reintento y sin conexión | t36 (doble clic), t38 (error y reintento), t27 SQL (`idem_key`) |
| 4 | Horario tomado | t36 y SQL |
| 5 | Propuesta aceptada, rechazada, vencida o en conflicto | t36 y SQL |
| 6 | Se conservan anticipo y origen | t36 y SQL |
| 7 | Recordatorios invalidados | SQL |
| 8 | Fallo del proveedor y reintento sin duplicados | SQL y t_avisos |
| 9 | Enlaces vencidos y vistas previas | t39 y SQL |
| 10 | Volver a reservar con precio o servicio cambiado | t36 |
| 11 | Borradores privados | t38 y SQL |
| 12 | Corrección fuera de plazo | t37 y SQL |
| 13 | Saldo pendiente frente a transferido | t39 y SQL |
| 14 | Competencia por el último horario | SQL |

Capturas en `capturas/recorrido/`.

## 5. Dependencias externas y costo de operación

| Servicio | Uso | Costo |
|---|---|---|
| Resend | Correo operativo | Gratis hasta 3,000 correos al mes, con un tope de 100 al día. El plan Pro cuesta US$20 al mes por 50,000. |
| Supabase pg_cron y pg_net | Programador | Incluidos en el plan actual |

Estimación: con unas 30 citas al día habría hasta 4 correos por cita (confirmación y 2 recordatorios, más un cambio ocasional), unos 120 al día. Eso **rebasa el tope diario del plan gratis**, así que conviene el Pro o bajar a un solo recordatorio (`recordatorio_horas = [24]`).

## 6. Activación gradual

1. **Pruebas.**
   - Aplicar la 27, publicar `notificaciones` y configurar los secretos.
   - Encender `notificaciones_prueba` y revisar la cola en `notificaciones` (proveedor «prueba»).
2. **Pruebas.** Encender `notificaciones_envio` con cuentas de prueba propias y verificar que el webhook marque «entregada».
3. **Producción.** Aplicar la 27; todas las banderas externas quedan apagadas. Publicar la app: lo nuevo aparece solo, y los avisos siguen sin enviarse.
4. Encender `notificaciones_prueba` → revisar → `notificaciones_envio`.
5. `lista_espera_citas` al final, cuando haya médicos con agenda llena.

## 7. Reversión
- **Sin tocar datos:** apagar banderas (`notificaciones_envio`, `notificaciones_prueba`, `lista_espera_citas`, `propuestas_cambio`).
- **Quitar disparadores:**
  ```sql
  drop trigger if exists citas_version on citas;
  drop trigger if exists citas_eventos on citas;
  drop trigger if exists doctores_nueva_oferta on doctores;
  drop trigger if exists citas_seguimiento on citas;
  drop trigger if exists doctores_borrador on doctores;
  drop trigger if exists cobros_saldo_reconocido on cobros_medicos;
  drop trigger if exists ocupados_liberado on ocupados;
  ```
- **App:** volver a publicar `main` bf1d6fa. La app anterior ignora las columnas y tablas nuevas.
- Las tablas nuevas se pueden borrar sin afectar las anteriores. Las columnas añadidas a `citas`, `doctores` y `cobros_medicos` son opcionales.

## 8. Limitaciones verificables
- **La migración no se aplicó en ninguna base.** Se probó completa en Postgres local (PGlite) con las extensiones y roles de Supabase simulados. El comportamiento de pg_cron, pg_net y Vault reales no está probado.
- **La función Deno no se compiló aquí** (no hay Deno en este entorno). Su lógica pura (`_comun/avisos.ts`) sí está probada en Node.
- **No se envió ningún correo.** La entrega real depende de Resend, de un dominio verificado y del webhook.
- **La interfaz se probó con un Supabase falso** (`tests/mock5.js`) que imita las funciones nuevas. Las reglas de negocio están probadas contra el SQL real.
- **El comprobante de transferencia** tiene la columna, pero no hay pantalla para subirlo.
- **Las métricas** existen como función; falta su tablero visual.
