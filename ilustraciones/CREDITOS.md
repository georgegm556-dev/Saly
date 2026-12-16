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

Solo color, recorte, encuadre y limpieza del archivo; ningún personaje o elemento nuevo.
- «Tono Saly» (sistema de diseño integral, dic 2026): contornos y oscuros → Azul noche `#1C2B45`; cian → Azul Saly `#365F91`; verde de plantas → azul pizarra `#5B7BA3`; coral y rojo → tinta durazno `#7A3B1E`; amarillo → blanco.
- Se conservan los tonos de piel claros (`#FF9E9F`, `#FFBBBE`) y el blanco.
- Se quita el fondo cuadrado; las formas que usaban el color de fondo toman el color de la burbuja (`--ilu-fondo`).
- En la app cada escena se muestra dentro de la burbuja del logo de Saly (máscara CSS), que es el grafismo de marca.
- Recorte del `viewBox` al contenido, estilos en línea, sin ids de Illustrator y con decimales reducidos.

El script está en `herramientas/ilustraciones/procesar.mjs`. El paquete original de DrawKit **no** se guarda en el repositorio (la licencia no permite redistribuirlo).

# Pictogramas de especialidad y motivos de Bienestar: origen y licencia

- **Paquete:** Health Icons 3.1.0 — https://healthicons.org (paquete npm `healthicons`, publicado el 31 oct 2026)
- **Licencia:** CC0 1.0 Universal (dominio público), https://healthicons.org/licenses — revisada el 16 dic 2026. No pide atribución; se registra aquí por orden.
- **Qué se usa:** solo la familia *outline* (48 × 48, mismo trazo), para que todos tengan proporción y terminaciones iguales. No se mezclan otras familias.
- **Originales:** `herramientas/iconos-especialidad/fuente/` (50 SVG sin modificar). Correspondencia: `mapa.json` (40 especialidades) y `mapa-bienestar.json` (10 motivos de portada).
- **Archivos finales:** `iconos/especialidades.svg` y `iconos/bienestar.svg` (un `<symbol>` por dibujo).

## Qué se modificó (CC0 lo permite)
- **Dos tonos:** cada símbolo tiene la silueta rellena (cada contorno del original relleno por dentro) en el tono claro y, encima, el contorno original en el tono de marca. La silueta se desplaza 1.5 unidades hacia abajo a la derecha.
- **Ajuste óptico:** cada dibujo se centra y se escala para igualar la mancha (área de la silueta) hacia la mediana del juego, con un tope de tamaño; así un hueso alargado y un corazón compacto pesan lo mismo.
- **Colores por variable:** `--pic-o` (contorno) y `--pic-t` (relleno), que cambian en modo oscuro y al seleccionar.
- Script: `herramientas/iconos-especialidad/generar.mjs`.

La navegación y las acciones siguen con **Phosphor Icons** (regular, licencia MIT), un solo juego. «Todas» es navegación y conserva su cuadrícula de Phosphor.
