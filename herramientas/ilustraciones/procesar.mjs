// Adapta SVG de DrawKit "Health & Medical" a la paleta de Saly.
// Solo cambia colores, recorte (viewBox) y limpieza de atributos; no dibuja nada nuevo.
// Uso: node procesar.mjs <carpeta SVG de DrawKit> <carpeta salida> <fondo>
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
const [SRC, OUT, FONDO = '#F2D6C8', AMARILLO = '#D7EBE1'] = process.argv.slice(2);
// origen (número del archivo de DrawKit) -> nombre en Saly y margen extra
const PIEZAS = [
  [3, 'inicio-consulta', 60],
  [1, 'bienestar-movimiento', 60],
  [2, 'bienestar-relajacion', 60],
  [5, 'vacio-citas', 60],
  [8, 'vacio-favoritos', 60],
  [6, 'doctor-bienvenida', 60],
];
const COLORES = {
  '#ffece5': FONDO,     // fondo durazno claro -> Durazno Saly
  '#0ebdff': '#087F79', // cian -> Turquesa
  '#163342': '#173C3A', // azul marino -> Petróleo
  '#f4e12c': AMARILLO,  // amarillo -> Menta
};
const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium'});
const p = await b.newPage();
fs.mkdirSync(OUT, {recursive: true});
const info = [];
for (const [n, nombre, pad] of PIEZAS) {
  let s = fs.readFileSync(`${SRC}/DrawKit Vector Illustration Health & Medical (${n}).svg`, 'utf8');
  for (const [a, c] of Object.entries(COLORES)) s = s.replace(new RegExp(a, 'gi'), c);
  // limpia ids y data-name de Illustrator
  s = s.replace(/\s(id|data-name)="[^"]*"/g, '');
  await p.setContent(`<body style="margin:0">${s}</body>`);
  const bb = await p.evaluate(() => {
    const svg = document.querySelector('svg');
    const fondo = [...svg.querySelectorAll('rect')].find(r => r.getAttribute('width') === '2000' && r.getAttribute('height') === '2000');
    if (fondo) fondo.setAttribute('data-fondo', '1');
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const el of svg.querySelectorAll('path,rect,circle,ellipse,line,polyline,polygon')) {
      if (el === fondo) continue;
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top); x1 = Math.max(x1, r.right); y1 = Math.max(y1, r.bottom);
    }
    const k = 2000 / svg.getBoundingClientRect().width;
    return {x: x0 * k, y: y0 * k, w: (x1 - x0) * k, h: (y1 - y0) * k};
  });
  const x0 = Math.max(0, bb.x - pad), y0 = Math.max(0, bb.y - pad), x1 = Math.min(2000, bb.x + bb.w + pad), y1 = Math.min(2000, bb.y + bb.h + pad);
  const vb = [x0, y0, x1 - x0, y1 - y0].map(v => Math.round(v));
  s = s.replace(/viewBox="[^"]*"/, `viewBox="${vb.join(' ')}"`)
       .replace('<svg ', `<svg width="${vb[2]}" height="${vb[3]}" `)
       .replace(/\r?\n\s*/g, '')
       .replace(/(\d)\.(\d{2})\d+/g, '$1.$2');
  fs.writeFileSync(`${OUT}/${nombre}.svg`, s);
  info.push({nombre, origen: `DrawKit Vector Illustration Health & Medical (${n}).svg`, viewBox: vb.join(' '), bytes: s.length});
}
console.log(JSON.stringify(info, null, 1));
await b.close();
