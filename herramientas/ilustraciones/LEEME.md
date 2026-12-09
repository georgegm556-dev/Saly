# Ilustraciones

Origen, licencia y uso de cada pieza: `ilustraciones/CREDITOS.md`.

Para regenerarlas (por ejemplo, si cambia la paleta):

1. Descarga el paquete gratuito *Health & Medical* desde la página oficial de DrawKit (llega un enlace por correo) y descomprímelo fuera del repositorio.
2. `node herramientas/ilustraciones/procesar.mjs "<ruta>/SVG" ilustraciones "#F2D6C8" "#D7EBE1"`
   (tercer argumento: color de fondo; cuarto: color que reemplaza al amarillo).
3. Si cambia el recorte, actualiza ancho y alto en `ILUS` dentro de `app/fuente.html`.

No subas el ZIP ni las carpetas originales de DrawKit al repositorio.
