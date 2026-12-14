// Asistentes + Recepción + Calendario: el médico invita, la asistente acepta y agenda; el médico ve el historial.
// Uso: node tests/t23.mjs app/fuente.html
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname);
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
const out={};const errs=[];const fallos=[];const ok=(c,m)=>{if(!c) fallos.push(m)};
const ANCHO=Number(process.env.ANCHO||390), CAP=process.env.CAPTURAS, TEMA=process.env.TEMA||'light';
const ctx=await b.newContext({viewport:{width:ANCHO,height:844},colorScheme:TEMA,deviceScaleFactor:CAP?2:1});
const p=await ctx.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errs.push(e.message));
await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(AQUI+'/mock5.js','utf8'),contentType:'text/javascript'}));
const src=fs.readFileSync(process.argv[2],'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
await p.route('https://app.test/**',r=>r.fulfill({body:src,contentType:'text/html'}));
const T=(f,a)=>p.evaluate(f,a); const esc=ms=>p.waitForTimeout(ms);
const foto=async n=>{if(!CAP) return; fs.mkdirSync(CAP,{recursive:true}); await esc(400); await p.screenshot({path:`${CAP}/${ANCHO}-${TEMA}-${n}.png`})};
await p.goto('https://app.test/');await esc(1300);
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.click('label.rol:has(input[value=medico])');
await p.fill('#a-mail','dra@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(700);
await p.evaluate(()=>altaIr(1));await p.fill('#d-nombre','Dra. Ana López Ruiz');await p.fill('#d-ced','12345678');await p.selectOption('#d-esp','Medicina General');
await p.fill('#d-uni','UNAM');await p.fill('#d-exp','10');await p.evaluate(()=>altaIr(3));await p.fill('#d-cons','Consultorio 304');await p.fill('#d-zona','Tlalpan');await p.fill('#d-dir','Calzada de Tlalpan 4000, Tlalpan, CDMX');
await p.evaluate(()=>altaIr(4));await p.fill('[name=sv-n]','Consulta general');await p.fill('[name=sv-p]','700');await p.evaluate(()=>altaIr(4));await p.check('#d-terms');await p.click('#donb-form button[type=submit]');await esc(800);
await T(()=>{const d=__T.doctores[0];d.verificado=true;d.tarjeta_ok=true;d.dias=[0,1,2,3,4,5,6];d.horas=['09:00','10:00','11:00','12:00','13:00','16:00','17:00','18:00','19:00','20:00'];__save()});
await p.goto('https://app.test/');await esc(1300);
await p.click('[data-act=tab][data-v=perfilmed]');await esc(900);
out.equipo=await T(()=>!!document.querySelector('#equipo')); ok(out.equipo,'no aparece "Tu equipo" en el perfil del médico');
out.calendario=await T(()=>[...document.querySelectorAll('#calendario a')].map(a=>a.textContent)); ok(out.calendario.includes('Google Calendar'),'no aparece el enlace para Google Calendar');
await p.fill('#eq-nombre','Laura');await p.click('[data-act=eqInvitar]');await esc(700);
out.share=await T(()=>[...document.querySelectorAll('#equipo .note a')].map(a=>a.href)); ok(out.share.some(h=>/wa\.me\/\?text=.*asistente%3D/.test(h)),'la invitación no trae WhatsApp con el enlace');
await foto('1-equipo');

await p.fill('#cal-url','https://calendar.google.com/calendar/ical/abc/private-xyz/basic.ics');await p.click('[data-act=calGuardar]');await esc(900);
out.calEstado=await T(()=>document.querySelector('#calendario .note')?.textContent); ok(/Conectado/.test(out.calEstado||''),'el calendario no queda conectado');
await foto('2-calendario');
const tok=await T(()=>__T.invs[0].token);
await p.click('[data-act=logout]');await esc(600);
// Asistente abre el enlace
await p.goto('https://app.test/?asistente='+tok);await esc(1500);
out.inv=await T(()=>document.querySelector('#view h1')?.textContent); ok(/Laura/.test(out.inv||''),'no se ve la invitación');
await foto('3-invitacion');
await p.click('[data-act=invCuenta][data-v=crear]');await esc(400);
out.sinRol=await T(()=>!document.querySelector('.rol-pick')); ok(out.sinRol,'la asistente ve el selector paciente/médico');
await p.fill('#a-mail','laura@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(1200);
out.rol=await T(()=>S.rol);
await p.click('[data-act=invAceptar]');await esc(1200);
out.recep=await T(()=>document.querySelector('#view h1')?.textContent+' | '+document.querySelector('#view p.muted')?.textContent);
ok(/Recepción/.test(out.recep)&&/Ana López/.test(out.recep),'la asistente no llega a Recepción con la agenda de la doctora');
await foto('4-recepcion');
await p.click('[data-act=rcAgendar]');await esc(500);
await p.fill('#rc-pac','Carla Teléfono');await p.fill('#rc-tel','5512345678');
await p.click('.sheet .slot:not([disabled])');await esc(300);
await foto('5-agendar');
await p.click('[data-act=rcGuardar]');await esc(1200);
out.lista=await T(()=>[...document.querySelectorAll('.recep-cita h3')].map(x=>x.textContent)); ok(out.lista.includes('Carla Teléfono'),'la cita de teléfono no aparece en Recepción');
out.wa=await T(()=>[...document.querySelectorAll('.recep-cita a')].some(a=>/wa\.me\/525512345678/.test(a.href))); ok(out.wa,'falta WhatsApp del paciente de teléfono');
out.tag=await T(()=>document.querySelector('.recep-cita .tag')?.textContent); ok(out.tag==='Consultorio','no se marca como Consultorio');
await foto('6-recepcion-con-cita');
// mover
await p.click('[data-act=rcMover]');await esc(400);await p.click('.sheet .slot:not([disabled]):not([aria-pressed=true])');await esc(200);await p.click('[data-act=rcGuardar]');await esc(1000);
out.movida=await T(()=>__T.citas.find(c=>c.paciente==='Carla Teléfono').hora);
await p.click('[data-act=logout]');await esc(600);
// médico ve historial
await p.goto('https://app.test/');await esc(1200);
await p.click('#cuentaBtn');await esc(200);await p.fill('#a-mail','dra@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(1200);
await p.click('[data-act=tab][data-v=perfilmed]');await esc(900);
out.hist=await T(()=>document.querySelector('#equipo details')?.textContent.replace(/\s+/g,' ')); ok(/Laura agendó a Carla/.test(out.hist||''),'el historial no muestra lo que hizo Laura');
out.asis=await T(()=>document.querySelector('#equipo .list')?.textContent.replace(/\s+/g,' ')); ok(/Laura/.test(out.asis||''),'Laura no aparece en el equipo');
console.log(JSON.stringify(out,null,1));console.log('errores:',errs);console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN');
await b.close();
