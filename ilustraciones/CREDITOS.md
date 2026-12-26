# Ilustraciones de Saly: origen y licencia

Todas las ilustraciones de esta carpeta vienen de un solo paquete gratuito:

- **Paquete:** DrawKit — *Health & Medical Illustrations* (10 ilustraciones vectoriales, gratis)
- **Página oficial:** https://www.drawkit.com/illustrations/health-medical-illustrations
- **Licencia:** DrawKit License, https://www.drawkit.com/license (última actualización publicada: 11 de mayo de 2021; revisada el 8 de diciembre de 2026)
  - Permite uso comercial y no comercial en productos digitales, y modificarlas.
  - No pide atribución (este archivo es solo registro interno).
  - No permite: venderlas o entregarlas como archivos a terceros, redistribuirlas sueltas o como colección, usarlas en plantillas, en bancos de imágenes, en mercancía, ni para entrenar modelos de IA.
- **Descarga:** por el enlace oficial que DrawKit envía por correo (ZIP `0066-health-medical-illustrations.zip`, SHA-256 `aa16015e1a26f1b4f390c0c7e2d83567440df02dece7e756f7baa137ac74ecdf`). Sin pago, sin prueba, sin marcas de agua.

| Archivo en Saly | Archivo original de DrawKit | Dónde se usa |
|---|---|---|
| `inicio-consulta.svg` | `DrawKit Vector Illustration Health & Medical (3).svg` | Inicio, lado derecho del encabezado (solo escritorio) |
| `bienestar-movimiento.svg` (ya no se usa) | `… (1).svg` | Portada de «Fitness total 12» |
| `bienestar-relajacion.svg` (ya no se usa) | `… (2).svg` | Portada de «Duerme mejor» |
| `vacio-citas.svg` | `… (5).svg` | Sin citas próximas (paciente y profesional) |
| `vacio-favoritos.svg` | `… (8).svg` | Sin favoritos |
| `doctor-bienvenida.svg` | `… (6).svg` | Bienvenida del profesional |

## Qué se modificó (permitido por la licencia)

Solo color, recorte, encuadre y limpieza del archivo; ningún personaje o elemento nuevo.
- «Tono Saly» (sistema de diseño integral, dic 2026): contornos y oscuros → Azul noche `#1C2B45`; cian → Azul Saly `#365F91`; verde de plantas → azul pizarra `#5B7BA3`; coral y rojo → tinta durazno `#7A3B1E`; amarillo → blanco.
- Se conservan los tonos de piel claros (`#FF9E9F`, `#FFBBBE`) y el blanco.
- Se quita el fondo cuadrado; las formas que usaban el color de fondo toman el color de la burbuja (`--ilu-fondo`).
- En la app cada escena se muestra dentro de la burbuja del logo de Saly (máscara CSS), que es el grafismo de marca.
- Recorte del `viewBox` al contenido, estilos en línea, sin ids de Illustrator y con decimales reducidos.

El script está en `herramientas/ilustraciones/procesar.mjs`. El paquete original de DrawKit **no** se guarda en el repositorio (la licencia no permite redistribuirlo).

# Iconos

Desde el 26 dic 2026 los iconos son **propios de Saly** (familia «burbuja», `herramientas/iconos/generar.py`). Ya no se usan Health Icons ni Phosphor. Las especialidades son palabras de color y las portadas de Bienestar son tipográficas. Los logotipos de redes sociales pertenecen a sus marcas.
