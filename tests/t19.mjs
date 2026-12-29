// Fase 1 del rediseño: mismo servicio y precio de tarjeta a resumen, demo reconocible, política de cancelación,
// estados de cita separados, videollamada sin promesas y anticipo confirmado solo por el servidor.
// Uso: node tests/t19.mjs app/fuente.html   (usa tests/mock5.js como Supabase falso)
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
await foto('1-inicio-demo');

// --- B: sin médicos inventados (dic 2026): si no hay nadie publicado, se dice
out.demo=await T(()=>({tarjetas:document.querySelectorAll('.dc,.his').length,ejemplos:/ejemplo|demo/i.test(document.querySelector('main').innerText),txt:document.querySelector('#results').innerText.replace(/\s+/g,' ').slice(0,90)}));
ok(out.demo.tarjetas===0&&!out.demo.ejemplos,'aparecen médicos de ejemplo en la app de verdad');

// --- Médico real con certificado barato primero y consulta después
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.click('label.rol:has(input[value=medico])');
await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.evaluate(()=>altaIr(1));await p.fill('#d-nombre','Dra. Ana López Ruiz');await p.fill('#d-ced','12345678');await p.selectOption('#d-esp','Medicina General');
await p.fill('#d-uni','UNAM');await p.fill('#d-exp','10');await p.evaluate(()=>altaIr(3));await p.fill('#d-cons','Consultorio 304');await p.fill('#d-zona','Tlalpan');await p.fill('#d-dir','Calzada de Tlalpan 4000, Tlalpan, CDMX');
await p.evaluate(()=>altaIr(4));await p.fill('[name=sv-n]','Consulta general');await p.fill('[name=sv-p]','650');await p.evaluate(()=>altaIr(4));await p.check('#d-terms');await p.click('#donb-form button[type=submit]');await esc(700);
await T(()=>{const d=__T.doctores[0];d.verificado=true;d.tarjeta_ok=true;d.modos=['Presencial','Videoconsulta'];
  d.servicios=[{id:'s9',n:'Certificado médico',p:350,min:15},{...d.servicios[0],id:'s0',n:'Consulta general',p:650}];__save()});
