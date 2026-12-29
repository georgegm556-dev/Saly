// Sistema integral (dic 2026) · comportamiento y accesibilidad de las piezas nuevas, con clics reales sobre el Supabase SIMULADO.
// Agenda (días, selección, panel de detalle), Mi perfil por secciones (cambios pendientes, error en otra sección, IDs únicos),
// ficha de cita solo tras la respuesta del servidor, áreas táctiles y movimiento reducido.
// Uso: node tests/t43.mjs app/fuente.html   (ANCHO=1280 para computadora)
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs'; import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname);
const ANCHO=Number(process.env.ANCHO||390), PC=ANCHO>=1100;
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'}).catch(()=>chromium.launch());
const out={}, errs=[], fallos=[]; const ok=(c,m)=>{if(!c) fallos.push(m)};
const src=fs.readFileSync(process.argv[2],'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
async function pagina(opts={}){const ctx=await b.newContext({viewport:{width:ANCHO,height:PC?900:844},timezoneId:'America/Mexico_City',...opts});
  const p=await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror',e=>errs.push(e.message));
  await p.route(/^https:\/\/(?!app\.test)/,r=>r.abort());
  await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(AQUI+'/mock5.js','utf8'),contentType:'text/javascript'}));
  await p.route('https://app.test/**',r=>r.fulfill({body:src,contentType:'text/html'})); return p}
const p=await pagina();
// Reloj a media tarde: después de las 23:00 la cita de «hoy» ya pasó y la agenda abre con «por marcar».
{const h=Number(new Date().toLocaleTimeString('en-GB',{timeZone:'America/Mexico_City',hour:'2-digit'}).slice(0,2)); if(h>=22) await p.clock.install({time:new Date(Date.now()-(h-15)*36e5)})}
const T=(f,a)=>p.evaluate(f,a), esc=ms=>p.waitForTimeout(ms);
const ymd=n=>new Date(Date.now()+n*864e5).toLocaleDateString('en-CA',{timeZone:'America/Mexico_City'});
await p.goto('https://app.test/');await esc(800);
// — Médica publicada con citas hoy y mañana —
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.click('label.rol:has(input[value=medico])');
await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await T(()=>altaIr(1));await p.fill('#d-nombre','Dra. Ana López Ruiz');await p.fill('#d-ced','12345678');await p.selectOption('#d-esp','Medicina General');
await T(()=>altaIr(3));await p.fill('#d-cons','Consultorio 304');await p.fill('#d-zona','Tlalpan');await p.fill('#d-dir','Calzada de Tlalpan 4000, Tlalpan, CDMX');
await T(()=>altaIr(4));await p.fill('[name=sv-n]','Consulta general');await p.fill('[name=sv-p]','900');await p.check('#d-terms');await p.click('#donb-form button[type=submit]');await esc(700);
const DOC=await T(()=>{const d=__T.doctores[0];d.verificado=true;d.tarjeta_ok=true;d.modos=['Presencial'];d.dias=[0,1,2,3,4,5,6];d.horas=['09:00','10:00','11:00','16:00','17:00','18:00','19:00','20:00','21:00','22:00','23:00'];__save();return d.id});
await T(([doc,f0,f1])=>{const base={doctor_id:doc,estado:'confirmada',precio:900,servicio:'Consulta general',servicio_id:'s0',descuento:0,origen:'app',modalidad:'Presencial',user_id:'u-x'};
  __T.citas.push({...base,id:'c1',fecha:f0,hora:'23:00',folio:'R1',paciente:'María González'},{...base,id:'c2',fecha:f1,hora:'16:00',folio:'R2',paciente:'Jorge Ramírez Ortega'},{...base,id:'c3',fecha:f1,hora:'17:00',folio:'R3',paciente:'Lucía Peña'});__save()},[DOC,ymd(0),ymd(1)]);
