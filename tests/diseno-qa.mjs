// Revisión automática del diseño (Inicio, perfil y Bienestar) con el Supabase simulado y datos ficticios:
// desbordamiento horizontal, contraste de texto (WCAG AA), áreas de toque, foco visible con teclado y movimiento reducido.
// Uso: node tests/diseno-qa.mjs <fuente.html> [anchos=320,360,390,768,1440] [temas=light,dark]
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname), RAIZ=path.resolve(AQUI,'..');
const [,,file,anchosA='320,360,390,768,1440',temasA='light,dark']=process.argv;
const src=fs.readFileSync(file,'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
const DOCS=JSON.parse(fs.readFileSync(path.join(AQUI,'diseno-docs.json'),'utf8'));
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'}).catch(()=>chromium.launch());
const fallos=[], resumen=[];
// Contraste: color del texto contra el primer fondo opaco hacia arriba (mezcla alfa simple)
const CONTRASTE=()=>{const parse=c=>{const m=c.match(/rgba?\(([^)]+)\)/); if(!m) return null; const p=m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return [p[0],p[1],p[2],p.length>3?p[3]:1]};
  const lum=([r,g,bb])=>{const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(r)+.7152*f(g)+.0722*f(bb)};
  const fondo=e=>{let capas=[];for(let x=e;x;x=x.parentElement){const cs=getComputedStyle(x); if(cs.backgroundImage!=='none'&&!/gradient/.test(cs.backgroundImage)) return null; const c=parse(cs.backgroundColor); if(c&&c[3]>0){capas.push(c); if(c[3]>=1) break}}
    let r=[255,255,255]; for(const c of capas.reverse()) r=r.map((v,i)=>v*(1-c[3])+c[i]*c[3]); return r};
  const malos=[]; const vistos=new Set();
  for(const e of document.querySelectorAll('body *')){
    if(!e.childNodes.length||![...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())) continue;
    const r=e.getBoundingClientRect(); if(!r.width||!r.height||r.bottom<0||r.top>innerHeight*3) continue;
    const cs=getComputedStyle(e); if(cs.visibility==='hidden'||+cs.opacity===0||e.closest('[aria-hidden="true"],.sr-only,.cover,.splash,[hidden]')) continue;
    if(e.closest('button:disabled,[aria-disabled="true"]')) continue;
    const c=parse(cs.color); const bg=fondo(e); if(!c||!bg) continue;
    const fg=c.slice(0,3).map((v,i)=>v*c[3]+bg[i]*(1-c[3]));
    const L1=lum(fg),L2=lum(bg), k=(Math.max(L1,L2)+.05)/(Math.min(L1,L2)+.05);
    const grande=parseFloat(cs.fontSize)>=24||(parseFloat(cs.fontSize)>=18.66&&+cs.fontWeight>=700);
    if(k<(grande?3:4.5)){const id=(e.className||e.tagName)+'|'+e.textContent.trim().slice(0,24); if(!vistos.has(id)){vistos.add(id); malos.push(id+' '+k.toFixed(2))}}
  }
  return malos.slice(0,12)};
const TOQUE=()=>[...document.querySelectorAll('button,a[href],input,select,[role=button]')].filter(e=>{const r=e.getBoundingClientRect();
  if(!r.width||e.closest('[hidden],.sr-only,.pie,.splash')||getComputedStyle(e).visibility==='hidden') return false;
  const pseudo=getComputedStyle(e,'::before'), pa=getComputedStyle(e,'::after'); const extiende=[pseudo,pa].some(s=>s.content!=='none'&&s.position==='absolute'&&(parseFloat(s.top)<0||parseFloat(s.left)<0||s.inset?.startsWith('-')));
  return !extiende&&(r.height<40||r.width<40)&&!(e.matches('.link,.dc-abrir,.dc-cal')&&r.height>=20)}).slice(0,10).map(e=>`${e.className||e.tagName}:${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`);
