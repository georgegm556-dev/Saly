// Sin lo inventado (dic 2026): con el servidor de verdad no hay médicos de ejemplo, laboratorios, membresía ni e-books que no se pueden comprar,
// y las especialidades son solo las que tienen doctor. Uso: node tests/t51.mjs app/fuente.html (ANCHO, TEMA, CAPTURAS)
import {abre} from './comun.mjs';
const {p,T,e,ok,out,foto,cuenta,fin}=await abre({hora:10});
const texto=()=>T(()=>document.body.innerText);
const PROHIBIDO=/perfil(es)? de ejemplo|datos ficticios|perfil de demostración|\bdemo\b|Próximamente/i, AUSENTE=/Membresía|Laboratorios|e-books?|tienda/i;
for(const t of ['descubrir','salud','citas','perfil']){await T(t=>{S.tab=t;render()},t); await e(250); const x=await texto(); ok(!PROHIBIDO.test(x),`${t} (sin cuenta): «${(x.match(PROHIBIDO)||[])[0]}»`); ok(!AUSENTE.test(x),`${t} (sin cuenta) anuncia «${(x.match(AUSENTE)||[])[0]}»`)}
out.mapa=await T(()=>({tarjetas:document.querySelectorAll('.dc-ej').length,docs:allDocs().filter(d=>!d.db).length}));
ok(out.mapa.tarjetas===0&&out.mapa.docs===0,'siguen cargándose médicos de ejemplo');
// pantallas apagadas: no se puede llegar ni escribiendo la pestaña
for(const t of ['servicios','membresia']) ok(await T(t=>{S.tab=t;render();return S.tab},t)==='descubrir',`se puede entrar a «${t}» aunque no existe todavía`);
// especialidades: solo las que tienen doctor y «¿Otra?»
out.esp=await T(()=>[...document.querySelectorAll('#espRow .esp-chip')].map(x=>x.innerText.trim())); ok(out.esp.length===6&&out.esp[0]==='Todas'&&out.esp.at(-1)==='¿Otra?','la fila trae especialidades sin doctor: '+out.esp);
await foto('t51-inicio');
// con cuenta
await cuenta(); for(const t of ['descubrir','salud','citas','perfil']){await T(t=>{S.tab=t;render()},t); await e(300); const x=await texto(); ok(!PROHIBIDO.test(x),`${t} (con cuenta): «${(x.match(PROHIBIDO)||[])[0]}»`); ok(!AUSENTE.test(x),`${t} (con cuenta) anuncia «${(x.match(AUSENTE)||[])[0]}»`)}
// puntos: solo premios que ya se pueden usar
await T(()=>{__T.config_plataforma.push({clave:'lealtad_activa',valor:true});__save()}); await p.goto('https://app.test/'); await e(1200); await T(()=>{S.tab='perfil';render()}); await e(900);
out.puntos=await T(()=>document.querySelector('#tarjetaSaly').innerText.replace(/\s+/g,' ')); ok(/Te faltan 100 para 10% en tu próxima consulta/.test(out.puntos)&&!/e-book|membresía|laboratorio|Pronto/i.test(out.puntos),'la tarjeta de puntos anuncia premios que no existen: '+out.puntos); ok(out.puntos.split('próxima consulta').length===2&&out.puntos.split('precio completo').length===2,'la tarjeta de puntos dice lo mismo dos veces: '+out.puntos);
// lecturas: dicen quién las escribió
await T(()=>{S.tab='salud';render()}); await e(300); await p.click('.lect'); await e(500); out.art=await T(()=>document.querySelector('.sheet').innerText.slice(-420).replace(/\s+/g,' ')); ok(/equipo de Saly/.test(out.art)&&/todavía no lo revisa un médico/.test(out.art),'la lectura no dice quién la escribió'); await foto('t51-lectura'); await p.keyboard.press('Escape');
// nadie publicado: se dice tal cual
await T(()=>{__T.doctores=[];__save()}); await p.goto('https://app.test/'); await e(1200); out.vacio=await T(()=>document.querySelector('#results').innerText.replace(/\s+/g,' ')); ok(/primeros doctores/.test(out.vacio)&&!/No encontramos/.test(out.vacio),'sin doctores parece que falló la búsqueda: '+out.vacio); await foto('t51-vacio');
await fin();
