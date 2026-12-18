// Recorrido · Fase 6: borrador privado del alta del médico (guardado automático, recuperar, error y reintento,
// conflicto de versiones, progreso con requisitos reales, privacidad entre cuentas, validación completa al enviar).
// Uso: node tests/t38.mjs app/fuente.html   (ANCHO=1280 / TEMA=dark; CAPTURAS=dir)
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname);
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'}).catch(()=>chromium.launch());
const out={};const errs=[];const fallos=[];
const ok=(cond,msg)=>{if(!cond) fallos.push(msg)};
const ANCHO=Number(process.env.ANCHO||390), CAP=process.env.CAPTURAS, TEMA=process.env.TEMA||'light';
const ctx=await b.newContext({viewport:{width:ANCHO,height:ANCHO>=1100?900:844},colorScheme:TEMA,deviceScaleFactor:CAP?2:1});
const p=await ctx.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errs.push(e.message));
await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(AQUI+'/mock5.js','utf8'),contentType:'text/javascript'}));
const src=fs.readFileSync(process.argv[2],'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
await p.route('https://app.test/**',r=>r.fulfill({body:src,contentType:'text/html'}));
const T=(f,a)=>p.evaluate(f,a); const esc=ms=>p.waitForTimeout(ms);
const foto=async n=>{if(!CAP) return; fs.mkdirSync(CAP,{recursive:true}); await esc(450); await p.screenshot({path:`${CAP}/${ANCHO}-${TEMA}-${n}.png`})};
const texto=sel=>T(s=>{const x=document.querySelector(s);return x?x.innerText:''},sel);
const uid=()=>T(()=>JSON.parse(sessionStorage.getItem('sess')).user.id);
await p.goto('https://app.test/');await esc(900);

await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.click('label.rol:has(input[value=medico])');
await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(700);
const U=await uid();
out.req0=await texto('#borReq');

// 1. Guardado automático y progreso
ok(/Requisitos: \d+ de 10/.test(await texto('#borReq')),'no muestra el progreso con requisitos');
await p.fill('#d-nombre','Dra. Ana López Ruiz');await p.fill('#d-ced','12345678');
ok(/Cambios sin guardar|Guardando/.test(await texto('#borEstado')),'no indica que hay cambios por guardar');
await esc(1700);
out.est1=await texto('#borEstado');
ok(/Borrador guardado/.test(out.est1)&&/Solo tú lo ves/.test(out.est1),'no dice «Guardado» ni que es privado');
out.bor=await T(u=>__T.bor27[u],U);
ok(out.bor&&out.bor.datos.campos['d-nombre']==='Dra. Ana López Ruiz'&&out.bor.version===1,'el borrador no quedó en el servidor');
ok(!('d-terms' in out.bor.datos.campos),'el borrador guarda la aceptación de términos');
ok((await T(()=>__T.doctores.length))===0,'el borrador creó un perfil visible');
await p.evaluate(()=>altaIr(3));await p.fill('#d-cons','Consultorio 304');await p.fill('#d-zona','Tlalpan');await esc(1700);
await foto('1-guardado');

// 2. Recuperar al volver
await p.goto('https://app.test/');await esc(1300);
out.rec=await T(()=>({n:document.querySelector('#d-nombre').value,c:document.querySelector('#d-cons').value,paso:document.querySelector('#donb-form').dataset.paso}));
ok(out.rec.n==='Dra. Ana López Ruiz'&&out.rec.c==='Consultorio 304'&&out.rec.paso==='3','no recuperó el borrador (campos o etapa)');

// 2b. Si la pantalla se vuelve a pintar, no se pierde lo escrito
await p.fill('#d-zona','Tlalpan Centro');await T(()=>render(true));await esc(300);
ok((await T(()=>document.querySelector('#d-zona').value))==='Tlalpan Centro','al repintar se perdió lo escrito');
await p.fill('#d-zona','Tlalpan');await esc(1700);

// 3. Error y reintento
await T(()=>{__T.__fallaBorrador=1;__save()});
await p.fill('#d-dir','Calzada de Tlalpan 4000, Tlalpan, CDMX');await esc(1700);
ok(/No se pudo guardar/.test(await texto('#borEstado')),'no avisa del error al guardar');
await foto('2-error');
await p.click('[data-act=borReintentar]');await esc(600);out.reint=await texto('#borEstado');
ok(/Borrador guardado/.test(await texto('#borEstado')),'el reintento no guardó');
ok((await T(u=>__T.bor27[u].datos.campos['d-dir'],U))==='Calzada de Tlalpan 4000, Tlalpan, CDMX','el reintento no llevó los datos');

// 4. Conflicto: otra pestaña guardó una versión más nueva
await T(u=>{const b=__T.bor27[u];b.version+=1;b.datos={...b.datos,campos:{...b.datos.campos,'d-cons':'Consultorio 510'}};__save()},U);
await p.fill('#d-zona','Coyoacán');await esc(1700);
ok(/versión más reciente/.test(await texto('#borEstado')),'no detecta el conflicto de versiones');
await foto('3-conflicto');
ok((await T(u=>__T.bor27[u].datos.campos['d-zona'],U))==='Tlalpan','el conflicto sobrescribió la otra versión');
await p.click('[data-act=borUsar]');await esc(400);out.usar=await T(()=>({c:document.querySelector('#d-cons').value,e:document.querySelector('#borEstado').innerText}));
ok((await T(()=>document.querySelector('#d-cons').value))==='Consultorio 510','«Usar la guardada» no aplicó la otra versión');
await p.fill('#d-zona','Coyoacán');await esc(1700);
ok((await T(u=>__T.bor27[u].datos.campos['d-zona'],U))==='Coyoacán','tras resolver el conflicto no vuelve a guardar');

// 5. Enviar: validación completa (la etapa 4 sin servicio con precio se rechaza)
await p.evaluate(()=>altaIr(4));await p.fill('[name=sv-n]','Consulta general');await p.fill('[name=sv-p]','');
await p.check('#d-terms');await p.click('#donb-form button[type=submit]');await esc(500);
ok((await T(()=>__T.doctores.length))===0,'aceptó el alta sin precio');
ok(!!(await p.$('.err-campo'))||!(await p.$eval('#d-err',e=>e.hidden)),'no explica qué falta al enviar');
out.errEnvio=await texto('#d-err');
await p.evaluate(()=>altaIr(1));await p.selectOption('#d-esp','Medicina General');await p.evaluate(()=>altaIr(4));await p.fill('[name=sv-p]','900');await esc(200);
ok(/Todo listo para enviar/.test(await texto('#borReq')),'el progreso no llega a «Todo listo»');
await p.click('#donb-form button[type=submit]');await esc(800);
ok((await T(()=>__T.doctores.length))===1,'no se creó el perfil al enviar');
ok((await T(()=>__T.doctores[0].verificado))!==true,'el perfil incompleto aparece verificado');

// 6. Privacidad entre cuentas: otra cuenta en la misma pestaña no ve el borrador ajeno
await T(()=>{const b=__T.bor27; b['otro']={datos:{campos:{'d-nombre':'Dr. Ajeno'}},version:1};__save()});
await T(()=>{S.tab='perfilmed';render()});await esc(300);await T(()=>document.querySelector('[data-act=logout]').click());await esc(600);
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.click('label.rol:has(input[value=medico])');
await p.fill('#a-mail','luis@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(900);
out.otra=await T(()=>({n:document.querySelector('#d-nombre')?.value,c:document.querySelector('#d-cons')?.value}));
ok(out.otra.n===''&&out.otra.c==='','la otra cuenta ve datos del borrador anterior');

out.errs=errs;
delete out.bor;console.log(JSON.stringify(out,null,1).slice(0,1500));
console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN');
await b.close();
