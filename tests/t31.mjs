// Varios consultorios (actualización 24): el médico registra un segundo consultorio con sus días y horario,
// no deja que se crucen, el paciente ve "Dónde atiende", los horarios agrupados por consultorio,
// y la cita guarda y muestra el lugar correcto.
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname);
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
const out={};const errs=[];const fallos=[];const ok=(c,m)=>{if(!c) fallos.push(m)};
const CAP=process.env.CAPTURAS;
const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:CAP?2:1});
const p=await ctx.newPage();p.setDefaultTimeout(8000);{const d=new Date();d.setHours(8,0,0,0);await p.clock.setSystemTime(d)}p.on('pageerror',e=>errs.push(e.message));
await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(AQUI+'/mock5.js','utf8'),contentType:'text/javascript'}));
const src=fs.readFileSync(process.argv[2],'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
await p.route('https://app.test/**',r=>r.fulfill({body:src,contentType:'text/html'}));
const T=(f,a)=>p.evaluate(f,a); const esc=ms=>p.waitForTimeout(ms);
const foto=async n=>{if(!CAP) return; fs.mkdirSync(CAP,{recursive:true}); await esc(400); await p.screenshot({path:`${CAP}/${n}.png`})};
await p.goto('https://app.test/');await esc(1300);
// 1. El médico se registra con dos consultorios
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.click('label.rol:has(input[value=medico])');
await p.fill('#a-mail','dos@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(700);
await p.evaluate(()=>altaIr(1));await p.fill('#d-nombre','Dr. Pablo Dos Sedes');await p.fill('#d-ced','7654321');await p.selectOption('#d-esp','Medicina General');
await p.fill('#d-uni','UNAM');await p.fill('#d-exp','8');await p.evaluate(()=>altaIr(3));await p.fill('#d-cons','Consultorio 12');await p.fill('#d-zona','Roma Norte');await p.fill('#d-dir','Calle Orizaba 50, Roma Norte, CDMX');
// principal: lun a vie 9 a 14 (por defecto). El segundo: miércoles y sábado de 10 a 13 → se cruza el miércoles
await p.click('[data-act=sedeAdd]');await esc(200);
out.bloques=await T(()=>document.querySelectorAll('.sede-ed').length); ok(out.bloques===1,'"Agregar otro consultorio" no agrega el bloque');
await p.fill('.sede-ed [name=sd-hosp]','Hospital Ángeles Pedregal');await p.fill('.sede-ed [name=sd-cons]','Consultorio 520');await p.fill('.sede-ed [name=sd-zona]','Jardines del Pedregal');await p.fill('.sede-ed [name=sd-dir]','Camino a Santa Teresa 1055, Pedregal, CDMX');
await p.check('.sede-ed input[value="3"]');await p.check('.sede-ed input[value="6"]');await p.fill('.sede-ed [name=sd-ini]','10:00');await p.fill('.sede-ed [name=sd-fin]','13:00');
await p.evaluate(()=>altaIr(4));await p.fill('[name=sv-n]','Consulta');await p.fill('[name=sv-p]','700');await p.evaluate(()=>altaIr(4));await p.check('#d-terms');
await p.evaluate(()=>altaIr(3));await p.locator('#sedesCard').scrollIntoViewIfNeeded();await foto('1-form-segundo');await p.evaluate(()=>altaIr(4));
await p.click('#donb-form button[type=submit]');await esc(500);
out.cruce=await T(()=>document.querySelector('.err-campo')?.textContent||document.querySelector('#d-err')?.textContent);
ok(/se cruza con el 1/.test(out.cruce||''),'no avisa que el consultorio 2 se cruza con el principal: '+out.cruce);
// lo arregla: el miércoles en la tarde
await p.fill('.sede-ed [name=sd-ini]','16:00');await p.fill('.sede-ed [name=sd-fin]','19:00');
await p.click('#donb-form [data-act=altaPaso][data-v="1"]');await esc(300);await p.click('#donb-form button[type=submit]');await esc(900);
out.guardado=await T(()=>{const d=__T.doctores.find(x=>x.nombre==='Dr. Pablo Dos Sedes');return d&&d.sedes});
ok(out.guardado&&out.guardado.length===1&&out.guardado[0].consultorio==='Consultorio 520'&&out.guardado[0].dias.join()==='3,6'&&out.guardado[0].horas[0]==='16:00','no guardó el segundo consultorio bien: '+JSON.stringify(out.guardado));
await T(()=>{const d=__T.doctores.find(x=>x.nombre==='Dr. Pablo Dos Sedes');d.verificado=true;d.tarjeta_ok=true;d.identidad_ok=true;__save()});
// el formulario de edición conserva el consultorio extra
await p.goto('https://app.test/');await esc(1300);
await p.click('[data-act=tab][data-v=perfilmed]');await esc(900);
out.edita=await T(()=>[...document.querySelectorAll('.sede-ed [name=sd-cons]')].map(i=>i.value));
ok(out.edita.join()==='Consultorio 520','al editar el perfil no aparece el segundo consultorio: '+out.edita);
await T(()=>S.sb.auth.signOut());await esc(800);
// 2. Un paciente agenda en el segundo consultorio
await p.goto('https://app.test/');await esc(1300);
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.fill('#a-mail','pac@correo.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.fill('#o-nombre','Luis Paciente');await p.check('#o-aviso');await p.click('#onbForm button[type=submit]');await esc(700);
await p.click('[data-act=tab][data-v=descubrir]');await esc(300);await p.fill('#q','Pedregal');await esc(400);
out.busca=await T(()=>[...document.querySelectorAll('.dc')].map(x=>x.innerText.replace(/\s+/g,' ')).filter(t=>/Pablo Dos Sedes/.test(t)));
ok(out.busca.length===1,'buscar "Pedregal" no encuentra al médico por su segundo consultorio');
ok(/\+1 consultorio en Jardines del Pedregal/.test(out.busca[0]||''),'la tarjeta no dice "+1 consultorio en …": '+out.busca[0]);
await foto('2-tarjeta');
await p.click('.dc:has-text("Pablo Dos Sedes") .dc-abrir');await esc(600);
out.donde=await T(()=>[...document.querySelectorAll('.sheet .sede-it')].map(x=>x.innerText.replace(/\s+/g,' ')));
ok(out.donde.length===2&&/Lun a vie · 09:00 a 14:00/.test(out.donde[0])&&/Hospital Ángeles Pedregal/.test(out.donde[1])&&/Mié, Sáb · 16:00 a 19:00/.test(out.donde[1]),'"Dónde atiende" no lista los dos consultorios: '+JSON.stringify(out.donde));
// Desde el selector de consultorio: el paciente elige el hospital y solo ve sus días y horas
ok(await T(()=>document.querySelectorAll('.sheet [data-act=sedeSel]').length===2),'no aparece el selector de los dos consultorios');
const sedeH=await T(()=>[...document.querySelectorAll('.sheet [data-act=sedeSel]')].find(b=>/Hospital Ángeles Pedregal/.test(b.innerText))?.dataset.v);
await p.click(`.sheet [data-act=sedeSel][data-v="${sedeH}"]`);await esc(300);
const mie=await T(()=>{const d=[...document.querySelectorAll('.sheet .day[data-v]:not([disabled])')].find(b=>parseYmd(b.dataset.v).getDay()===3);return d&&d.dataset.v});
ok(!!mie,'no hay miércoles en la agenda del hospital');
await p.click(`.sheet .day[data-v="${mie}"]`);await esc(300);
out.grupos=await T(()=>[...document.querySelectorAll('#slotBox .slot')].map(b=>b.dataset.v||b.textContent.trim()));
ok(out.grupos.includes('16:30')&&!out.grupos.some(h=>h<'14:00'),'el miércoles del hospital muestra horas de otro consultorio: '+JSON.stringify(out.grupos));
await p.locator('#slotBox').scrollIntoViewIfNeeded();await foto('3-horarios');
await p.click('#slotBox .slot[data-v="16:30"]');await p.click('#ctaDoc');await esc(300);
out.lugar=await T(()=>document.querySelector('.sheet .cf-res')?.innerText.replace(/\s+/g,' '));
ok(/Hospital Ángeles Pedregal · Consultorio 520, Camino a Santa Teresa/.test(out.lugar||''),'al confirmar el lugar no es el segundo consultorio: '+out.lugar);
await foto('4-confirmar');
await p.click('[data-act=confirmar]');await esc(900);
out.cita=await T(()=>__T.citas.map(c=>c.lugar));
ok(out.cita.some(l=>/Consultorio 520/.test(l||'')),'la cita no guardó el lugar');
await p.click('[data-act=cerrar]').catch(()=>{});await T(()=>closeSheet&&closeSheet());await esc(300);
await p.click('[data-act=tab][data-v=citas]');await esc(700);
out.mis=await T(()=>{document.querySelector('.cita .dia-mas').open=true;return document.querySelector('.cita')?.innerText.replace(/\s+/g,' ')});
ok(/en el Hospital Ángeles Pedregal/.test(out.mis||'')&&/Hospital Ángeles Pedregal · Consultorio 520/.test(out.mis||''),'en Mis citas no sale el lugar del segundo consultorio: '+out.mis);
await foto('5-mis-citas');
console.log(JSON.stringify(out,null,1));console.log('errores:',errs);console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN');
await b.close();
