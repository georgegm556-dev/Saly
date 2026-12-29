// Primera carga con conexión lenta: los médicos llegan DESPUÉS del primer dibujo.
// Mientras tanto no se dice «no hay profesionales»; al llegar aparecen «Conócelos» y la fila de especialidades con médicos reales,
// sin perder lo que la persona escribió ni dónde estaba. Si falla la conexión, se dice que falló.
// Uso: node tests/t49.mjs app/fuente.html   (ANCHO=1280 para computadora, CAPTURAS=carpeta)
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs'; import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname), W=Number(process.env.ANCHO||390), CAP=process.env.CAPTURAS;
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'}).catch(()=>chromium.launch());
const errs=[],fallos=[],out={};const ok=(c,m)=>{if(!c) fallos.push(m)};
const src=fs.readFileSync(process.argv[2],'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
const mock=fs.readFileSync(AQUI+'/mock5.js','utf8');
// Envuelve solo la lectura de «doctores»: tarda `ms` o falla.
const lento=(ms,falla)=>`;(()=>{const cc=window.supabase.createClient;window.supabase.createClient=(...a)=>{const s=cc(...a),f=s.from.bind(s);s.from=t=>{const q=f(t);if(t!=='doctores') return q;const th=q.then.bind(q);q.then=(ok,ko)=>new Promise(r=>setTimeout(r,${ms})).then(()=>window.__falla!==false&&${!!falla}?ok({data:null,error:{code:'x',message:'sin red'}}):th(ok,ko));return q};return s}})();`;
let extra='';
const c=await b.newContext({viewport:{width:W,height:W>=1100?900:844},timezoneId:'America/Mexico_City'});const p=await c.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errs.push(e.message));
await p.route(/^https:\/\/(?!app\.test)/,r=>r.abort());
await p.route('**/supabase.js',r=>r.fulfill({body:mock+extra,contentType:'text/javascript'}));await p.route('https://app.test/**',r=>r.fulfill({body:src,contentType:'text/html'}));
const T=(f,a)=>p.evaluate(f,a), esc=m=>p.waitForTimeout(m), foto=async n=>{if(!CAP) return;fs.mkdirSync(CAP,{recursive:true});await p.screenshot({path:`${CAP}/${n}-${W}.png`,fullPage:true})};
await p.goto('https://app.test/');await esc(700);
const D=JSON.parse(fs.readFileSync(AQUI+'/diseno-docs.json'));D[0].especialidad='Alergología';D[1].especialidad='Nefrología';await T(d=>{__T.doctores=d;__save()},D);
const fila=()=>T(()=>[...document.querySelectorAll('#espRow .esp-chip')].map(x=>x.innerText.trim())), orden=l=>l.slice(1).join()===l.slice(1).sort((a,b)=>a.localeCompare(b,'es',{sensitivity:'base'})).join();

// 1. Mientras cargan
extra=lento(1800);await p.goto('https://app.test/');await p.waitForSelector('#q');await esc(500);
out.antes=await T(()=>({docs:allDocs().filter(d=>d.db).length,vacio:/Aún no hay profesionales|Perfil de ejemplo/i.test(document.querySelector('main').innerText),espera:document.querySelectorAll('.dc-espera').length,estado:document.querySelector('#results [role=status]')?.textContent}));await foto('1-espera');
ok(out.antes.docs===0&&!out.antes.vacio&&out.antes.espera===3&&/Cargando/.test(out.antes.estado||''),'mientras cargan dice que no hay profesionales o no indica que está cargando');
await p.fill('#q','pan');const alto=await T(()=>document.querySelector('#espBloque').getBoundingClientRect().top);
await esc(2200);await foto('2-llegaron');
// 2. Al llegar
out.despues=await T(()=>({docs:allDocs().filter(d=>d.db).length,his:document.querySelectorAll('.his[data-act=doctor]').length,espera:document.querySelectorAll('.dc-espera,.ep-his').length,q:document.querySelector('#q').value,foco:document.activeElement.id,mide:(__T.ev27||[]).map(e=>e.e)}));
ok(out.despues.docs===4&&out.despues.his===4&&out.despues.espera===0,'al llegar los médicos no aparece «Conócelos»');
ok(out.despues.q==='pan'&&out.despues.foco==='q','al llegar los médicos se pierde lo escrito o el foco');
out.salto=Math.round(await T(()=>document.querySelector('#espBloque').getBoundingClientRect().top)-alto);ok(W>=1100||Math.abs(out.salto)<=24,'la pantalla brinca al llegar los médicos: '+out.salto+' px');
out.fila=await fila();ok(out.fila.includes('Alergología')&&out.fila.includes('Nefrología')&&out.fila.length===12&&orden(out.fila),'la fila de especialidades no trae las de médicos reales en orden: '+out.fila);
// 3. Otra actualización sin cambios no vuelve a dibujar ni mueve la fila
await T(()=>{document.querySelector('.his-row').scrollLeft=60;window._h=document.querySelector('.his');window._e=document.querySelector('#espRow');render(true)});
ok(await T(()=>window._h===document.querySelector('.his')&&window._e===document.querySelector('#espRow')),'cada actualización vuelve a dibujar «Conócelos» o las especialidades');
// 4. «Ver todas» abierta no se cierra sola
await p.click('[data-act=espMas]');await T(()=>render(true));ok((await fila()).length===41,'una actualización cierra «Ver todas»');
// 5. Sin conexión: lo dice y se puede reintentar
extra=lento(200,true);await p.goto('https://app.test/');await esc(1500);out.falla=await T(()=>document.querySelector('#results').innerText.slice(0,90));ok(/No pudimos cargar/.test(out.falla),'si falla la conexión no lo dice');await foto('3-falla');
await T(()=>{window.__falla=false});await p.click('[data-act=reintentarCarga]');await esc(900);ok(await T(()=>document.querySelectorAll('.his[data-act=doctor]').length===4),'«Reintentar» no trae a los médicos');

console.log(JSON.stringify(out,null,1));console.log('errores:',errs);ok(!errs.length,'errores de página');
console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN');await b.close();
