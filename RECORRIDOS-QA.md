# Correcciones de recorridos (auditoría del 17 dic 2026) · entrega para activación controlada

Rama `recorridos-qa` (incluye la rama `fiabilidad`, actualización 28). Base de la auditoría: `191200a`.
**Producción no se tocó**: ni Supabase de producción ni la app pública. `main` no cambió.

## 0. Estado real por capa (hoy)

| Capa | Estado |
|---|---|
| Código de la app (`app/fuente.html` → `index.html`, `pruebas/index.html`) | Corregido en la rama. **No publicado**: GitHub Pages publica `main` y ese despliegue actualiza a la vez la app pública y la de pruebas (no hay workflow propio; ver §6). |
| Supabase de pruebas `vysqslajstqbqivlenni` | **Actualizaciones 8 a 28 aplicadas de verdad** (antes estaba en la 7). **29 pendiente**: la computadora se desconectó antes de aplicarla. |
| Pruebas con sesiones reales de paciente y médico | **No realizadas.** Requieren la computadora encendida e iniciar sesión con las cuentas ficticias de QA (ver §5). |
| Pruebas de servidor sobre Postgres local (PGlite, **simulado**) | t27 101/101, t28 todo bien, **t29 39/39**, ensayo de `validar-29-qa.sql` 8/8. |
| Pruebas de interfaz con Supabase **simulado** (`tests/mock5.js`) | t19–t42 todo bien (t42 es nueva y cubre los fallos corregidos con clics reales). |
| Proveedor de correo, pagos y webhooks | Sin probar; siguen apagados en QA. |

## 1. Línea base y preparación de QA (hecho en el Supabase real)

**Identidad comprobada**: panel de Supabase → proyecto `health-digital-pruebas`, ref `vysqslajstqbqivlenni`, organización healthdigitalmktOrg, estado Healthy, Nano, sin respaldos (plan gratuito), sin ramas.

**Inventario antes (consulta de solo lectura, `validacion/inventario-qa.sql`)**
- 12 tablas públicas: perfiles, doctores, medicos, citas, ocupados, resenas, config_plataforma, stripe_eventos, cobros_medicos, movimientos_medico, revisiones_asistencia, senales. Todas con RLS.
- Correspondía a `supabase.sql` + actualizaciones 2–7 (había `validar_agenda`, `doctor_reservable`, exclusión `ocupados_sin_encimar`; faltaban `esp_verificada` de la 8 y `origen` de la 9).
- 1 bucket: `fotos-medicos` (público, 2 MB). Extensiones: btree_gist, pgcrypto y uuid-ossp en `extensions`; `http`, `pg_net` y `pg_cron` disponibles sin instalar.
- Configuración: solo `cobertura_membresia=false`, `venta_membresias=false`.
- Datos: 4 usuarios de Auth (2 médicos y 2 pacientes ficticios), 2 perfiles médicos ficticios (`prueba-uno-wguo` verificado y con tarjeta simulada; `qa-saly-prueba-36wx` sin verificar), 4 citas (1 confirmada del 12 nov, 3 canceladas), 1 ocupación, 0 cobros, 0 movimientos.
- **Respaldo**: el volcado JSON de todas las tablas públicas y de los identificadores de Auth (sin correos) quedó en el registro de la sesión; no se copió a Git. Las migraciones son aditivas: no borran tablas, columnas ni filas.

**Guardas QA (en el Supabase de pruebas)**
- `config_plataforma`: `entorno = "pruebas"` y `proyecto_ref = "vysqslajstqbqivlenni"`.
- Esquema privado `qa` (sin acceso para anon/authenticated) con `qa.migraciones` (nombre, sha256, URL, fecha, duración) y `qa.aplicar(nombre, url)`: **se niega a correr si el proyecto no tiene ambas marcas** y solo acepta archivos de este repositorio fijados a un commit. Usa la extensión `http` (instalada para esto; retirarla al terminar: `drop extension http;`).

**Migraciones aplicadas en QA** (en una sola transacción cada grupo; todas correctas):

