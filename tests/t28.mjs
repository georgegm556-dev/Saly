// Calificar: con una consulta ya atendida y sin opinión, se ofrece calificar en Inicio, en Mis citas y en el perfil del médico.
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

await T(()=>{const u=__T.perfiles[0].id,d=__T.doctores[0];const f=new Date(Date.now()-864e5).toISOString().slice(0,10);
  __T.citas.push({id:'ya1',user_id:u,doctor_id:d.id,fecha:f,hora:'11:00',modalidad:'Presencial',paciente:'María González',estado:'confirmada',precio:700,servicio:'Consulta general',origen:'app',asistencia_medico:'asistio',asistencia_paciente:'asistio',folio:'YA1',descuento:0});__save()});
await p.goto('https://app.test/');await esc(1500);
out.inicio=await T(()=>[...document.querySelectorAll('[data-act=opinar]')].map(b=>b.closest('.card')?.innerText||'').join(' | '));
ok(/¿Cómo te fue con Dra\. Ana López Ruiz\?/.test(out.inicio),'Inicio no invita a calificar');
await foto('cal-1-inicio');
await p.click('[data-act=tab][data-v=citas]');await esc(700);
out.citas=await T(()=>!!document.querySelector('.seg')&&!!document.querySelector('[data-act=opinar]'));
ok(out.citas,'Mis citas (Próximas) no invita a calificar');
await foto('cal-2-citas');
await p.click('[data-act=tab][data-v=descubrir]');await esc(600);
await p.click('[data-act=doctor]');await esc(900);
out.perfil=await T(()=>document.querySelector('.sheet [data-act=opinar]')?.textContent||'');
ok(/Calificar/.test(out.perfil),'el perfil del médico no tiene botón para calificar');
await p.evaluate(()=>document.querySelector('.sheet [data-act=opinar]').scrollIntoView({block:'center'}));await foto('cal-3-perfil');
await p.click('.sheet [data-act=opinar]');await esc(600);
out.hoja=await T(()=>S.sheet&&S.sheet.type);
ok(out.hoja==='opinar','el botón no abre la calificación');
await foto('cal-4-hoja');
console.log(JSON.stringify(out,null,1));console.log('errores:',errs);console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN');
await b.close();
