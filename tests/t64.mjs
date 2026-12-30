// Los Puntos Saly suenan al salir y al tocarlos; se silencian aparte y respetan a quien apagó los sonidos.
// Uso: node tests/t64.mjs app/fuente.html (ANCHO, TEMA, CAPTURAS)
import {abre} from './comun.mjs';
const {p,T,e,ok,out,foto,cuenta,fin}=await abre({hora:10}); await p.addInitScript(()=>{window.__osc=0; const P=(window.BaseAudioContext||window.AudioContext).prototype, o=P.createOscillator; P.createOscillator=function(){window.__osc++; return o.call(this)}});
const va=async()=>{await p.goto('about:blank'); await p.goto('https://app.test/'); await e(1500)}, son=async f=>{const a=await T(()=>__osc); await f(); await e(250); return await T(()=>__osc)-a}, ls=(k,v)=>T(([k,v])=>v===null?localStorage.removeItem(k):localStorage.setItem(k,v),[k,v]);
await cuenta(); await T(()=>{__T.config_plataforma.push({clave:'lealtad_activa',valor:true}); __save()});
// 1. Sin puntos: la tarjeta abre «cómo funciona» y suena; el paso 2 suena mientras sube el número
await va(); ok(await T(()=>!!document.querySelector('#puntosMini:not([hidden])')),'no salen los puntos en Inicio'); out.mini=await son(()=>p.click('#puntosMini')); ok(out.mini===6,'tocar los puntos no suena: '+out.mini);
out.demo=await son(()=>p.click('.sheet [data-act=demoPaso].btn-primary')); ok(out.demo===27,'el ejemplo no suena al subir: '+out.demo); await e(2700); out.redibuja=await son(()=>T(()=>renderSheet())); ok(out.redibuja===0,'se repite al redibujar: '+out.redibuja);
out.camino=await son(()=>p.click('.sheet .camino-m.on >> nth=0')); ok(out.camino===6,'la moneda del camino no suena: '+out.camino); await p.keyboard.press('Escape'); await e(400);
// 2. Salen puntos nuevos: con un toque antes suena; sin toque se queda callado, no suena tarde
const gana=()=>T(()=>puntosGanados(100,{...S.lealtad,puntos:100})); out.gana=await son(async()=>{await gana(); await e(700)}); await foto('t64-gana'); ok(out.gana===27,'al salir puntos no suena: '+out.gana); await e(900);
ok(await T(()=>document.querySelector('.pts-pop .num').textContent==='100'),'el número no llega'); out.moneda=await son(()=>p.click('.pts-pop .moneda')); ok(out.moneda===6&&await T(()=>!!document.querySelector('.pts-pop')),'tocar la moneda no suena o cierra: '+out.moneda);
// 3. Se silencian aparte
await p.click('.pts-pop [data-act=ptsSonido]'); ok(/Que suenen/.test(await T(()=>document.querySelector('.pts-pop .sonido-btn').textContent)),'no cambia el botón'); out.mudo=await son(()=>p.click('.pts-pop .moneda')); ok(out.mudo===0,'silenciados y suenan: '+out.mudo); await p.click('.pts-pop [data-act=ptsCerrar]'); ok(!await T(()=>document.querySelector('.pts-pop')),'no cierra');
await ls('saly_sonpts',null); await ls('saly_sonido','0'); out.app0=await son(()=>p.click('#puntosMini')); ok(out.app0===0,'con los sonidos de la app apagados suenan: '+out.app0); await p.keyboard.press('Escape'); await e(300); await ls('saly_sonido',null);
// 4. En ajustes: un interruptor propio; guardar sin tocarlo no apaga nada
await T(()=>openSheet({type:'notif'})); await e(400); await foto('t64-ajustes'); ok(await T(()=>document.querySelector('#n-pts').checked&&!document.querySelector('#n-son').checked),'ajustes no muestra cómo está'); await p.click('[data-act=guardarNotif]'); await e(500); ok(await T(()=>localStorage.getItem('saly_sonido')===null&&localStorage.getItem('saly_sonpts')===null&&puntosSuenan()),'guardar sin cambios apaga el sonido');
await T(()=>openSheet({type:'notif'})); await e(400); await p.click('label.toggle:has(#n-pts)'); await p.click('[data-act=guardarNotif]'); await e(500); ok(await T(()=>!puntosSuenan()),'el interruptor no lo apaga'); await ls('saly_sonpts',null);
// 5. Recién abierta, sin tocar nada, no truena ni suena tarde
await va(); await gana(); await e(1500); ok(await T(()=>!!document.querySelector('.pts-pop')),'sin toque no sale el aviso'); out.sinToque=await T(()=>__osc);
await fin();