| Grupo | Archivos (commit `cba529f`) | Resultado |
|---|---|---|
| 1 | 8 a 26 | correctas, 140–250 ms cada una |
| 2 | 27 y 28, y después **se borró la clave `propuestas_cambio`** | correctas; ver nota de banderas |

Configuración resultante: todo lo nuevo **apagado** (`anticipo_activo`, `lealtad_activa`, `ebooks_venta_activa`, `notificaciones_envio`, `notificaciones_prueba`, `lista_espera_citas` en false; `tarjeta_requerida` false, que ahora iguala la regla del servidor y la interfaz). La app publicada en `main` encendía el recorrido por la **existencia** de `propuestas_cambio`; por eso se retiró la clave en QA hasta que la app lea banderas por valor (actualización 29 + esta rama).

## 2. Actualización 29 (`actualizacion-29-recorridos.sql`)

Requiere 1–28. Repetible. No borra datos ni columnas.

| Parte | Qué hace |
|---|---|
| Banderas | `esquema_version = 29` y `recorrido_activo = false`. La app enciende el recorrido solo si `recorrido_activo` vale `true` **y** el esquema es ≥ 29; un error de lectura lo apaga. No crea `propuestas_cambio`. |
| F02/F03 | Disparador `validar_servicios`: id `s…` único, nombre 3–120, **precio número entero 100–50,000** (900.5 o "900" se rechazan con `precio_invalido`), duración del catálogo. Registra los servicios retirados en `servicios_retirados` y **no permite reutilizar su id**. Nadie edita ese registro a mano. |
| F35 | `bloque_cubre` + `validar_agenda`: el servicio completo debe caber en un bloque continuo de horarios del consultorio de ese día (descansos y fin de jornada). Error `no_cabe_en_bloque`. La exclusión de solapamientos por profesional (actualización 7) sigue igual: cubre sedes y modalidades. |
| F40 | `citas.doctor_nombre` y `citas.doctor_especialidad`, llenados al reservar. Backfill: citas anteriores toman el nombre y la especialidad **vigentes al migrar** (si el profesional los cambió antes, se verá el dato actual; no hay historial anterior del que recuperarlo). |
| F09 | `centro_cita` se conserva como `centro_cita_completo`; la nueva entrega indicaciones de la cita y el detalle del seguimiento **solo al paciente y al profesional titular**. Recepción y administración ven `restringido`. |
| F41 | Zona y dirección dejan de ser obligatorias solo si el perfil no atiende en consultorio. |

Pruebas: `tests/sql/t29.mjs` (39/39, Postgres local) y `validacion/validar-29-qa.sql` (contrato en el Postgres real de QA con identidades **simuladas**, se revierte entero; ensayo local 8/8).

**Para aplicarla en QA** (pendiente, en el editor SQL del proyecto de pruebas):
```sql
select qa.aplicar('actualizacion-29-recorridos', 'https://raw.githubusercontent.com/georgegm556-dev/Saly/<commit de la rama>/actualizacion-29-recorridos.sql');
```
Después: correr `validacion/validar-29-qa.sql` (debe terminar con «RESULTADO 8 / 8 correctas») y el inventario.

## 3. Matriz F01–F41

Leyenda: **R** = reproducido en código o prueba · **Riesgo** = encontrado en código, sin explotación demostrada · **Prop.** = propuesta de producto, no implementada. «Simulado» = Supabase simulado o Postgres local; ninguna fila está validada aún con sesiones reales.

