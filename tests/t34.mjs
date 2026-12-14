// Fotos y video del perfil (actualización 26): el médico sube «Conóceme», «Así llegas» y «El lugar por dentro»,
// todo queda en revisión, el equipo de Saly aprueba o pide cambios, y el paciente lo ve en el perfil,
// en la confirmación, en Mis citas, en el calendario y con el enlace ?llegar=. También revisa los accesos rápidos en teléfono.
// Uso: node tests/t34.mjs app/fuente.html   (usa tests/mock5.js como Supabase falso)
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname);
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'}).catch(()=>chromium.launch());
const out={};const errs=[];const fallos=[];const ok=(c,m)=>{if(!c) fallos.push(m)};
const CAP=process.env.CAPTURAS;
const src=fs.readFileSync(process.argv[2],'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
async function nueva(w){const ctx=await b.newContext({viewport:{width:w,height:844},deviceScaleFactor:CAP?2:1});const p=await ctx.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errs.push(e.message));
  await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(AQUI+'/mock5.js','utf8'),contentType:'text/javascript'}));
  await p.route('https://app.test/**',r=>r.fulfill({body:src,contentType:'text/html'}));return {ctx,p}}

// --- 1. Accesos rápidos en varios anchos: ninguna palabra partida ni letras en columna
out.qa={};
for(const w of [320,360,390,430,600,800,1280]){const {ctx,p}=await nueva(w); await p.goto('https://app.test/');await p.waitForTimeout(900);
  out.qa[w]=await p.evaluate(()=>[...document.querySelectorAll('.mas-it')].map(bt=>{const b=bt.querySelector('b'),r=b.getBoundingClientRect(),lh=parseFloat(getComputedStyle(b).lineHeight)||20;return {t:b.textContent,lineas:Math.round(r.height/lh),ancho:Math.round(r.width),alto:Math.round(bt.getBoundingClientRect().height)}}));
  if(CAP){fs.mkdirSync(CAP,{recursive:true});await (await p.$('.mas-grid')).screenshot({path:`${CAP}/qa-${w}.png`})}
  ok(out.qa[w].every(x=>x.lineas===1&&x.ancho>=50),`accesos rápidos a ${w}px: un nombre se parte o queda en columna (${JSON.stringify(out.qa[w])})`);
  ok(new Set(out.qa[w].map(x=>x.alto)).size===1,`accesos rápidos a ${w}px: alturas distintas`);
  await ctx.close()}

const {p}=await nueva(390);
const T=(f,a)=>p.evaluate(f,a); const esc=ms=>p.waitForTimeout(ms);
const foto=async n=>{if(!CAP) return; await esc(350); await p.screenshot({path:`${CAP}/${n}.png`})};
const img=async(c1,c2)=>Buffer.from((await T(([a,b])=>{const c=document.createElement('canvas');c.width=1200;c.height=900;const x=c.getContext('2d');x.fillStyle=b;x.fillRect(0,0,1200,900);x.fillStyle=a;for(let i=0;i<1200;i+=60)x.fillRect(i,200+(i%180),30,700);x.strokeStyle='#fff';x.lineWidth=10;x.strokeRect(450,300,300,600);return c.toDataURL('image/png').split(',')[1]},[c1,c2])),'base64');
await p.goto('https://app.test/');await esc(900);

// --- 2. Médica registrada y aprobada
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.click('label.rol:has(input[value=medico])');
await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.evaluate(()=>altaIr(1));await p.fill('#d-nombre','Dra. Ana López Ruiz');await p.fill('#d-ced','12345678');await p.selectOption('#d-esp','Medicina General');
await p.fill('#d-uni','UNAM');await p.fill('#d-exp','10');await p.evaluate(()=>altaIr(3));await p.fill('#d-cons','Consultorio 304');await p.fill('#d-zona','Tlalpan');await p.fill('#d-dir','Calzada de Tlalpan 4000, Tlalpan, CDMX');
await p.evaluate(()=>altaIr(4));await p.fill('[name=sv-n]','Consulta general');await p.fill('[name=sv-p]','650');await p.evaluate(()=>altaIr(4));await p.check('#d-terms');await p.click('#donb-form button[type=submit]');await esc(700);
await T(()=>{const d=__T.doctores[0];d.verificado=true;d.tarjeta_ok=true;d.dias=[0,1,2,3,4,5,6];__T.admins=[d.user_id];__save()});
await p.click('[data-act=tab][data-v=perfilmed]');await esc(600);
out.card=await T(()=>document.querySelector('[data-act=mediosAbrir]')?.innerText.replace(/\s+/g,' '));
ok(/Fotos y video de tu perfil/.test(out.card||'')&&/0 de 9 fotos/.test(out.card||''),'no aparece la tarjeta de fotos y video en Mi perfil');
await p.click('[data-act=mediosAbrir]');await esc(500);
await foto('1-medios-vacio');

