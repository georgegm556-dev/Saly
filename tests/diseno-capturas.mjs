// Capturas de diseño (antes/después) con el Supabase simulado (tests/mock5.js) y datos ficticios.
// Siembra 4 profesionales «reales» de prueba: con foto, sin foto, nombre largo y sin horarios; los 8 perfiles de ejemplo siguen apareciendo.
// Uso: node tests/diseno-capturas.mjs <fuente.html> <carpeta> [anchos=360,390,768,1440] [temas=light,dark]
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname), RAIZ=path.resolve(AQUI,'..');
const [,,file,dir,anchosA='360,390,768,1440',temasA='light,dark']=process.argv;
const ANCHOS=anchosA.split(',').map(Number), TEMAS=temasA.split(',');
const PANTALLAS=(process.env.PANTALLAS||'inicio,inicioLargo,tarjeta,resultados,perfil,horario,acceso,bienestar').split(',');
fs.mkdirSync(dir,{recursive:true});
const src=fs.readFileSync(file,'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'}).catch(()=>chromium.launch());
const informe=[];
const ymd=n=>new Date(Date.now()+n*864e5).toISOString().slice(0,10);
const DOCS=JSON.parse(fs.readFileSync(path.join(AQUI,'diseno-docs.json'),'utf8'));
for(const TEMA of TEMAS) for(const W of ANCHOS){
  const H=W>=1100?900:W>=768?1024:(W<=360?740:844);
  const ctx=await b.newContext({viewport:{width:W,height:H},colorScheme:TEMA,deviceScaleFactor:W>=1100?1:2,reducedMotion:process.env.REDUCIDO?'reduce':'no-preference'});
  const p=await ctx.newPage();p.setDefaultTimeout(6000);const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.route(/^https:\/\/(?!app\.test)/,r=>r.abort());
  await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(path.join(AQUI,'mock5.js'),'utf8'),contentType:'text/javascript'}));
  await p.route('https://app.test/**',r=>{const u=r.request().url().replace('https://app.test/','').split('?')[0]; if(!u||u.endsWith('.html')) return r.fulfill({body:src,contentType:'text/html'}); const f=path.join(RAIZ,decodeURIComponent(u)); const ct={svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',woff2:'font/woff2',json:'application/json',webmanifest:'application/manifest+json'}[f.split('.').pop()]||'application/octet-stream'; return fs.existsSync(f)?r.fulfill({body:fs.readFileSync(f),contentType:ct}):r.fulfill({status:404,body:''})});
  await p.goto('https://app.test/');await p.waitForTimeout(500);
  await p.evaluate(([docs,f1])=>{__T.doctores=docs;__save()},[DOCS,ymd(1)]);
  await p.goto('https://app.test/');await p.waitForTimeout(1100);
  const n=(s)=>`${dir}/${s}-${W}-${TEMA}.png`;
  const desb=async()=>p.evaluate(()=>{const w=document.documentElement.clientWidth;return [...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>w+1&&getComputedStyle(e).position!=='fixed'&&!e.closest('.esp-row,.dc-horas,.scroller,[data-scroll],.carrusel,.dest-row,.cal-strip,.dias,.ruta-strip,.sl-dias')}).slice(0,5).map(e=>e.className||e.tagName)});
  const fila={W,TEMA,errs};
  try{
    if(PANTALLAS.includes('inicio')){await p.screenshot({path:n('1-inicio')}); fila.desbInicio=await desb();
      fila.primeraTarjeta=await p.evaluate(()=>{const nav=document.querySelector('.nav, #nav, nav.bottom, .tabbar');const lim=nav&&getComputedStyle(nav).position==='fixed'?nav.getBoundingClientRect().top:innerHeight;
        const c=document.querySelector('.dc');if(!c) return 'sin tarjeta'; const q=s=>{const e=c.querySelector(s);return e?Math.round(e.getBoundingClientRect().bottom):null};
        return {limite:Math.round(lim),nombre:q('.dc-nombre'),esp:q('.dc-esp'),precio:q('.dc-serv b, .dc-precio'),horario:q('.dc-horas li, .hora')}})}
    if(PANTALLAS.includes('tarjeta')) await p.locator('.dc').first().screenshot({path:n('2b-tarjeta')});
    if(PANTALLAS.includes('inicioLargo')) await p.screenshot({path:n('2-inicio-completo'),fullPage:true});
    if(PANTALLAS.includes('resultados')){await p.evaluate(()=>{const b=document.querySelector('[data-act=esp][data-v=Pediatría]');b&&b.click()});await p.waitForTimeout(500);await p.screenshot({path:n('3-resultados')});
      await p.evaluate(()=>{S.f.q='';S.f.esp='Todas';render(true)});await p.waitForTimeout(300)}
    if(PANTALLAS.includes('perfil')){await p.click('#dcn-p-ana button');await p.waitForTimeout(600);await p.screenshot({path:n('4-perfil')}); fila.desbPerfil=await desb();
      const sc=await p.$('#sheetRoot .sheet-body, #sheetRoot .sheet, .sheet');
      if(PANTALLAS.includes('horario')){await p.evaluate(()=>{const b=document.querySelector('#sheetRoot [data-act=hora], #sheetRoot .slot:not([disabled]), #sheetRoot button.hora');b&&b.scrollIntoView({block:'center'})});await p.waitForTimeout(250);
        await p.click('#sheetRoot [data-act=hora]:not([disabled]), #sheetRoot .slot:not([disabled])').catch(()=>{});await p.waitForTimeout(400);await p.screenshot({path:n('5-horario')})}
      await p.keyboard.press('Escape');await p.waitForTimeout(400);await p.evaluate(()=>{try{closeSheet()}catch(e){}});await p.waitForTimeout(300)}
    if(PANTALLAS.includes('acceso')){await p.evaluate(()=>{const b=document.querySelector('#cuentaBtn:not([hidden])');if(b)b.click();else document.querySelector('[data-act=tab][data-v=perfil]')?.click()});await p.waitForTimeout(500);await p.screenshot({path:n('6-acceso')});
      await p.keyboard.press('Escape');await p.evaluate(()=>{try{closeSheet()}catch(e){}});await p.waitForTimeout(300)}
    if(PANTALLAS.includes('bienestar')){await p.goto('https://app.test/');await p.waitForTimeout(700);await p.click('[data-act=tab][data-v=salud]');await p.waitForTimeout(600);await p.screenshot({path:n('7-bienestar')});await p.screenshot({path:n('8-bienestar-completo'),fullPage:true}); fila.desbBien=await desb()}
  }catch(e){fila.error=e.message.split('\n')[0]}
  informe.push(fila);await ctx.close();
}
await b.close();
fs.writeFileSync(`${dir}/informe.json`,JSON.stringify(informe,null,1));
console.log(JSON.stringify(informe));