| # | Evidencia inicial | Cambio | Migración | Prueba | Resultado | Pendiente |
|---|---|---|---|---|---|---|
| F01 | R: al guardar, `horasDesde(ini,fin,dur)` regeneraba la lista (09:00,10:00,11:00,16:00,17:00 → bloque continuo) | Casillas con los horarios exactos; cambiar Desde/Hasta avisa qué cambia; las sedes conservan sus horas si no se tocan | — | t42 (editar presentación no cambia 09:00,09:30,11:00,11:30); t29 | Simulado ✓ | QA real |
| F02 | R: `servDel` buscaba `data-i` (duplicado tras agregar) y los ids nuevos reutilizaban `s1` | Quita la fila del botón; ids únicos; servidor registra retirados y bloquea reutilizar | 29 | t42 (A,B,C→A,C); t29 | Simulado ✓ | QA real |
| F03 | R: `replace(/\D/g,'')` convertía 900.5 en 9005 | Pesos enteros: 900 y 1,500 sí; 900.5, 900.50, 1.500, vacío y negativos se rechazan junto al campo; validación en servidor | 29 | t42, t29 | Simulado ✓ | QA real |
| F04 | R: el borrador no guardaba consultorios adicionales ni horarios exactos; si fallaba la foto se perdía | Borrador con sedes, horarios y servicios con id; la foto queda elegida si falla; los términos nunca se restauran; borrador y foto se limpian al salir o cambiar de cuenta | — | Revisión de código | Parcial | Probar recarga y otro dispositivo en QA |
| F05 | R: las especialidades alternativas contaban sin los filtros y conservaban el texto buscado | El conteo usa la misma consulta; al elegir se dice qué se quitó; se aclara que no es recomendación médica | — | t35 (conteo = resultados) | Simulado ✓ | — |
| F06 | R: «Ver profesionales reales» solo cerraba el perfil | Abre el directorio con reales de esa especialidad, o todos con explicación si no hay | — | Sin prueba automatizada | Código | Probar en QA |
| F07 | R: escribía en `#results` desde Mis citas | Cierra el centro de cita, abre el directorio con la especialidad y enfoca los resultados | — | t42 | Simulado ✓ | — |
| F08 | R: paciente y motivo editables al reprogramar, pero el contrato no los guarda | Solo lectura con explicación; la confirmación usa la respuesta del servidor (folio, precio) | — | t42; t29 (folio y precio iguales) | Simulado ✓ | Variante familiar en QA |
| F09 | Riesgo: `rol_en_cita` = «equipo» para cualquier asistente; `centro_cita` le entregaba indicaciones y seguimiento | Lo clínico solo para paciente y profesional titular. `agenda_citas` ya ocultaba el motivo | 29 | t29 (paciente, médico, recepción, admin, ajeno) | Simulado ✓ | Pruebas negativas con cuenta real de recepción (no existe en QA) |
| F10 / F27 / F29 | R: un error de lectura se convertía en lista vacía («no hay médicos») o dejaba el arranque esperando | Errores por sección: «No pudimos cargar…» con Reintentar; la cuenta no se confunde con «sin perfil»; el arranque termina | — | Sin prueba automatizada | Código | Simular red caída en QA |
| F11 / F25 | — | No modificado | — | — | Pendiente | Unificar textos de comisión/IVA y autoría (Prop.) |
| F12 | R: kilómetros y «cerca de ti» ficticios; un hospital real con precios inventados | Directorio de ejemplo identificado, sin distancias, orden alfabético, sin marcas reales ni enlaces de mapa | — | Revisión visual | Código | Fuente y vigencia antes de presentarlo como real |
| F13 | R: la búsqueda exigía acentos | Normaliza acentos, mayúsculas y espacios en directorio, laboratorios y Bienestar | — | t42 (sueno, lopez ruiz) | Simulado ✓ | — |
| F14 / F16 | R: el error se mostraba al final y la etapa se adivinaba por el texto | Error junto al campo, `aria-invalid`, etapa tomada del DOM y foco; teléfono en etapa 1, web y redes en 2 | — | t42 (teléfono → etapa 1), t38 | Simulado ✓ | — |
| F15 | — | No modificado | — | — | Pendiente | Explicar recepción de pacientes y pasos para publicar en el alta |
| F17 | R: «Correo electrónico» parecía el correo de acceso | «Correo de contacto»; se aclara que no cambia el de acceso | — | Revisión | Código | Cambio del correo de acceso con flujo oficial (Prop.) |
| F18 | — | Foco en errores, en el directorio al volver y en las estrellas | — | Parcial | Parcial | Revisión completa de diálogos |
| F19 | R: estrellas sin semántica de selección | `radiogroup`/`radio` con valor accesible y foco de vuelta | — | Revisión | Código | Elegibilidad y duplicados ya los cubre RLS de reseñas; probar en QA |
| F20 | — | No modificado | — | — | Pendiente | — |
| F21 / F22 | R: el acceso no mostraba la selección; la intención solo vivía en la pestaña | Resumen de la selección («todavía no está apartado»); intención sin motivo ni paciente en sessionStorage y localStorage, 30 min; al volver se revalida y, si se ocupó, se ofrece la agenda | — | Revisión | Código | Otro dispositivo no es posible sin guardar la intención en el servidor (Prop.) |
| F23 / F26 | Conteos ya separaban ejemplos | Conteo de alternativas coherente (F05) | — | t35 | Simulado ✓ | Artículo que lleva a una especialidad sin oferta |
| F24 | R: «1 años», «1 artículos» | Singular/plural en toda la app | — | t42 («1 año de experiencia») | Simulado ✓ | — |
| F28 | — | En el editor de horarios, las horas nocturnas llevan «(noche)»; no se corrige nada | — | — | Parcial | — |
| F30 | R: salir de Mi perfil descartaba cambios sin aviso | Guardar · Descartar · Seguir editando al cambiar de sección; aviso del navegador al recargar o salir | — | t42 | Simulado ✓ | — |
| F31 | R: «Nadie más puede ver tus citas» y «solo con tu médico» eran falsos con recepción | Textos exactos: profesional y su equipo de agenda ven nombre y horario; el motivo solo el profesional | — | Revisión | Código | — |
| F32 | La 28 ya condiciona los textos al envío real | Sin cambios nuevos | — | t41 | Simulado ✓ | Entrega real con proveedor |
| F33 | R: con sesión y sin perfil se invitaba a «Entrar» | «Completa tu perfil» | — | Revisión | Código | — |
| F34 | — | No modificado | — | — | Pendiente (Prop.) | — |
| F35 | R: la interfaz solo miraba el inicio; el servidor no revisaba el fin de jornada | Intervalo completo en interfaz y servidor; se recalcula al cambiar servicio, sede o modalidad | 29 | t42 (60 min: 09:00 no, 11:00 sí, 11:30 no); t29 | Simulado ✓ | Concurrencia con dos sesiones reales |
| F36 | R: tras un rechazo se marcaba el inicio como ocupado | Se pide la disponibilidad real; 09:30–10:00 vuelve a estar libre para 30 min | — | t42; t29 | Simulado ✓ | QA real |
| F37 | R: la hora actual aparecía deshabilitada | Al cambiar la modalidad se conserva la hora y se puede confirmar | — | t42; t29 | Simulado ✓ | QA real |
| F38 | R: «Pagar en consultorio» en videoconsulta | «Pagar directamente al profesional», con cómo llega el enlace | — | Revisión | Código | — |
| F39 | — | No modificado | — | — | Pendiente | ICS tras reprogramar o cancelar |
| F40 | R: sin perfil en el directorio, la cita decía «Profesional» | Nombre y especialidad guardados en la cita | 29 | t29 | Simulado ✓ | QA real |
| F41 | R: se exigía consultorio a perfiles solo en línea | Interfaz y servidor aceptan perfiles solo en línea sin consultorio | 29 | t29 | Simulado ✓ | QA real |
| Línea base | R: el adaptador reintentaba sin columnas desconocidas y anunciaba «guardado»; perdía `p_origen`; la capacidad se encendía por existencia de una clave | Ya no se descartan campos (error explícito), no se reintenta sin `p_origen`, capacidad por valor y versión | 29 | t36 | Simulado ✓ | — |