const DESBORDA=()=>{const w=document.documentElement.clientWidth; return document.documentElement.scrollWidth>w+1?['documento '+document.documentElement.scrollWidth+'>'+w]:[]};
for(const TEMA of temasA.split(',')) for(const W of anchosA.split(',').map(Number)){
  const H=W>=1100?900:W>=768?1024:(W<=360?740:844);
  const ctx=await b.newContext({viewport:{width:W,height:H},colorScheme:TEMA,hasTouch:W<1100});
  const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.route(/^https:\/\/(?!app\.test)/,r=>r.abort());
  await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(path.join(AQUI,'mock5.js'),'utf8'),contentType:'text/javascript'}));
  await p.route('https://app.test/**',r=>{const u=r.request().url().replace('https://app.test/','').split('?')[0]; if(!u) return r.fulfill({body:src,contentType:'text/html'}); const f=path.join(RAIZ,decodeURIComponent(u)); const ct={svg:'image/svg+xml',woff2:'font/woff2',png:'image/png'}[f.split('.').pop()]; return fs.existsSync(f)?r.fulfill({body:fs.readFileSync(f),contentType:ct}):r.fulfill({status:404,body:''})});
  await p.goto('https://app.test/');await p.waitForTimeout(400);
  await p.evaluate(d=>{__T.doctores=d;__save()},DOCS);await p.goto('https://app.test/');await p.waitForTimeout(900);
  const fila={W,TEMA};
  fila.inicio={desborda:await p.evaluate(DESBORDA),contraste:await p.evaluate(CONTRASTE),toque:W<1100?await p.evaluate(TOQUE):[]};
  // Teclado: los primeros 14 saltos de Tab muestran foco
  const sinFoco=[]; await p.evaluate(()=>document.activeElement&&document.activeElement.blur());
  for(let i=0;i<14;i++){await p.keyboard.press('Tab'); const r=await p.evaluate(()=>{const e=document.activeElement; if(!e||e===document.body) return null; const cs=getComputedStyle(e), ic=e.querySelector('.esp-ic'); const ics=ic&&getComputedStyle(ic);
    const visible=(cs.outlineStyle!=='none'&&parseFloat(cs.outlineWidth)>0)||/rgb/.test(cs.boxShadow)&&cs.boxShadow!=='none'||(ics&&ics.outlineStyle!=='none'&&parseFloat(ics.outlineWidth)>0);
    return {n:(e.className||e.tagName)+':'+(e.textContent||e.placeholder||'').trim().slice(0,18),visible}}); if(r&&!r.visible) sinFoco.push(r.n)}
  fila.inicio.sinFoco=sinFoco;
  // Perfil
  await p.click('#dcn-p-ana button'); await p.waitForTimeout(500);
  fila.perfil={desborda:await p.evaluate(DESBORDA),contraste:await p.evaluate(CONTRASTE),toque:W<1100?await p.evaluate(TOQUE):[]};
  await p.keyboard.press('Escape'); await p.evaluate(()=>{try{closeSheet()}catch(e){}}); await p.waitForTimeout(300);
  // Bienestar
  await p.click('[data-act=tab][data-v=salud]'); await p.waitForTimeout(500);
  fila.bienestar={desborda:await p.evaluate(DESBORDA),contraste:await p.evaluate(CONTRASTE)};
  fila.errs=errs;
  resumen.push(fila); await ctx.close();
}
// Movimiento reducido: al elegir especialidad no se animan los resultados
{const ctx=await b.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});const p=await ctx.newPage();
  await p.route(/^https:\/\/(?!app\.test)/,r=>r.abort());
  await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(path.join(AQUI,'mock5.js'),'utf8'),contentType:'text/javascript'}));
  await p.route('https://app.test/**',r=>r.fulfill({body:src,contentType:'text/html'}));
  await p.goto('https://app.test/');await p.waitForTimeout(800);
  await p.click('[data-act=esp][data-v="Pediatría"]');await p.waitForTimeout(50);
  resumen.push({reducido:await p.evaluate(()=>({resAct:document.querySelector('#results').classList.contains('res-act'),anim:[...document.querySelectorAll('#results .dc')].map(e=>getComputedStyle(e).animationName).filter(x=>x!=='none').length,trans:getComputedStyle(document.querySelector('.esp-pal')).transitionDuration}))});
  await ctx.close()}
await b.close();
console.log(JSON.stringify(resumen,null,1));
