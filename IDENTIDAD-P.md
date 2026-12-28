# Saly · Identidad P (dic 2026)

Rama `recorrido-completo`. Diseño elegido en el lienzo «Saly · direcciones de diseño» (combinación P + colores de R).

## Qué cambió
- **Tipografía:** Gabarito (títulos y voz de Saly) y Rethink Sans (interfaz y lectura), locales en `fuentes/` (SIL OFL 1.1). Sustituyen a Bricolage Grotesque y Source Sans 3. **Grosor ligero (26 dic, a petición de Arumi):** títulos, nombres y cifras en 500; botones y enlaces en 460; texto en 400. Nada pasa de 550.
- **Firma: la burbuja del logo.** Botones, fichas, avisos y horarios con esquinas suaves y una «colita» (`--bur`, `--bur-r`, `--bur-l`, `--bur-s`).
- **Coral (`--coral` #FF7A59, texto #1B1B1B)** solo para elegir y apartar: horario elegido y primer horario de cada tarjeta.
- **Color por especialidad (`espColor()`, tabla `ESP_COLOR`):** cada especialidad tiene un color relacionado con lo que atiende: rojos para corazón y sangre, menta para dientes, lilas para mente, durazno para piel, verde para nutrición, cielo para ojos, arena para huesos, amarillo para pediatría, rosa para ginecología. Va en el selector, la etiqueta, las iniciales del médico, «Conócelos», su plan de cuidado y las lecturas del tema (`LECT_ESP`).
- **Inicio:** panel azul con «Hola. ¿Qué te trae por aquí?», respuestas rápidas (Me siento mal → buscador; Busco un especialista → todas las especialidades; Una revisión → Medicina General), buscador y tu próxima cita dentro del panel. Sin ilustración.
- **Confirmación «Te esperan…» (27 dic):** burbuja azul con el logo, la foto del médico, día, hora y lo que se paga. Debajo, la ruta que se dibuja sola con «Sal a las…»: el paciente elige cuánto hace de camino (`CAMINOS`, se recuerda en su teléfono) y Saly resta eso y 10 min de margen (`COLCHON`). El mapa es un dibujo, no la ruta real: la ruta con tráfico se abre en Google Maps. No se pide ubicación ni hay servicio de mapas. «Lleva contigo» es una lista para palomear y el archivo de calendario (Apple/Outlook) trae alarma a la hora de salir.
- **Cancelación (28 dic, `sheetCancelada`):** lo contrario de confirmar: burbuja rosa con el logo en rojo y tache, «Cancelaste tu cita», la fecha tachada, qué pasó con el horario y el cobro, y «Elegir otro horario». No se cierra sola. El médico ve su propia versión. Sonido `sonidoCancelada` (notas que bajan y golpe grave); como el de confirmar, solo suena con los sonidos activados. Si el servidor falla, no hay aviso ni sonido.
- **Perfil con portada y foto de perfil (27 dic, a petición de Arumi, `portadaMedHTML`):** como en redes: portada atrás y la foto del médico encima. La portada muestra las fotos aprobadas del consultorio (se pasan tocando) y, si no hay, el color de la especialidad con una frase suya. «Ver presentación» reproduce su video aprobado en la portada (YouTube, solo al tocar). Sin foto de perfil: iniciales. **Portada propia (28 dic):** el médico la sube en Mi perfil › Perfil público, «Portada y foto de perfil» (`perfilFotosHTML`), y va antes que las fotos del consultorio. Se guarda como `portada.jpg` en su carpeta de `fotos-medicos`, con los permisos que ya existían; `doctores.foto_url` lleva la marca `portada=<fecha>` (`portadaDe`, `conPortada`), sin columna nueva. Necesita foto de perfil. Se publica al guardar, sin revisión previa, igual que la foto de perfil.
- **Fotos profesionales que elige el médico (28 dic, a petición de Arumi):** ya no se sugieren fachada, estacionamiento, elevador ni pasillo. El médico escoge qué subir: Consultorio, Foto profesional, Cirugía o procedimiento, Equipo y tecnología, Mi equipo, Congresos y cursos u Otra foto (él le pone nombre), hasta 9. El paciente las ve en «Fotos», después de «Sobre». Las de cirugía no salen de portada. Todas pasan por revisión: sin pacientes reconocibles, sin heridas ni sangre en primer plano, sin antes y después ni precios. No cambió la base: el tipo se guarda al inicio del texto («#cir Artroscopia», `FOTO_CATS`, `fotoInfo`) en los lugares que ya existían (`FOTO_LUGARES`). Las fotos de «Así llegas» publicadas antes se siguen viendo hasta que el médico las quite.
- **Recomendación al médico «Que te conozcan antes de agendar» (28 dic, a petición de Arumi, `confianzaHTML`):** seis pasos: foto de perfil, 3 fotos de su trabajo, presentación, video corto, portada y padecimientos. En Agenda sale corta, con el siguiente paso y «Ahora no» (se guarda 14 días en su teléfono); si tiene pacientes ese día va después de la jornada. En Mi perfil › Perfil público está la lista completa. Desaparece de Agenda al completarla. Sustituye el aviso viejo «Agrega tu foto de perfil». No se usan porcentajes ni «x veces más citas»: no hay un dato propio que los respalde. No cambia el orden de los resultados ni oculta a nadie.
- **«Tu plan de cuidado»** en el detalle de una cita pasada: seguimiento indicado (con reservar), e-books publicados del mismo profesional y acceso a laboratorios. Usa datos que ya existían (`seguimiento`, `ebooks_publicos`); no hay migración nueva.
- El formulario «Indicar seguimiento» del profesional avisa que lo que escriba aparece en el plan de cuidado.

## Iconos propios (26 dic 2026, a petición de Arumi: «no me gustan los iconos»)
- **Una sola familia, dibujada para Saly** (`herramientas/iconos/generar.py`): piezas sólidas en cuadrícula de 24, esquina inferior izquierda en punta como la colita del logo, y detalles como cortes. Sustituye a Phosphor (líneas finas). No mezclar con otros paquetes.
- **«Cédula verificada»** es la burbuja del logo con palomita.
- **Especialidades:** palabras dentro de su burbuja de color (`espColor()`), sin pictogramas. Celular: dos filas que se deslizan; elegida: conserva su color, con contorno de tinta y palomita.
- **Portadas de Bienestar:** la burbuja «dice» una palabra o cifra del título (Mmm, Zzz, 50+, −sal), en el color de la especialidad de la que habla, sin pictogramas ni personajes de banco. Se define en `DICE` y, por tema, en `DICE_CAT`.
- **Estados vacíos y bienvenida del médico:** la burbuja dice «¿Cuándo?», «¡Hola!» o lleva un corazón. Ya no hay ilustraciones de DrawKit en la app.
- **Menú:** la sección activa va en una burbuja llena.

## Qué no cambió
Reglas de precio, comisión, IVA, membresías, anticipos, laboratorios (directorio), verificación y permisos. Membresía y venta de e-books siguen con sus banderas actuales.

## Pendiente (requiere decisión)
Plan mensual de cada médico, venta de e-books, reserva en laboratorios, ruta calculada automáticamente (necesita permiso de ubicación y un servicio de mapas de pago).

## Pruebas
t16–t47 y t_avisos bien a 390; t42–t47 bien a 1280; `diseno-qa` sin desbordes ni fallas de contraste (claro y oscuro). t41 comprueba «Tu plan de cuidado»; t43 guarda la captura de la confirmación con `CAPTURAS`.
