# Mejora visual integral: profundidad y presencia (dic 2026)

Rama `diseno-visual`. Encargo de diseño e interacción: **no cambia** el esquema de Supabase, las políticas, las comisiones, los pagos ni las reglas de reserva. Se conservan búsquedas, filtros, favoritos, reservas, autenticación, precios y permisos.

Fuente única: `app/fuente.html` → `index.html` y `pruebas/index.html` con `herramientas/publicar.py build`.
Comparativa navegable antes/después: artefacto «Saly · antes y después de la mejora visual» (claude.ai). Las mismas imágenes están en `capturas/profundidad/`.

## Herramientas utilizadas
- **Penpot: no se usó.** Desde este entorno no hay acceso a penpot.app (la red solo permite registros de paquetes) y no hay cuenta. En su lugar: la comparativa navegable y capturas reales de la app.
- Playwright + Chromium (capturas, mediciones y revisión automática), Pillow (optimizar imágenes), el paquete npm `healthicons` (CC0) y el stack existente. **Sin dependencias nuevas** en la app: solo CSS, unas líneas de JS y dos sprites SVG.

## Qué cambió y para qué

### Sistema (tokens en `:root`, capa final «Profundidad y presencia»)
- Tres niveles: fondo papel `--bg` (cálido) · superficies `--card` / `--raised` con sombras `--e-1` (reposo) y `--e-2` (destacado) · azul de marca solo en selección, acciones y momentos clave.
- Las tarjetas dejan de ser rectángulos con borde del mismo peso: sombra suave, radios de 16–22 px y separadores finos `--hair` dentro de cada superficie.
- Modo oscuro con superficies propias: fondo `#11151C`, tarjetas `#1A1F29`, elevados `#232A37`.
- Tiempos: `--dur-1` 140 ms (respuesta al tocar), `--dur-2` 200 ms (entradas). Todo se apaga con `prefers-reduced-motion`.
- Marca, colores y tipografías **sin cambio**: azul `#314C9C`, avena `#E8C780`, Bricolage Grotesque y Source Sans 3.

### Encabezado
Logo a la izquierda, «Entrar» en el margen derecho (antes quedaba pegado al logo porque el margen automático dependía de la píldora «Demo», que está oculta). Altura de 60 px en el celular.

### Inicio en celular (390 × 844)
- Título en dos líneas con subrayado avena («con todo claro.»), sin el párrafo de apoyo (sigue en tableta y computadora).
- Etiqueta del buscador más corta y visible: «Busca especialidad, síntoma o profesional». Buscador elevado, con foco de 4 px.
- Confianza en dos renglones: «Cédulas revisadas en la SEP», «Horarios reales», «CDMX y en línea».
- Especialidades: cabecera con **«Ver todas (40)» siempre visible** y una fila de teselas.
- Filtros: «Filtros», «Hoy» y «Esta semana» a la vista; «En línea» y «Favoritos» viven en el panel de Filtros (que ya tenía modalidad y favoritos). En computadora siguen en el panel lateral.
- «Profesionales» con el conteo en la misma línea.
- **Resultado medido:** los horarios del primer profesional terminan en 763 px y la barra inferior empieza en 775 px. Antes, a esa altura solo asomaba el nombre (los horarios terminaban en 1100 px).

### Computadora
Panel lateral de especialidad y filtros como superficie elevada, ilustración de DrawKit con sombra suave (se quita la esquina decorativa), tarjetas con la columna de horarios.

### Pictogramas de especialidad
- 40 especialidades con dibujos de Health Icons (familia outline), a dos tonos y con ajuste óptico. Ver `ilustraciones/CREDITOS.md`.
- Tesela de 56 px con dibujo de 32 px (52/30 px en el panel de computadora y en 360 px).
- Estados: normal (superficie elevada) · seleccionado (fondo azul, marca de verificación y subrayado de la etiqueta: forma además de color) · foco (anillo de 3 px) · deshabilitado (gris, sin sombra). Etiqueta siempre visible.
- Elecciones para evitar símbolos ambiguos o reductivos: Ginecología = aparato reproductor; Psicología = cabeza con corazón; Psiquiatría = cabeza con mente; Neurología = cerebro; Neurocirugía = cabeza con bisturí; Medicina Interna = corazón con manómetro; Medicina Familiar = dos personas; Medicina Estética = jeringa; Algología = dolor. Todas las demás son el órgano o el instrumento de la especialidad.

