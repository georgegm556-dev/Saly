// Varios consultorios: el paciente elige dónde quiere su consulta; solo ve días y horas de ese consultorio;
// la confirmación y la cita guardan ese lugar. Uso: node tests/t40.mjs app/fuente.html (ANCHO=1280 / TEMA=dark; CAPTURAS=dir)
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
const fallos=[],out={},errs=[];const ok=(c,m)=>{if(!c) fallos.push(m)};
const ANCHO=Number(process.env.ANCHO||390), CAP=process.env.CAPTURAS, TEMA=process.env.TEMA||'light';
const p=await (await b.newContext({viewport:{width:ANCHO,height:ANCHO>=1100?900:844},colorScheme:TEMA,deviceScaleFactor:CAP?2:1})).newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errs.push(e.message));
const src=fs.readFileSync(process.argv[2],'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: ''").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: ''");
await p.route('https://app.test/**',r=>r.fulfill({body:src,contentType:'text/html'}));
const T=(f,a)=>p.evaluate(f,a), esc=ms=>p.waitForTimeout(ms);
const foto=async n=>{if(!CAP) return; fs.mkdirSync(CAP,{recursive:true}); await esc(400); await p.screenshot({path:`${CAP}/${ANCHO}-${TEMA}-${n}.png`})};
await p.goto('https://app.test/');await esc(1200);
ok(await T(()=>S.store.modo==='local'),'no está en modo local');
await T(()=>{const d=docById('alejandro-mendez');const x=proxima(d);openSheet({type:'doctor',id:d.id,serv:servPrincipal(d).id,paso:'elegir',fecha:x.fecha,hora:null,modo:'Presencial',paciente:S.perfil.nombre,metodo:'consultorio'})});await esc(500);

// 1. Se ve el selector con los dos consultorios y uno elegido
out.ops=await T(()=>[...document.querySelectorAll('[data-act=sedeSel]')].map(b=>({v:b.dataset.v,on:b.getAttribute('aria-checked'),t:b.innerText.split('\n')[0]})));
ok(out.ops.length===2,'no aparecen los dos consultorios');
ok(out.ops.filter(o=>o.on==='true').length===1,'no hay exactamente un consultorio elegido');
ok(/Próximo libre/.test(await T(()=>document.querySelector('.sede-pick').innerText)),'no dice el próximo horario libre de cada consultorio');
await T(()=>document.querySelector('.sede-pick').scrollIntoView({block:'start'}));await foto('1-selector');

// 2. Elegir el Hospital Ángeles (miércoles y sábado): solo esos días y sus horas
await p.click('[data-act=sedeSel][data-v=c1]');await esc(300);
out.c1=await T(()=>({sel:S.sheet.sede,dow:parseYmd(S.sheet.fecha).getDay(),slots:[...document.querySelectorAll('#slotBox .slot')].map(b=>b.textContent.trim()),
  diasOk:[...document.querySelectorAll('.day:not([disabled])')].map(b=>parseYmd(b.dataset.v).getDay())}));
ok(out.c1.sel==='c1'&&[3,6].includes(out.c1.dow),'al elegir el hospital no saltó a un día en que atiende ahí');
ok(out.c1.slots.length&&out.c1.slots.every(h=>['09:00','10:30','12:00'].includes(h)),'muestra horas de otro consultorio');
ok(out.c1.diasOk.length&&out.c1.diasOk.every(x=>[3,6].includes(x)),'deja elegir días en que ese consultorio no atiende');
ok(!(await p.$('#slotBox .slot-sede')),'sigue agrupando por consultorio después de elegir uno');
await foto('2-hospital');

// 3. Elegir hora: el resumen de la reserva dice el hospital
await T(()=>document.querySelector('#slotBox .slot:not([disabled])').click());await esc(200);
out.conf=await T(()=>document.querySelector('.sheet-foot').innerText);
ok(/Hospital Ángeles del Valle/.test(out.conf),'el resumen de la reserva no muestra el consultorio elegido');
await foto('3-resumen');
await T(()=>closeSheet());await esc(200);

// 4. Volver al consultorio principal
await T(()=>{const d=docById('alejandro-mendez');openSheet({type:'doctor',id:d.id,serv:servPrincipal(d).id,paso:'elegir',fecha:hoy(),hora:null,modo:'Presencial',paciente:S.perfil.nombre,metodo:'consultorio',sede:'c1'})});await esc(400);
await p.click('[data-act=sedeSel][data-v=p]');await esc(300);
out.p=await T(()=>({dow:parseYmd(S.sheet.fecha).getDay(),slots:[...document.querySelectorAll('#slotBox .slot')].map(b=>b.textContent.trim())}));
ok([1,2,4,5].includes(out.p.dow)&&out.p.slots.every(h=>['10:00','11:30','13:00','16:00','17:30','19:00'].includes(h.replace('actual',''))),'el consultorio principal muestra días u horas que no son suyos');

// 5. En videoconsulta no se pide consultorio
await T(()=>document.querySelector('[data-act=modo][data-v=Videoconsulta]').click());await esc(300);
ok(!(await p.$('.sede-pick')),'pide consultorio en videoconsulta');
await T(()=>document.querySelector('[data-act=modo][data-v=Presencial]').click());await esc(300);
ok(!!(await p.$('.sede-pick')),'al volver a consultorio no reaparece el selector');

// 6. Un médico con un solo consultorio no muestra selector
await T(()=>{closeSheet();const d=docById('camila-restrepo');const x=proxima(d);openSheet({type:'doctor',id:d.id,serv:servPrincipal(d).id,paso:'elegir',fecha:x.fecha,hora:null,modo:'Presencial',paciente:S.perfil.nombre,metodo:'consultorio'})});await esc(400);
ok(!(await p.$('.sede-pick')),'muestra selector con un solo consultorio');

out.errs=errs;console.log(JSON.stringify({ops:out.ops,c1:out.c1,errs},null,0).slice(0,800));
console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN');await b.close();
