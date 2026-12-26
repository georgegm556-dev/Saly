# Saly · Identidad P (dic 2026)

Rama `recorrido-completo`. Diseño elegido en el lienzo «Saly · direcciones de diseño» (combinación P + colores de R).

## Qué cambió
- **Tipografía:** Gabarito (títulos y voz de Saly) y Rethink Sans (interfaz y lectura), locales en `fuentes/` (SIL OFL 1.1). Sustituyen a Bricolage Grotesque y Source Sans 3.
- **Firma: la burbuja del logo.** Botones, fichas, avisos y horarios con esquinas suaves y una «colita» (`--bur`, `--bur-r`, `--bur-l`, `--bur-s`).
- **Coral (`--coral` #FF7A59, texto #1B1B1B)** solo para elegir y apartar: horario elegido y primer horario de cada tarjeta.
- **Color por especialidad (`espColor()`, 8 colores claros):** etiqueta de especialidad en tarjeta y perfil, y fondo de «Tu plan de cuidado».
- **Inicio:** panel azul con «Hola. ¿Qué te trae por aquí?», respuestas rápidas (Me siento mal → buscador; Busco un especialista → todas las especialidades; Una revisión → Medicina General), buscador y tu próxima cita dentro del panel. Sin ilustración.
- **Confirmación:** la burbuja azul se infla con el logo blanco y la palomita.
- **«Tu plan de cuidado»** en el detalle de una cita pasada: seguimiento indicado (con reservar), e-books publicados del mismo profesional y acceso a laboratorios. Usa datos que ya existían (`seguimiento`, `ebooks_publicos`); no hay migración nueva.
- El formulario «Indicar seguimiento» del profesional avisa que lo que escriba aparece en el plan de cuidado.

## Qué no cambió
Reglas de precio, comisión, IVA, membresías, anticipos, laboratorios (directorio), verificación y permisos. Membresía y venta de e-books siguen con sus banderas actuales.

## Pendiente (requiere decisión)
Plan mensual de cada médico, venta de e-books, reserva en laboratorios, mini mapa de ruta (necesita ubicación real y servicio de mapas), especialidades como palabras de color en lugar de pictogramas.

## Pruebas
t16–t43 y t_avisos bien a 390; t42 y t43 bien a 1280; `diseno-qa` sin desbordes ni fallas de contraste (claro y oscuro). t41 comprueba «Tu plan de cuidado»; t43 guarda la captura de la confirmación con `CAPTURAS`.
