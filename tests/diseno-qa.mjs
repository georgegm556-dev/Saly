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
const TOQUE=()=>[...document.querySelectorAll('button,a[href],input,select,[role=button]')].filter(e=>{let r=e.getBoundingClientRect(); const L=e.matches('input[type=checkbox],input[type=radio]')&&e.closest('label'); if(L) r=L.getBoundingClientRect();   // la casilla se toca en todo su renglón

  if(!r.width||e.closest('[hidden],.sr-only,.pie,.splash')||getComputedStyle(e).visibility==='hidden') return false;
  const q=L||e, pseudo=getComputedStyle(q,'::before'), pa=getComputedStyle(q,'::after'); const extiende=[pseudo,pa].some(s=>s.content!=='none'&&s.position==='absolute'&&(parseFloat(s.top)<0||parseFloat(s.left)<0||s.inset?.startsWith('-')));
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
  // Lo nuevo (dic 2026): plática, historias, confirmar, confirmada, día de la consulta, sin doctor de eso y agenda del médico
  const mira=async k=>{await p.waitForTimeout(350); fila[k]={desborda:await p.evaluate(DESBORDA),contraste:await p.evaluate(CONTRASTE),toque:W<1100?await p.evaluate(TOQUE):[]}};
  const T=(x,a)=>p.evaluate(x,a);
  await T(()=>{S.tab='descubrir';render();window.scrollTo(0,0)}); await p.click('[data-act=pl][data-v=mal]'); await p.waitForTimeout(900); await mira('platica'); await p.fill('#q','me duele mucho el pecho'); await p.press('#q','Enter'); await p.waitForTimeout(900); await mira('urgencia');
  await T(()=>{S.pl=plNueva();render()}); await p.click('.his >> nth=0'); await mira('historia1'); await p.keyboard.press('ArrowRight'); await mira('historia2'); await p.keyboard.press('Escape');
  await T(()=>{S.f.esp='Ginecología';render()}); await mira('sinOferta'); await T(()=>{S.f.esp='Todas';render()});
  await p.click('#cuentaBtn'); await p.waitForTimeout(200); await p.click('[data-act=authModo][data-v=crear]'); await p.fill('#a-mail','maria@correo.com'); await p.fill('#a-pass','secreta123'); await mira('cuenta'); await p.click('#authForm button[type=submit]'); await p.waitForTimeout(600); await p.fill('#o-nombre','María González'); await p.check('#o-aviso'); await p.click('#onbForm button[type=submit]'); await p.waitForTimeout(900);
  await T(()=>document.querySelector('[data-act=doctor][data-v=p-ana]').click()); await p.waitForTimeout(700); await T(()=>{const s=document.querySelectorAll('.sheet .slot:not([disabled])');if(s.length) return s[s.length-1].click(); document.querySelectorAll('.sheet .day:not([disabled])')[1].click()}); await p.waitForTimeout(200); if(!(await T(()=>S.sheet.hora))) await T(()=>document.querySelector('.sheet .slot:not([disabled])').click());
  await p.click('#ctaDoc'); await mira('confirmar'); await p.click('.sheet-foot [data-act=confirmar]'); await p.waitForTimeout(900); await mira('confirmada'); await p.click('[data-act=verCitas]'); await p.waitForTimeout(500);
  await T(()=>{__T.citas[0].retraso_min=15;__save();return ST.refresh('citas')}); await p.waitForTimeout(400); await T(()=>{const d=document.querySelector('.dia-mas');if(d) d.open=true}); await mira('dia');
  await T(()=>{S.tab='perfil';render()}); await mira('perfilPaciente');
  // Médico
  await T(()=>S.sb.auth.signOut()); await p.waitForTimeout(600); await p.goto('https://app.test/'); await p.waitForTimeout(900); await p.click('#cuentaBtn'); await p.waitForTimeout(200); await p.click('[data-act=authModo][data-v=crear]'); await p.click('label.rol:has(input[value=medico])'); await p.fill('#a-mail','dr@clinica.com'); await p.fill('#a-pass','secreta123'); await p.click('#authForm button[type=submit]'); await p.waitForTimeout(600); await mira('alta1');
  await T(()=>altaIr(1)); await p.fill('#d-nombre','Dr. Marcos Prueba'); await p.fill('#d-ced','12345679'); await p.selectOption('#d-esp','Nefrología'); await T(()=>altaIr(3)); await p.fill('#d-cons','Consultorio 304'); await p.fill('#d-zona','Tlalpan'); await p.fill('#d-dir','Calzada de Tlalpan 4000, Tlalpan, CDMX'); await p.fill('#d-ini','03:00'); await p.fill('#d-fin','06:00'); await mira('alta3'); await T(()=>altaIr(4)); await p.fill('[name=sv-n]','Consulta general'); await p.fill('[name=sv-p]','900'); await p.check('#d-terms'); await mira('alta4'); await p.click('#donb-form button[type=submit]'); await p.waitForTimeout(700);
  await T(()=>{const d=__T.doctores.find(x=>x.nombre==='Dr. Marcos Prueba'); d.verificado=true; d.tarjeta_ok=true; const h=new Date(Date.now()+36e5), f=new Date().toLocaleDateString('en-CA',{timeZone:'America/Mexico_City'}), C=(id,f,h,x={})=>({id,doctor_id:d.id,user_id:'u-'+id,fecha:f,hora:h,inicio:new Date(f+'T'+h+':00-06:00').toISOString(),modalidad:'Presencial',paciente:'María González',estado:'confirmada',precio:900,servicio:'Consulta general',servicio_id:'s0',folio:'HD'+id,origen:'app',creada:new Date(Date.now()-36e5).toISOString(),...x}), m=new Date(Date.now()+864e5).toLocaleDateString('en-CA',{timeZone:'America/Mexico_City'}), y=new Date(Date.now()-864e5).toLocaleDateString('en-CA',{timeZone:'America/Mexico_City'});
    __T.citas=[C('a',f,'23:30'),C('b',m,'16:00',{origen:'enlace_medico',motivo:'Revisión'}),C('c',y,'10:00')]; __T.config_plataforma.push({clave:'retraso_citas',valor:true},{clave:'avisos_medico',valor:true}); __save()}); await p.goto('https://app.test/'); await p.waitForTimeout(1500);
  if(await T(()=>S.rol==='medico'&&!!S.miDoc)){await mira('agenda'); await T(()=>{document.querySelectorAll('.tl-ops,.ag-herr').forEach(d=>d.open=true)}); await mira('agendaAbierta'); for(const t of ['pagosmed','perfilmed']){await T(t=>{S.tab=t;render()},t); await mira(t)}} else fila.agenda={error:'no entró como médico'};
  fila.errs=errs;
  resumen.push(fila); await ctx.close();
}
// Movimiento reducido: al elegir especialidad no se animan los resultados
{const ctx=await b.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});const p=await ctx.newPage();
  await p.route(/^https:\/\/(?!app\.test)/,r=>r.abort());
  await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(path.join(AQUI,'mock5.js'),'utf8'),contentType:'text/javascript'}));
  await p.route('https://app.test/**',r=>r.fulfill({body:src,contentType:'text/html'}));
  await p.goto('https://app.test/');await p.waitForTimeout(400); await p.evaluate(d=>{__T.doctores=d;__save()},DOCS);await p.goto('https://app.test/');await p.waitForTimeout(900);
  await p.click('[data-act=esp][data-v="Pediatría"]');await p.waitForTimeout(50);
  resumen.push({reducido:await p.evaluate(()=>({resAct:document.querySelector('#results').classList.contains('res-act'),anim:[...document.querySelectorAll('#results .dc')].map(e=>getComputedStyle(e).animationName).filter(x=>x!=='none').length,trans:getComputedStyle(document.querySelector('.esp-pal')).transitionDuration}))});
  await ctx.close()}
await b.close();
// Solo se imprime lo que hay que arreglar
let n=0; for(const f of resumen) for(const [k,v] of Object.entries(f)){if(!v||typeof v!=='object') continue; const malo=Array.isArray(v)?(v.length?v:null):k==='reducido'?(v.resAct||v.anim||!/^0s/.test(v.trans)?v:null):Object.fromEntries(Object.entries(v).filter(([,x])=>x&&x.length)); if(malo&&Object.keys(malo).length){n++; console.log(`${f.W||''} ${f.TEMA||''} ${k}: ${JSON.stringify(malo)}`)}}
console.log(n?`FALLOS: ${n}`:'TODO BIEN');
