# Saly · Sistema visual integral (dic 2026)

**Rama:** `rediseno-integral`. Parte de `main` en el commit `7cedba3`.

**Comparación antes y después:** artefacto «Saly · sistema integral, antes y después» en claude.ai; las capturas completas están en `capturas/integral/antes` y `capturas/integral/despues`.

**Estado:** publicado el 25 dic 2026 por autorización de la responsable: la rama se fusionó en `main` (commit `5e346ec`) y GitHub Pages actualizó a la vez la app pública y la de pruebas. Se comprobó en producción, como visitante, que cargan los 5 profesionales reales, su perfil y sus horarios, sin errores. Las pruebas con sesiones reales siguen pendientes (§10).

**Fuente única:** `app/fuente.html`. De ahí salen `index.html` y `pruebas/index.html` con `herramientas/publicar.py build`.

**Qué no cambia:**
- Supabase: no se aplicó ninguna migración y no se tocó RLS.
- Reglas de negocio: precios, comisión (10 % + IVA), procedencia de citas, verificación, asistencia, liquidación, disponibilidad, consentimiento y permisos.
- Contratos: RPC, IDs, rutas y enlaces profundos.

## 1. Herramientas y recursos

- **Penpot y Figma: no se usaron.** Desde este entorno no hay acceso a esos servicios ni una cuenta. No se inventó ningún enlace.
  - En su lugar hay un catálogo navegable, `diseno/catalogo.html`, que genera `herramientas/catalogo.py` con el mismo CSS de la app.
  - Tiene tokens claro y oscuro y componentes con sus estados. Se vuelve a generar después de cada cambio.
- **Sin dependencias ni recursos nuevos.** Siguen las fuentes locales Bricolage Grotesque y Source Sans 3 (SIL OFL 1.1, `fuentes/`), Health Icons (CC0) para especialidades, Phosphor (MIT) para navegación y acciones, y las ilustraciones de DrawKit ya registradas en `ilustraciones/CREDITOS.md`. No se añadió ninguna tercera biblioteca de iconos, emojis, fotos de banco ni imágenes generadas.
- **Movimiento:** solo CSS y API nativas, sin la biblioteca Motion.
- **Pruebas y capturas:** Playwright + Chromium y Pillow, ya presentes en el entorno.

## 2. Tokens (una sola fuente en `:root`, con su equivalente en oscuro)

| Familia | Tokens | Regla |
|---|---|---|
| Color | `--brand` (azul `#314C9C`), `--brand-soft`, `--bg` papel, `--card`, `--raised`, `--surface-2`, `--ok`, `--warn`, `--danger`, `--oat` | El azul es solo para acción principal y selección. Los colores de estado se usan solo para su significado, y siempre con texto o forma además del color. Ninguna especialidad ni panel tiene color propio. |
| Superficies | página `--bg` · contenido `--card` y `--e-1` · selección `--brand-soft` · formulario `--ctl` · flotante `--e-3` | La sombra indica prioridad: `--e-2` va en el buscador y en el detalle de la agenda. Además de las tarjetas se usan listas, divisores (`--hair`) y espacio. |
| Espacio | `--s-1`…`--s-12` (4, 8, 12, 16, 20, 24, 32, 40, 48 px), `--pad-m` 16, `--pad-d` 28 | Padding de 16–20 px en el celular y de 24–32 px en la computadora. |
| Tipografía | `--fs-display` 32→44 px, `--fs-h1` 28→40, `--fs-h2` 22→28, `--fs-body` 16, `--fs-meta` 14, `--fs-xs` 13 (solo auxiliar) | Bricolage solo en títulos, horas y cifras protagonistas; Source Sans en todo lo demás. Cifras tabulares en horas y dinero (`.num`, `.hora`, `.fx-hora`). |
| Radios | `--r-tag` 6, `--r-ctl` 10, `--r-surf` 16 (`--r-pill` solo en el botón Entrar y en los avatares redondos) | Etiquetas, controles y superficies. Los filtros dejan de ser cápsulas. |
| Anchos | `--content-max` 1160, `--read-max` 68ch, `--form-max` 720 | En la computadora no se estiran ni formularios ni párrafos. |
| Iconos | `--ic-esp` 30 px, `--ic-act` 22, `--ic-nav` 22, `--hit` 44 | El área táctil es de 44 px o más, aunque el dibujo sea menor. |
| Movimiento | `--ease` cubic-bezier(.2,.8,.2,1) · `--m-tap` 120 ms · `--m-state` 190 ms · `--m-sheet` 250 ms · `--m-ok` 260 ms | Nada importante espera a la animación. Con `prefers-reduced-motion` no hay transiciones. |

## 3. Componentes y estados