await p.click('[data-act=tab][data-v=perfilmed]');await esc(400);await p.click('[data-act=logout]');await esc(500);
await p.goto('https://app.test/');await esc(900);
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.fill('#a-mail','maria@correo.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.fill('#o-nombre','María González');await p.check('#o-aviso');await p.click('#onbForm button[type=submit]');await esc(500);
await p.fill('#q','Ana López');await esc(300);

// --- A: mismo servicio y precio en tarjeta, ficha y resumen
const tarjeta=await T(()=>document.querySelector('.dc:not(:has(.demo-nota)) .dc-serv')?.textContent);
await p.click('.dc:has-text("Ana López") .dc-abrir');await esc(500);
await foto('2-ficha-real');
const ficha=await T(()=>({precio:document.querySelector('#docPrice')?.textContent,sel:document.querySelector('.serv.on b')?.textContent}));
await p.click('.sheet .slot:not([disabled])');await p.click('#ctaDoc');await esc(300);
const resumen=await T(()=>({serv:document.querySelector('.sheet .cf-res .cf-det')?.textContent,pago:document.querySelector('.sheet .pago-box p')?.textContent,total:document.querySelector('.sheet .price')?.textContent,politica:document.querySelector('.sheet .pago-box')?.textContent}));
out.precio={tarjeta,ficha,resumen};
await foto('3-resumen');
ok(/Consulta general/.test(tarjeta)&&/650/.test(tarjeta),'la tarjeta no muestra la consulta de $650');
ok(/650/.test(ficha.precio)&&ficha.sel==='Consulta general','la ficha cambió de servicio o precio');
ok(/^Consulta general/.test(resumen.serv||'')&&/650/.test(resumen.total)&&/650/.test(resumen.pago||''),'el resumen no coincide con la tarjeta');
ok(/sin costo hasta la hora de la cita/.test(resumen.politica||''),'el resumen no dice hasta cuándo se puede cancelar');
await p.click('[data-act=confirmar]');await esc(500);
out.listoSinAnticipo=await T(()=>document.querySelector('.hero-ok h2')?.textContent);
await p.click('[data-act=close]').catch(()=>{});await esc(200);

// --- E: videollamada sin promesa de sala
await T(()=>{S.citas.push({...S.citas[0],id:'vid1',folio:'VID1',modalidad:'Videoconsulta'});S.citasTab='proximas';S.tab='citas';render()});await esc(300);
out.video=await T(()=>[...document.querySelectorAll('.cita')].map(c=>[...c.querySelectorAll('dt')].find(x=>x.textContent==='Acceso')?.nextElementSibling.textContent).filter(Boolean)[0]);
ok(!/15 min/.test(out.video||'')&&/enlace/.test(out.video||''),'la videollamada promete algo que no existe');

// --- D: estados sin "Completada" por reloj; reseña solo con evidencia
await T(()=>{const ayer=new Date(Date.now()-864e5).toISOString().slice(0,10);const base={...S.citas[0],fecha:ayer,hora:'10:00',estado:'confirmada'};
  S.citas.push({...base,id:'e1',folio:'E1'},{...base,id:'e2',folio:'E2',asistenciaMedico:'asistio'},{...base,id:'e3',folio:'E3',asistenciaPaciente:'asistio',asistenciaMedico:'no_asistio'},{...base,id:'e4',folio:'E4',asistenciaMedico:'no_asistio'});
  S.citasTab='historial';render()});await esc(300);
await foto('4-estados');
out.estados=await T(()=>[...document.querySelectorAll('.cita')].map(c=>({folio:[...c.querySelectorAll('dt')].find(x=>x.textContent==='Folio')?.nextElementSibling.textContent,estado:c.querySelector('.cita-when .tag')?.textContent,opinar:!!c.querySelector('[data-act=opinar]'),pregunta:!!c.querySelector('[data-act=pacAsis]')})));
const E=Object.fromEntries(out.estados.map(x=>[x.folio,x]));
ok(E.E1&&E.E1.estado==='Por confirmar asistencia'&&!E.E1.opinar,'una cita pasada sin evidencia aparece como atendida o deja opinar');
ok(E.E2&&E.E2.estado==='Atendida'&&(E.E2.opinar||E.E2.pregunta),'una cita con asistencia confirmada no aparece como atendida');
ok(E.E3&&E.E3.estado==='En revisión','un desacuerdo de asistencia no aparece en revisión');
ok(E.E4&&E.E4.estado==='No realizada'&&!E.E4.opinar,'una cita no realizada deja opinar');
await T(()=>{S.citas=S.citas.filter(c=>!['e1','e2','e3','e4','vid1'].includes(c.id));render()});

// --- C + F: anticipo encendido
await T(()=>{__T.config_plataforma.push({clave:'anticipo_activo',valor:true},{clave:'anticipo_monto',valor:200});__save()});
await p.goto('https://app.test/');await esc(1000);
await p.fill('#q','Ana López');await esc(300);
await p.locator('.dc:has-text("Ana López") [data-act=rapido]:visible').first().click();await esc(300);
out.notaAnticipo=await T(()=>[...document.querySelectorAll('.sheet .note,.sheet .pago-box')].map(n=>n.textContent).find(t=>/anticipo/.test(t)));
ok(/Cancela hasta el .*\d{2}:\d{2}|menos de 24 horas/.test(out.notaAnticipo||''),'la nota del anticipo no muestra la fecha límite exacta');
out.politica3dias=await T(()=>{const f=new Date(Date.now()+3*864e5).toISOString().slice(0,10);return politicaTxt({fecha:f,hora:'10:00',anticipo:200,precio:650})});
ok(/^Cancela hasta el \S+ \d+ \S+, 10:00 y te devolvemos el anticipo de \$200/.test(out.politica3dias),'con más de 24 h no muestra la fecha límite exacta');
await p.click('[data-act=confirmar]');await esc(500);
await foto('5-anticipo-pendiente');
out.trasReservar=await T(()=>({titulo:document.querySelector('.sheet .hero-ok h2')?.textContent,kv:[...document.querySelectorAll('.sheet dt')].map(x=>x.textContent+'='+x.nextElementSibling.textContent)}));
ok(!/Listo|confirmada!/.test(out.trasReservar.titulo||'')&&/no está confirmada/.test(out.trasReservar.titulo||''),'muestra éxito antes de pagar el anticipo');
const kv=Object.fromEntries(out.trasReservar.kv.map(x=>x.split('=')));
const num=t=>Number(String(t||'').replace(/[^0-9.]/g,''));
ok(num(kv['Anticipo hoy'])+num(kv['Saldo en consulta'])===num(kv['Total']),'anticipo + saldo no suma el total');
const citaId=await T(()=>(S.sheet&&S.sheet.citaId)||__T.citas[__T.citas.length-1].id);
await T(()=>__save());
// Volver de Stripe no confirma: queda "Pago en proceso" hasta que el servidor marque pagado
await p.goto('https://app.test/?anticipo=ok&cita='+citaId);await esc(1200);
await T(()=>{S.tab='citas';S.citasTab='proximas';render()});await esc(300);
out.trasStripe=await T(id=>{const c=[...document.querySelectorAll('.cita')].find(x=>x.querySelector('[data-act=cancelar]')?.dataset.v===id);return {estado:c?.querySelector('.cita-when .tag')?.textContent,aviso:c?.querySelector('.confirm-box')?.textContent.trim().slice(0,45)}},citaId);
await foto('6-pago-en-proceso');
ok(out.trasStripe.estado==='Pago en proceso','al volver de Stripe se da por pagado sin confirmación del servidor');
await T(id=>{__T.citas.find(c=>c.id===id).anticipo_estado='pagado';__save();ST.refresh('citas')},citaId);await esc(600);
out.trasWebhook=await T(id=>{const c=[...document.querySelectorAll('.cita')].find(x=>x.querySelector('[data-act=cancelar]')?.dataset.v===id);return {estado:c?.querySelector('.cita-when .tag')?.textContent,nota:c?.querySelector('.note')?.textContent,pago:[...c.querySelectorAll('dt')].find(x=>x.textContent==='Pago')?.nextElementSibling.textContent}},citaId);
await foto('7-pago-confirmado');
ok(!out.trasWebhook.estado&&/Pago confirmado/.test(out.trasWebhook.nota||''),'no se confirma tras el pago del servidor');

console.log(JSON.stringify(out,null,1));
console.log('ERRS',errs);
console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN');
await b.close();
process.exit(fallos.length||errs.length?1:0);
