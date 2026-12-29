// «Te cuida el tiempo» y sin datos repetidos (dic 2026): la cita dicha una vez al confirmar, y en Citas a qué hora salir, qué preguntar y si el doctor va tarde.
// Uso: node tests/t54.mjs app/fuente.html (ANCHO, TEMA, CAPTURAS)
import {abre} from './comun.mjs';
const {p,T,e,ok,out,foto,cuenta,fin,W}=await abre({hora:10});
await cuenta(); await T(()=>document.querySelector('[data-act=doctor][data-v=p-ana]').click()); await e(600);
await p.click('#slotBox .slot[data-v="16:00"]'); await p.click('#ctaDoc'); await e(400);
const cuenta1=(t,re)=>(t.match(re)||[]).length;
out.conf=await T(()=>document.querySelector('.sheet').innerText); ok(cuenta1(out.conf,/16:00/g)===1&&cuenta1(out.conf,/Ana López/g)<=2&&cuenta1(out.conf,/\$900/g)===2,'al confirmar se repite la hora, el nombre o el precio'); ok(!/paso|1\.|Qué sigue/i.test(out.conf),'siguen los pasos numerados'); out.conf=undefined; await foto('t54-confirmar');
await p.fill('#b-mot','me arde la garganta'); await p.click('.sheet-foot [data-act=confirmar]'); await e(900);
out.lista=await T(()=>{const t=document.querySelector('.sheet').innerText; return {hora:t.split('16:00').length-1,conf:(t.match(/confirmad/gi)||[]).length,precio:t.split('$900').length-1,folio:document.querySelector('.sheet [data-folio]')?.textContent}});
ok(out.lista.hora===1&&out.lista.conf===1&&out.lista.precio===1&&/^HD/.test(out.lista.folio||''),'la confirmación repite datos o no trae folio: '+JSON.stringify(out.lista)); await foto('t54-listo');
// lo que hay que llevar se queda palomeado
await p.click('.lleva label >> nth=0'); await p.click('[data-act=verCitas]'); await e(700);
out.dia=await T(()=>{const d=document.querySelector('.cita.dia'); return {t:d.querySelector('h2').textContent,sal:d.querySelector('.rt-hora').textContent,llega:d.querySelector('.rt-llega').innerText.replace(/\s+/g,' '),franja:getComputedStyle(d).borderLeftWidth,tag:d.querySelector('.cita-when .tag')?.textContent||''}});
ok(out.dia.t==='Hoy a las 16:00'&&out.dia.sal==='15:20'&&/Llegas 15:50/.test(out.dia.llega)&&!out.dia.tag,'la cita no dice a qué hora salir: '+JSON.stringify(out.dia)); await foto('t54-dia');
// preguntas: se anotan, sobreviven a cerrar la app y nunca salen del teléfono
await p.click('.preg-ideas button >> nth=0'); await e(120); await p.fill('#preg-txt','<b>¿Puedo</b> tomar café?'); await p.press('#preg-txt','Enter'); await e(200);
out.preg=await T(()=>({n:document.querySelectorAll('.preg li').length,b:document.querySelectorAll('.preg li b').length,foco:document.activeElement.id})); ok(out.preg.n===2&&out.preg.b===0&&out.preg.foco==='preg-txt','anotar una pregunta falla, no escapa el texto o pierde el foco: '+JSON.stringify(out.preg));
await p.goto('https://app.test/'); await e(1200); await T(()=>{S.tab='citas';render()}); await e(500);
ok(await T(()=>document.querySelectorAll('.preg li').length)===2,'las preguntas se borran al cerrar la app'); ok(!(await T(()=>JSON.stringify(__T))).includes('tomar café'),'las preguntas salen del teléfono');
await p.click('.preg li .icon-btn >> nth=0'); await e(150); ok(await T(()=>document.querySelectorAll('.preg li').length)===1,'no se puede quitar una pregunta');
// el doctor va tarde: cambia la hora de salir
await T(()=>{__T.citas[0].retraso_min=20;__save();return ST.refresh('citas')}); await e(700);
out.tarde=await T(()=>({b:document.querySelector('.tarde')?.innerText.replace(/\s+/g,' '),sal:document.querySelector('.rt-hora').textContent,antes:document.querySelector('.rt-antes')?.textContent,at:document.querySelector('.rt-llega').innerText.replace(/\s+/g,' ')})); ok(/La doctora va 20 min tarde/.test(out.tarde.b||'')&&out.tarde.sal==='15:40'&&out.tarde.antes==='15:20'&&/Te atiende 16:20/.test(out.tarde.at),'el retraso no cambia la hora de salir: '+JSON.stringify(out.tarde)); await foto('t54-tarde');
// avisarle a alguien: el menú del teléfono, con el texto listo y sin el motivo
out.comparte=await T(async()=>{let q=null; navigator.share=async x=>{q=x}; document.querySelector('.dia [data-act=avisarle]').click(); await new Promise(r=>setTimeout(r,300)); return q}); ok(/Tengo cita con la Dra\. Ana López Ruiz hoy a las 16:00/.test(out.comparte?.text||'')&&/20 minutos tarde/.test(out.comparte.text)&&/google\.com\/maps/.test(out.comparte.url||'')&&!/garganta/.test(JSON.stringify(out.comparte)),'«Avisarle a alguien» no lleva hora y lugar, o cuenta el motivo: '+JSON.stringify(out.comparte));
// cambiar y cancelar siguen a la mano
out.acc=await T(()=>[...document.querySelectorAll('.dia-acc button')].map(b=>b.textContent)); ok(out.acc.join()==='Cambiar,Cancelar','no se puede cambiar o cancelar: '+out.acc);
await p.click('.dia-acc [data-act=cancelar]'); await e(200); ok(/¿Cancelar esta cita\?/.test(await T(()=>document.querySelector('.dia').innerText)),'cancelar no pregunta antes'); await p.click('[data-act=cancelarNo]'); await e(200);
// dos citas: la primera completa, la otra corta y sin franja de color
await T(()=>{const c=JSON.parse(JSON.stringify(__T.citas[0])), f=new Date(Date.now()+3*864e5).toLocaleDateString('en-CA',{timeZone:'America/Mexico_City'}); __T.citas.push({...c,id:'otra',folio:'HDOTRA',fecha:f,hora:'11:30',inicio:new Date(f+'T11:30:00-06:00').toISOString(),retraso_min:0});__save();return ST.refresh('citas')}); await e(700);
out.dos=await T(()=>({n:document.querySelectorAll('.cita').length,dia:document.querySelectorAll('.cita.dia').length,h:[...document.querySelectorAll('#view h2')].map(x=>x.textContent),franja:[...document.querySelectorAll('.lista-citas .cita')].map(x=>{const a=getComputedStyle(x),b=getComputedStyle(x,'::before');return parseFloat(a.borderLeftWidth)>2||(b.content!=='none'&&parseFloat(b.width)<8&&parseFloat(b.height)>30)})})); ok(out.dos.n===2&&out.dos.dia===1&&out.dos.h.includes('Después')&&!out.dos.franja.some(Boolean),'la segunda cita no va aparte o trae la franja azul: '+JSON.stringify(out.dos)); await foto('t54-dos');
ok(await T(()=>document.documentElement.scrollWidth<=innerWidth),'Citas se sale de lo ancho');
await fin();
