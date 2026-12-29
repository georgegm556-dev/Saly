// Quien entra SIN cuenta ve las fotos y el video aprobados del médico, y puede abrir el enlace «?llegar=». Lo que está en revisión no se ve.
// Uso: node tests/t50.mjs app/fuente.html   (ANCHO=1280, CAPTURAS=carpeta)
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs'; import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname), W=Number(process.env.ANCHO||390), CAP=process.env.CAPTURAS;
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'}).catch(()=>chromium.launch());
const errs=[],fallos=[],out={};const ok=(c,m)=>{if(!c) fallos.push(m)};
const src=fs.readFileSync(process.argv[2],'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
const c=await b.newContext({viewport:{width:W,height:W>=1100?900:844},reducedMotion:'reduce',timezoneId:'America/Mexico_City'});const p=await c.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errs.push(e.message));
await p.route(/^https:\/\/(?!app\.test)/,r=>r.abort());await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(AQUI+'/mock5.js','utf8'),contentType:'text/javascript'}));await p.route('https://app.test/**',r=>r.fulfill({body:src,contentType:'text/html'}));
const T=(f,a)=>p.evaluate(f,a), esc=m=>p.waitForTimeout(m);
await p.goto('https://app.test/');await esc(700);
const D=JSON.parse(fs.readFileSync(AQUI+'/diseno-docs.json'));
const doc=await T(d=>{__T.doctores=d;const x=d[0],b={doctor_id:x.id,sede:'p',foto:null,video:null,muestra:[],motivo:null,creado:new Date().toISOString(),estado:'aprobado'};
  __T.medios_medico=[{...b,id:'v',tipo:'video',orden:1,texto:'Cómo es la primera consulta\nQué traer',video:'dQw4w9WgXcQ'},{...b,id:'f1',tipo:'lugar',orden:1,texto:'#con Sala de espera',foto:'u1/aaaaaaaaaaaa.webp'},{...b,id:'f2',tipo:'lugar',orden:2,texto:'#cir Artroscopia',foto:'u1/bbbbbbbbbbbb.webp'},
   {...b,id:'f3',tipo:'lugar',orden:3,texto:'#tec Ultrasonido',foto:'u1/cccccccccccc.webp',estado:'pendiente'},{...b,id:'r1',tipo:'ruta',orden:1,texto:'Entra por la puerta azul.',foto:'u1/dddddddddddd.webp'}];__save();return {id:x.id,nombre:x.nombre}},D);
await p.goto('https://app.test/');await esc(1200);ok(await T(()=>esInvitado()&&ST.invitado===true),'la prueba no está como visitante');
await p.click(`#results .dc:has-text("${doc.nombre}") .dc-abrir`);await esc(1000);
out.perfil=await T(()=>({video:!!document.querySelector('.video-poster'),fotos:[...document.querySelectorAll('#pfFotos figcaption')].map(x=>x.innerText.replace(/\s+/g,' ')),src:document.querySelector('#pfFotos img')?.getAttribute('src')||'',ruta:document.querySelectorAll('.ruta-it').length,resumen:document.querySelectorAll('.con-lista li').length}));
ok(out.perfil.video&&out.perfil.resumen===2,'sin cuenta no se ve la presentación en video');
ok(out.perfil.fotos.length===2&&/Artroscopia/.test(out.perfil.fotos.join())&&!/Ultrasonido/.test(out.perfil.fotos.join())&&!!out.perfil.src,'sin cuenta no se ven las fotos aprobadas, o se ve una en revisión');
ok(out.perfil.ruta===1,'sin cuenta no se ve cómo llegar');
if(CAP){fs.mkdirSync(CAP,{recursive:true});await p.screenshot({path:`${CAP}/visitante-${W}.png`})}
await p.goto('https://app.test/?llegar='+doc.id+'.p');await esc(1500);out.enlace=await T(()=>S.sheet&&S.sheet.type);ok(out.enlace==='galeria','sin cuenta el enlace «?llegar=» no abre la ruta');
console.log(JSON.stringify(out,null,1));console.log('errores:',errs);ok(!errs.length,'errores de página');
console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN');await b.close();