await p.goto('https://app.test/');await esc(900);
// — Agenda: días arriba, jornada del día elegido —
ok(await T(()=>{const a=document.querySelector('.ag-dias,[data-act=agDia]'),c=document.querySelector('.consultorio');return !!a&&!!c&&!!(a.compareDocumentPosition(c)&4)}),'Agenda: los días no van primero o falta el resumen del mes');
if(process.env.CAPTURAS){fs.mkdirSync(process.env.CAPTURAS,{recursive:true});await p.screenshot({path:process.env.CAPTURAS+'/t43-consultorio.png'})}
out.dias=await T(()=>[...document.querySelectorAll('[data-act=agDia]')].map(b=>[b.getAttribute('aria-pressed'),b.getAttribute('aria-label')]));
ok(out.dias.length===7&&out.dias[0][0]==='true','Agenda: no hay 7 días con «Hoy» elegido: '+JSON.stringify(out.dias.slice(0,2)));
await p.click(`[data-act=agDia][data-v="${ymd(1)}"]`);await esc(300);
out.dia2=await T(f=>({titulo:document.getElementById('hoyT')?.textContent,foco:document.activeElement?.dataset?.v,pressed:document.querySelector(`[data-act=agDia][data-v="${f}"]`)?.getAttribute('aria-pressed'),filas:[...document.querySelectorAll('.ag-jornada:first-of-type .tl-it h3')].map(h=>h.textContent)}),ymd(1));
ok(out.dia2.titulo==='Mañana'&&out.dia2.pressed==='true'&&out.dia2.foco===ymd(1),'Agenda: elegir «mañana» no cambia la jornada o pierde el foco: '+JSON.stringify(out.dia2));
ok(out.dia2.filas.join()==='Jorge Ramírez Ortega,Lucía Peña','Agenda: la jornada de mañana no lista sus citas en orden: '+out.dia2.filas.join());
// selección y detalle
await p.click('[data-act=agSel][data-v="c3"]');await esc(300);
out.sel=await T(()=>{const d=document.getElementById('agDetalle'); const cs=d&&getComputedStyle(d);
  return {visible:!!d&&cs.display!=='none',txt:d?.innerText||'',pressed:document.querySelector('[data-act=agSel][data-v="c3"]')?.getAttribute('aria-pressed'),foco:document.activeElement?.id||document.activeElement?.dataset?.v,
    masFila:getComputedStyle(document.querySelector('.tl-it[data-cita="c3"] .tl-mas')).display}});
if(PC) ok(out.sel.visible&&/Lucía Peña/.test(out.sel.txt)&&/R3/.test(out.sel.txt)&&out.sel.pressed==='true'&&out.sel.foco==='agDetalle'&&out.sel.masFila==='none','Agenda (computadora): el panel no muestra la cita elegida o no recibe el foco: '+JSON.stringify({...out.sel,txt:out.sel.txt.slice(0,80)}));
else ok(!out.sel.visible&&out.sel.pressed==='true'&&out.sel.foco==='c3'&&out.sel.masFila!=='none','Agenda (celular): el detalle debe seguir dentro de la fila y el foco en ella: '+JSON.stringify({...out.sel,txt:''}));
// Teclado: el día es alcanzable y su foco se ve
await p.focus(`[data-act=agDia][data-v="${ymd(2)}"]`);await p.keyboard.press('Enter');await esc(300);
out.teclado=await T(()=>({foco:document.activeElement?.dataset?.act,outline:getComputedStyle(document.activeElement).outlineStyle}));
ok(out.teclado.foco==='agDia','Agenda: con Enter el foco no se queda en el día');
// Áreas táctiles
out.tactil=await T(()=>[...document.querySelectorAll('.ag-dia,[data-act=docHorarios]')].map(e=>Math.round(e.getBoundingClientRect().height)).filter(h=>h<44));
ok(!out.tactil.length,'Agenda: controles de menos de 44 px: '+out.tactil.join());
// — Mi perfil por secciones —
await p.click('[data-act=tab][data-v=perfilmed]');await esc(600);
out.secs=await T(()=>[...document.querySelectorAll('[data-act=pfIr]')].map(b=>b.textContent+':'+b.getAttribute('aria-pressed')));
ok(out.secs.join('|')==='Perfil público:true|Servicios:false|Disponibilidad y sedes:false|Equipo:false|Captación:false|Cuenta y contenido:false','Mi perfil: secciones inesperadas: '+out.secs.join('|'));
// Foto del iPhone: 48 MP y más de 15 MB → se reduce en el teléfono a 640 × 800 (4:5) y se acepta (antes: «pesa más de 15 MB»)
out.fotoGrande=await T(async()=>{const c=document.createElement('canvas');c.width=8064;c.height=6048;const x=c.getContext('2d');const d=x.createImageData(8064,6048);
  for(let i=0;i<d.data.length;i+=4){const r=Math.random()*255|0;d.data[i]=r;d.data[i+1]=(r*7)&255;d.data[i+2]=(r*13)&255;d.data[i+3]=255} x.putImageData(d,0,0);
  const b=await new Promise(ok=>c.toBlob(ok,'image/jpeg',0.45)); const f=new File([b],'IMG_0001.jpg',{type:'image/jpeg'});
  const inp=document.getElementById('d-foto'); const dt=new DataTransfer(); dt.items.add(f); inp.files=dt.files; inp.dispatchEvent(new Event('change',{bubbles:true}));
  for(let k=0;k<60&&!S.foto;k++) await new Promise(r=>setTimeout(r,100));
  const im=S.foto&&await new Promise(ok=>{const i=new Image();i.onload=()=>ok([i.naturalWidth,i.naturalHeight]);i.src=S.foto.preview});
  return {mb:+(f.size/1e6).toFixed(1),lista:!!S.foto,dim:im,subida:S.foto&&S.foto.blob.size}});