// video: enlace malo, luego bueno
await p.fill('#mv-url','https://vimeo.com/123');await p.fill('#mv-r1','Cómo es la primera consulta');await p.click('[data-act=medioVideo]');await esc(300);
out.vidErr=await T(()=>document.querySelector('.sheet .msg.err')?.innerText);
ok(/YouTube/.test(out.vidErr||''),'un enlace que no es de YouTube no muestra error');
await p.fill('#mv-url','https://youtube.com/shorts/dQw4w9WgXcQ?feature=share');await p.fill('#mv-r2','Qué traer');await p.fill('#mv-r3','Cuándo venir');await p.click('[data-act=medioVideo]');await esc(500);
out.vid=await T(()=>__T.medios_medico.find(m=>m.tipo==='video'));
ok(out.vid&&out.vid.video==='dQw4w9WgXcQ'&&out.vid.estado==='pendiente'&&out.vid.texto.split('\n').length===3,'el video no se guardó pendiente con su resumen');

// fotos
async function subir(tipo,orden,buf,texto,acc,nopac=true){
  await p.click(`[data-act=medioTomar][data-v="${tipo}|p|${orden}"]`);await esc(300);
  await p.setInputFiles('#mc-file',{name:'foto.png',mimeType:'image/png',buffer:buf});await p.waitForSelector('.cap-prev');await esc(200);
  if(texto!=null) await p.fill('#mc-txt',texto);
  for(const k of acc||[]) await p.check(`input[name=mc-acc][value=${k}]`);
  if(nopac) await p.check('#mc-nopac');
  await p.click('.sheet-foot [data-act=medioEnviar]');await esc(600)}
const f1=await img('#1d4f5a','#c9e3e8'), f2=await img('#6b4a2a','#eadbc4'), f3=await img('#333355','#dcdcf0');
// sin confirmar «no aparece ningún paciente»: error fijo y no se sube
await subir('ruta',1,f1,'Entra por la puerta principal de la torre.',['sin_escalones'],false);
out.sinPac=await T(()=>({err:document.querySelector('#errFijo')?.innerText,subidas:__T.medios_medico.filter(m=>m.tipo==='ruta').length,checks:[...document.querySelectorAll('.cap-checks li')].map(x=>x.textContent)}));
ok(/ningún paciente/.test(out.sinPac.err||'')&&out.sinPac.subidas===0,'se pudo enviar sin confirmar que no aparecen pacientes');
ok(out.sinPac.checks.some(x=>/GPS/.test(x))&&out.sinPac.checks.some(x=>/KB/.test(x)),'la foto no muestra la revisión automática');
await foto('2-captura');
await p.check('#mc-nopac');await p.click('.sheet-foot [data-act=medioEnviar]');await esc(600);
await subir('ruta',2,f2,'Elevadores del fondo, piso 3.',['elevador']);
await subir('lugar',1,f3,'',[]);
await subir('lugar',2,f1,'',[]);
out.trasSubir=await T(()=>({tipo:S.sheet&&S.sheet.type,aviso:document.querySelector('.sheet .save')?.textContent,est:[...document.querySelectorAll('.med-est')].map(x=>x.textContent),
  medios:__T.medios_medico.map(m=>m.tipo+m.orden+':'+m.estado+':'+m.foto),ses:__T.medios_medico.filter(m=>m.foto).every(m=>sessionStorage.getItem('foto:'+m.foto)&&sessionStorage.getItem('foto:'+m.foto.replace(/\.(webp|jpg)$/,'-m.$1')))}));
