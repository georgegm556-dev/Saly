// Adapta SVG de DrawKit "Health & Medical" al «tono Saly» para mostrarlos dentro de la burbuja de Saly.
// Solo cambia colores, recorte (viewBox) y limpieza del archivo; no dibuja nada nuevo.
// - Quita el fondo cuadrado del archivo.
// - Las formas que usaban el color de fondo toman var(--ilu-fondo), el color de la burbuja.
// - Los estilos de clase pasan a estilo en línea, para que funcionen con <use href="archivo.svg#ilu">.
// Uso: node procesar.mjs <carpeta SVG de DrawKit> <carpeta salida>
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
const [SRC, OUT] = process.argv.slice(2);
const PIEZAS = [
  [3, 'inicio-consulta'],
  [1, 'bienestar-movimiento'],
  [2, 'bienestar-relajacion'],
  [5, 'vacio-citas'],
  [8, 'vacio-favoritos'],
  [6, 'doctor-bienvenida'],
];
const PAD = 30;
// Tono Saly: azul noche, azul tinta, durazno oscuro y blanco. Los tonos de piel claros se conservan.
const COLORES = {
  '#000000': '#222B38', '#292929': '#222B38', '#163342': '#222B38', // contornos y oscuros -> tinta de Saly
  '#0ebdff': '#314C9C', '#099672': '#5A72B8',                       // cian -> azul ultramar; verde de plantas -> ultramar claro
  '#f06d57': '#B98A2E', '#f16d55': '#B98A2E', '#dd3354': '#B98A2E', // coral y rojo -> avena tostada
  '#f4e12c': '#E8C780',                                             // amarillo -> avena
  '#ffece5': 'var(--ilu-fondo,#F8F5F0)',                            // color de fondo -> fondo donde se coloca
};
const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium'});
const p = await b.newPage();
fs.mkdirSync(OUT, {recursive: true});
const info = [];
for (const [n, nombre] of PIEZAS) {
  const s0 = fs.readFileSync(`${SRC}/DrawKit Vector Illustration Health & Medical (${n}).svg`, 'utf8');
  await p.setContent(`<body style="margin:0">${s0}</body>`);
  const r = await p.evaluate(({COLORES, PAD}) => {
    const svg = document.querySelector('svg');
    const hex = v => { const m = v && v.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/); return m ? '#' + [m[1], m[2], m[3]].map(x => (+x).toString(16).padStart(2, '0')).join('') : v; };
    const col = v => COLORES[hex(v).toLowerCase()] || hex(v);
    const fondo = [...svg.querySelectorAll('rect')].find(r => r.getAttribute('width') === '2000' && r.getAttribute('height') === '2000');
    const k0 = 2000 / svg.getBoundingClientRect().width;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const el of svg.querySelectorAll('path,rect,circle,ellipse,line,polyline,polygon')) {
      if (el === fondo) continue;
      const q = el.getBoundingClientRect(); if (!q.width && !q.height) continue;
      if (q.width * k0 > 1900 && q.height * k0 > 1900) continue; // otro fondo de página completa
      x0 = Math.min(x0, q.left); y0 = Math.min(y0, q.top); x1 = Math.max(x1, q.right); y1 = Math.max(y1, q.bottom);
    }
    const k = 2000 / svg.getBoundingClientRect().width;
    const vx = Math.max(0, x0 * k - PAD), vy = Math.max(0, y0 * k - PAD);
    const vb = [vx, vy, Math.min(2000, x1 * k + PAD) - vx, Math.min(2000, y1 * k + PAD) - vy].map(Math.round);
    if (fondo) fondo.remove();
    const formas = [...svg.querySelectorAll('path,rect,circle,ellipse,line,polyline,polygon')];
    const datos = formas.map(el => {
      const cs = getComputedStyle(el), st = [];
      st.push(cs.fill === 'none' ? 'fill:none' : `fill:${col(cs.fill)}`);
      if (cs.stroke !== 'none') {
        st.push(`stroke:${col(cs.stroke)}`, `stroke-width:${cs.strokeWidth}`);
        if (cs.strokeLinecap !== 'butt') st.push(`stroke-linecap:${cs.strokeLinecap}`);
        if (cs.strokeLinejoin !== 'miter') st.push(`stroke-linejoin:${cs.strokeLinejoin}`);
      }
      return st.join(';');
    });
    const ops = [...svg.querySelectorAll('g,path,rect,circle,ellipse,line,polyline,polygon')].map(el => getComputedStyle(el).opacity);
    [...svg.querySelectorAll('g,path,rect,circle,ellipse,line,polyline,polygon')].forEach((el, i) => { if (ops[i] !== '1') el.setAttribute('opacity', ops[i]); });
    formas.forEach((el, i) => { el.setAttribute('style', datos[i]); });
    for (const el of svg.querySelectorAll('*')) { el.removeAttribute('class'); el.removeAttribute('id'); el.removeAttribute('data-name'); el.removeAttribute('fill'); el.removeAttribute('stroke'); }
    svg.querySelector('defs')?.remove();
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.setAttribute('id', 'ilu');
    while (svg.firstChild) g.appendChild(svg.firstChild); svg.appendChild(g);
    svg.setAttribute('viewBox', vb.join(' '));
    return {vb, html: svg.outerHTML};
  }, {COLORES, PAD});
  const s = r.html.replace(/>\s+</g, '><').replace(/(\d)\.(\d{2})\d+/g, '$1.$2');
  fs.writeFileSync(`${OUT}/${nombre}.svg`, s);
  info.push({nombre, origen: n, vb: r.vb.join(' '), bytes: s.length});
}
console.log(JSON.stringify(info));
await b.close();
