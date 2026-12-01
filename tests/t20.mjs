// Tarjeta Saly: sellos en Perfil, aplicar el 10% en una cita y verlo como médico.
// Uso: node tests/t20.mjs app/fuente.html   (usa tests/mock5.js como Supabase falso)
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname);
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'}).catch(()=>chromium.launch());
const out={};const errs=[];const fallos=[];const ok=(c,m)=>{if(!c) fallos.push(m)};
const ANCHO=Number(process.env.ANCHO||390), CAP=process.env.CAPTURAS, TEMA=process.env.TEMA||'light';
const ctx=await b.newContext({viewport:{width:ANCHO,height:ANCHO>=1100?900:844},colorScheme:TEMA,deviceScaleFactor:CAP?2:1});
const p=await ctx.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errs.push(e.message));
await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(AQUI+'/mock5.js','utf8'),contentType:'text/javascript'}));
const src=fs.readFileSync(process.argv[2],'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
await p.route('https://app.test/**',r=>r.fulfill({body:src,contentType:'text/html'}));
const T=(f,a)=>p.evaluate(f,a); const esc=ms=>p.waitForTimeout(ms);
const foto=async n=>{if(!CAP) return; fs.mkdirSync(CAP,{recursive:true}); await esc(500); await p.screenshot({path:`${CAP}/${ANCHO}-${TEMA}-${n}.png`,fullPage:false})};
await p.goto('https://app.test/');await esc(900);
// Médico
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.click('label.rol:has(input[value=medico])');
await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.fill('#d-nombre','Dra. Ana López Ruiz');await p.fill('#d-ced','12345678');await p.selectOption('#d-esp','Medicina General');
await p.fill('#d-uni','UNAM');await p.fill('#d-exp','10');await p.fill('#d-cons','Consultorio 304');await p.fill('#d-zona','Tlalpan');await p.fill('#d-dir','Calzada de Tlalpan 4000, Tlalpan, CDMX');
await p.fill('[name=sv-n]','Consulta general');await p.fill('[name=sv-p]','700');await p.check('#d-terms');await p.click('#donb-form button[type=submit]');await esc(700);
await T(()=>{const d=__T.doctores[0];d.verificado=true;d.tarjeta_ok=true;__save()});
await p.click('[data-act=tab][data-v=perfilmed]');await esc(400);await p.click('[data-act=logout]');await esc(500);
// Paciente: apagada no se ve
await p.goto('https://app.test/');await esc(900);
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.fill('#a-mail','maria@correo.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.fill('#o-nombre','María González');await p.check('#o-aviso');await p.click('#onbForm button[type=submit]');await esc(500);
await T(()=>{S.tab='perfil';render()});await esc(500);
out.apagada=await T(()=>!!document.querySelector('#tarjetaSaly'));
ok(!out.apagada,'la tarjeta se ve con la bandera apagada');
// Encender y dar 4 citas atendidas de la app
await T(()=>{const u=__T.perfiles[0].id,d=__T.doctores[0];__T.config_plataforma.push({clave:'lealtad_activa',valor:true});
  for(let i=0;i<4;i++){const f=new Date(Date.now()-(10+i*9)*864e5);const ymd=f.toISOString().slice(0,10);
    __T.citas.push({id:'v'+i,user_id:u,doctor_id:d.id,fecha:ymd,hora:'10:00',modalidad:'Presencial',paciente:'María González',estado:'confirmada',precio:700,servicio:'Consulta general',origen:'app',asistencia_medico:'asistio',folio:'V'+i,descuento:0})}__save()});
await p.goto('https://app.test/');await esc(1200);
await T(()=>{S.tab='perfil';render()});await esc(900);
out.tarjeta=await T(()=>{const t=document.querySelector('#tarjetaSaly');return t&&{on:t.querySelectorAll('.sello.on').length,total:t.querySelectorAll('.sello').length,sig:t.querySelector('.sellos+p')?.textContent,cupones:[...t.querySelectorAll('.cupones b')].map(x=>x.textContent)}});
ok(out.tarjeta&&out.tarjeta.on===4&&out.tarjeta.total===10,'la tarjeta no muestra 4 de 10 sellos');
ok(out.tarjeta&&/5 sellos/.test(out.tarjeta.sig),'no dice el siguiente beneficio');
ok(out.tarjeta&&out.tarjeta.cupones.includes('10% en tu siguiente consulta')&&out.tarjeta.cupones.length===1,'falta el cupón de consulta');
await foto('1-tarjeta');
// Reservar y aplicar el 10% en la pantalla de confirmación
await p.click('[data-act=tab][data-v=descubrir]');await esc(300);await p.fill('#q','Ana López');await esc(300);
await p.click('.doc:has-text("Ana López") .doc-hit');await esc(500);await p.click('.sheet .slot:not([disabled])');await p.click('#ctaDoc');await esc(300);
await p.click('[data-act=confirmar]');await esc(800);
out.ofrece=await T(()=>document.querySelector('.sheet .cupon-box')?.textContent);
ok(/630/.test(out.ofrece||''),'no ofrece el 10% al confirmar ($630)');
await foto('2-confirmada-oferta');
await p.click('.sheet [data-act=usarCupon]');await esc(800);
out.total=await T(()=>[...document.querySelectorAll('.sheet dt')].find(x=>x.textContent==='Total')?.nextElementSibling.textContent);
out.sinOferta=await T(()=>!document.querySelector('.sheet .cupon-box'));
ok(/630/.test(out.total||'')&&out.sinOferta,'el total no se actualizó a $630');
await foto('3-aplicado');
await p.click('[data-act=verCitas]');await esc(600);
out.pago=await T(()=>[...document.querySelectorAll('.cita dt')].find(x=>x.textContent==='Pago')?.nextElementSibling.textContent);
ok(/630/.test(out.pago||'')&&/Tarjeta Saly/.test(out.pago||''),'Mis citas no muestra el precio con descuento');
out.otraOferta=await T(()=>document.querySelectorAll('.cita .cupon-box').length);
// Médico ve cuánto cobrar
await T(()=>{S.tab='perfil';render()});await esc(300);await p.click('[data-act=logout]');await esc(500);
await p.goto('https://app.test/');await esc(900);
await p.click('#cuentaBtn');await esc(200);await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(900);
out.doc=await T(()=>[...document.querySelectorAll('.cita p.small.muted')].map(x=>x.textContent).find(t=>/Tarjeta Saly/.test(t)));
ok(/\$630/.test(out.doc||'')&&/acredita \$70/.test(out.doc||''),'el médico no ve el descuento que le acredita Saly');
await foto('4-medico');
console.log(JSON.stringify(out,null,1));console.log('errores:',errs);console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN');
await b.close();
