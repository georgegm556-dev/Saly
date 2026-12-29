// La agenda del doctor (dic 2026): se entera de las citas que entran, corrige un horario de madrugada con un toque y avisa si va tarde (solo con el servidor listo).
// Uso: node tests/t55.mjs app/fuente.html (ANCHO, TEMA, CAPTURAS)
import {abre} from './comun.mjs';
const {p,T,e,ok,out,foto,medico,fin,W}=await abre({hora:10,docs:[]}); const PC=W>=1100;
await medico({ini:'03:00',fin:'06:00',antes:async()=>{out.alta=await T(()=>document.querySelector('#horasAviso')?.textContent); ok(/3:00 es de madrugada/.test(out.alta||'')&&/15:00/.test(out.alta),'el alta no avisa que 03:00 es de madrugada: '+out.alta)}});
await T(()=>{const d=__T.doctores[0];d.verificado=true;d.tarjeta_ok=true;d.dias=[0,1,2,3,4,5,6];
  const f=n=>new Date(Date.now()+n*864e5).toLocaleDateString('en-CA',{timeZone:'America/Mexico_City'}), C=(id,n,h,pac,x={})=>({id,doctor_id:d.id,user_id:'u-'+id,fecha:f(n),hora:h,inicio:new Date(f(n)+'T'+h+':00-06:00').toISOString(),modalidad:'Presencial',paciente:pac,estado:'confirmada',precio:900,servicio:'Consulta general',servicio_id:'s0',folio:'HD'+id,origen:'app',creada:new Date(Date.now()-36e5).toISOString(),...x});
  __T.citas=[C('c1',0,'12:30','María González'),C('c2',0,'16:00','Luis Ortega',{origen:'enlace_medico'}),C('c3',2,'03:30','Rosa Díaz'),C('c4',3,'10:00','Iván Ruiz',{estado:'cancelada',cancelada_por:'paciente',cancelada_en:new Date(Date.now()-18e5).toISOString(),creada:new Date(Date.now()-9*864e5).toISOString()}),C('c5',0,'17:00','Mostrador',{origen:'consultorio',user_id:null})];__save()});
await p.goto('https://app.test/'); await e(1500);
// 1. Novedades: qué entró y qué se canceló
out.nov=await T(()=>document.querySelector('.nov')?.innerText.replace(/\s+/g,' ')); ok(/^Entraron 3 citas Hoy 12:30 María González Hoy 16:00 Luis Ortega/.test(out.nov||'')&&/Iván Ruiz canceló/.test(out.nov)&&!/Mostrador/.test(out.nov),'no dice qué citas entraron: '+out.nov); await foto('t55-agenda');
// 2. Con el servidor sin la actualización 30 no se ofrece «Voy tarde» ni avisos por correo
ok(await T(()=>!document.querySelector('[data-act=retraso]')&&!document.querySelector('#av-correo')),'ofrece «Voy tarde» o avisos por correo sin que el servidor los tenga');
// 3. 3 de la mañana
out.mad=await T(()=>document.querySelector('.madruga')?.innerText.replace(/\s+/g,' ')); ok(/¿Das consulta a las 3:00 de la mañana\?/.test(out.mad||'')&&/de 15:00 a 17:30/.test(out.mad),'no avisa del horario de madrugada: '+out.mad);
await p.click('[data-act=tardeSi]'); await e(700); out.horas=await T(()=>({db:__T.doctores[0].horas,cita:__T.citas.find(c=>c.id==='c3').hora,sigue:!!document.querySelector('.madruga')})); ok(out.horas.db[0]==='15:00'&&out.horas.db.every(h=>h>='15:00')&&out.horas.cita==='03:30'&&!out.horas.sigue,'«Sí, es de la tarde» no corrige el horario o mueve citas: '+JSON.stringify(out.horas));
// 4. «Enterado» y una cita nueva mientras está abierta
await p.click('[data-act=novOk]'); await e(250); ok(await T(()=>!document.querySelector('.nov')),'«Enterado» no guarda que ya las vio');
await T(()=>{window.__son=0; const o=tocarJingle; tocarJingle=()=>{__son++}}).catch(()=>{});
await T(()=>{const c=JSON.parse(JSON.stringify(__T.citas[0])), f=new Date(Date.now()+864e5).toLocaleDateString('en-CA',{timeZone:'America/Mexico_City'}); __T.citas.push({...c,id:'n1',folio:'HDN1',fecha:f,hora:'15:30',inicio:new Date(f+'T15:30:00-06:00').toISOString(),paciente:'Teresa Flores',creada:new Date().toISOString()});__save();return ST.refresh('citasdoc')}); await e(600);
out.vivo=await T(()=>({toast:document.querySelector('.toast')?.textContent,nov:document.querySelector('.nov h2')?.textContent})); ok(/Cita nueva: Mañana 15:30/.test(out.vivo.toast||'')&&out.vivo.nov==='Entró una cita'&&!/Teresa/.test(out.vivo.toast),'una cita nueva no avisa al momento: '+JSON.stringify(out.vivo));
// 5. Cada cita, corta: lo que casi no se usa está en «Opciones» (celular) o en el panel (computadora)
if(!PC){out.fila=await T(()=>{const r=document.querySelector('.tl-it[data-cita="c1"]'); return {alto:Math.round(r.getBoundingClientRect().height),cerrado:!r.querySelector('.tl-ops').open}}); ok(out.fila.cerrado&&out.fila.alto<190,'cada cita ocupa demasiado: '+JSON.stringify(out.fila));
  await p.click('.tl-it[data-cita="c1"] .tl-ops summary'); await e(200); await T(()=>render(true)); await e(200); ok(await T(()=>document.querySelector('.tl-it[data-cita="c1"] .tl-ops').open&&/10% \+ IVA solo si se atiende/.test(document.querySelector('.tl-it[data-cita="c1"]').innerText)&&!!document.querySelector('.tl-it[data-cita="c1"] [data-act=docCancel]')),'«Opciones» se cierra sola o pierde la comisión o cancelar')}
