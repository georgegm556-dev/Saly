// Perfil verificado del paciente (actualización 22): tarjeta en Perfil, hoja con foto, celular y nacimiento,
// +10 puntos una sola vez, insignia, y el médico ve "Verificado" y la foto en su agenda.
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname);
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
const out={};const errs=[];const fallos=[];const ok=(c,m)=>{if(!c) fallos.push(m)};
const CAP=process.env.CAPTURAS;
const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:CAP?2:1});
const p=await ctx.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errs.push(e.message));
await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(AQUI+'/mock5.js','utf8'),contentType:'text/javascript'}));
const src=fs.readFileSync(process.argv[2],'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
await p.route('https://app.test/**',r=>r.fulfill({body:src,contentType:'text/html'}));
const T=(f,a)=>p.evaluate(f,a); const esc=ms=>p.waitForTimeout(ms);
const foto=async n=>{if(!CAP) return; fs.mkdirSync(CAP,{recursive:true}); await esc(400); await p.screenshot({path:`${CAP}/${n}.png`})};
await p.goto('https://app.test/');await esc(1300);
// Médico
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.click('label.rol:has(input[value=medico])');
await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.evaluate(()=>altaIr(1));await p.fill('#d-nombre','Dra. Ana López Ruiz');await p.fill('#d-ced','12345678');await p.selectOption('#d-esp','Medicina General');
await p.fill('#d-uni','UNAM');await p.fill('#d-exp','10');await p.evaluate(()=>altaIr(3));await p.fill('#d-cons','Consultorio 304');await p.fill('#d-zona','Tlalpan');await p.fill('#d-dir','Calzada de Tlalpan 4000, Tlalpan, CDMX');
await p.evaluate(()=>altaIr(4));await p.fill('[name=sv-n]','Consulta general');await p.fill('[name=sv-p]','700');await p.evaluate(()=>altaIr(4));await p.check('#d-terms');await p.click('#donb-form button[type=submit]');await esc(700);
await T(()=>{const d=__T.doctores[0];d.verificado=true;d.tarjeta_ok=true;d.identidad_ok=true;d.dias=[0,1,2,3,4,5,6];d.horas=['10:00','11:00'];
  __T.config_plataforma.push({clave:'lealtad_activa',valor:true});__save()});
await p.click('[data-act=tab][data-v=perfilmed]');await esc(400);await p.click('[data-act=logout]');await esc(500);
// Paciente
await p.goto('https://app.test/');await esc(900);
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.fill('#a-mail','maria@correo.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.fill('#o-nombre','María');await p.check('#o-aviso');await p.click('#onbForm button[type=submit]');await esc(600);
await p.click('[data-act=tab][data-v=perfil]');await esc(900);
out.tarjeta=await T(()=>document.querySelector('.verif-card')?.innerText||'');
ok(/Verifica tu perfil/.test(out.tarjeta)&&/\+10/.test(out.tarjeta),'Perfil no muestra la tarjeta "Verifica tu perfil" con +10 puntos');
out.notaPuntos=await T(()=>document.querySelectorAll('#view [data-act=verificar]').length);ok(out.notaPuntos===1,'la invitación a verificarse falta o sale dos veces: '+out.notaPuntos);
await foto('ver-1-perfil');
await p.click('.verif-card');await esc(600);
ok(await T(()=>/Verifica tu perfil/.test(document.querySelector('.sheet')?.innerText||'')),'no abre la hoja de verificación');
await foto('ver-2-hoja');
// Sin foto: avisa
await p.click('[data-act=guardarVerif]');await esc(300);
out.sinFoto=await T(()=>document.querySelector('.toast, #toast')?.innerText||'');ok(/foto/i.test(out.sinFoto),'sin foto no avisa: '+out.sinFoto);
await p.setInputFiles('#v-foto',AQUI+'/cara.png');await esc(700);
ok(await T(()=>!!document.querySelector('#vFotoPrev img')),'no se ve la vista previa de la foto');
// Nombre sin apellido: avisa
await p.fill('#v-tel','5512345678');await p.fill('#v-nac','1992-03-14');
await p.click('[data-act=guardarVerif]');await esc(300);
out.sinApellido=await T(()=>document.querySelector('.toast, #toast')?.innerText||'');ok(/apellido/i.test(out.sinApellido),'nombre sin apellido no avisa: '+out.sinApellido);
await p.fill('#v-nom','María González');await foto('ver-3-hoja-llena');
await p.click('[data-act=guardarVerif]');await esc(1600);
out.pop=await T(()=>document.querySelector('.pts-pop')?.innerText||'');
ok(/\+\s*10\s*puntos/.test(out.pop.replace(/\n/g,' '))&&/verificar tu perfil/i.test(out.pop),'no aparece "+10 puntos · Por verificar tu perfil": '+out.pop);
await esc(900);await foto('ver-4-puntos');
await p.click('[data-act=ptsCerrar]');await esc(400);
out.perfil=await T(()=>({tag:document.querySelector('.verif-tag')?.innerText||'',card:!!document.querySelector('.verif-card'),foto:!!document.querySelector('.avatar.lg img'),
  bd:__T.perfiles[0].verificado_en!=null, pts:document.querySelector('.pc-num')?.dataset.cuenta}));
ok(/Perfil verificado/.test(out.perfil.tag),'no sale la insignia "Perfil verificado"');ok(!out.perfil.card,'la tarjeta de invitación sigue visible');
ok(out.perfil.foto,'el avatar no muestra la foto');ok(out.perfil.bd,'no quedó verificado en la base');ok(out.perfil.pts==='10','los puntos no son 10: '+out.perfil.pts);
await p.evaluate(()=>scrollTo(0,0));await foto('ver-5-perfil-verificado');
// Abrirla otra vez y volver a verificar no da más puntos
await p.click('.verif-tag');await esc(500);await p.click('[data-act=guardarVerif]');await esc(1200);
out.otraVez=await T(()=>({pop:!!document.querySelector('.pts-pop'),pts:document.querySelector('.pc-num')?.dataset.cuenta}));
ok(!out.otraVez.pop&&out.otraVez.pts==='10','verificar otra vez dio puntos extra');
// Agenda una cita para ella y otra para su hijo
await T(async()=>{const d=__T.doctores[0],sv=d.servicios[0];const f=new Date(Date.now()+2*864e5).toISOString().slice(0,10);
  await S.sb.rpc('reservar_cita',{p_doctor:d.id,p_servicio:sv.id,p_fecha:f,p_hora:'10:00',p_modalidad:'Presencial',p_paciente:'María González',p_idem:'v1'});
  await S.sb.rpc('reservar_cita',{p_doctor:d.id,p_servicio:sv.id,p_fecha:f,p_hora:'11:00',p_modalidad:'Presencial',p_paciente:'Mateo González',p_idem:'v2'})});
await p.click('[data-act=tab][data-v=perfil]');await esc(300);await p.click('[data-act=logout]');await esc(500);
// El médico ve "Verificado" y la foto (solo en la cita de ella)
await p.goto('https://app.test/');await esc(900);
await p.click('#cuentaBtn');await esc(200);await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(1500);
out.agenda=await T(()=>[...document.querySelectorAll('article.cita')].map(a=>({n:a.querySelector('h3')?.textContent,v:!!a.querySelector('.pac-verif'),f:!!a.querySelector('.pac-foto')})));
const ella=out.agenda.find(x=>x.n==='María González'),hijo=out.agenda.find(x=>x.n==='Mateo González');
ok(ella&&ella.v&&ella.f,'el médico no ve "Verificado" y la foto en la cita de María');
ok(hijo&&hijo.v&&!hijo.f,'la cita del hijo debe decir Verificado sin la foto de la mamá');
await p.locator('article.cita').first().scrollIntoViewIfNeeded();await foto('ver-6-agenda');
console.log(JSON.stringify(out,null,1));console.log('errores:',errs);console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN');
await b.close();
