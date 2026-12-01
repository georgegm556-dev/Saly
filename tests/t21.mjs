// Membresía: agenda preferente (14 vs 60 días), 20% en e-books y credencial con QR verificable.
// Uso: node tests/t21.mjs app/fuente.html
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname);
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'}).catch(()=>chromium.launch());
const out={};const errs=[];const fallos=[];const ok=(c,m)=>{if(!c) fallos.push(m)};
const ANCHO=Number(process.env.ANCHO||390), CAP=process.env.CAPTURAS, TEMA=process.env.TEMA||'light';
const ctx=await b.newContext({viewport:{width:ANCHO,height:844},colorScheme:TEMA,deviceScaleFactor:CAP?2:1});
const p=await ctx.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errs.push(e.message));
await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(AQUI+'/mock5.js','utf8'),contentType:'text/javascript'}));
await p.route('**/qrcode.min.js',r=>r.fulfill({body:'window.QRCode=function(el,o){const c=document.createElement("canvas");c.width=o.width;c.height=o.height;c.dataset.text=o.text;el.appendChild(c)};window.QRCode.CorrectLevel={M:0};',contentType:'text/javascript'}));
const src=fs.readFileSync(process.argv[2],'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
await p.route('https://app.test/**',r=>r.fulfill({body:src,contentType:'text/html'}));
const T=(f,a)=>p.evaluate(f,a); const esc=ms=>p.waitForTimeout(ms);
const foto=async n=>{if(!CAP) return; fs.mkdirSync(CAP,{recursive:true}); await esc(500); await p.screenshot({path:`${CAP}/${ANCHO}-${TEMA}-${n}.png`})};
await p.goto('https://app.test/');await esc(900);
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.click('label.rol:has(input[value=medico])');
await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.fill('#d-nombre','Dra. Ana López Ruiz');await p.fill('#d-ced','12345678');await p.selectOption('#d-esp','Medicina General');
await p.fill('#d-uni','UNAM');await p.fill('#d-exp','10');await p.fill('#d-cons','Consultorio 304');await p.fill('#d-zona','Tlalpan');await p.fill('#d-dir','Calzada de Tlalpan 4000, Tlalpan, CDMX');
await p.fill('[name=sv-n]','Consulta general');await p.fill('[name=sv-p]','700');await p.check('#d-terms');await p.click('#donb-form button[type=submit]');await esc(700);
await T(()=>{const d=__T.doctores[0];d.verificado=true;d.tarjeta_ok=true;d.dias=[0,1,2,3,4,5,6];__save()});
await p.click('[data-act=tab][data-v=perfilmed]');await esc(400);await p.click('[data-act=logout]');await esc(500);
await p.goto('https://app.test/');await esc(900);
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.fill('#a-mail','maria@correo.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.fill('#o-nombre','María González');await p.check('#o-aviso');await p.click('#onbForm button[type=submit]');await esc(500);
const dias=async()=>{await p.click('[data-act=tab][data-v=descubrir]');await esc(200);await p.fill('#q','Ana López');await esc(300);await p.click('.doc:has-text("Ana López") .doc-hit');await esc(500);
  const r=await T(()=>({n:document.querySelectorAll('.sheet .day').length,nota:[...document.querySelectorAll('.sheet p.small')].map(x=>x.textContent).find(t=>/60 días|Agenda preferente/.test(t))}));await p.click('[data-act=close]').catch(()=>{});await esc(200);return r};
out.sin=await dias();
ok(out.sin.n===14&&/60 días antes/.test(out.sin.nota||''),'sin membresía no muestra 14 días con la invitación');
out.ebookSin=await T(()=>{S.tab='salud';render();return document.querySelector('.eb-precio')?.textContent});
// Activar membresía en el mock
await T(()=>{const x=__T.perfiles[0];Object.assign(x,{plan:'individual',plan_estado:'active',socio:'HD-123456',renovacion:new Date(Date.now()+20*864e5).toISOString(),credencial:'0b7d9100-1111-4222-8333-444455556666'});__save()});
await p.goto('https://app.test/');await esc(1200);
out.con=await dias();
ok(out.con.n===60&&/Agenda preferente/.test(out.con.nota||''),'el socio no ve 60 días');
out.ebookCon=await T(()=>{S.tab='salud';render();return document.querySelector('.eb-precio')?.textContent});
ok(/\$99/.test(out.ebookCon)&&/\$79/.test(out.ebookCon),'el e-book de $99 no muestra $79 para socios');
await T(()=>{S.tab='membresia';render()});await esc(600);
out.qr=await T(()=>document.querySelector('#qrCred canvas')?.dataset.text);
ok(/\?credencial=0b7d9100-1111-4222-8333-444455556666$/.test(out.qr||''),'el QR no lleva el enlace de verificación');
out.beneficios=await T(()=>[...document.querySelectorAll('.plan li')].map(x=>x.textContent));
await foto('1-credencial');
// Página de verificación (sin sesión, como la vería el laboratorio)
const p2=await (await b.newContext({viewport:{width:ANCHO,height:844},colorScheme:TEMA,deviceScaleFactor:CAP?2:1})).newPage(); p2.on('pageerror',e=>errs.push(e.message));
await p2.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(AQUI+'/mock5.js','utf8'),contentType:'text/javascript'}));
await p2.route('https://app.test/**',r=>r.fulfill({body:src,contentType:'text/html'}));
await p2.goto('https://app.test/');await p2.evaluate(m=>sessionStorage.setItem('mockdb',m),await T(()=>sessionStorage.getItem('mockdb')));
await p2.goto('https://app.test/?credencial=0b7d9100-1111-4222-8333-444455556666');await p2.waitForTimeout(1000);
out.verif=await p2.evaluate(()=>document.querySelector('.verif')?.textContent.replace(/\s+/g,' '));
ok(/Membresía vigente/.test(out.verif||'')&&/María G\./.test(out.verif)&&!/correo\.com/.test(out.verif),'la verificación no muestra vigente / nombre corto o filtra el correo');
if(CAP){await p2.waitForTimeout(400);await p2.screenshot({path:`${CAP}/${ANCHO}-${TEMA}-2-verificacion.png`})}
await p2.goto('https://app.test/?credencial=00000000-0000-4000-8000-000000000000');await p2.waitForTimeout(800);
out.falsa=await p2.evaluate(()=>document.querySelector('.verif h1')?.textContent);
ok(out.falsa==='Credencial no encontrada','un código inventado no se rechaza');
console.log(JSON.stringify(out,null,1));console.log('errores:',errs);console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN');
await b.close();
