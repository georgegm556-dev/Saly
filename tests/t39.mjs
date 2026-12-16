// Recorrido · Fases 6–7: lista de espera voluntaria (bandera), oferta que vence y se acepta con la reserva normal,
// enlace de aviso que solo muestra (y confirma con botón), y seguimiento del saldo a favor con aclaración.
// Uso: node tests/t39.mjs app/fuente.html   (ANCHO=1280 / TEMA=dark; CAPTURAS=dir)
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
await p.goto('https://app.test/');await esc(900);

await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.click('label.rol:has(input[value=medico])');
await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.evaluate(()=>altaIr(1));await p.fill('#d-nombre','Dra. Ana López Ruiz');await p.fill('#d-ced','12345678');await p.selectOption('#d-esp','Medicina General');
await p.fill('#d-uni','UNAM');await p.fill('#d-exp','10');await p.evaluate(()=>altaIr(3));await p.fill('#d-cons','Consultorio 304');await p.fill('#d-zona','Tlalpan');await p.fill('#d-dir','Calzada de Tlalpan 4000, Tlalpan, CDMX');
await p.evaluate(()=>altaIr(4));await p.fill('[name=sv-n]','Consulta general');await p.fill('[name=sv-p]','900');await p.evaluate(()=>altaIr(4));await p.check('#d-terms');await p.click('#donb-form button[type=submit]');await esc(700);
await T(()=>{const d=__T.doctores[0];d.verificado=true;d.tarjeta_ok=true;d.modos=['Presencial'];d.servicios=[{...d.servicios[0],id:'s0',n:'Consulta general',p:900}];
  const f=new Date(Date.now()-40*864e5);__T.cobros_medicos.push({id:'cb1',doctor_id:d.id,periodo_inicio:f.toISOString().slice(0,8)+'01',periodo_fin:f.toISOString().slice(0,8)+'28',consultas:2,comisiones:0,creditos:540,neto:-540,estado:'a_favor_medico',
    transferencia_estado:'programada',transferencia_programada:new Date(Date.now()+3*864e5).toISOString().slice(0,10)});__save()});

// 1. Saldo a favor: pasos con fecha solo cuando existen, proceso manual explicado, aclaración sin duplicados
await p.goto('https://app.test/');await esc(900);
await p.click('[data-act=tab][data-v=pagosmed]');await esc(900);
out.traza=await texto('.traza');
ok(/Saldo reconocido/.test(out.traza)&&/Transferencia programada/.test(out.traza)&&/Para el/.test(out.traza),'la traza no muestra el paso programado con su fecha');
ok(!/referencia/.test(out.traza),'muestra una referencia que aún no existe');
ok(/manualmente/.test(out.traza),'no explica que el proceso es manual');
await foto('1-saldo');
await p.click('.traza [data-act=favorAclarar]');await esc(300);
await p.fill('#acl-msg','¿Cuándo llega el dinero?');await p.click('#aclForm [type=submit]');await esc(600);
ok((await T(()=>__T.caso27.filter(k=>k.cobro_id==='cb1'&&k.tipo==='transferencia').length))===1,'no se abrió la aclaración');
await T(()=>closeSheet());await esc(300);
ok(/Aclaración enviada/.test(await texto('.traza')),'la traza no muestra la aclaración');
await p.click('[data-act=tab][data-v=perfilmed]');await esc(300);await p.click('[data-act=logout]');await esc(500);

