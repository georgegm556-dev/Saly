# Saly · Identidad P (dic 2026)

Publicada en `main`. Diseño elegido en el lienzo «Saly · direcciones de diseño» (combinación P + colores de R).

## Qué cambió
- **Tipografía:** Gabarito (títulos y voz de Saly) y Rethink Sans (interfaz y lectura), locales en `fuentes/` (SIL OFL 1.1). Sustituyen a Bricolage Grotesque y Source Sans 3. **Grosor ligero (26 dic, a petición de Arumi):** títulos, nombres y cifras en 500; botones y enlaces en 460; texto en 400. Nada pasa de 550.
- **Firma: la burbuja del logo.** Botones, fichas, avisos y horarios con esquinas suaves y una «colita» (`--bur`, `--bur-r`, `--bur-l`, `--bur-s`).
- **Coral (`--coral` #FF7A59, texto #1B1B1B)** solo para elegir y apartar: horario elegido y primer horario de cada tarjeta.
- **Color por especialidad (`espColor()`, tabla `ESP_COLOR`):** cada especialidad tiene un color relacionado con lo que atiende: rojos para corazón y sangre, menta para dientes, lilas para mente, durazno para piel, verde para nutrición, cielo para ojos, arena para huesos, amarillo para pediatría, rosa para ginecología. Va en el selector, la etiqueta, las iniciales del médico, «Conócelos», su plan de cuidado y las lecturas del tema (`LECT_ESP`).
- **Inicio:** panel azul con «Hola. ¿Qué te trae por aquí?», respuestas rápidas, el campo «Escríbele a Saly» y tu próxima cita dentro del panel (ver «La plática sigue»). Sin ilustración.
- **Confirmación «Te esperan…» (27 dic):** burbuja azul con el logo, la foto del médico, día, hora y lo que se paga. Debajo, la ruta que se dibuja sola con «Sal a las…»: el paciente elige cuánto hace de camino (`CAMINOS`, se recuerda en su teléfono) y Saly resta eso y 10 min de margen (`COLCHON`). El mapa empieza como dibujo y pasa a la ruta real cuando el paciente la pide (siguiente punto). «Lleva contigo» es una lista para palomear y el archivo de calendario (Apple/Outlook) trae alarma a la hora de salir.
- **Ruta real desde la ubicación del paciente (29 dic, a petición de Arumi, `rutaMapaHTML`, `pedirUbicacion`):** «Ver la ruta desde donde estoy» pide permiso y muestra Google Maps incrustado con la ruta hasta el hospital o consultorio y los minutos con tráfico. También puede escribir otra salida. Está en la confirmación y en Mis citas («Ver mi ruta», hoja `ruta`). Google solo se carga al tocar el botón; la ubicación vive en memoria (`S.salida`), no se guarda ni llega a la base ni al médico, y el aviso de privacidad lo explica. Los minutos del mapa no se pueden leer desde la app: el paciente toca los que marca y Saly calcula «Sal a las». Hoy usa el mapa incrustado público, sin llave, que Google no documenta; si dejara de funcionar, queda el botón a Google Maps. La vía oficial es «Maps Embed API» (sin costo, pide llave y cuenta de facturación): se pega en `CONFIG.GOOGLE_MAPS_KEY`.
- **Especialidades en orden alfabético (29 dic, a petición de Arumi, `especialidades`):** por el nombre que se lee en la burbuja. En celular, dos filas que se leen de izquierda a derecha. Solo salen las que tienen doctor, más «¿Otra?» para pedir la que falta. El alta del médico trae la lista completa.
- **Primera carga (29 dic, corrección):** los médicos llegan después del primer dibujo y solo se actualizaba la lista. En producción, al abrir, no salía «Conócelos», la fila de especialidades no traía las de médicos reales y por un momento se leía «Aún no hay profesionales en Saly». Ahora hay un hueco de espera (`docsEspera`) y, al llegar, `refrescaInicio()` actualiza esas dos partes solo si cambiaron. Prueba: t49, con conexión lenta y sin conexión.
- **Fotos y video sin cuenta (29 dic, corrección):** quien entraba sin cuenta no veía las fotos ni el video aprobados del médico, ni podía abrir «?llegar=», porque `GuestStore` no los pedía. La base ya lo permitía. Prueba: t50.
- **Colores:** Arumi pidió probar algo más cálido (29 dic) y vio seis versiones (Suave, Durazno, Arcilla, Crema, Miel, Coral); no le gustó ninguna. Se quedan los colores actuales.
- **Cancelación (28 dic, `sheetCancelada`):** lo contrario de confirmar: burbuja rosa con el logo en rojo y tache, «Cancelaste tu cita», la fecha tachada, qué pasó con el horario y el cobro, y «Elegir otro horario». No se cierra sola. El médico ve su propia versión. Sonido `sonidoCancelada` (notas que bajan y golpe grave); como el de confirmar, solo suena con los sonidos activados. Si el servidor falla, no hay aviso ni sonido.
- **Perfil con portada y foto de perfil (27 dic, a petición de Arumi, `portadaMedHTML`):** como en redes: portada atrás y la foto del médico encima. **La portada es una sola foto (31 dic, a petición de Arumi):** la que eligió el médico; si no tiene, una aprobada del consultorio u otra que no sea de cirugía; si no hay, el color de la especialidad con una frase suya. Antes pasaba todas, recortadas, y se amontonaban. «Ver 9 fotos» las abre completas en el visor; «Fotos» enseña cuatro y un botón para el resto. Las verticales se muestran desde arriba (`fotoAlta`) para no cortar la cara y, al subir una portada, el médico la puede acomodar (`#d-portada-pos`). Una portada guardada antes ya quedó recortada: hay que volver a subirla. Prueba: t66. «Ver presentación» reproduce su video aprobado en la portada (YouTube, solo al tocar). Sin foto de perfil: iniciales. **Portada propia (28 dic):** el médico la sube en Mi perfil › Perfil público, «Portada y foto de perfil» (`perfilFotosHTML`), y es la que se ve. Se guarda como `portada.jpg` en su carpeta de `fotos-medicos`, con los permisos que ya existían; `doctores.foto_url` lleva la marca `portada=<fecha>` (`portadaDe`, `conPortada`), sin columna nueva. Necesita foto de perfil. Se publica al guardar, sin revisión previa, igual que la foto de perfil.
- **Fotos profesionales que elige el médico (28 dic, a petición de Arumi):** ya no se sugieren fachada, estacionamiento, elevador ni pasillo. El médico escoge qué subir: Consultorio, Foto profesional, Cirugía o procedimiento, Equipo y tecnología, Mi equipo, Congresos y cursos u Otra foto (él le pone nombre), hasta 9. El paciente las ve en «Fotos», después de «Sobre». Las de cirugía no salen de portada. Todas pasan por revisión: sin pacientes reconocibles, sin heridas ni sangre en primer plano, sin antes y después ni precios. No cambió la base: el tipo se guarda al inicio del texto («#cir Artroscopia», `FOTO_CATS`, `fotoInfo`) en los lugares que ya existían (`FOTO_LUGARES`). Las fotos de «Así llegas» publicadas antes se siguen viendo hasta que el médico las quite.
- **Recomendación al médico «Que te conozcan antes de agendar» (28 dic, a petición de Arumi, `confianzaHTML`):** seis pasos: foto de perfil, 3 fotos de su trabajo, presentación, video corto, portada y padecimientos. En Agenda sale corta, con el siguiente paso y «Ahora no» (se guarda 14 días en su teléfono); si tiene pacientes ese día va después de la jornada. En Mi perfil › Perfil público está la lista completa. Desaparece de Agenda al completarla. Sustituye el aviso viejo «Agrega tu foto de perfil». No se usan porcentajes ni «x veces más citas»: no hay un dato propio que los respalde. No cambia el orden de los resultados ni oculta a nadie.
- **«Tu plan de cuidado»** en el detalle de una cita pasada: seguimiento indicado (con reservar) y, cuando se vendan, los e-books del mismo profesional y los laboratorios. Usa datos que ya existían (`seguimiento`, `ebooks_publicos`); no hay migración nueva.
- El formulario «Indicar seguimiento» del profesional avisa que lo que escriba aparece en el plan de cuidado.

## Iconos propios (26 dic 2026, a petición de Arumi: «no me gustan los iconos»)
- **Una sola familia, dibujada para Saly** (`herramientas/iconos/generar.py`): piezas sólidas en cuadrícula de 24, esquina inferior izquierda en punta como la colita del logo, y detalles como cortes. Sustituye a Phosphor (líneas finas). No mezclar con otros paquetes.
- **«Cédula verificada»** es la burbuja del logo con palomita.
- **Especialidades:** palabras dentro de su burbuja de color (`espColor()`), sin pictogramas. Celular: dos filas que se deslizan; elegida: conserva su color, con contorno de tinta y palomita.
- **Portadas de Bienestar:** la burbuja «dice» una palabra o cifra del título (Mmm, Zzz, 50+, −sal), en el color de la especialidad de la que habla, sin pictogramas ni personajes de banco. Se define en `DICE` y, por tema, en `DICE_CAT`.
- **Estados vacíos y bienvenida del médico:** la burbuja dice «¿Cuándo?», «¡Hola!» o lleva un corazón. Ya no hay ilustraciones de DrawKit en la app.
- **Menú:** la sección activa va en una burbuja llena.

## Para que no parezca una app repetida (29 dic 2026, a petición de Arumi: «Haz todo»)

**Se quitó**
- Lo que todavía no existe: médicos de ejemplo, laboratorios, membresía, e-books que no se pueden comprar y especialidades sin doctor. Se prende en `CONFIG` (`MEDICOS_EJEMPLO`, `LABORATORIOS`, `EBOOKS_SALY`) o con las banderas de venta; `esDemo()` los conserva en la versión local sin servidor. Los puntos solo enseñan premios que ya se pueden usar.
- Datos repetidos: al confirmar, el día, la hora, el doctor y el precio se dicen una vez, en frases. Fuera los pasos numerados, las insignias duplicadas, la franja de color de las tarjetas y las etiquetas en mayúsculas espaciadas.

**La plática sigue** (`S.pl`, `plTexto`, `plElige`)
- Inicio es una conversación: respuestas de un toque o lo que la persona escriba. Lleva a la especialidad y al doctor real que puede antes, con su hora libre, y se aparta desde ahí. Si no hay doctor de eso, lo dice y ofrece avisar.
- Urgencias (`URGENTE`), crisis (`CRISIS`, Línea de la Vida 800 911 2000) y violencia (`VIOLENCIA`) van antes que cualquier doctor. No recomienda medicamentos. Dice que es automática si le preguntan.
- Pasa en el teléfono: lo que se escribe no se guarda ni se manda. Solo se cuenta, sin nombre, la especialidad buscada.

**Lo conoces antes de ir** (`sheetHistoria`)
- «Conócelos» abre historias a pantalla completa: foto o video aprobado (YouTube solo al tocar), una frase suya y sus tres horas más próximas. Se pasan con el dedo, las flechas o el teclado. En la fila de Inicio, la hora va abajo de la foto para no tapar la cara (31 dic).

**Te cuida el tiempo** (`diaHTML`)
- La siguiente cita dice a qué hora salir, la ruta, «Avisarle a alguien» (menú de compartir, sin el motivo) y «Para preguntarle», notas que se quedan en el teléfono. Si el doctor avisa que va tarde, cambia la hora de salir. Lo demás está en «Detalles de la cita».

**La agenda del doctor**
- «Entraron 3 citas»: lo nuevo desde la última vez que dijo «Enterado», con sonido y aviso en pantalla si lo activa.
- Horario de madrugada: pregunta «¿Das consulta a las 3:00 de la mañana?» y lo corrige con un toque; las citas no se mueven. También avisa al registrarse.
- Cada cita ocupa poco; lo que casi no se usa está en «Opciones». El mes se resume en una frase.
- «Voy tarde» y los avisos por correo salen solo cuando el servidor tiene la **actualización 30** (ver `RECORRIDO.md`).

**Abrir a un doctor sin tirones** (`actualizaHoja`, `empalma`; pedido de Arumi, 29 dic): el perfil y las historias se dibujan una vez. Fotos, video y libros que llegan después cambian solo su parte, al terminar la animación. Prueba: t56.

**Sin tirones en toda la app** (`pon`, `empalma`, `pideRender`, `despideHoja`; pedido de Arumi, 29 dic)
- La pantalla que ya está puesta no se vuelve a escribir: se compara y cambia solo lo distinto. Se conservan fotos, animaciones, filas deslizadas y el foco. Una pantalla nueva sí se dibuja completa (`pintaVista`).
- Lo que llega de la red (horarios, opiniones, doctores, citas) se pinta junto, una vez, cuando la persona no está deslizando ni hay una hoja subiendo. No borra lo que se está escribiendo.
- Las hojas bajan al cerrarse. Antes desaparecían de golpe.
- `history.scrollRestoration='manual'`: al cerrar una hoja, el navegador regresaba la página a donde estaba aunque ya fuera otra pantalla («Ver mi cita» abría a media página).
- La agenda del doctor abre con sus citas puestas. La barra de abajo ya no desenfoca el fondo. El panel de la plática no se encoge mientras Saly «piensa». El tema claro u oscuro cambia todo junto.
- Fallas corregidas: tocar a un doctor que se acaba de pausar daba error (ahora avisa y actualiza la lista); el corazón de favoritos le decía lo contrario al lector de pantalla; el nombre del doctor salía con un recuadro azul.
- Para escribir en pantalla: usar `pon(elemento, html)`, no `innerHTML`, si la pieza ya está puesta. Para datos de la red: `pideRender()`, no `render(true)`. Prueba: t58.

**Aprobar fotos de los doctores** (`adminPendHTML`, `adminMediosHTML`, `cargarFotosAdmin`; pedido de Arumi, 29 dic): el aviso «fotos por revisar» llevaba a «Médicos», donde decía «Nada pendiente»; las fotos estaban en otra pestaña sin número. Ahora hay un aviso por cosa y cada uno abre donde se resuelve, la pestaña «Fotos y e-books» dice cuántas hay, los motivos de rechazo están en «Pedir un cambio» y, si el servidor no deja guardar o no cargan, se lee por qué. Al aprobar, el perfil del doctor las enseña sin recargar. Pruebas: t59 y `tests/sql/t31.mjs`.

**Correos con la cara de Saly** (carpeta `correos/`; pedido de Arumi, 29 dic): confirmar cuenta y cambiar contraseña, en español y con la burbuja. El botón abre la app (`usarEnlaceCorreo`) sin pasar por una dirección de Supabase. «Revisa tu correo» deja enviarlo otra vez y dice qué hacer si no llega. Los manda `saly.avisos@gmail.com` desde el 30 de diciembre; los pasos están en `correos/LEEME.md`. Prueba: t60.

**Gestos de las especialidades** (`gestoEsp`, tabla `GESTO`; pedido de Arumi, 29 dic): al tocar una, su burbuja hace una vez, en alrededor de un segundo y sin sonido, algo de lo que esa especialidad cuida: Cardiología late, Nefrología se llena de agua, Alergología estornuda polen, Cirugía General cierra sus puntadas, Nutrición recibe dos mordidas, Ortopedia se une, Optometría se enfoca. Hay uno distinto para cada especialidad de la lista; una nueva sin gesto usa los tres puntos de la plática. Se dibuja detrás de la palabra, en un tono de su mismo color, y no deja rastro. Con «reducir movimiento» no se mueve. Prueba: t57.

**Nombres y horas** (`nomDoc`, `nomCorto`, `horaSuave`): «Dr Jorge» se ve «Dr. Jorge» y las iniciales no toman el título. Antes de las 6 se escribe «3:00 am» y el perfil las agrupa en «Madrugada», para que nadie llegue a las 3 de la tarde.

**Mensajes a los doctores** (`mensajeDoc`, `saludoEq`, `leFaltaFotos`; pedido de Arumi, 31 dic: «no son tan personales»): saludan por su nombre y dicen lo que le falta a ese doctor; a quien ya cumplió se le agradece. **Firma solo Saly, nunca una persona, y llevan máximo dos emojis: uno al saludar y uno al cerrar (1 ene 2027; con cuatro le parecieron muchos).** Nada de «soy del equipo de Saly» ni listas numeradas. Vale para avisos, WhatsApp, correo, identidad y bienvenida. La tarjeta en su agenda empieza con «Hola, Dr. Marcos 👋» y termina con «Saly». Prueba: t67.

**Bienestar:** cada lectura «dice» algo (Mmm, Zzz, Uf). Al final se lee quién la escribió y que todavía no la revisa un médico.

## Qué no cambió
Reglas de precio, comisión, IVA, membresías, anticipos, laboratorios (directorio), verificación y permisos. Membresía y venta de e-books siguen con sus banderas actuales.

## Pendiente (requiere decisión)
Plan mensual de cada médico, venta de e-books, reserva en laboratorios, que «Sal a las» se calcule solo con los minutos reales (necesita un servicio de rutas de pago).

## Pruebas
`tests/todas.sh` corre t16–t67. Última corrida completa: 390 claro (31 dic). `diseno-qa` revisa contraste, desbordes y áreas de toque en 320, 360, 390, 768 y 1280, claro y oscuro, incluidas la plática, las historias, la confirmación, Citas, el alta y la agenda del doctor. Nuevas: t51 (nada inventado), t52 (plática), t53 (historias), t54 (día de la consulta), t55 (agenda del doctor). `tests/comun.mjs` abre la app para las pruebas nuevas.