## 4. Pruebas realizadas

| Tipo | Dónde | Resultado |
|---|---|---|
| Migraciones 8–28 | **Supabase de pruebas real** | Aplicadas sin error, registradas en `qa.migraciones` |
| Servidor 27 / 28 / 29 | Postgres local (simulado) | 101/101 · todo bien · 39/39 |
| Contrato 29 para QA | Ensayo local de `validar-29-qa.sql` | 8/8 |
| Interfaz t19–t42 | Supabase simulado | Todas bien. Se ajustaron t31, t35, t36 y t38 a los contratos nuevos (sin borrar comprobaciones) |
| Sesiones reales, concurrencia, Auth, correo, pagos | — | **No realizadas** |

Capturas (simulador): `capturas/recorridos-qa/` (390 px claro y 1280 px oscuro).

## 5. Lo que falta, en orden (necesita la computadora encendida y la app de Claude abierta)

1. Aplicar la 29 en QA (§2) y correr `validacion/validar-29-qa.sql` e `inventario-qa.sql`.
2. **Vista previa de esta rama contra QA sin publicar**: en la app de pruebas (`/Saly/pruebas/`) se carga el `pruebas/index.html` de la rama desde GitHub con `document.write`; usa el mismo Supabase de pruebas y no toca producción.
3. **Sesiones reales**: iniciar sesión (lo hace la persona, con la tarjeta segura) con el paciente ficticio `aad6e026…` y, por separado, con el médico ficticio `f1302b5d…`. Encender temporalmente `verificado` y `tarjeta_ok` solo en `qa-saly-prueba-36wx` (valores previos: false/false; sin Stripe) y revertir al final.
4. Matriz A–O con ambas sesiones: reserva y lectura en el otro panel, concurrencia con dos pacientes (hace falta una segunda cuenta de paciente ficticia), reprogramación válida e inválida, cancelación desde cada rol, retiro del directorio (F40), recepción (hace falta crear una cuenta de recepción ficticia), preferencias, salida y cambio de cuenta.
5. Limpieza: cancelar solo las citas creadas en esa ejecución, revertir marcas, `drop extension http`, cerrar sesiones; confirmar 0 cobros.

