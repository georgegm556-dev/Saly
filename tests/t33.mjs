// Dirección de diseño aplicada (dic 2026): franja «Siguiente paso», horario ocupado con alternativas fijas,
// error de red con reintento (misma solicitud), «Cómo se paga», Membresía «Próximamente» visible y
// agenda del médico con la siguiente cita, pendientes y estado de guardado que no desaparece solo.
// Uso: node tests/t33.mjs app/fuente.html   (usa tests/mock5.js como Supabase falso)
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname);
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'}).catch(()=>chromium.launch());
const out={};const errs=[];const fallos=[];const ok=(c,m)=>{if(!c) fallos.push(m)};
const ANCHO=Number(process.env.ANCHO||390), CAP=process.env.CAPTURAS;
const ctx=await b.newContext({viewport:{width:ANCHO,height:ANCHO>=1100?900:844},deviceScaleFactor:CAP?2:1});
const p=await ctx.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errs.push(e.message));
await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(AQUI+'/mock5.js','utf8'),contentType:'text/javascript'}));
const src=fs.readFileSync(process.argv[2],'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
await p.route('https://app.test/**',r=>r.fulfill({body:src,contentType:'text/html'}));
const T=(f,a)=>p.evaluate(f,a); const esc=ms=>p.waitForTimeout(ms);
const foto=async n=>{if(!CAP) return; fs.mkdirSync(CAP,{recursive:true}); await esc(400); await p.screenshot({path:`${CAP}/${ANCHO}-${n}.png`})};
await p.goto('https://app.test/');await esc(1000);

// Membresía sin venta: se dice «Próximamente» también en teléfono
// (dic 2026) «Membresía · Próximamente» va después de los resultados, no en los accesos de arriba
out.memb=await T(()=>{const bt=document.querySelector('.mas-it[data-v=membresia]');const r=bt&&bt.getBoundingClientRect();const d=document.querySelector('#results .dc');return {venta:ventaOn(),txt:bt&&bt.textContent.replace(/\s+/g,' ').trim(),vis:!!(bt&&bt.offsetParent),despues:!!(bt&&d&&r.top>d.getBoundingClientRect().top),arriba:!!document.querySelector('.portada [data-v=membresia]')}});
ok(out.memb.venta||(out.memb.vis&&/Próximamente/.test(out.memb.txt)&&out.memb.despues&&!out.memb.arriba),'Membresía no dice «Próximamente» después de los resultados');

// Médico real
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.click('label.rol:has(input[value=medico])');
await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.evaluate(()=>altaIr(1));await p.fill('#d-nombre','Dra. Ana López Ruiz');await p.fill('#d-ced','12345678');await p.selectOption('#d-esp','Medicina General');
await p.fill('#d-uni','UNAM');await p.fill('#d-exp','10');await p.evaluate(()=>altaIr(3));await p.fill('#d-cons','Consultorio 304');await p.fill('#d-zona','Tlalpan');await p.fill('#d-dir','Calzada de Tlalpan 4000, Tlalpan, CDMX');
await p.evaluate(()=>altaIr(4));await p.fill('[name=sv-n]','Consulta general');await p.fill('[name=sv-p]','650');await p.evaluate(()=>altaIr(4));await p.check('#d-terms');await p.click('#donb-form button[type=submit]');await esc(700);
await T(()=>{const d=__T.doctores[0];d.verificado=true;d.tarjeta_ok=true;d.dias=[0,1,2,3,4,5,6];__save()});
await p.click('[data-act=tab][data-v=perfilmed]');await esc(400);await p.click('[data-act=logout]');await esc(500);
await p.goto('https://app.test/');await esc(900);
// Paciente
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.fill('#a-mail','maria@correo.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.fill('#o-nombre','María González');await p.check('#o-aviso');await p.click('#onbForm button[type=submit]');await esc(500);
await p.fill('#q','Ana López');await esc(300);await p.click('.dc:has-text("Ana López") .dc-abrir');await esc(500);
const pie=()=>T(()=>document.querySelector('.sheet-foot .sig')?.innerText.replace(/\s+/g,' '));
out.pie0=await pie();
ok(/Siguiente: elige día y hora/.test(out.pie0||'')&&/Consulta general/.test(out.pie0)&&/650/.test(out.pie0),'la franja no dice el siguiente paso con servicio y precio');
out.orden=await T(()=>[...document.querySelectorAll('.pf>*')].map(x=>x.className));
ok(out.orden.join(',')==='pf-a,pf-side,pf-c,pf-b','el perfil no va consulta → agenda → datos → opiniones');
await p.click('#slotBox .slot:not([disabled])');await esc(150);
const elegido=await T(()=>({f:S.sheet.fecha,h:S.sheet.hora,id:S.sheet.id}));
out.pie1=await pie();
ok(/Siguiente: revisa y confirma/.test(out.pie1||'')&&out.pie1.includes(elegido.h),'la franja no cambia al elegir hora');
await foto('1-franja');
await p.click('#ctaDoc');await esc(300);
out.pago=await T(()=>document.querySelector('.pago-box')?.innerText.replace(/\s+/g,' '));
ok(/Cómo se paga/.test(out.pago||'')&&/Si cancelas/.test(out.pago)&&/Hoy/.test(out.pago),'falta «Cómo se paga» con hoy, en consulta y si cancelas');
await foto('2-como-se-paga');

// Alguien toma el horario mientras confirma
await T(e=>{const key=e.id+'_'+e.f+'_'+e.h.replace(':','');__T.ocupados.push({id:key,doctor_id:e.id,fecha:e.f,hora:e.h,tipo:'cita'})},elegido);
await p.click('[data-act=confirmar]');await esc(500);
out.ocup=await T(()=>{const m=document.querySelector('#ocupadoMsg');return m&&{rol:m.getAttribute('role'),txt:m.innerText.replace(/\s+/g,' '),alts:[...m.querySelectorAll('[data-act=altHora]')].map(b=>b.dataset.v),foco:document.activeElement===m,paso:S.sheet.paso,toast:document.querySelector('.toast.show')?.textContent||''}});
ok(out.ocup&&out.ocup.rol==='alert'&&out.ocup.txt.includes(elegido.h)&&out.ocup.alts.length>=1&&out.ocup.paso==='elegir','el horario ocupado no deja aviso fijo con alternativas');
ok(out.ocup&&!out.ocup.alts.includes(elegido.f+'|'+elegido.h),'propone el mismo horario ocupado');
ok(out.ocup&&out.ocup.foco,'el aviso no recibe el foco');
out.slotOcupado=await T(h=>document.querySelector(`#slotBox .slot[data-v="${h}"]`)?.disabled,elegido.h);
ok(out.slotOcupado,'el horario ocupado sigue disponible en la lista');
await foto('3-ocupado');
await esc(4000);
ok(await T(()=>!!document.querySelector('#ocupadoMsg')),'el aviso de ocupado desaparece solo');
const alt=out.ocup.alts[0].split('|');
await p.click('#ocupadoMsg [data-act=altHora]');await esc(300);
out.trasAlt=await T(()=>({f:S.sheet.fecha,h:S.sheet.hora,msg:!!document.querySelector('#ocupadoMsg'),pie:document.querySelector('.sheet-foot .sig')?.innerText}));
ok(out.trasAlt.f===alt[0]&&out.trasAlt.h===alt[1]&&!out.trasAlt.msg&&/revisa y confirma/.test(out.trasAlt.pie||''),'elegir una alternativa no la selecciona');

// Error de red: aviso fijo con «Reintentar» y la misma solicitud
await p.click('#ctaDoc');await esc(300);
await T(()=>{const o=ST.reservar;let n=0;ST.reservar=async x=>{window.__idems=(window.__idems||[]).concat(x.idem);if(!n++) throw new Error('Failed to fetch');return o(x)}});
await p.click('.sheet-foot [data-act=confirmar]');await esc(400);
out.err=await T(()=>{const m=document.querySelector('#errFijo');return m&&{rol:m.getAttribute('role'),txt:m.innerText.replace(/\s+/g,' '),btn:!!m.querySelector('[data-act=confirmar]')}});
ok(out.err&&out.err.rol==='alert'&&out.err.btn&&/no se hizo ningún cargo/.test(out.err.txt),'el error de red no deja aviso fijo con Reintentar');
await foto('4-error-red');
await p.click('#errFijo [data-act=confirmar]');await esc(500);
out.reintento=await T(()=>({paso:S.sheet&&S.sheet.paso,idems:window.__idems}));
ok(out.reintento.paso==='listo','el reintento no confirma la cita');
ok(out.reintento.idems.length===2&&out.reintento.idems[0]===out.reintento.idems[1],'el reintento no usa la misma solicitud (podría duplicar)');
await p.click('[data-act=close]').catch(()=>{});await esc(200);

// Cita pasada sin marcar para la agenda del médico
await T(()=>{const d=__T.doctores[0];const t=new Date(Date.now()-5*3600e3-6*3600e3);const f=t.toISOString().slice(0,10),h=t.toISOString().slice(11,13)+':00';
  __T.citas.push({id:'pasada1',user_id:'x',doctor_id:d.id,fecha:f,hora:h,inicio:new Date(f+'T'+h+':00-06:00').toISOString(),modalidad:'Presencial',paciente:'Luis Pérez',estado:'confirmada',precio:650,servicio:'Consulta general',origen:'app',folio:'HDX'});__save()});
await p.click('[data-act=tab][data-v=perfil]');await esc(300);await p.click('[data-act=logout]');await esc(500);
await p.goto('https://app.test/');await esc(900);
await p.click('#cuentaBtn');await esc(200);await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(1500);
await T(()=>{S.tab='agenda';render()});await esc(500);
out.ag=await T(()=>({ahora:document.querySelector('.ahora')?.innerText.replace(/\s+/g,' '),pend:[...document.querySelectorAll('.pend .tl-it')].map(x=>x.innerText.replace(/\s+/g,' ')),orden:[...document.querySelectorAll('.ag-main>*')].map(x=>x.className||x.tagName)}));
ok(out.ag.ahora&&out.ag.ahora.includes(alt[1])&&/María González/.test(out.ag.ahora),'arriba no está la siguiente cita');
ok(out.ag.orden[0]==='ahora'&&out.ag.orden[1]==='pend','la siguiente cita y lo pendiente no van primero');
ok(out.ag.pend.some(t=>/Luis Pérez/.test(t)&&/cuenta como atendida/.test(t)),'lo pendiente no explica qué pasa si no se marca');
await foto('5-agenda');
await T(()=>{const o=ST.marcarAsistencia;let n=0;ST.marcarAsistencia=async(a,b)=>{if(!n++) throw new Error('Failed to fetch');return o(a,b)}});
await p.click('.pend [data-act=docAsis][data-v="pasada1|asistio"]');await esc(400);
out.asisErr=await T(()=>document.querySelector('.pend .msg.err')?.innerText.replace(/\s+/g,' '));
ok(/No se guardó/.test(out.asisErr||''),'el error al marcar no queda a la vista');
await esc(3500);
ok(await T(()=>!!document.querySelector('.pend .msg.err')),'el error al marcar desaparece solo');
await foto('6-agenda-error');
await p.click('.pend .msg.err [data-act=docAsis]');await esc(500);
out.guardado=await T(()=>({save:document.querySelector('.ag-h .save')?.textContent,m:__T.citas.find(c=>c.id==='pasada1').asistencia_medico}));
ok(out.guardado.m==='asistio'&&/Guardado/.test(out.guardado.save||''),'el reintento no guarda o no lo confirma');
await foto('7-agenda-guardado');

console.log(JSON.stringify(out,null,1));
console.log('errores:',errs);
console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN');
await b.close();
