# Ilustraciones de Saly

Familia de ilustraciones planas con contorno petróleo y detalles menta y durazno.

- `fuente/*.svg`: dibujos editables. Usan clases cortas (`s` = contorno, `fm` = menta, `fd` = durazno, `fp` = papel, `ft` = turquesa, `fk1`/`fk2` = piel, `fh`/`fh2` = cabello, `fi` = ojos, `fc` = mejillas, `fo` = fondo, `fcl` = cielo).
- `construir.py`: convierte cada fuente en `/ilustraciones/<nombre>.svg` con estilos en línea y variables CSS.
- Cada archivo final se ve solo (con los colores claros por defecto) y la app lo usa con `<use href="ilustraciones/<nombre>.svg#ilus">`, así toma los colores del tema, también en modo oscuro.

Variables (definidas en `app/fuente.html`): `--il-trazo`, `--il-fondo`, `--il-menta`, `--il-durazno`, `--il-papel`, `--il-turq`, `--il-cielo`, `--il-pelo`, `--il-pelo2`, `--il-mejilla`, `--il-piel1`, `--il-piel2`.

Uso en la app: `ilus('inicio' | 'nutricion' | 'sueno' | 'movimiento' | 'vacioCitas' | 'vacioFav', clase, textoAlternativo)`. Sin texto alternativo se marca como decorativa (`aria-hidden`).

Reglas: grosor 2.4 en el lienzo original, sin texto dentro de la imagen, sin animaciones, sin personas reales del directorio.

Para editar: cambia `fuente/<nombre>.svg` y corre `python3 herramientas/ilustraciones/construir.py`.
