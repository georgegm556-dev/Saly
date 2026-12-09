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
| `bienestar-movimiento.svg` | `… (1).svg` | Portada de «Fitness total 12» |
| `bienestar-relajacion.svg` | `… (2).svg` | Portada de «Duerme mejor» |
| `vacio-citas.svg` | `… (5).svg` | Sin citas próximas (paciente y profesional) |
| `vacio-favoritos.svg` | `… (8).svg` | Sin favoritos |
| `doctor-bienvenida.svg` | `… (6).svg` | Bienvenida del profesional |

## Qué se modificó (permitido por la licencia)

Solo color, recorte y limpieza del archivo; ningún personaje o elemento nuevo.
- Cian `#0EBDFF` → Turquesa `#087F79`; azul marino `#163342` → Petróleo `#173C3A`; amarillo `#F4E12C` → Menta `#D7EBE1`; fondo `#FFECE5` → Durazno `#F2D6C8`.
- Se conservan los tonos de piel, el coral, el rojo, el verde de las plantas y los contornos negros.
- Recorte del `viewBox` al contenido, sin ids de Illustrator y con decimales reducidos.

El script está en `herramientas/ilustraciones/procesar.mjs`. El paquete original de DrawKit **no** se guarda en el repositorio (la licencia no permite redistribuirlo).