// 6. Con la actualización 30: «Voy tarde»
await T(()=>{__T.config_plataforma.push({clave:'retraso_citas',valor:true},{clave:'avisos_medico',valor:true});__save()}); await p.goto('https://app.test/'); await e(1500);
await p.click('[data-act=retraso]:visible'); await e(400); out.tarde=await T(()=>document.querySelector('.sheet').innerText.replace(/\s+/g,' ')); ok(/a los 2 pacientes que te faltan hoy/.test(out.tarde)&&/A quien apuntaste en el consultorio avísale tú/.test(out.tarde),'no dice a quién le avisa: '+out.tarde); await foto('t55-tarde');
await p.click('[data-act=retrasoSi][data-v="20"]'); await e(700); out.min=await T(()=>({db:__T.citas.map(c=>c.id+':'+(c.retraso_min||0)).join(),btn:[...document.querySelectorAll('[data-act=retraso]')].find(x=>x.offsetParent)?.textContent})); ok(/c1:20/.test(out.min.db)&&/c2:20/.test(out.min.db)&&/c3:0/.test(out.min.db)&&/n1:0/.test(out.min.db)&&out.min.btn==='Vas 20 min tarde','el retraso no llega solo a los de hoy: '+JSON.stringify(out.min));
await p.click('[data-act=retraso]:visible'); await e(300); await p.click('[data-act=retrasoSi][data-v="0"]'); await e(600); ok(await T(()=>__T.citas.every(c=>!c.retraso_min)),'«Ya voy a tiempo» no lo quita');
// 7. Avisos: en este aparato y por correo
await T(()=>document.querySelectorAll('.ag-herr').forEach(d=>d.open=true)); await p.click('label.toggle:has(#av-correo)'); await e(500); ok(await T(()=>__T.doctores[0].avisos_correo===false),'el médico no puede apagar los avisos por correo');
// 8. El mes, en una frase
out.mes=await T(()=>document.querySelector('.consultorio')?.innerText.replace(/\s+/g,' ')); ok(/citas? este mes/.test(out.mes||'')&&/sin comisión/.test(out.mes),'falta el resumen del mes: '+out.mes);
ok(await T(()=>document.documentElement.scrollWidth<=innerWidth),'la agenda se sale de lo ancho');
await fin();