El catálogo (`diseno/catalogo.html`) los muestra en claro y oscuro con sus estados:
- **Botones:** normal, foco, deshabilitado, cargando y enlace.
- **Campos:** normal, error asociado con `aria-describedby`, deshabilitado y selector.
- **Selección:** segmentado, filtros, especialidad normal y seleccionada, y horarios (próxima opción, normal y no disponible).
- **Estados y avisos:** etiquetas de estado, nota, error recuperable, vacío y éxito guardado.
- **Ficha de cita:** completa, lista, cancelada y compacta.
- **Agenda y perfil:** días de la agenda y secciones de Mi perfil.
- **Retrato:** respaldo sin foto.

**Ficha de cita: la pieza propia de Saly.** La genera `fichaHTML()` siempre en el mismo orden:
- Fecha (día, número y mes) y hora protagonistas, con la duración.
- Estado real.
- Quién atiende (o, en la agenda, a quién se atiende).
- Servicio, lugar o acceso, importe y pago, paciente y folio.

Tiene tres densidades:
- **«completa»:** en la confirmación y el centro de cita.
- **«lista»:** en Mis citas.
- **«compacta»:** en el panel de la agenda médica.

El borde izquierdo es azul en una cita vigente, ámbar si requiere acción y gris si está cancelada; el estado siempre va además como texto.

## 4. Pantallas piloto

### 4.1 Inicio del paciente
- Se conservan la búsqueda como tarea principal, las especialidades, los filtros y el orden.
- En el celular, la línea de confianza se reduce a cobertura y verificación («Cédulas revisadas en la SEP», «CDMX y en línea»). «Horarios reales de cada consultorio» solo aparece desde tableta, porque las tarjetas ya lo muestran.
- La especialidad seleccionada lleva fondo azul y una marca de verificación, sin sombra, subrayado ni rebote.
- Los perfiles de ejemplo siguen aparte de los reales y los conteos solo cuentan reales; en QA real se ve «1 disponible» y 8 ejemplos separados.
- **Medición a 390 × 844 px:** la próxima opción del primer profesional termina en 755 px y la barra inferior empieza en 775 px, así que el primer horario real y su acción se ven sin desplazarse (antes, 763 px).
- Se quitó la espera mínima de 950 ms del logotipo al abrir.

### 4.2 Tarjeta y perfil (reserva móvil)
- **Tarjeta:** retrato 4:5 (`object-fit:cover`, encuadre al 30 % superior, sin deformar) o iniciales sobrias si no hay foto.
  - En lugar de una cuadrícula de 4 a 6 horarios iguales, hay **una próxima opción destacada** (azul) y dos más, con «Todos los horarios».
- **Perfil:** secciones Consulta, Horarios, Sobre, Consultorio y Opiniones.
  - El resumen repetido de servicio y precio encima del calendario se quitó: solo aparece «Para: servicio · duración» cuando hay más de un servicio.
  - El pie fijo mantiene la selección visible.
  - Se conservan la disponibilidad por intervalo completo y la respuesta ante un conflicto.

### 4.3 Ficha de cita
- **Confirmación:** «Tu cita quedó confirmada» (antes «¡Listo, tu cita está confirmada!»), con `role=status`.
  - Debajo van la ficha completa y **«Qué sigue»**: cómo llegar o el enlace de video, las indicaciones del profesional en Mis citas, cambiar o cancelar, y la política real de cancelación.
  - Solo aparece tras la respuesta del servidor; t43 lo comprueba con un error de red.
- **Mis citas y centro de cita:** usan la misma ficha. El centro conserva propuesta, pago, preparación (solo la que escribe el profesional; no se inventan indicaciones), seguimiento, ayuda e historial.
- **Sonido:** queda **apagado hasta que la persona lo active**; nunca es obligatorio.

### 4.4 Agenda médica
- **Arriba:** saludo, «Agenda», fecha de hoy, «Bloquear horarios» y «Recepción».
- **Días:** una fila de **7 días** con el número de citas de cada uno, filtrada en el cliente sobre los datos que ya llegan; no hay backend nuevo.
- **Principal:** primero lo Pendiente (asistencias por marcar y opiniones), luego la **jornada del día elegido** y después las próximas citas y el historial.
- **Computadora:** lista compacta y **panel de detalle** con la cita elegida en ficha compacta y sus acciones reales (asistencia, cancelar, proponer, indicaciones, recepción).
  - El foco pasa al panel. «Siguiente cita» vive en el panel, así que no se repite.
- **Celular:** el detalle sigue dentro de la fila y el foco vuelve a la fila elegida.
- **«Tu consultorio»:** enlace, cobro, resumen y foto pasan a un bloque plegable, abierto en la computadora y cerrado en el celular.
  - La bienvenida descartable se muestra una vez, como antes.
