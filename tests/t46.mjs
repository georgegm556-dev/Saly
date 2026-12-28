// El médico sube su foto de portada en «Mi perfil» y el paciente la ve detrás de su foto de perfil. Uso: node tests/t46.mjs app/fuente.html
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs'; import fs from 'fs'; import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname), fallos=[], ok=(c,m)=>{if(!c) fallos.push(m)}, DIR=process.env.CAPTURAS, A=Number(process.env.ANCHO||390);
const src=fs.readFileSync(process.argv[2],'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'}).catch(()=>chromium.launch());
const p=await (await b.newContext({viewport:{width:A,height:A>1000?900:844},deviceScaleFactor:A>1000?1:2,timezoneId:'America/Mexico_City'})).newPage(); p.setDefaultTimeout(8000); p.on('pageerror',e=>fallos.push(e.message));
let archivos={};   // lo que el navegador subió, para servirlo como lo haría el almacenamiento
await p.route(/^https:\/\/(?!app\.test)/,async r=>{const m=r.request().url().match(/fotos-medicos\/([^?]+)/); const u=m&&archivos[m[1]]; return u?r.fulfill({body:Buffer.from(u.split(',')[1],'base64'),contentType:'image/jpeg'}):r.abort()});
await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(AQUI+'/mock5.js','utf8'),contentType:'text/javascript'}));
await p.route('https://app.test/**',r=>{const u=r.request().url().replace('https://app.test/','').split('?')[0], f=AQUI+'/../'+u; return u&&fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({body:fs.readFileSync(f),contentType:u.endsWith('.woff2')?'font/woff2':'application/octet-stream'}):r.fulfill({body:src,contentType:'text/html'})});
const T=(f,a)=>p.evaluate(f,a), esc=ms=>p.waitForTimeout(ms), foto=async n=>{if(DIR){fs.mkdirSync(DIR,{recursive:true});await esc(700);await p.screenshot({path:`${DIR}/${n}.png`})}};
const traer=async()=>{archivos=await T(()=>Object.fromEntries(Object.keys(sessionStorage).filter(k=>k.startsWith('foto:')).map(k=>[k.slice(5),sessionStorage.getItem(k)])))};
const img=(w,h,c)=>T(([w,h,c])=>{const k=document.createElement('canvas');k.width=w;k.height=h;const x=k.getContext('2d');x.fillStyle=c;x.fillRect(0,0,w,h);x.fillStyle='#fff';x.font=Math.round(h/12)+'px sans-serif';x.fillText('Imagen de prueba',w*.42,h*.45);return k.toDataURL('image/jpeg',.9).split(',')[1]},[w,h,c]).then(s=>Buffer.from(s,'base64'));
const pon=async(sel,buf)=>{await p.setInputFiles(sel,{name:'IMG_1.jpg',mimeType:'image/jpeg',buffer:buf});await esc(700)}, guardar=async()=>{await p.click('#dForm button[type=submit]');await esc(900)};
await p.goto('https://app.test/');await esc(700);
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.click('label.rol:has(input[value=medico])');await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await T(()=>altaIr(1));await p.fill('#d-nombre','Dra. Ana López Ruiz');await p.fill('#d-ced','12345678');await p.selectOption('#d-esp','Cardiología');
await T(()=>altaIr(3));await p.fill('#d-cons','Consultorio 304');await p.fill('#d-zona','Tlalpan');await p.fill('#d-dir','Calzada de Tlalpan 4000, Tlalpan, CDMX');
await T(()=>altaIr(4));await p.fill('[name=sv-n]','Consulta general');await p.fill('[name=sv-p]','900');await p.check('#d-terms');await p.click('#donb-form button[type=submit]');await esc(700);
await T(()=>{const d=__T.doctores[0];d.verificado=true;d.tarjeta_ok=true;__save()});await p.goto('https://app.test/');await esc(900);
await p.click('[data-act=tab][data-v=perfilmed]');await esc(500);
let o=await T(()=>{const c=document.querySelector('.ped'), f=document.getElementById('dForm');return {visible:!!c&&c.offsetHeight>0,primero:[...f.querySelectorAll('.card')].find(x=>x.offsetHeight>0)===c,txt:document.getElementById('portadaTxt')?.textContent,ids:document.querySelectorAll('#d-foto').length,over:document.documentElement.scrollWidth-innerWidth}});
ok(o.visible&&o.primero&&o.txt==='Subir portada'&&o.ids===1&&o.over<=0,'«Portada y foto» no es lo primero de Mi perfil: '+JSON.stringify(o)); await foto('t46-1-vacio');
// Portada sin foto de perfil: lo pide y no guarda a medias
await pon('#d-portada',await img(3000,2000,'#5E8296'));await guardar(); ok(await T(()=>!__T.doctores[0].foto_url&&!!S.portada?.blob&&/sube también tu foto/.test(document.querySelector('.toast')?.textContent||'')),'portada sin foto: debe pedir la foto y conservar lo elegido');
// Foto + portada
await pon('#d-foto',await img(1500,2000,'#8A7FB5'));await foto('t46-2-elegidas');await guardar();await traer();
o=await T(()=>({u:__T.doctores[0].foto_url,dim:null,pend:[S.foto,S.portada]}));
ok(/\/fotos-medicos\/[^/]+\/perfil\.jpg\?v=\d+&portada=\d+$/.test(o.u||'')&&o.u.length<=500&&!o.pend[0]&&!o.pend[1],'no se guardó la portada junto a la foto: '+JSON.stringify(o));
ok(Object.keys(archivos).some(k=>/\/portada\.jpg$/.test(k)),'no se subió portada.jpg a la carpeta del médico');
o=await T(async k=>{const i=new Image();i.src=sessionStorage.getItem('foto:'+k);await i.decode();return [i.naturalWidth,i.naturalHeight].join()},Object.keys(archivos).find(k=>/portada/.test(k))); ok(o==='1280,800','la portada no quedó en 1280 × 800: '+o);
// Cambiar solo la foto conserva la portada
await pon('#d-foto',await img(1500,2000,'#4F8F6B'));await guardar();await traer(); ok(/portada=\d+/.test(await T(()=>__T.doctores[0].foto_url)),'cambiar la foto borró la portada');
// Guardar sin tocar fotos no la cambia
const antes=await T(()=>__T.doctores[0].foto_url);await p.fill('#d-bio','Prevención y tratamiento de enfermedades del corazón.');await guardar();ok(await T(()=>__T.doctores[0].foto_url)===antes,'guardar otros datos cambió la foto o la portada');
// Lo que ve el paciente
await T(()=>{const d=allDocs().find(d=>d.db),x=proxima(d);openSheet({type:'doctor',id:d.id,serv:d.servicios[0].id,paso:'elegir',fecha:x?x.fecha:hoy(),hora:null,modo:d.modos[0]})});await esc(900);
o=await T(()=>{const c=document.querySelector('.pt-media img'),a=document.querySelector('.pt-av img');return {port:c?.getAttribute('src'),w:c?.naturalWidth,av:a?.getAttribute('src')}}); ok(/portada\.jpg\?v=\d+$/.test(o.port||'')&&o.w===1280&&/perfil\.jpg/.test(o.av||''),'el paciente no ve la portada y la foto: '+JSON.stringify(o)); await foto('t46-3-paciente');
// El día elegido se ve completo: nada lo recorta, y al elegir uno de la orilla la fila lo acomoda
for(const n of [0,3]){await p.locator('.day:not([disabled])').nth(n).evaluate(e=>e.click());await esc(600);
  o=await T(()=>{const w=document.querySelector('.days'),d=w.querySelector('[aria-pressed=true]'),R=w.getBoundingClientRect(),B=d.getBoundingClientRect();return {aire:Math.round(Math.min(B.top-R.top,R.bottom-B.bottom)),lados:Math.round(Math.min(B.left-R.left-14,R.right-B.right-22)),sombra:getComputedStyle(d).boxShadow}});
  ok(o.aire>=4&&o.lados>=0&&o.sombra==='none','el día elegido se corta: '+JSON.stringify(o))}
