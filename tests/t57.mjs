// Gesto de cada especialidad al tocarla: uno propio, corto, sin repetirse, que no estorba ni deja rastro.
// Uso: node tests/t57.mjs app/fuente.html (ANCHO, TEMA, CAPTURAS)
import {abre} from './comun.mjs';
const {p,T,e,ok,out,foto,fin}=await abre({hora:10,mov:true});
// 1. Al tocar: filtra igual que antes, hace su gesto una vez y queda limpio
const chip=s=>`#espRow [data-act=esp][data-v="${s}"]`; const L=await T(()=>[...document.querySelectorAll('#espRow [data-act=esp]')].map(b=>b.dataset.v)); out.fila=L;
for(const s of L.slice(1).concat('Todas')){const antes=await T(q=>document.querySelector(q).innerText.trim(),chip(s)); await p.click(chip(s)); const r=await T(q=>{const b=document.querySelector(q); return {on:b.getAttribute('aria-pressed'),mueve:!!b._ge,anima:b.parentElement.getAnimations({subtree:true}).length}},chip(s)); await e(180); await foto('t57-'+s.replace(/\W/g,''));
  await e(1050); const z=await T(([q,s])=>{const b=document.querySelector(q); return {t:b.innerText.trim(),ge:b.querySelectorAll('.ge,.esp-l>span').length,vivo:!!b._ge,an:b.parentElement.getAnimations({subtree:true}).filter(a=>a.playState!=='finished').length,malas:[...document.querySelectorAll('#results .dc-esp-n')].filter(x=>s!=='Todas'&&x.textContent!==s).length}},[chip(s),s]);
  ok(r.on==='true'&&r.mueve&&r.anima>0,s+': no hace su gesto '+JSON.stringify(r)); ok(z.t===antes&&!z.ge&&!z.vivo&&!z.an,s+': deja rastro '+JSON.stringify([antes,z])); ok(!z.malas,s+': no filtra bien')}
// 2. Las 40 de la lista tienen gesto propio, duran menos de 1.2 s y no cambian el tamaño ni la palabra
out.todas=await T(()=>{const w=document.createElement('div'); w.className='chips esp-row abierta'; document.querySelector('main').append(w); const R={sin:[],largo:[],mal:[],iguales:[]}, vistos=new Map();
  for(const s of ESP_LISTA){w.innerHTML=espChip(s,0,0); const b=w.firstChild; b.setAttribute('aria-pressed','true'); const a=b.offsetWidth, t=b.innerText; gestoEsp(b); if(!Object.keys(GESTO).some(k=>k&&(s===k))) R.sin.push(s); if(!b._ge){R.mal.push(s+' falla'); continue}
    const an=b.getAnimations({subtree:true}), ms=Math.max(...an.map(x=>x.effect.getComputedTiming().endTime)); if(ms>1200) R.largo.push(s+' '+ms); if(an.some(x=>x.effect.getTiming().iterations!==1)) R.mal.push(s+' se repite'); if(Math.abs(b.offsetWidth-a)>1.5) R.mal.push(s+' cambia de ancho '+(b.offsetWidth-a));
    const f=GESTO[s].toString(); if(vistos.has(f)) R.iguales.push(s+'='+vistos.get(f)); vistos.set(f,s); b._ge(); if(b.innerText!==t||b.querySelector('.ge')) R.mal.push(s+' no se limpia')}
  w.remove(); return R});
ok(!out.todas.sin.length&&!out.todas.largo.length&&!out.todas.mal.length,'gestos: '+JSON.stringify(out.todas)); ok(!out.todas.iguales.length,'gestos repetidos: '+out.todas.iguales.join());
// 3. Tocar varias veces seguidas no los encima
await T(q=>{const b=document.querySelector(q); for(let i=0;i<5;i++) b.click()},chip(L[1])); ok(await T(q=>document.querySelectorAll(q+' .ge').length<=3,chip(L[1])),'se enciman los gestos'); await e(1200);
// 4. Con «reducir movimiento» solo se elige
await p.emulateMedia({reducedMotion:'reduce'}); await p.click(chip(L[2])); ok(await T(q=>{const b=document.querySelector(q); return b.getAttribute('aria-pressed')==='true'&&!b._ge&&!b.querySelector('.ge')},chip(L[2])),'se mueve con «reducir movimiento»');
await fin();