- **Estados separados:** seleccionar una cita no es registrar llegada ni asistencia.

### 4.5 Mi perfil del médico (secciones reales)
- **Secciones:** Perfil público · Servicios · Disponibilidad y sedes · Equipo · Captación · Cuenta y contenido.
- **Horarios y consultorios:** ahora están en «Disponibilidad y sedes». Antes, una ancla remitía al formulario de Perfil público.
- **Cambios pendientes:** hay un solo formulario y cambiar de sección no lo vuelve a pintar, así que los cambios pendientes se conservan. No hay IDs duplicados (t43).
- **Errores:** un error en otra sección la abre y enfoca el campo; por ejemplo, un precio de 900.5 en Servicios.
- **Cerrar sesión:** siempre está visible al final.
- **Foto:** la ayuda ahora dice «se muestra en vertical (4:5) y se recorta sin deformarse». Antes decía «en círculo».

## 5. Fotografía e iconos

- **Retratos:** solo reales y autorizados, de encuadre vertical 4:5 con luz natural; el logo de la clínica queda en segundo plano. Si no hay foto, se usan iniciales (nunca una silueta ni una persona generada).
- **Fotos faltantes:** la lista se obtiene con una consulta de solo lectura en producción, `select id, nombre from doctores where foto_url is null`. Esa ejecución queda por autorizar; no se publicaron perfiles ficticios.
- **Iconos:** especialidades de 30 px dentro de una tesela táctil de 52–56 px y acciones de 20–22 px. No hay emojis en funciones.

## 6. Voz y textos

- **Confirmaciones sin «¡Listo!» ni exclamaciones genéricas** (23 textos), por ejemplo:
  - «Tu horario quedó actualizado».
  - «Creamos tu perfil. El siguiente paso es registrar tu tarjeta».
  - «Recibimos tu pago. Estamos activando tu membresía…».
- **Pasos de la reserva:** Horario · Confirmar · **Confirmada**.
- **Cancelación desde el panel médico:** decía «Avisaremos al paciente» aunque el correo esté apagado. Ahora dice «El paciente verá la cancelación en su app» mientras `notificaciones_envio` siga apagado.
- **Error de guardado:** «Tus cambios siguen aquí: revisa tu conexión y vuelve a intentar».
- **Textos legales y comerciales:** no se cambiaron (comisión, IVA, aviso de privacidad y términos).

## 7. Adaptación y accesibilidad

- **Anchos comprobados:** 320, 390, 768, 1024 y 1440 px, en claro y oscuro (`tests/diseno-qa.mjs`).
  - **Antes:** 0 desbordamientos, 0 fallos de contraste AA y 16 áreas táctiles pequeñas.
  - **Después:** el mismo resultado. Las 16 son los radios de 18 px que viven dentro de filas grandes clicables.
- **t43:** comprueba controles de agenda de 44 px o más, foco visible y uso con teclado en días y secciones, IDs únicos y transiciones en 0 s con movimiento reducido.
- **App instalable:** no hay *service worker*, así que una versión instalada no mezcla estilos; la página única se renueva con la caché normal de GitHub Pages.

## 8. Rendimiento (simulado, misma máquina)

| | Tamaño fuente | Primera tarjeta 390 / 1440 | LCP 390 / 1440 | CLS |
|---|---|---|---|---|
| main `7cedba3` | 777 KB | 199 / 179 ms | 460 / 396 ms | 0 / 0 |
| rediseño | 797 KB (+2.6 %) | 145 / 153 ms | 384 / 404 ms | 0 / 0 |

## 9. Matriz de pantallas y estados

Leyenda:
- **M:** prueba con Supabase simulado.
- **QA:** Supabase de pruebas real.
- **—:** no ejecutado.
- Causas de lo pendiente: **acceso** (falta acceso o sesión), **material** (falta material real) o **impl.** (falta implementación).