ok(out.trasSubir.tipo==='medios'&&/enviada/.test(out.trasSubir.aviso||''),'después de enviar no regresa a la lista con aviso');
ok(out.trasSubir.est.filter(x=>x==='En revisión').length===5,'no muestra «En revisión» en video y 4 fotos');
ok(out.trasSubir.ses,'no se subieron la foto grande y la miniatura');
ok(await T(()=>__T.medios_medico.filter(m=>m.foto).every(m=>m.foto.startsWith(__T.doctores[0].user_id+'/')&&/\/[a-z0-9]{8,40}\.(webp|jpg)$/.test(m.foto))),'la ruta de la foto no cumple la regla del servidor');
await foto('3-medios-en-revision');
await p.click('.sheet [data-act=close]');await esc(200);

// --- 3. Equipo de Saly: aprueba todo menos una foto
await T(()=>{S.admin=true;abrirAdmin()});await esc(700);
await p.click('[data-act=adminBandeja][data-v=contenido]');await esc(300);out.admin=await T(()=>document.querySelectorAll('#adminMedios article').length);
ok(out.admin===5,'el equipo no ve las 5 piezas por revisar');
await foto('4-admin');
const ids=await T(()=>__T.medios_medico.map(m=>({id:m.id,k:m.tipo+m.orden})));
for(const x of ids){ if(x.k==='lugar2') await p.click(`[data-act=adminMedioNo][data-v="${x.id}|Aparece una persona"]`); else await p.click(`[data-act=adminMedioOk][data-v="${x.id}"]`); await esc(250)}
out.estados=await T(()=>__T.medios_medico.map(m=>m.tipo+m.orden+':'+m.estado));
ok(out.estados.filter(x=>/aprobado/.test(x)).length===4&&out.estados.includes('lugar2:rechazado'),'la revisión no quedó como se esperaba: '+out.estados.join(','));
await T(()=>{S.adminPanel=false;render()});await p.click('[data-act=tab][data-v=perfilmed]');await esc(300);
await p.click('[data-act=mediosAbrir]');await esc(400);
out.rech=await T(()=>[...document.querySelectorAll('.med-est.no')].map(x=>x.textContent));
ok(out.rech.some(x=>/Aparece una persona/.test(x)),'el médico no ve el motivo del cambio pedido');
await p.click('.sheet [data-act=close]');await esc(200);
await p.click('[data-act=logout]');await esc(500);

