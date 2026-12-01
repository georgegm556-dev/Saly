# Rediseño · Fase 1: coherencia de precio, demo, cancelación, estados, video y anticipo

Rama: `rediseno-fase-1` · Fuente editable: `app/fuente.html` · **No publicado** (producción sigue en `main`).

## Hallazgos comprobados en el HEAD `edde973`

| # | Hallazgo | Estado |
|---|---|---|
| A | La tarjeta mostraba el precio más bajo de todos los servicios ("desde $350", un certificado) y la ficha preseleccionaba otro servicio. | Corregido |
| B | Los perfiles de demostración dejaban elegir horario y solo bloqueaban al dar "Continuar". | Corregido |
| C | Tres mensajes distintos de cancelación: "sin costo hasta la hora", "anticipo no se devuelve a menos de 24 h" y "de 5 a 10 días hábiles" (plazo sin respaldo). | Corregido |
| D | `estadoDe()` marcaba "Completada" solo porque ya pasó la hora, y el botón de opinar seguía al reloj (el servidor lo habría rechazado). | Corregido |
| E | Video: "el consultorio te compartirá el enlace" contra "el enlace se activa 15 min antes". La app no crea salas. | Corregido |
| F | Al volver de Stripe se mostraba "¡Anticipo pagado!" sin esperar al servidor; la pantalla de anticipo decía "Listo" en el indicador de pasos. | Corregido |

## Cambios

**A · Mismo servicio y precio.**
- `servPrincipal(d)` elige la consulta y descarta certificados, constancias y recetas.
- Ese servicio se usa en la tarjeta ("Consulta general · $650"), en la ficha, en los horarios rápidos, en el enlace propio y en la vista previa del médico.
- Si el paciente cambia de servicio en la ficha, el precio y la duración se actualizan como antes.
- No se tocan el catálogo ni el precio guardado de citas ya hechas.

**B · Demo reconocible.**
- Con base de datos real, los perfiles sin cuenta muestran "Perfil de demostración", sin horarios rápidos ni la etiqueta "Disponible hoy".
- Llevan un botón "Explorar ejemplo".
- En la ficha, la agenda se sustituye por una explicación y el pie dice "no se puede reservar".
- Se conserva el bloqueo del servidor.
- En el modo local sin base de datos (demo completa) se puede seguir reservando.

**C · Una sola política, igual que el servidor.**
- `politicaTxt()` sigue la regla de `cancelar_cita`:
  - sin anticipo, se cancela sin costo hasta la hora de inicio;
  - con anticipo, se devuelve solo si se cancela con 24 h o más;
  - si cancela el profesional, el anticipo se devuelve siempre.
- Muestra la fecha límite exacta, el importe devuelto y el saldo.
- Si la cita es en menos de 24 h, lo dice antes de pagar: el anticipo no se devolvería.
- Se quitó "5 a 10 días hábiles"; ahora dice "Devolución en proceso a la tarjeta con la que pagaste".

**D · Estados separados.**
- Estados de la cita:
  - Confirmada;
  - Apartada · falta anticipo;
  - Pago en proceso;
  - Por confirmar asistencia;
  - Atendida;
  - No realizada;
  - En revisión (cuando paciente y médico no coinciden);
  - Cancelada / Cancelada por el profesional / Liberada.
- "Atendida" solo con evidencia del servidor: `completada`, o asistencia marcada por paciente o médico.
- Opinar sigue exactamente la política `resenas: solo con cita atendida`.
- El estado del pago se muestra aparte, en la fila "Pago".

**E · Video.**
- Texto único: "El profesional te enviará el enlace de la videollamada antes de la cita. La app todavía no crea la sala de video."
- No hay botón de sala simulado.

**F · Anticipo.**
- Tras reservar con anticipo pendiente, el título es "Tu cita aún no está confirmada" y el indicador queda en el paso 2.
- La hora límite se calcula con `creado` del servidor + 20 min.
- La pantalla muestra total, anticipo hoy y saldo, y la suma cuadra.
- Al volver de Stripe la cita queda en "Pago en proceso" y la app vuelve a consultar al servidor.
- Solo cuando el webhook marca `pagado` aparece "Pago confirmado".
- El mensaje de "Pago en proceso" queda fijo en la tarjeta de la cita, no en un aviso que desaparece.