| Rol | Pantalla / estado | Cambio | Validación | Pendiente |
|---|---|---|---|---|
| Paciente | Inicio, búsqueda, filtros, especialidades | Confianza reducida, selección simplificada, tokens | M (390/1440, claro y oscuro), QA (visitante: 1 real + 8 ejemplos) | — |
| Paciente | Tarjeta del profesional | Retrato 4:5, próxima opción destacada | M, QA | Retratos reales (**material**) |
| Paciente | Perfil y reserva | Sin precio repetido; selección en el pie | M (t20–t42), QA (visitante: perfil, servicio y horarios) | Reserva con sesión real del rediseño (**acceso**) |
| Paciente | Confirmación | Ficha completa y «Qué sigue»; solo tras el servidor | M (t43, error de red y reintento; t16, t18 y t19) | QA con sesión (**acceso**) |
| Paciente | Mis citas, centro, propuestas, cancelación, seguimiento | Ficha en lista y completa | M (t19, t36, t40 y t41) | QA con sesión (**acceso**) |
| Paciente | Cuenta, seguros, familiares, preferencias, privacidad | Tokens (radios, foco y anchos) | M (t21–t41) | Revisión visual detallada (**impl.**) |
| Paciente | Bienestar, e-books, membresías, laboratorios | Tokens; estados reales intactos | M | Colección editorial pequeña con autoría y revisión reales (**material**) |
| Médico | Alta por etapas y borrador | Tokens | M (t31, t38 y t42) | — |
| Médico | Agenda | Días, jornada, panel de detalle y herramientas plegables | M (t33, t36 y t43, 390 y 1280) | QA con sesión de médica (**acceso**) |
| Médico | Mi perfil por secciones | Secciones reales, error que abre su sección | M (t23, t25–t27, t37 y t43) | QA con sesión (**acceso**) |
| Médico | Pagos, captación, contenido | Tokens; reglas intactas | M (t18, t26 y t27) | Jerarquía numérica de Pagos (**impl.**) |
| Equipo | Recepción, invitaciones y permisos | Tokens | M (t23) | Sesión de recepción en QA (**acceso**) |
| Admin | Paneles administrativos | Tokens compartidos | M | Sin acceso de administración (**acceso**) |

## 10. Pruebas

- **Simuladas (M):**
  - t16–t42: todas bien, después de adaptar 7 pruebas a las secciones de Mi perfil (abren la sección antes de usarla, sin quitar comprobaciones).
  - **t43**, nueva: bien a 390 y a 1280 px.
  - `diseno-qa.mjs`: igual que antes.
- **QA real (visitante, sin sesión):** con la vista previa de la rama cargada en la app de pruebas, se comprobaron directorio, conteos, ejemplos, perfil, servicio, horarios y banderas apagadas, en 375 px y oscuro. Capturas: `capturas/integral/qa-real/`.
- **No ejecutado con sesiones reales en esta entrega:**
  - Qué falta: reserva, reprogramación, cancelación, agenda, Mi perfil y recepción con el rediseño.
  - Por qué: no había sesión de paciente ni de médica abierta (se cerraron al terminar la QA del 21 dic) y nadie disponible para iniciar sesión.
  - Cuentas y perfil disponibles: la cuenta de paciente QA y la médica desechable `healthdigitalmkt+medicoqa`. El perfil autorizado para encender `verificado` es `qa-saly-prueba-36wx`, como el 21 dic.
  - Guiones para repetirla: `validacion/qa-real/`.

## 11. Recursos pendientes

- Retratos reales y autorizados de los profesionales sin foto. Hay además al menos un perfil en producción cuya «foto» es el logo de su clínica (Dr. Juan Manuel Pantoja Alcantar); el logo debería ir en un lugar secundario y el retrato en la foto.
- Revisión editorial y autoría verdadera para una colección pequeña de Bienestar.
- Revisión jurídica separada de los textos legales; no se tocaron.

## 12. Vista previa, publicación y reversión

**Vista previa de QA sin publicar:**
1. Abre https://georgegm556-dev.github.io/Saly/pruebas/.
2. En la consola, carga `pruebas/index.html` del commit de esta rama desde `raw.githubusercontent.com` dentro de un `iframe srcdoc`. Usa el Supabase de pruebas y no toca producción.

**Publicar (necesita autorización):**
1. `python3 herramientas/publicar.py build …` para regenerar `index.html` y `pruebas/index.html` (ya están en la rama).
2. Fusionar la rama en `main`. No requiere migraciones.

**Revertir:** `git revert -m 1 <commit de fusión>` y push. GitHub Pages vuelve a la versión anterior en minutos. No hay datos que revertir.

## 13. Guion breve de evaluación (prueba preparada, no ejecutada)

**Participantes y sesión:** 5 pacientes y 3 médicos. Sesiones de 20 minutos con la app de pruebas, sin ayuda.

**Pacientes:**
1. «Busca un médico general para mañana en la tarde».
2. «¿Cuánto cuesta y dónde es?».
3. Reserva.
4. «¿Qué tienes que hacer ahora?».
5. «Cambia la cita a videoconsulta».

**Médicos:**
1. «¿Qué tienes hoy y qué es lo siguiente?».
2. «Marca la asistencia de la cita de ayer».
3. «Bloquea el jueves en la tarde».
4. «Cambia el precio de un servicio».

**Medir:** éxito, tiempo, errores y dudas en voz alta.

**Recordación:** al día siguiente, preguntar qué recuerdan de Saly y de su cita (fecha, hora, lugar y qué sigue). Mientras no participen personas reales, esto es una prueba preparada: no es una investigación hecha ni garantiza que el diseño se recuerde.