// 2. Lista de espera apagada: no aparece
await p.goto('https://app.test/');await esc(900);
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.fill('#a-mail','maria@correo.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.fill('#o-nombre','María González');await p.check('#o-aviso');await p.click('#onbForm button[type=submit]');await esc(500);
const abrirDoc=async()=>{await T(()=>{const d=__T.doctores[0];document.querySelector(`[data-act=doctor][data-v="${d.id}"]`)?.click()||(()=>{const x=docById(d.id);openSheet({type:'doctor',id:x.id,serv:'s0',paso:'elegir',fecha:proxima(x).fecha,hora:null,modo:'Presencial',paciente:'María González',metodo:'consultorio'})})()});await esc(600)};
await abrirDoc();
ok(!(await p.$('#sheetRoot [data-act=esperaAbrir]')),'la lista de espera aparece con la bandera apagada');
await T(()=>closeSheet());

// 3. Encendida: inscribirse con permiso explícito
await T(()=>{__T.config_plataforma.push({clave:'lista_espera_citas',valor:true});__save()});await p.goto('https://app.test/');await esc(1000);
await abrirDoc();
await p.click('#sheetRoot [data-act=esperaAbrir]');await esc(400);
await foto('2-espera');
await p.click('#espForm [type=submit]');await esc(200);
ok(!(await p.$eval('#espErr',e=>e.hidden))&&/casilla/.test(await texto('#espErr')),'se inscribe sin permiso explícito');
await p.check('#esp-ok');await p.click('#espForm [type=submit]');await esc(600);
ok((await T(()=>__T.esp27.length))===1,'no se inscribió');
ok(/no se aparta|Puedes salir/.test(await texto('#sheetRoot')),'no explica qué pasa después');
ok((await T(()=>__T.citas.length))===0,'inscribirse reservó una cita');
ok((await T(()=>__T.ev27.filter(e=>e.e==='espera_inscrita').length))===1,'no midió la inscripción');
await T(()=>closeSheet());

// 4. Oferta: se ve en Mis citas, con vencimiento; aceptar reserva con la vía normal (doble clic = una cita)
const f2=new Date(Date.now()+2*864e5).toISOString().slice(0,10);
await T(f=>{const e=__T.esp27[0];e.estado='ofertada';e.oferta={id:'of1',fecha:f,hora:'11:00',estado:'enviada',vence:new Date(Date.now()+90*6e4).toISOString()};__save()},f2);
await T(()=>{S.tab='citas';S.citasTab='proximas';S.esperaCitas=null;render()});await esc(800);
out.oferta=await texto('.espera');
ok(/Hay un horario disponible/.test(out.oferta)&&/vence a las/.test(out.oferta)&&/La disponibilidad se confirma al completar la reserva/.test(out.oferta),'no muestra la oferta con su vencimiento y sin apartado');
await foto('3-oferta');
await T(()=>{const x=document.querySelector('[data-act=ofertaAceptar]');x.click();x.click()});await esc(900);
out.citasW=await T(()=>__T.citas.filter(c=>c.id.startsWith('w')).map(c=>({f:c.fecha,h:c.hora,p:c.precio})));
ok(out.citasW.length===1&&out.citasW[0].h==='11:00'&&out.citasW[0].p===900,'aceptar no reservó exactamente una cita');

// 5. Rechazar y salir
await T(()=>{__T.esp27.push({id:'es9',user_id:JSON.parse(sessionStorage.getItem('sess')).user.id,doctor_id:__T.doctores[0].id,servicio_id:'s0',modalidad:'Presencial',desde:new Date().toISOString().slice(0,10),hasta:new Date(Date.now()+9*864e5).toISOString().slice(0,10),franjas:['tarde'],estado:'ofertada',creado:new Date().toISOString(),oferta:{id:'of9',fecha:new Date(Date.now()+4*864e5).toISOString().slice(0,10),hora:'16:00',estado:'enviada',vence:new Date(Date.now()+60*6e4).toISOString()}});__save()});
await T(()=>{S.esperaCitas=null;render(true)});await esc(700);
await p.click('[data-act=ofertaRechazar]');await esc(700);
ok((await T(()=>__T.esp27.find(x=>x.id==='es9').estado))==='activa','rechazar la oferta sacó a la persona de la lista');
await p.click('[data-act=esperaSalir]');await esc(700);
ok((await T(()=>__T.esp27.find(x=>x.id==='es9').estado))==='retirada','no se pudo salir de la lista');

// 6. Enlace del aviso: abrirlo no cambia nada; confirmar exige el botón; vencido lo explica
const TOK='a'.repeat(48), VIEJO='b'.repeat(48);
await T(([t,v])=>{const c=__T.citas.find(x=>x.id.startsWith('w'));__T.enl27={[t]:{cita_id:c.id,accion:'confirmar_asistir',vence:new Date(Date.now()+864e5).toISOString()},[v]:{cita_id:c.id,accion:'confirmar_asistir',vence:new Date(Date.now()-6e4).toISOString()}};__save()},[TOK,VIEJO]);
await p.goto('https://app.test/#/a/'+TOK);await esc(1100);
out.enlace=await texto('#view');
ok(/Tu cita/.test(out.enlace)&&/11:00/.test(out.enlace),'el enlace no muestra la cita');
ok(!(await T(()=>__T.citas.find(x=>x.id.startsWith('w')).confirmo_asistir)),'abrir el enlace modificó la cita');
await foto('4-enlace');
await p.click('#enlaceSi');await esc(700);
ok(!!(await T(()=>__T.citas.find(x=>x.id.startsWith('w')).confirmo_asistir)),'el botón no confirmó');
ok(!(await T(()=>location.hash)),'el token sigue en la barra de direcciones tras usarlo');
await p.goto('https://app.test/#/a/'+VIEJO);await esc(2000);
out.vencido=await texto('#view');ok(/ya venció/.test(out.vencido),'el enlace vencido no lo explica');
ok(!(await p.$('#enlaceSi')),'el enlace vencido ofrece confirmar');

out.errs=errs;
console.log(JSON.stringify(out,null,1).slice(0,1200));
console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN');
await b.close();