## 6. Activación y reversión

**Despliegue**: GitHub Pages publica la rama `main` y en ese mismo despliegue salen `index.html` (producción) y `pruebas/index.html`. Por eso **no** se fusionó nada: fusionar el PR actualiza las dos apps a la vez y **requiere autorización**. La app nueva funciona con un backend en 27, 28 o 29, pero **el recorrido (centro de cita, propuestas, seguimientos) solo se muestra con la 29 y `recorrido_activo = true`**. Si se publica la app antes de aplicar la 29 en producción, esas funciones dejarán de verse en la app pública hasta activarlas: aplicar primero la 28 y la 29 en producción (con autorización) y después publicar.

**Activación gradual (QA primero; producción solo con autorización)**

| Paso | Acción | Comprobar |
|---|---|---|
| 1 | Aplicar 29 (todo sigue apagado) | `validar-29-qa.sql`; la app no muestra recorrido |
| 2 | Publicar la app (fusionar el PR) | Búsqueda, reserva, cancelación y Mi perfil sin errores |
| 3 | `recorrido_activo = true` y `propuestas_cambio = true` | Centro de cita y propuestas con ambas sesiones |
| 4 | `lista_espera_citas` | Ofertas sin apartado |
| 5 | Correo (`notificaciones_envio`) | Solo con proveedor configurado y destinatarios QA |

**Reversión sin borrar datos**
- Interfaz: `recorrido_activo = false` apaga el recorrido; volver a publicar el commit anterior de `main` revierte la app.
- 29: los datos nuevos (servicios retirados, nombre en la cita) se conservan. Para quitar la validación: `drop trigger doctores_servicios on doctores;`. Para volver a `validar_agenda` sin el bloque, recrear la versión de la 24. Para `centro_cita`: `drop function centro_cita(uuid); alter function centro_cita_completo(uuid) rename to centro_cita;` (y volver a dar `execute` a authenticated). Las restricciones de zona y dirección se pueden volver a la forma anterior si ningún perfil solo en línea las dejó vacías.
- QA: `drop extension http;` y `drop schema qa cascade;` quitan el cargador (no afecta los datos de la app).

## 7. Reglas comerciales

Sin cambios: 10% + IVA por consulta atendida que llega por Saly; 0% con enlace o QR propio (`p_origen` ya no se pierde); ventana de 72 h; anticipo, membresía y ventas apagados; `tarjeta_requerida` configurable (false en QA).
