// La plática de Inicio (dic 2026): orienta a un doctor real, manda a urgencias cuando toca, no inventa doctores y no manda a ningún lado lo que se escribe.
// Uso: node tests/t52.mjs app/fuente.html (ANCHO, TEMA, CAPTURAS)
import {abre} from './comun.mjs';
const {p,T,e,ok,out,foto,cuenta,fin,pedidos}=await abre({hora:10});
await T(()=>{window.__rpc=[]; const o=S.sb.rpc.bind(S.sb); S.sb.rpc=(n,a)=>{__rpc.push([n,JSON.stringify(a||{})]); return o(n,a)}});
const ult=()=>T(()=>[...document.querySelectorAll('#plLog .pl-s')].slice(-2).map(x=>x.innerText).join(' / ')), ops=()=>T(()=>[...document.querySelectorAll('#plOps .resp')].map(x=>x.textContent.trim()));
const di=async t=>{await p.fill('#q',t); await p.press('#q','Enter'); await e(180)};
const nueva=()=>T(()=>{S.pl=plNueva();render()});
out.inicio=await ops(); ok(out.inicio.join('|')==='Me siento mal|Busco un especialista|Una revisión','las primeras respuestas no son tres y claras: '+out.inicio); await foto('t52-1');

// 1. Lo que no puede esperar va antes que todo
for(const [t,r] of [['me duele mucho el pecho y no puedo respirar',/911/],['creo que me esta dando un infarto',/911/],['mi papá no reacciona',/911/],['se tomó un frasco de pastillas',/911|urgencias/]]){await nueva(); await di(t); const x=await ult(); ok(r.test(x)&&!(await T(()=>document.querySelector('#plLog .pl-doc'))),`«${t}» no manda a urgencias: ${x}`)}
for(const [t,r] of [['mi esposo me pega',/No es tu culpa/],['me violaron',/ve a urgencias hoy mismo/]]){await nueva(); await di(t); ok(r.test(await T(()=>document.querySelector('#plLog').innerText)),`«${t}» no recibe ayuda`)}
await nueva(); await di('tomo pastillas para la presión'); ok(!/911 o ve a urgencias/.test(await ult()),'una frase de todos los días manda a urgencias');
await nueva(); await di('ya no quiero vivir'); out.crisis=await T(()=>document.querySelector('#plLog').innerText.replace(/\s+/g,' ')); ok(/Línea de la Vida/.test(out.crisis)&&/800 ?911 ?2000/.test(out.crisis)&&await T(()=>!!document.querySelector('#plOps a[href="tel:8009112000"]')),'una crisis emocional no da la Línea de la Vida'); await foto('t52-crisis');
// 2. Síntomas → especialidad con doctor y su hora libre de verdad
for(const [t,esp] of [['traigo tos y calentura','Medicina General'],['no puedo dormir de la ansiedad','Psicología'],['mi hijo tiene diarrea','Pediatría'],['necesito un chequeo','Medicina General']]){await nueva(); await di(t); const c=await T(()=>{const e=S.pl.log.filter(x=>x.de==='doc').pop(), d=e&&docById(e.id); return e?{esp:d.esp,libre:libre(d,e.f,e.h)}:null}); ok(c&&c.esp===esp&&c.libre,`«${t}» no lleva a ${esp} con hora libre: ${JSON.stringify(c)}`)}
// 3. Sin doctor de eso: lo dice y no manda con quien no es
await nueva(); await di('tengo caries'); out.no=await ult(); ok(/Odontología/.test(out.no)&&/Todavía no tenemos/.test(out.no)&&!(await T(()=>document.querySelector('#plLog .pl-doc'))),'sin dentistas ofrece a alguien más: '+out.no);
// 4. Nombre, precio, estudios, quién es
await nueva(); await di('quiero cita con la doctora ana lopez'); ok(await T(()=>S.pl.log.at(-1).id==='p-ana'),'no encuentra a la doctora por su nombre');
await nueva(); await di('eres una persona?'); ok(/asistente automático/.test(await ult()),'no aclara que es automático');
await nueva(); await di('que antibiotico me tomo para la garganta'); ok(/No puedo decirte qué tomar/.test(await ult()),'recomienda medicamentos');
await nueva(); await di('asdf qwerty'); ok(/No te entendí/.test(await ult())&&(await ops()).length>=3,'si no entiende no ofrece salidas');
// 5. Nada de lo escrito sale del teléfono
await nueva(); await di('tengo hemorroides y me da pena'); await e(500);
out.fuga=await T(()=>JSON.stringify([__rpc,__T,{...localStorage},{...sessionStorage}]).toLowerCase()); out.pedidos=pedidos.join(' ').toLowerCase(); ok(!/hemorroides|me da pena/.test(out.fuga+out.pedidos),'lo que se escribe se guarda o se manda'); out.fuga=undefined; out.pedidos=undefined;
// 6. Apartar desde la plática: con la cuenta y directo a confirmar
await cuenta(); await nueva(); await p.click('[data-act=pl][data-v=rev]'); await e(200); await p.click('#plOps .ok'); await e(500);
out.confirma=await T(()=>({paso:S.sheet&&S.sheet.paso,id:S.sheet&&S.sheet.id,txt:document.querySelector('.cf-res')?.innerText.replace(/\s+/g,' ')})); ok(out.confirma.paso==='confirmar'&&out.confirma.id==='p-ana'&&/Hoy a las 11:30/.test(out.confirma.txt||''),'«Apartar» no lleva a confirmar esa hora: '+JSON.stringify(out.confirma)); await p.keyboard.press('Escape'); await e(150); await T(()=>closeSheet()); await e(150);
// otra hora → la elegida; otro doctor
await nueva(); await p.click('[data-act=pl][data-v=rev]'); await e(150); await p.click('#plOps [data-v^="hora|"]'); await e(150); out.horas=await ops(); ok(out.horas.length>=4&&out.horas.at(-1)==='Ver todo su horario'&&!out.horas.includes('Hoy 11:30'),'«Otra hora» no da opciones nuevas: '+out.horas);
await p.click('#plOps [data-act=rapido] >> nth=1'); await e(400); ok(await T(()=>S.sheet&&S.sheet.paso==='confirmar'),'elegir otra hora no lleva a confirmar'); await T(()=>closeSheet()); await e(150);
// 7. Avísame: pide permiso claro y queda guardado una vez
await nueva(); await di('dermatologo'); await p.click('#plOps [data-v^="aviso|"]'); await e(200); ok(/un solo aviso/.test(await ult()),'«Avísame» no explica qué va a pasar'); await p.click('#plOps [data-v^="avisosi|"]'); await e(500); out.av=await T(()=>(__T.av27||[]).map(a=>a.especialidad)); ok(out.av.join()==='Dermatología'&&/quedó apuntado/.test(await ult()),'el aviso no quedó guardado: '+out.av);
// cuando ya hay doctor, Saly lo dice al abrir
await T(()=>{__T.doctores.push({...JSON.parse(JSON.stringify(__T.doctores[0])),id:'d-derma',user_id:'u-derma',nombre:'Dra. Prueba Piel',especialidad:'Dermatología',cedula:'99999999'});__save()}); await p.goto('https://app.test/'); await e(1400);
out.cumplido=await T(()=>[...document.querySelectorAll('.prox-bur')].map(x=>x.innerText.replace(/\s+/g,' '))); ok(out.cumplido.some(x=>/Ya tenemos Dermatología/.test(x)),'al llegar un dermatólogo no lo dice: '+out.cumplido); await foto('t52-cumplido');
// 8. Lector de pantalla y teclado
await nueva(); out.a11y=await T(()=>{const l=document.querySelector('#plLog'),q=document.querySelector('#q'); return {rol:l.getAttribute('role'),nombre:l.getAttribute('aria-label'),grupo:document.querySelector('#plOps').getAttribute('aria-label'),campo:q.getAttribute('aria-label')||document.querySelector('label[for=q]')?.textContent,alto:Math.min(...[...document.querySelectorAll('#plOps .resp')].map(b=>b.getBoundingClientRect().height))}});
ok(out.a11y.rol==='log'&&out.a11y.nombre&&out.a11y.grupo&&out.a11y.campo&&out.a11y.alto>=44,'la plática no se puede usar con lector o los botones son chicos: '+JSON.stringify(out.a11y));
ok(await T(()=>document.documentElement.scrollWidth<=innerWidth),'la plática se sale de lo ancho'); await foto('t52-fin');
// 9. Nombres escritos a su manera y horarios de madrugada: se leen bien y sin confusión con la tarde
await T(()=>{const b=JSON.parse(JSON.stringify(__T.doctores[0])); __T.doctores.push({...b,id:'d-nefro',user_id:'u-nefro',nombre:'Dr  Jorge  Prueba',especialidad:'Nefrología',cedula:'88888888',horas:['03:00','03:30'],sedes:[]},{...b,id:'d-nutri',user_id:'u-nutri',nombre:'MNC Ana Laura Prueba',especialidad:'Nutrición',cedula:'77777777',sedes:[]});__save()}); await p.goto('https://app.test/'); await e(1300);
await di('tengo piedras en el riñón'); out.madruga=await T(()=>({doc:document.querySelector('.pl-doc').innerText.replace(/\s+/g,' '),b:document.querySelector('#plOps .ok').textContent.replace(/\s+/g,' '),dice:[...document.querySelectorAll('#plLog .pl-s')].pop().innerText}));
ok(/Dr\. Jorge Prueba/.test(out.madruga.doc)&&/3:00 am/.test(out.madruga.doc)&&out.madruga.b==='Apartar 3:00 am'&&/con él/.test(out.madruga.dice),'un horario de madrugada se confunde con la tarde o el nombre se ve mal: '+JSON.stringify(out.madruga));
out.corto=await T(()=>[nomCorto('Dr. Jorge Prueba'),nomCorto('Dra. Ana López'),nomCorto('MNC Ana Laura Prueba'),nomCorto('Psic. Sara Núñez'),iniciales('MNC Ana Laura'),iniciales('Dr Jorge García'),nomDoc('DRA. LUZ  Pérez')].join('|')); ok(out.corto==='el Dr. Jorge|la Dra. Ana|Ana|Sara|AL|JG|Dra. LUZ Pérez','los nombres cortos salen mal: '+out.corto);
await fin();
