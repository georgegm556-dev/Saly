// Puntos Saly: animación al ganar, mini tarjeta en Inicio, canje, aviso al agendar, aplicar el 10% en una cita y verlo como médico.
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
await p.evaluate(()=>altaIr(1));await p.fill('#d-nombre','Dra. Ana López Ruiz');await p.fill('#d-ced','12345678');await p.selectOption('#d-esp','Medicina General');
await p.fill('#d-uni','UNAM');await p.fill('#d-exp','10');await p.evaluate(()=>altaIr(3));await p.fill('#d-cons','Consultorio 304');await p.fill('#d-zona','Tlalpan');await p.fill('#d-dir','Calzada de Tlalpan 4000, Tlalpan, CDMX');
await p.evaluate(()=>altaIr(4));await p.fill('[name=sv-n]','Consulta general');await p.fill('[name=sv-p]','700');await p.evaluate(()=>altaIr(4));await p.check('#d-terms');await p.click('#donb-form button[type=submit]');await esc(700);
await T(()=>{const d=__T.doctores[0];d.verificado=true;d.tarjeta_ok=true;__save()});
await p.click('[data-act=tab][data-v=perfilmed]');await esc(400);await p.click('[data-act=logout]');await esc(500);
// Paciente: apagada no se ve
await p.goto('https://app.test/');await esc(900);
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.fill('#a-mail','maria@correo.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.fill('#o-nombre','María González');await p.check('#o-aviso');await p.click('#onbForm button[type=submit]');await esc(500);
await T(()=>{S.tab='perfil';render()});await esc(500);
out.apagada=await T(()=>!!document.querySelector('#tarjetaSaly')||!!document.querySelector('#puntosMini:not([hidden])'));
ok(!out.apagada,'los puntos se ven con la bandera apagada');
// Encender y dar 3 citas atendidas de la app
const citas=n=>T(n=>{const u=__T.perfiles[0].id,d=__T.doctores[0];
  for(let i=0;i<n;i++){const k=__T.citas.length;const f=new Date(Date.now()-(10+k*9)*864e5);const ymd=f.toISOString().slice(0,10);
    __T.citas.push({id:'v'+k,user_id:u,doctor_id:d.id,fecha:ymd,hora:'10:00',modalidad:'Presencial',paciente:'María González',estado:'confirmada',precio:700,servicio:'Consulta general',origen:'app',asistencia_medico:'asistio',folio:'V'+k,descuento:0})}__save()},n);
await T(()=>{__T.config_plataforma.push({clave:'lealtad_activa',valor:true});__save()}); await citas(9);
await p.goto('https://app.test/');await esc(2200);
out.pop1=await T(()=>{const w=document.querySelector('.pts-pop');return w&&{n:w.querySelector('#ptsN').textContent,t:w.innerText}});
ok(out.pop1&&out.pop1.n==='90','no aparece la animación +90 puntos');
await foto('0-animacion');
await p.click('[data-act=ptsCerrar]');await esc(300);
out.mini=await T(()=>document.querySelector('#puntosMini')?.innerText);
ok(/90 puntos Saly/.test(out.mini||'')&&/Te faltan 10 para 10% en tu próxima consulta/.test(out.mini||''),'la mini tarjeta de Inicio no dice 90 puntos / faltan 10');
await foto('1-inicio');
// una consulta más: animación +100 y ya puede canjear
await citas(1);
await p.goto('https://app.test/');await esc(2200);
out.pop2=await T(()=>{const w=document.querySelector('.pts-pop');return w&&{n:w.querySelector('#ptsN').textContent,t:w.innerText}});
ok(out.pop2&&out.pop2.n==='10'&&/Dra. Ana López Ruiz/.test(out.pop2.t)&&/Ya puedes canjear/.test(out.pop2.t),'la animación de la nueva consulta no dice +10 / el médico / ya puedes canjear');
await foto('2-animacion-100');
await p.click('.pts-pop [data-act=verPuntos]');await esc(900);
out.card=await T(()=>{const t=document.querySelector('#tarjetaSaly');return t&&{num:t.querySelector('.pc-num').textContent,canjear:[...t.querySelectorAll('[data-act=canjear]')].map(b=>b.dataset.v),pronto:t.querySelectorAll('.premio.pronto').length}});
ok(out.card&&out.card.num==='100'&&out.card.canjear.join()==='consulta10'&&out.card.pronto===2,'la tarjeta no muestra 100 puntos con "Canjear" en 10% de consulta');
await foto('3-perfil');
await p.click('#tarjetaSaly [data-act=canjear][data-v=consulta10]');await esc(200);await p.click('#tarjetaSaly [data-act=canjear][data-v=consulta10]');await esc(900);
out.trasCanje=await T(()=>{const t=document.querySelector('#tarjetaSaly');return t&&{num:t.querySelector('.pc-num').textContent,premios:[...t.querySelectorAll('.cupones b')].map(x=>x.textContent)}});
ok(out.trasCanje&&out.trasCanje.num==='0'&&out.trasCanje.premios.includes('10% en tu próxima consulta'),'el canje no dejó 0 puntos y el premio en "Tus premios"');
await p.evaluate(()=>document.querySelector('#tarjetaSaly details').open=true);
await foto('4-canjeado');
out.camino=await T(()=>document.querySelectorAll('#tarjetaSaly .camino-m').length);
ok(out.camino===10,'no aparece el camino de 10 monedas');
await p.click('#tarjetaSaly [data-act=puntosDemo]');await esc(700);
out.demo=[];for(let i=0;i<3;i++){out.demo.push(await T(()=>document.querySelector('.sheet .demo-esc h3')?.textContent));await esc(i===1?2900:1500);await foto('6-demo-'+(i+1));if(i<2){await p.click('.sheet-foot .btn-primary');await esc(400)}}
ok(out.demo.length===3&&/Agenda/.test(out.demo[0])&&/10 puntos/.test(out.demo[1])&&/Canjéalos/.test(out.demo[2]),'el ejemplo animado no muestra los 3 pasos');
await p.click('.sheet-foot .btn-primary');await esc(400);
ok(await T(()=>!S.sheet),'"¡Entendido!" no cierra el ejemplo');
// Reservar y aplicar el 10% en la pantalla de confirmación
await p.click('[data-act=tab][data-v=descubrir]');await esc(300);await p.fill('#q','Ana López');await esc(300);
await p.click('.dc:has-text("Ana López") .dc-abrir');await esc(500);await p.click('.sheet .slot:not([disabled])');await p.click('#ctaDoc');await esc(300);
out.aviso=await T(()=>document.querySelector('.sheet .pts-note')?.textContent);
ok(/te suma 10 puntos Saly/.test(out.aviso||''),'al confirmar no avisa que la consulta suma 10 puntos');
await foto('5-aviso-agendar');
await p.click('[data-act=confirmar]');await esc(800);
out.ofrece=await T(()=>document.querySelector('.sheet .cupon-box')?.textContent);
ok(/630/.test(out.ofrece||'')&&/ahorra \$70/.test(out.ofrece||''),'no ofrece el ahorro de $70 al confirmar ($630)');
await foto('2-confirmada-oferta');
await p.click('.sheet [data-act=usarCupon]');await esc(800);
out.total=await T(()=>[...document.querySelectorAll('.sheet dt')].find(x=>/^(Total|Importe)$/.test(x.textContent))?.nextElementSibling.textContent);
out.sinOferta=await T(()=>!document.querySelector('.sheet .cupon-box'));
ok(/630/.test(out.total||'')&&out.sinOferta,'el total no se actualizó a $630');
await foto('3-aplicado');
await p.click('[data-act=verCitas]');await esc(600);
out.pago=await T(()=>[...document.querySelectorAll('.cita dt')].find(x=>x.textContent==='Pago')?.nextElementSibling.textContent);
out.avisoOpinar=await T(()=>[...document.querySelectorAll('.cita')].map(x=>x.innerText).find(t=>/podrás calificar/.test(t))||'');
ok(/Después de tu consulta podrás calificar a Dra\. Ana López Ruiz/.test(out.avisoOpinar),'la cita próxima no avisa que podrá calificar después');
await foto('7-cita-aviso-opinar');
ok(/630/.test(out.pago||'')&&/puntos Saly/.test(out.pago||''),'Mis citas no muestra el precio con descuento');
out.otraOferta=await T(()=>document.querySelectorAll('.cita .cupon-box').length);
// Médico ve cuánto cobrar
await T(()=>{S.tab='perfil';render()});await esc(300);await p.click('[data-act=logout]');await esc(500);
await p.goto('https://app.test/');await esc(900);
await p.click('#cuentaBtn');await esc(200);await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(900);
out.dc=await T(()=>[...document.querySelectorAll('.cita p.small.muted')].map(x=>x.textContent).find(t=>/puntos Saly/.test(t)));
ok(/\$630/.test(out.dc||'')&&/acredita \$70/.test(out.dc||''),'el médico no ve el descuento que le acredita Saly');
await foto('4-medico');
console.log(JSON.stringify(out,null,1));console.log('errores:',errs);console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN');
await b.close();