**Movimiento.**
- La rotación del título se pausa mientras escribes, con un panel abierto, durante 8 s tras cualquier interacción y con movimiento reducido.
- El punto de "Disponible hoy" late 3 veces y se detiene.
- Las tarjetas que están fuera de la pantalla ya no se ocultan con opacidad 0. Solo lo visible al entrar aparece, en 240 ms.

## Pruebas

| Prueba | Qué cubre | Resultado |
|---|---|---|
| `tests/t19.mjs` (nueva) | Precio de tarjeta → ficha → resumen; demo sin horarios; política con fecha; estados; video; anticipo + saldo = total; Stripe → "Pago en proceso" → webhook → "Pago confirmado" | Pasa en 360, 390, 768 y 1440 px, claro y oscuro |
| `tests/t16.mjs` (actualizada) | Accesibilidad de diálogos, reserva, cancelación, demo (ahora comprueba que no hay horarios) | Pasa |
| `tests/t17.mjs`, `tests/t18.mjs` | Verificación, enlace propio, anticipo, lista de espera | Pasan |
| SQL (`correr-pruebas*.sh`) | Sin cambios de base de datos en esta fase | No aplica |

Uso: `node tests/t19.mjs app/fuente.html`. Con `CAPTURAS=<carpeta> ANCHO=390 TEMA=dark` guarda capturas reales.

**Pendientes de prueba:** lector de pantalla, zoom 200 %, y una sesión real en un entorno autorizado (Stripe en modo prueba + webhook). Las pruebas usan un Supabase simulado.

## Dependencias de backend u operación (no resueltas con diseño)

1. **Sala de video:** no existe. Hace falta decidir el proveedor o que el profesional registre su enlace, con un campo `enlace_video` y permisos para que solo lo vea el paciente de esa cita.
2. **Reembolsos de anticipo:** hoy son manuales (ver `PAGOS.md`). No se promete un plazo.
3. **Reprogramar una cita con anticipo pagado:** `reprogramar_cita` no trata el anticipo. Hay que definir la regla antes de activar `anticipo_activo`.
4. **Zona horaria:** las fechas límite se muestran en la hora del dispositivo. Correcto para el piloto en CDMX; con sedes en otras zonas habría que guardar la zona por sede.
5. **Política versionada por reserva:** hoy la regla vive en `cancelar_cita` y es igual para todas. Si cambia, conviene guardar la versión en cada cita.

## Siguiente fase (no incluida)

Búsqueda con ubicación explícita y filtros, ficha reordenada, registro médico por etapas guardables, tarjeta única de cita (llegada y preparación), agenda del profesional y estado de cuenta por consulta.

## Despliegue y reversión (cuando se apruebe)

1. Revisar en la copia de pruebas: `python3 herramientas/publicar.py build app/fuente.html pruebas/index.html <url-pruebas> <llave-pruebas> pruebas`.
2. Aprobar → unir `rediseno-fase-1` en `main` y construir `index.html` con la URL y la llave reales.
3. Reversión: `git revert` del merge; `index.html` vuelve a la versión anterior en 1–2 minutos (GitHub Pages). No hay cambios de base de datos que revertir.

## Prueba con usuarios (propuesta)

| Tarea | Éxito |
|---|---|
| "Encuentra una consulta general y dime cuánto pagarás." | Dice el mismo precio que el resumen. |
| "¿Puedes reservar con este perfil?" (demo) | Responde que no antes de elegir horario. |
| "Reservaste con anticipo; ¿hasta cuándo puedes cancelar sin perderlo?" | Da la fecha y la hora exactas. |
| "Volviste del pago: ¿ya está confirmada tu cita?" | Distingue "Pago en proceso" de "Confirmada". |

Medir: éxito, tiempo, errores y aclaraciones pedidas.
