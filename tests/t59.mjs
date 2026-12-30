// El equipo de Saly aprueba las fotos de un doctor: el aviso lleva a las fotos, se publican y, si no se puede, dice por qué.
// Uso: node tests/t59.mjs app/fuente.html (ANCHO, TEMA, CAPTURAS)
import {abre} from './comun.mjs';
const {p,T,e,ok,out,foto,cuenta,fin}=await abre({hora:10}); await cuenta();
const D='p-ana'; await T(D=>{__T.admins=[__T.perfiles[0].id]; __T.medios_medico=['#con Sala de espera','#pro','#cir Artroscopia'].map((t,i)=>({id:'m'+i,doctor_id:D,tipo:'lugar',sede:'p',orden:i+1,texto:t,foto:`u/abcdefghij${i}k.webp`,muestra:[],estado:'pendiente',creado:new Date().toISOString()})); __save()},D);
await p.goto('https://app.test/'); await e(1100); await T(()=>{ST.adminMedicos=async()=>[]}); await T(()=>contarPendAdmin()); await e(300);
// Antes de aprobar, el perfil se abre sin fotos (y queda guardado así en la memoria del teléfono)
await T(D=>document.querySelector(`#results [data-act=doctor][data-v=${D}]`).click(),D); await e(500); out.sin=await T(()=>document.querySelectorAll('.lugar-grid figure').length); await p.keyboard.press('Escape'); await e(250);
// 1. El aviso lleva directo a las fotos
out.aviso=await T(()=>[...document.querySelectorAll('.admin-pend')].map(x=>x.dataset.v+'|'+x.querySelector('b').textContent)); ok(out.aviso.join()==='contenido|3 fotos o videos por revisar','aviso: '+out.aviso);
await p.click('.admin-pend'); await e(500); await foto('t59-fotos'); out.abre=await T(()=>({n:document.querySelectorAll('#adminMedios article').length,tab:document.querySelector('.bandejas [aria-pressed=true]').textContent.replace(/\s+/g,' ')})); ok(out.abre.n===3&&/Fotos y e-books 3/.test(out.abre.tab),'el aviso no lleva a las fotos: '+JSON.stringify(out.abre));
// 2. Si alguien llega por «Médicos» y no hay médicos, ahí mismo se ofrece ir a las fotos
await p.click('.bandejas [data-v=medicos]'); await e(200); ok(await T(()=>/Ver 3 fotos por revisar/.test(document.querySelector('#view').innerText)),'«Médicos» no dice que hay fotos'); await p.click('.card.empty [data-act=adminBandeja]'); await e(200);
// 3. Un fallo del servidor se queda escrito en esa foto y se puede reintentar
await T(()=>{window.__r=AG.rpc; AG.rpc=async(n,x)=>{if(n==='admin_revisar_medio') throw {message:'permission denied'}; return __r.call(AG,n,x)}}); await p.click('[data-act=adminMedioOk] >> nth=0'); await e(300);
out.fallo=await T(()=>({t:document.querySelector('#adminMedios article .msg.err')?.textContent,libre:!document.querySelector('[data-act=adminMedioOk]').disabled,n:document.querySelectorAll('#adminMedios article').length})); ok(/permission denied/.test(out.fallo.t||'')&&out.fallo.libre&&out.fallo.n===3,'el fallo no se explica: '+JSON.stringify(out.fallo)); await T(()=>{AG.rpc=__r});
// 4. Aprobar las tres
for(let i=0;i<3;i++){await p.click('[data-act=adminMedioOk] >> nth=0'); await e(300)} out.fin=await T(()=>({bd:__T.medios_medico.map(m=>m.estado).join(),txt:/Sin fotos por revisar/.test(document.querySelector('#view').innerText)})); ok(out.fin.bd==='aprobado,aprobado,aprobado'&&out.fin.txt,'no se aprueban: '+JSON.stringify(out.fin));
// 5. Y el perfil del doctor ya las enseña, sin recargar
await p.click('[data-act=adminCerrar]'); await e(500); ok(await T(()=>!document.querySelector('.admin-pend')),'el aviso no se quita'); await T(D=>document.querySelector(`#results [data-act=doctor][data-v=${D}]`).click(),D); await e(700); out.con=await T(()=>document.querySelectorAll('.lugar-grid figure').length); ok(out.sin===0&&out.con===3,'el perfil no enseña las fotos aprobadas: '+[out.sin,out.con]); await p.keyboard.press('Escape'); await e(250);
// 6. Si no cargan, lo dice
await T(()=>{AG.rpc=async(n,x)=>{if(n==='admin_medios') throw {message:'Failed to fetch'}; return __r.call(AG,n,x)}; S.adminBandeja='contenido'; abrirAdmin(false)}); await e(500); ok(await T(()=>/No pudimos cargar las fotos/.test(document.querySelector('#view').innerText)),'si no cargan, la pantalla queda vacía');
await fin();
