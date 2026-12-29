// Recorrido · Fase 1: el filtro y el orden por precio usan el mismo servicio que la tarjeta y el calendario;
// búsquedas sin oferta real con alternativas reales, filtros conservados y aviso con permiso explícito.
// Uso: node tests/t35.mjs app/fuente.html   (usa tests/mock5.js como Supabase falso)
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname);
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'}).catch(()=>chromium.launch());
const out={};const errs=[];const fallos=[];
const ok=(cond,msg)=>{if(!cond) fallos.push(msg)};
const ANCHO=Number(process.env.ANCHO||390), CAP=process.env.CAPTURAS, TEMA=process.env.TEMA||'light';
const ctx=await b.newContext({viewport:{width:ANCHO,height:ANCHO>=1100?900:ANCHO>=768?1024:844},colorScheme:TEMA,deviceScaleFactor:CAP?2:1});
const p=await ctx.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errs.push(e.message));
await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(AQUI+'/mock5.js','utf8'),contentType:'text/javascript'}));
const src=fs.readFileSync(process.argv[2],'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
await p.route('https://app.test/**',r=>r.fulfill({body:src,contentType:'text/html'}));
const T=(f,a)=>p.evaluate(f,a); const esc=ms=>p.waitForTimeout(ms);
const foto=async n=>{if(!CAP) return; fs.mkdirSync(CAP,{recursive:true}); await esc(450); await p.screenshot({path:`${CAP}/${ANCHO}-${TEMA}-${n}.png`})};
await p.goto('https://app.test/');await esc(900);

// --- Médico real con certificado barato primero y consulta después
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.click('label.rol:has(input[value=medico])');
await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.evaluate(()=>altaIr(1));await p.fill('#d-nombre','Dra. Ana López Ruiz');await p.fill('#d-ced','12345678');await p.selectOption('#d-esp','Medicina General');
await p.fill('#d-uni','UNAM');await p.fill('#d-exp','10');await p.evaluate(()=>altaIr(3));await p.fill('#d-cons','Consultorio 304');await p.fill('#d-zona','Tlalpan');await p.fill('#d-dir','Calzada de Tlalpan 4000, Tlalpan, CDMX');
await p.evaluate(()=>altaIr(4));await p.fill('[name=sv-n]','Consulta general');await p.fill('[name=sv-p]','900');await p.evaluate(()=>altaIr(4));await p.check('#d-terms');await p.click('#donb-form button[type=submit]');await esc(700);
await T(()=>{const d=__T.doctores[0];d.verificado=true;d.tarjeta_ok=true;d.modos=['Presencial'];
  d.servicios=[{id:'s9',n:'Certificado médico',p:300,min:15},{...d.servicios[0],id:'s0',n:'Consulta general',p:900}];__save()});
await p.click('[data-act=tab][data-v=perfilmed]');await esc(400);await p.click('[data-act=logout]');await esc(500);
await p.goto('https://app.test/');await esc(900);

// 1. Precio y servicio desde una fuente común
const tarjeta=()=>T(()=>{const c=[...document.querySelectorAll('#results .dc')].find(x=>!x.classList.contains('dc-ej'));return c?{serv:c.querySelector('.dc-serv span')?.textContent,precio:c.querySelector('.dc-serv b')?.textContent}:null});
out.tarjeta=await tarjeta();
ok(out.tarjeta&&out.tarjeta.serv==='Consulta general'&&/900/.test(out.tarjeta.precio),'la tarjeta no muestra la consulta principal');
await T(()=>{S.f.precio='800';render(true)});await esc(300);
out.filtro800=await tarjeta();
ok(out.filtro800===null,'el filtro «hasta $800» deja pasar a quien cobra $900 por consulta (usa el certificado)');
await T(()=>{S.f.precio='1000';render(true)});await esc(300);
ok(!!(await tarjeta()),'con tope de $1,000 debería aparecer');
await T(()=>{S.f.precio='';S.f.orden='precio';render(true)});await esc(300);
out.ordenPrecio=await T(()=>{const d=filtrarDoctores();const i=d.findIndex(x=>x.db);return {i,antes:d.slice(0,i).map(x=>precioPrincipal(x))}});
ok(out.ordenPrecio.antes.every(x=>x<=900),'el orden por precio usa otro servicio');
await p.click('#results .dc:not(.dc-ej) .dc-abrir');await esc(600);
out.calendario=await T(()=>{const r=document.querySelector('.serv input:checked');return r?r.closest('.serv').textContent.replace(/\s+/g,' ').trim():null});
ok(out.calendario&&/Consulta general/.test(out.calendario)&&/900/.test(out.calendario),'el calendario abre con otro servicio');
await p.keyboard.press('Escape');await esc(300);await T(()=>{S.f.orden='recomendados';render(true)});

// 2. Búsqueda sin oferta real
await T(()=>{S.f.esp='Cardiología';S.f.modo='Videoconsulta';render(true)});await esc(400);
out.sinOferta=await T(()=>{const s=document.querySelector('.sin-oferta');return s?{h:s.querySelector('h3').textContent.replace(/\s+/g,' '),alt:[...s.querySelectorAll('[data-act^=sf]')].map(b=>b.textContent),esp:[...s.querySelectorAll('[data-act=altEsp]')].map(b=>b.dataset.v),cuentas:[...s.querySelectorAll('[data-act=altEsp]')].map(b=>[b.dataset.v,Number(b.querySelector('.num')?.textContent),docsRealesCon({esp:b.dataset.v,q:''}).length]),form:!!s.querySelector('#avisoOfertaForm'),reservable:document.querySelectorAll('#results .dc button.hora').length}:null});
ok(out.sinOferta&&/Cardiología/.test(out.sinOferta.h)&&/en línea/.test(out.sinOferta.h),'no explica qué falta');
ok(out.sinOferta&&out.sinOferta.cuentas.every(([,a,b])=>a===b&&a>0),'F05: el conteo de una alternativa no coincide con lo que se mostrará');
ok(out.sinOferta&&out.sinOferta.reservable===0,'los ejemplos permiten reservar');
ok(await T(()=>S.f.esp==='Cardiología'&&S.f.modo==='Videoconsulta'),'se perdieron los filtros');
ok(await T(()=>/no aparta nada/.test(document.querySelector('.sin-oferta')?.innerText||'')||document.querySelectorAll('.sin-oferta [data-act^=sf]').length>0),'el aviso no aclara que no aparta horarios');
await foto('sin-oferta');
// Alternativa real que el paciente elige: Medicina General con filtro de seguro → quitar el seguro
await T(()=>{S.f.esp='Medicina General';S.f.modo='';S.f.seguro='Bupa';render(true)});await esc(400);
out.alt=await T(()=>[...document.querySelectorAll('.sin-oferta [data-act^=sf]')].map(b=>b.dataset.act));
ok(out.alt.includes('sfSeguro'),'no ofrece quitar el filtro de seguro cuando sí hay oferta real');
await p.click('.sin-oferta [data-act=sfSeguro]');await esc(400);
ok(await T(()=>!document.querySelector('.sin-oferta')&&S.f.esp==='Medicina General'),'la alternativa cambió el propósito o no aplicó');
// Aviso: pide cuenta y permiso
await T(()=>{S.f.esp='Cardiología';S.f.seguro='';S.f.modo='Videoconsulta';render(true)});await esc(400);
await p.click('#avisoOfertaForm button[type=submit]');await esc(300);
ok(await T(()=>!document.querySelector('#avisoErr').hidden),'envía sin permiso explícito');
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.fill('#a-mail','maria@correo.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.fill('#o-nombre','María González');await p.check('#o-aviso');await p.click('#onbForm button[type=submit]');await esc(600);
await T(()=>{S.tab='descubrir';S.f.esp='Cardiología';S.f.modo='Videoconsulta';render(true)});await esc(400);
await p.check('#avisoOk');await p.click('#avisoOfertaForm button[type=submit]');await esc(500);
out.aviso=await T(()=>({nota:document.querySelector('.sin-oferta .note')?.textContent.replace(/\s+/g,' '),guardado:__T.av27&&__T.av27.length}));
ok(out.aviso.guardado===1&&/Ya te apuntamos/.test(out.aviso.nota||'')&&/Cardiología en línea/.test(out.aviso.nota),'el aviso no se guarda o no dice de qué: '+out.aviso.nota);
await p.click('#avisoOfertaForm button[type=submit]').catch(()=>{});
ok(await T(()=>__T.av27.length===1),'el aviso se duplicó');
out.medicion=await T(()=>(__T.ev27||[]).map(e=>e.e));
ok(await T(()=>(__T.ev27||[]).every(e=>!JSON.stringify(e.p).includes('maria'))),'la medición lleva datos personales');
await foto('aviso-pedido');
console.log(JSON.stringify(out,null,1));console.log('errores:',errs);
if(fallos.length||errs.length){console.log('FALLOS',fallos);process.exitCode=1}else console.log('TODO BIEN');
await b.close();