### Tarjeta del profesional
Orden: identidad → especialidad (en azul, con años) → confianza (cédula, destacado, opiniones) → lugar en una línea → servicio y precio (precio en Bricolage) → próximo horario y 4 horarios (6 en computadora) → seguros y consultorios extra al pie.
Foto real con más presencia (68 × 84 px celular, 92 × 115 px computadora); sin foto, iniciales en Bricolage sobre un degradado azul–avena discreto. Nunca fotos de banco ni rostros generados. El favorito es un botón sin borde que no compite con los horarios. Los perfiles de ejemplo quedan sin elevación y con borde punteado.

### Perfil
La identidad vive en su propia superficie (foto de 96 × 120 px, nombre en Bricolage); secciones en píldoras; servicios y agenda como superficies elevadas; día y hora elegidos con fondo azul. Se conserva el pie con el paso y el resumen del servicio. Enlaces «Mapa» con área de toque de 44 px.

### Bienestar
- Destacado con composición: panel del color del tema con su motivo (pictograma o escena de DrawKit dentro de la burbuja) y el texto aparte.
- Portadas por tema: Nutrición (avena), Nutrición clínica (azul suave), Salud mental (tinta), Calidad de vida (azul Saly), Fitness (papel). Motivo con significado por libro: plato, verduras, glucosa, sin sal, mente, calma, embarazo, frutas, pesas y correr (Health Icons); sueño y movimiento (DrawKit, ya incorporadas). Ninguna escena o personaje se dibuja con código.
- Estados reales intactos: «Muestra · venta próximamente», «Revisión médica: pendiente de asignar».

### Interacciones
Especialidad y filtros responden en 140 ms (escala al presionar); los resultados entran con un desplazamiento de 8 px en 200 ms; el foco del buscador crece en 200 ms; favorito con un latido corto; día, hora y servicio con transición de color. Nada depende del hover. Con movimiento reducido no hay animaciones ni transiciones.

## Comprobaciones (todas con el Supabase simulado y datos ficticios)
| Qué | Resultado |
|---|---|
| `tests/diseno-qa.mjs`: 320, 360, 390, 768 y 1440 px, claro y oscuro (Inicio, perfil, Bienestar) | Sin desbordamiento; sin fallos de contraste AA; foco visible en los primeros 14 saltos de Tab; áreas de toque ≥ 44 px (los radios del perfil viven dentro de filas grandes) |
| Movimiento reducido | Sin animaciones ni transiciones |
| Pruebas existentes t16–t40 | Todas pasan; t31 ya fallaba en `main` y se corrige en la rama `fiabilidad` |
| Paneles de paciente y médico (`tests/diseno-paneles.mjs`): Agenda, Pagos, Mi perfil, Mis citas, Perfil | Revisados visualmente con el simulador |
| Rutas bajo `/Saly/` | Recursos relativos; `pruebas/` usa `../iconos/` |

Herramientas nuevas: `tests/diseno-capturas.mjs` (capturas), `tests/diseno-qa.mjs` (revisión), `tests/diseno-paneles.mjs` (paneles), `tests/diseno-docs.json` y `tests/foto-prueba.jpg` (datos ficticios; la foto es un marcador gris, no una persona).

## Pendiente
- **Supabase real y cuentas reales:** no validado; desde este entorno no hay conexión a supabase.co.
- **Fotos reales de médicos:** el recorte (4:5, centrado al 28 % de altura) se probó con un marcador; falta revisarlo con fotos reales.
- **Penpot:** sin acceso (ver arriba).
- **Fusión con `fiabilidad`:** ambas ramas tocan `app/fuente.html`; ver el PR.