if(A<1000){await T(()=>{const b=document.getElementById('sheetBody');b.scrollTop=400});await esc(400);o=await T(()=>{const h=document.querySelector('.doc-sheet .sheet-head');return {ancho:h.offsetWidth===h.parentElement.clientWidth,fondo:getComputedStyle(h).backgroundColor,txt:h.innerText.trim()}});ok(o.ancho&&o.fondo!=='rgba(0, 0, 0, 0)'&&/Ana López/.test(o.txt),'al bajar, la flecha tapa el texto del perfil: '+JSON.stringify(o))}
await p.keyboard.press('Escape');await esc(300);
// Falla la subida: conserva lo publicado y lo elegido
await T(()=>{if(S.sheet) closeSheet();window.__sp=ST.subirPortada;ST.subirPortada=async()=>{throw new Error('red')}});await pon('#d-portada',await img(2000,1200,'#B5654A'));await guardar();
ok(await T(a=>__T.doctores[0].foto_url===a&&!!S.portada?.blob,antes),'si falla la subida se pierde la portada anterior o la elegida');await T(()=>{ST.subirPortada=__sp;S.portada=null});
// Quitar
await T(()=>{render()});await esc(400);await p.click('[data-act=portadaQuitar]');await guardar();o=await T(()=>__T.doctores[0].foto_url);ok(/perfil\.jpg\?v=\d+$/.test(o||''),'quitar la portada no la quita o se lleva la foto: '+o);
console.log(fallos.length?fallos.map(f=>'- '+f).join('\n'):'TODO BIEN'); await b.close(); process.exit(fallos.length?1:0);