ok(out.fotoGrande.mb>15&&out.fotoGrande.lista&&String(out.fotoGrande.dim)==='640,800'&&out.fotoGrande.subida<400000,'Foto grande del celular rechazada o mal recortada: '+JSON.stringify(out.fotoGrande));
await p.fill('#d-bio','Atiendo adultos. Texto pendiente sin guardar.');
await p.click('[data-act=pfIr][data-v=disp]');await esc(250);
out.disp=await T(()=>({horario:!!document.querySelector('#d-ini')&&getComputedStyle(document.querySelector('#d-ini').closest('.card')).display!=='none',bio:getComputedStyle(document.querySelector('#d-bio').closest('.card')).display,foco:document.activeElement?.id}));
ok(out.disp.horario&&out.disp.bio==='none'&&out.disp.foco==='mpDispT','Mi perfil: «Disponibilidad y sedes» no muestra los horarios o no enfoca su título: '+JSON.stringify(out.disp));
await p.click('[data-act=pfIr][data-v=pub]');await esc(250);
ok(await T(()=>document.querySelector('#d-bio').value)==='Atiendo adultos. Texto pendiente sin guardar.','Mi perfil: cambiar de sección borró un cambio pendiente');
out.ids=await T(()=>{const c={};document.querySelectorAll('[id]').forEach(e=>c[e.id]=(c[e.id]||0)+1);return Object.entries(c).filter(([k,n])=>n>1).map(([k])=>k)});
ok(!out.ids.length,'IDs duplicados: '+out.ids.join());
// error en otra sección: el precio inválido abre «Servicios» y enfoca el campo
await p.click('[data-act=pfIr][data-v=serv]');await esc(200);await p.fill('[name=sv-p]','900.5');
await p.click('[data-act=pfIr][data-v=pub]');await esc(200);
await p.click('#dForm button[type=submit], .mp-form button[type=submit]');await esc(500);
out.err=await T(()=>({sec:document.querySelector('.mp')?.dataset.sec,foco:document.activeElement?.name,msg:document.querySelector('.err-campo')?.textContent}));
ok(out.err.sec==='serv'&&out.err.foco==='sv-p'&&/enteros/.test(out.err.msg||''),'Mi perfil: un error en Servicios no abre su sección ni enfoca el campo: '+JSON.stringify(out.err));
ok(await T(d=>__T.doctores.find(x=>x.id===d).servicios[0].p,DOC)===900,'Mi perfil: se guardó un precio inválido');
await p.fill('[name=sv-p]','900');
// — Paciente: la ficha solo aparece con la respuesta del servidor —
await T(()=>{const b=document.querySelector('[data-act=logout]'); b.click()});await esc(600);
await p.goto('https://app.test/');await esc(800);
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.fill('#a-mail','maria@correo.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.fill('#o-nombre','María González');await p.check('#o-aviso');await p.click('#onbForm button[type=submit]');await esc(600);
await T(d=>document.querySelector(`[data-act=doctor][data-v="${d}"]`).click(),DOC);await esc(600);
await T(()=>{const b=document.querySelector('#sheetRoot [data-act=fecha]:not([disabled])');b&&b.click()});await esc(200);
await p.click('#sheetRoot [data-act=hora]:not([disabled])');await esc(200);await p.click('#sheetRoot [data-act=continuar]');await esc(400);
await T(()=>{const o=ST.reservar; let n=0; ST.reservar=async(...a)=>{if(!n++) throw new Error('Failed to fetch'); return o.apply(ST,a)}});
await p.click('#sheetRoot [data-act=confirmar]');await esc(500);
out.fallo=await T(()=>({ficha:!!document.querySelector('#sheetRoot .te-esperan'),titulo:document.querySelector('#sheetRoot .hero-ok h2')?.textContent||'',paso:S.sheet&&S.sheet.paso}));
ok(!out.fallo.ficha&&!/confirmada/.test(out.fallo.titulo)&&out.fallo.paso==='confirmar','Reserva: con error de red aparece una confirmación: '+JSON.stringify(out.fallo));
await p.click('#sheetRoot [data-act=confirmar], #sheetRoot #errFijo button');await esc(700);
out.listo=await T(()=>{const s=document.querySelector('#sheetRoot'), t=s.innerText, h=(document.querySelector('#sheetRoot .hero-ok h2')?.textContent.match(/\d+:\d\d/)||[])[0]; return {titulo:document.querySelector('#sheetRoot .hero-ok h2')?.textContent,veces:t.split(h).length-1,folio:s.querySelector('[data-folio]')?.textContent,ruta:!!s.querySelector('#rutaTiempo'),lleva:!!s.querySelector('.lleva input'),status:document.querySelector('#sheetRoot .hero-ok')?.getAttribute('role')}});
ok(/^Te (esperan|conectas) .+ a las \d+:\d\d\.$/.test(out.listo.titulo||'')&&out.listo.veces===1&&/^HD/.test(out.listo.folio||'')&&out.listo.ruta&&out.listo.lleva&&out.listo.status==='status','Reserva: la confirmación repite la hora o le falta folio, ruta o qué llevar: '+JSON.stringify(out.listo));
if(process.env.CAPTURAS){fs.mkdirSync(process.env.CAPTURAS,{recursive:true});await esc(900);await p.screenshot({path:process.env.CAPTURAS+'/t43-confirmada.png'})}
await p.click('#sheetRoot [data-act=verCitas]');await esc(600);
out.mis=await T(()=>{const f=document.querySelector('.cita.dia'); return {n:document.querySelectorAll('.cita').length,estado:f?.querySelector('.cita-when .tag')?.textContent||'',titulo:f?.querySelector('h2')?.textContent,orden:[...(f?.querySelectorAll('.dia-mas dt')||[])].map(x=>x.textContent).join(',')}});
ok(out.mis.n===1&&out.mis.estado===''&&/ a las \d+:\d\d$/.test(out.mis.titulo||'')&&out.mis.orden==='Servicio,Lugar,Pago,Paciente,Folio','Mis citas: la ficha no sigue el orden fijo: '+JSON.stringify(out.mis));
// — Movimiento reducido: sin transiciones —
const q=await pagina({reducedMotion:'reduce'}); await q.goto('https://app.test/');await q.waitForTimeout(800);
out.reducido=await q.evaluate(()=>getComputedStyle(document.querySelector('.btn,button')).transitionDuration);
ok(/^0s/.test(out.reducido),'Movimiento reducido: los botones siguen animando: '+out.reducido);
out.splash=await q.evaluate(()=>!!document.getElementById('splash'));
ok(!out.splash,'El logotipo de arranque sigue tapando la app');
console.log(JSON.stringify(out,null,1)); console.log('errores:',JSON.stringify(errs));
if(errs.length) fallos.push('errores de página: '+errs.join(' | '));
console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN'); await b.close(); process.exit(fallos.length?1:0);
