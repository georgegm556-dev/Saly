// «Lo conoces antes de ir» (dic 2026): historias de médicos a pantalla completa con su foto o video aprobado, una frase suya y sus horas libres.
// Uso: node tests/t53.mjs app/fuente.html (ANCHO, TEMA, CAPTURAS)
import {abre} from './comun.mjs';
const {p,T,e,ok,out,foto,fin,pedidos}=await abre({hora:10});
// video y foto aprobados de una doctora; otro video sin aprobar de otro
await T(()=>{const m=(id,d,x)=>({id,doctor_id:d,tipo:'video',sede:'principal',orden:1,estado:'aprobado',video:'dQw4w9WgXcQ',texto:'Cómo es la primera consulta',creado:new Date().toISOString(),...x});
  __T.medios_medico=[m('v1','p-mafer',{}),m('v2','p-sara',{estado:'pendiente'})]; if(!__T.doctores.some(d=>d.id==='p-mafer')) __T.medios_medico[0].doctor_id=__T.doctores[1].id; if(!__T.doctores.some(d=>d.id==='p-sara')) __T.medios_medico[1].doctor_id=__T.doctores[2].id; __save()});
await p.goto('https://app.test/'); await e(1300);
out.fila=await T(()=>[...document.querySelectorAll('.his')].map(x=>({t:x.innerText.replace(/\s+/g,' '),a:x.dataset.act}))); ok(out.fila.length===4&&out.fila.every(x=>x.a==='historia'),'«Conócelos» no abre las historias: '+JSON.stringify(out.fila));
ok(out.fila.slice(0,3).every(x=>/ Hoy \d+:\d\d /.test(x.t)),'las tarjetas no dicen a qué hora pueden');
await p.click('.his >> nth=0'); await e(600);
const lee=()=>T(()=>({i:S.sheet.i,n:S.sheet.ids.length,rotulo:document.querySelector('.hs').getAttribute('aria-label'),nombre:document.querySelector('.hs h2').textContent,barras:document.querySelectorAll('.hs-barras i.on').length,horas:[...document.querySelectorAll('.hs-horas button')].map(b=>b.dataset.v),video:document.querySelector('.hs-play')?.textContent||'',iframe:!!document.querySelector('.hs iframe'),dice:document.querySelector('.hs-dice')?.textContent||'',foco:document.activeElement.className||document.activeElement.tagName}));
out.h0=await lee(); ok(/H2|hs|sheet/.test(out.h0.foco),'al abrir, el foco no entra a la historia: '+out.h0.foco); ok(out.h0.i===0&&out.h0.barras===1&&/1 de 4/.test(out.h0.rotulo)&&out.h0.horas.length===3,'la primera historia no trae avance u horarios: '+JSON.stringify(out.h0)); await foto('t53-1');
ok(await T(()=>{const D=S.sheet.ids.map(docById); return [...document.querySelectorAll('.hs-horas button')].every(b=>{const [id,f,h]=b.dataset.v.split('|'); return libre(docById(id),f,h)})}),'ofrece horas que ya no están libres');
// la siguiente: con botón, con flecha del teclado y deslizando
await p.click('[data-act=hsVa][data-v="1"]'); await e(500); out.h1=await lee(); ok(out.h1.i===1&&out.h1.barras===2&&/hs-lado/.test(out.h1.foco),'«Siguiente» no avanza o pierde el foco: '+JSON.stringify(out.h1));
ok(/Ver su video/.test(out.h1.video)&&!out.h1.iframe,'el video aprobado no se ofrece o arranca solo'); ok(!pedidos.some(u=>/youtube/.test(u)),'YouTube se carga sin que lo pidan'); await foto('t53-2');
await p.click('.hs-play'); await e(400); ok(await T(()=>/youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/.test(document.querySelector('.hs iframe')?.src||'')),'«Ver su video» no lo reproduce');
await p.keyboard.press('ArrowRight'); await e(400); out.h2=await lee(); ok(out.h2.i===2&&!out.h2.iframe&&!out.h2.video,'el teclado no avanza, el video sigue o se ofrece uno sin aprobar: '+JSON.stringify(out.h2));
if(await T(()=>matchMedia('(max-width:900px)').matches)){await T(()=>{const h=document.querySelector('.hs-foto'), t=(x)=>new Touch({identifier:1,target:h,clientX:x,clientY:300}); h.dispatchEvent(new TouchEvent('touchstart',{bubbles:true,touches:[t(300)],changedTouches:[t(300)]})); h.dispatchEvent(new TouchEvent('touchend',{bubbles:true,touches:[],changedTouches:[t(120)]}))}); await e(400); ok((await lee()).i===3,'deslizar no pasa a la siguiente'); await p.keyboard.press('ArrowLeft'); await e(300)}
ok(await T(()=>{const c=document.querySelector('.hs-cuerpo');return c.scrollWidth<=c.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth}),'la historia se sale de lo ancho');
out.toque=await T(()=>Math.min(...[...document.querySelectorAll('.hs button')].map(b=>b.getBoundingClientRect().height))); ok(out.toque>=44,'hay botones de menos de 44 px: '+out.toque);
// Escape cierra y regresa el foco a la tarjeta
await p.keyboard.press('Escape'); await e(300); out.cierra=await T(()=>({s:!!S.sheet,f:document.activeElement.className})); ok(!out.cierra.s&&/his/.test(out.cierra.f),'al cerrar no regresa a la tarjeta: '+JSON.stringify(out.cierra));
// del perfil y de la hora
await p.click('.his >> nth=0'); await e(400); await p.click('.hs-nom'); await e(600); ok(await T(()=>S.sheet.type==='doctor'&&!!document.querySelector('.pf')),'«Ver su perfil» no abre el perfil'); await p.keyboard.press('Escape'); await e(300);
await T(()=>closeSheet()); await e(200); await p.click('.his >> nth=0'); await e(400); const v=await T(()=>document.querySelector('.hs-horas button').dataset.v); await p.click('.hs-horas button >> nth=0'); await e(600);
out.hora=await T(()=>({pantalla:S.pantalla,tipo:S.sheet&&S.sheet.type,paso:S.sheet&&S.sheet.paso})); ok(out.hora.pantalla==='auth'||out.hora.paso==='confirmar','elegir la hora desde la historia no lleva a apartar: '+JSON.stringify(out.hora));
await fin();
