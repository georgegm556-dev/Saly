// Abrir a un doctor sin tirones: el perfil se dibuja una vez y lo que llega después (fotos, video, libros) cambia solo su pedacito.
// Uso: node tests/t56.mjs app/fuente.html (ANCHO, TEMA, CAPTURAS)
import {abre} from './comun.mjs';
const {p,T,e,ok,out,foto,fin}=await abre({hora:10,mov:true});
await T(()=>{__T.medios_medico=[{id:'v1',doctor_id:'p-maria',tipo:'video',sede:'principal',orden:1,estado:'aprobado',video:'dQw4w9WgXcQ',texto:'Cómo es la primera consulta',creado:new Date().toISOString()}];__save()}); await p.goto('https://app.test/'); await e(1300);
const prepara=ms=>T(ms=>{if(!window.__o){__o=ST.mediosDe.bind(ST); window.__R=renderSheet; window.__dib=0; renderSheet=function(){__dib++; return __R.apply(this,arguments)}} S.medios=new Map(); S.ebooksMed=undefined; S._ebmCarga=false; __dib=0; ST.mediosDe=async id=>{await new Promise(r=>setTimeout(r,ms)); return __o(id)}},ms);
// 1. Con las fotos llegando a media animación y después de ella: un solo dibujo y la misma hoja
for(const ms of [60,500]){await prepara(ms);
  out['a'+ms]=await T(async ms=>{document.querySelector('#results [data-act=doctor][data-v=p-maria]').click(); await new Promise(r=>requestAnimationFrame(r)); const h=document.querySelector('.sheet'), b=document.querySelector('#sheetBody'), n=document.querySelector('.pf-nombre'), corta=[]; const t0=performance.now(); while(performance.now()-t0<200){await new Promise(r=>requestAnimationFrame(r)); if(document.querySelector('.sheet')!==h||h.style.animation==='none') corta.push(Math.round(performance.now()-t0))}
    await new Promise(r=>setTimeout(r,ms+700)); return {dib:__dib,misma:document.querySelector('.sheet')===h&&document.querySelector('#sheetBody')===b&&document.querySelector('.pf-nombre')===n,corta:corta.length,video:/dQw4w9WgXcQ/.test(b.innerHTML)}},ms);
  ok(out['a'+ms].dib===1&&out['a'+ms].misma&&!out['a'+ms].corta,'al llegar las fotos se vuelve a dibujar todo el perfil: '+JSON.stringify(out['a'+ms])); ok(out['a'+ms].video,'el video aprobado no aparece al llegar'); await foto('t56-'+ms); await p.keyboard.press('Escape'); await e(400)}
// 2. Si ya bajó o eligió hora cuando llegan, no se mueve ni la pierde; y el resultado es igual a dibujarlo desde cero
await prepara(1200); await p.click('#results [data-act=doctor][data-v=p-maria]:visible >> nth=0'); await e(350); await p.click('#slotBox .slot:not([disabled]) >> nth=0'); await T(()=>{document.querySelector('#sheetBody').scrollTop=420}); await e(80);
out.antes=await T(()=>({y:document.querySelector('#sheetBody').scrollTop,h:S.sheet.hora})); await e(1300);
out.despues=await T(()=>({y:document.querySelector('#sheetBody').scrollTop,h:S.sheet.hora,marca:document.querySelector('#slotBox [aria-pressed=true]')?.dataset.v,cta:!document.querySelector('#ctaDoc').disabled,video:/dQw4w9WgXcQ/.test(document.querySelector('#sheetBody').innerHTML)}));
ok(out.despues.h===out.antes.h&&out.despues.marca===out.antes.h&&out.despues.cta&&out.despues.video&&Math.abs(out.despues.y-out.antes.y)<120,'al llegar las fotos se pierde la hora o la posición: '+JSON.stringify([out.antes,out.despues]));
out.igual=await T(()=>{const lim=h=>h.replace(/ (style|tabindex)="[^"]*"/g,'').replace(/ class="([^"]*)"/g,(_,c)=>` class="${c.replace(/ ?(paso-in|rv-in|rv)\b/g,'').trim()}"`).replace(/\s+/g,' '); const a=lim(document.querySelector('#sheetBody').innerHTML), t=document.createElement('template'); t.innerHTML=sheetDoctor(S.sheet); return a===lim(t.content.querySelector('#sheetBody').innerHTML)}); ok(out.igual,'el perfil actualizado no queda igual que dibujado desde cero');
await p.keyboard.press('Escape'); await e(400);
// 3. Historia: tampoco se redibuja
await prepara(150); await T(()=>[...document.querySelectorAll('.his')][1].click()); await e(900); out.his=await T(()=>({dib:__dib,play:!!document.querySelector('.hs-play')})); ok(out.his.dib===1&&out.his.play,'la historia se dibuja de nuevo al llegar el video: '+JSON.stringify(out.his)); await p.keyboard.press('Escape'); await e(300);
// 4. Con el dedo puesto ya se piden sus fotos
await prepara(50); await T(()=>document.querySelector('#results [data-act=doctor][data-v=p-ana]').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))); ok(await T(()=>S.medios.has('p-ana')),'no adelanta las fotos al tocar');
await fin();
