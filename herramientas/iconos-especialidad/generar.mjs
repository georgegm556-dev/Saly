// Genera iconos/especialidades.svg: pictogramas de especialidad a dos tonos a partir de Health Icons (CC0, ver CREDITOS.md).
// Cada símbolo tiene dos capas del MISMO dibujo:
//   .t  silueta rellena (cada contorno del original relleno por dentro) en el tono claro  → var(--pic-t)
//   .o  el contorno original de Health Icons                              en el tono de marca → var(--pic-o)
// La silueta se desplaza 1.5 unidades (de 48) hacia abajo a la derecha: da un registro de impresión discreto y
// presencia sin cambiar la forma. El ajuste óptico iguala la mancha (área de la silueta), no solo la caja.
// También genera iconos/bienestar.svg (motivos de portada de Bienestar) con mapa-bienestar.json.
// Uso (solo para quien mantiene los iconos): node herramientas/iconos-especialidad/generar.mjs
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname), RAIZ=path.resolve(AQUI,'../..');
const OFF=1.5, MAX=47, BASE=45;     // desplazamiento del tono claro, lado máximo y lado de referencia (unidades de 48)
const slug=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z]+/g,'-').replace(/^-|-$/g,'');
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'}).catch(()=>chromium.launch());
for(const [MAPA_F,SALIDA,IDS,TITULO] of [['mapa.json','iconos/especialidades.svg','ids.json','Pictogramas de especialidad de Saly'],['mapa-bienestar.json','iconos/bienestar.svg','ids-bienestar.json','Motivos de portada de Bienestar']]){
const MAPA=JSON.parse(fs.readFileSync(path.join(AQUI,MAPA_F),'utf8'));
const fuentes=Object.entries(MAPA).map(([esp,src])=>{
  const svg=fs.readFileSync(path.join(AQUI,'fuente',src.split('/')[1]+'.svg'),'utf8');
  const paths=[...svg.matchAll(/<path([^>]*)\/>/g)].map(m=>({d:/ d="([^"]+)"/.exec(m[1])[1],eo:/fill-rule="evenodd"/.test(m[1])}));
  return {esp,id:slug(esp),src,paths};
});
const p=await b.newPage();
const medidas=await p.evaluate(F=>F.map(f=>{
  const ns='http://www.w3.org/2000/svg', s=document.createElementNS(ns,'svg'); s.setAttribute('viewBox','0 0 48 48'); document.body.appendChild(s);
  const g=document.createElementNS(ns,'g'); s.appendChild(g);
  f.paths.forEach(x=>{const e=document.createElementNS(ns,'path'); e.setAttribute('d',x.d); g.appendChild(e)});
  const bb=g.getBBox(); s.remove();
  // Área de la silueta (cada subtrazado relleno) a 96 px
  const c=document.createElement('canvas'); c.width=c.height=96; const k=c.getContext('2d'); k.scale(2,2);
  f.paths.forEach(x=>x.d.split(/(?=M)/).forEach(sp=>k.fill(new Path2D(sp),'nonzero')));
  const px=k.getImageData(0,0,96,96).data; let n=0; for(let i=3;i<px.length;i+=4) if(px[i]>127) n++;
  return {x:bb.x,y:bb.y,w:bb.width,h:bb.height,area:n/4};   // área en unidades²
}),fuentes);
// Escala por caja y luego corrección por mancha hacia la mediana
const cajas=medidas.map(m=>BASE/Math.max(m.w,m.h));
const manchas=medidas.map((m,i)=>m.area*cajas[i]*cajas[i]).sort((a,b)=>a-b), med=manchas[manchas.length>>1];
const r1=n=>Math.round(n*100)/100;
const simbolos=fuentes.map((f,i)=>{const m=medidas[i];
  let s=cajas[i]*Math.min(1.1,Math.max(.9,Math.sqrt(med/(m.area*cajas[i]*cajas[i]))));
  s=Math.min(s,MAX/Math.max(m.w,m.h));
  const tx=24-(m.x+m.w/2)*s, ty=24-(m.y+m.h/2)*s;
  const T=`matrix(${r1(s)} 0 0 ${r1(s)} ${r1(tx)} ${r1(ty)})`, To=`matrix(${r1(s)} 0 0 ${r1(s)} ${r1(tx+OFF)} ${r1(ty+OFF)})`;
  const corto=d=>d.replace(/(\d*\.\d)\d+/g,'$1');
  const tinta=f.paths.flatMap(x=>x.d.split(/(?=M)/)).map(d=>`<path d="${corto(d)}"/>`).join('');
  const linea=f.paths.map(x=>`<path${x.eo?' fill-rule="evenodd"':''} d="${corto(x.d)}"/>`).join('');
  return `<symbol id="${f.id}" viewBox="0 0 48 48"><title>${f.esp}</title><g transform="${To}" style="fill:var(--pic-t,#DDE4F6)">${tinta}</g><g transform="${T}" style="fill:var(--pic-o,#314C9C)">${linea}</g></symbol>`;
});
const out=`<svg xmlns="http://www.w3.org/2000/svg">
<!-- ${TITULO}. Dibujos: Health Icons (healthicons.org), CC0 1.0. Dos tonos y ajuste óptico: herramientas/iconos-especialidad/generar.mjs -->
${simbolos.join('\n')}
</svg>
`;
fs.writeFileSync(path.join(RAIZ,SALIDA),out);
fs.writeFileSync(path.join(AQUI,IDS),JSON.stringify(Object.fromEntries(fuentes.map(f=>[f.esp,f.id])),null,0));
console.log('ok',SALIDA,simbolos.length,'símbolos ·',(out.length/1024).toFixed(1),'KB');
await p.close();
}
await b.close();