// --- 4. Paciente: perfil con video, ruta, accesibilidad y lugar
await p.goto('https://app.test/');await esc(900);
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.fill('#a-mail','maria@correo.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.fill('#o-nombre','María González');await p.check('#o-aviso');await p.click('#onbForm button[type=submit]');await esc(500);
await p.fill('#q','Ana López');await esc(300);await p.click('.dc:has-text("Ana López") .dc-abrir');await esc(800);
out.perfil=await T(()=>({poster:!!document.querySelector('.video-poster'),iframe:!!document.querySelector('.video-box iframe'),resumen:[...document.querySelectorAll('.con-lista li')].map(x=>x.textContent),
  ruta:[...document.querySelectorAll('.ruta-it')].map(x=>x.innerText.replace(/\s+/g,' ')),acceso:[...document.querySelectorAll('.pf-c .tag.ok')].map(x=>x.textContent.trim()),lugar:document.querySelectorAll('.lugar-grid figure').length}));
ok(out.perfil.poster&&!out.perfil.iframe,'el video se carga sin que el paciente lo toque');
ok(out.perfil.resumen.length===3,'no se ve el resumen del video');
ok(out.perfil.ruta.length===2&&/puerta principal/.test(out.perfil.ruta[0]),'no se ve «Así llegas» con 2 pasos');
ok(out.perfil.acceso.includes('Acceso sin escalones')&&out.perfil.acceso.includes('Elevador'),'no se ve la accesibilidad confirmada con foto');
ok(out.perfil.lugar===1,'se ve una foto rechazada o falta la aprobada del lugar');
await foto('5-perfil-video');
await p.click('.video-poster');await esc(300);
out.iframe=await T(()=>document.querySelector('.video-box iframe')?.getAttribute('src'));
ok(/^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/.test(out.iframe||''),'al tocar no carga el video con privacidad mejorada');
await p.locator('.ruta-it').first().scrollIntoViewIfNeeded();await foto('6-perfil-ruta');
await p.click('.ruta-it >> nth=0');await esc(400);
out.gal1=await T(()=>({paso:document.querySelector('.gal-paso')?.textContent,txt:document.querySelector('.gal-txt')?.textContent,img:!!document.querySelector('.gal-fig img')?.getAttribute('src')}));
await foto('7-ruta-paso1');
await p.click('[data-act=galMover][data-v="1"]');await esc(250);
out.gal2=await T(()=>document.querySelector('.gal-paso')?.textContent);
ok(out.gal1.paso==='Paso 1 de 2'&&/puerta principal/.test(out.gal1.txt||'')&&out.gal1.img&&out.gal2==='Paso 2 de 2','el visor de la ruta no avanza paso a paso');
await p.click('.sheet-head [data-act=galVolver]');await esc(300);
ok(await T(()=>S.sheet&&S.sheet.type==='doctor'),'«Atrás» del visor no regresa al perfil');

// --- 5. Agenda: la confirmación y Mis citas llevan a «Cómo llegar»; el calendario trae el enlace
await p.click('#slotBox .slot:not([disabled])');await p.click('#ctaDoc');await esc(300);await p.click('.sheet-foot [data-act=confirmar]');await esc(600);
out.listo=await T(()=>({paso:S.sheet&&S.sheet.paso,btn:document.querySelector('.sheet [data-act=verRuta]')?.innerText.replace(/\s+/g,' '),cal:decodeURIComponent(document.querySelector('.cal-add a[href*="calendar.google"]')?.getAttribute('href')||'')}));
ok(out.listo.paso==='listo'&&/2 pasos con fotos/.test(out.listo.btn||''),'la confirmación no ofrece «Cómo llegar»');
ok(/\?llegar=/.test(out.listo.cal),'el evento de calendario no trae el enlace a «Así llegas»');
await foto('8-confirmada');
await p.click('[data-act=verCitas]');await esc(600);
out.citas=await T(()=>document.querySelector('.cita [data-act=verRuta]')?.innerText.replace(/\s+/g,' '));
ok(/Cómo llegar/.test(out.citas||''),'Mis citas no ofrece «Cómo llegar»');
await foto('9-mis-citas');

// --- 6. Enlace directo ?llegar=
const doc=await T(()=>__T.doctores[0].id);
await p.goto('https://app.test/?llegar='+doc+'.p');await esc(1500);
out.enlace=await T(()=>({tipo:S.sheet&&S.sheet.type,paso:document.querySelector('.gal-paso')?.textContent,url:location.search}));
ok(out.enlace.tipo==='galeria'&&out.enlace.paso==='Paso 1 de 2'&&!out.enlace.url.includes('llegar'),'el enlace ?llegar= no abre la ruta');
await T(()=>closeSheet());

// --- 7. Cambiar una foto publicada: la vieja sigue hasta aprobar la nueva y luego se borra del almacenamiento
await p.click('[data-act=logout]').catch(()=>{});await T(()=>{S.tab='perfil';render()}).catch(()=>{});
await p.goto('https://app.test/');await esc(800);
await T(async()=>{await S.sb.auth.signOut?.()}).catch(()=>{});
await p.click('#cuentaBtn');await esc(200);await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(1500);
await T(()=>{S.tab='perfilmed';render()});await esc(400);await p.click('[data-act=mediosAbrir]');await esc(400);
const viejo=await T(()=>__T.medios_medico.find(m=>m.tipo==='ruta'&&m.orden===1).foto);
await subir('ruta',1,f3,'Entra por la puerta azul, junto a la farmacia.',[]);
out.dos=await T(()=>__T.medios_medico.filter(m=>m.tipo==='ruta'&&m.orden===1).map(m=>m.estado).sort().join(','));
ok(out.dos==='aprobado,pendiente','al cambiar una foto publicada se quitó antes de revisar la nueva');
await T(()=>closeSheet());await T(()=>{S.admin=true;abrirAdmin()});await esc(600);
const nid=await T(()=>__T.medios_medico.find(m=>m.tipo==='ruta'&&m.orden===1&&m.estado==='pendiente').id);
await p.click('[data-act=adminBandeja][data-v=contenido]');await esc(300);await p.click(`[data-act=adminMedioOk][data-v="${nid}"]`);await esc(400);
out.final=await T(v=>({quedan:__T.medios_medico.filter(m=>m.tipo==='ruta'&&m.orden===1).length,borrados:(__T.removidos||[]).filter(x=>x.startsWith(v.replace(/\.(webp|jpg)$/,''))).length}),viejo);
ok(out.final.quedan===1&&out.final.borrados===2,'al aprobar la nueva no se borró la foto vieja y su miniatura');

console.log(JSON.stringify(out,null,1).slice(0,3000));
console.log('errores:',errs);
console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN');
await b.close();
