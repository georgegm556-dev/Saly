// Recorrido · Fases 3–5 (paciente): centro de cita, propuesta de cambio (aceptar, ocupado, rechazar),
// «Confirmar que iré», cancelación con su detalle y caso de ayuda sin duplicados, «Agendar de nuevo» con precio revalidado.
// Uso: node tests/t36.mjs app/fuente.html   (ANCHO=1280 / TEMA=dark para otras vistas; CAPTURAS=dir para fotos)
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

// --- Médico de prueba (consulta $900) y paciente de prueba
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.click('label.rol:has(input[value=medico])');
await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.evaluate(()=>altaIr(1));await p.fill('#d-nombre','Dra. Ana López Ruiz');await p.fill('#d-ced','12345678');await p.selectOption('#d-esp','Medicina General');
await p.fill('#d-uni','UNAM');await p.fill('#d-exp','10');await p.evaluate(()=>altaIr(3));await p.fill('#d-cons','Consultorio 304');await p.fill('#d-zona','Tlalpan');await p.fill('#d-dir','Calzada de Tlalpan 4000, Tlalpan, CDMX');
await p.evaluate(()=>altaIr(4));await p.fill('[name=sv-n]','Consulta general');await p.fill('[name=sv-p]','900');await p.evaluate(()=>altaIr(4));await p.check('#d-terms');await p.click('#donb-form button[type=submit]');await esc(700);
await T(()=>{const d=__T.doctores[0];d.verificado=true;d.tarjeta_ok=true;d.modos=['Presencial'];d.servicios=[{...d.servicios[0],id:'s0',n:'Consulta general',p:900}];d.accesibilidad='Elevador y rampa en la entrada';__save()});
await p.click('[data-act=tab][data-v=perfilmed]');await esc(400);await p.click('[data-act=logout]');await esc(500);
await p.goto('https://app.test/');await esc(900);
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.fill('#a-mail','maria@correo.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.fill('#o-nombre','María González');await p.check('#o-aviso');await p.click('#onbForm button[type=submit]');await esc(500);

// Dos citas de prueba: una próxima con propuesta de cambio pendiente y otra cancelada por el profesional con anticipo por devolver
const F=await T(()=>{const u=JSON.parse(sessionStorage.getItem('sess')).user.id,d=__T.doctores[0];
  const ymd=n=>{const f=new Date(Date.now()+n*864e5);return f.toISOString().slice(0,10)};
  const f1=ymd(2),f2=ymd(3),f3=ymd(4),f0=ymd(5);
  __T.citas.push({id:'c1',user_id:u,doctor_id:d.id,fecha:f1,hora:'10:00',modalidad:'Presencial',paciente:'María González',estado:'confirmada',precio:900,servicio:'Consulta general',servicio_id:'s0',origen:'app',folio:'R1',descuento:0,slot:d.id+'_'+f1+'_1000',version:1,motivo:'Dolor de espalda'});
  __T.citas.push({id:'c2',user_id:u,doctor_id:d.id,fecha:f0,hora:'12:00',modalidad:'Presencial',paciente:'María González',estado:'cancelada',precio:900,servicio:'Consulta general',servicio_id:'s0',origen:'app',folio:'R2',descuento:0,anticipo:200,anticipo_estado:'reembolso_pendiente',cancelada_por:'medico',cancelada_en:new Date().toISOString(),motivo:'Revisión'});
  __T.ocupados.push({id:d.id+'_'+f1+'_1000',doctor_id:d.id,fecha:f1,hora:'10:00',tipo:'cita',user_id:u});
  __T.ocupados.push({id:d.id+'_'+f2+'_1100',doctor_id:d.id,fecha:f2,hora:'11:00',tipo:'cita',user_id:'otro'});   // la primera opción ya la tomó alguien
  __T.prop27=[{id:'pr1',cita_id:'c1',quien:'Dra. Ana López Ruiz',opciones:[{fecha:f2,hora:'11:00'},{fecha:f3,hora:'16:00'}],mensaje:'Tengo una cirugía ese día',estado:'pendiente',vence:new Date(Date.now()+40*36e5).toISOString(),creada:new Date().toISOString()}];
  __T.ind27={[d.id+'|s0']:{preparacion:'Llega 10 minutos antes.',documentos:'Identificación y estudios previos',actualizado_por:'Dra. Ana López Ruiz',actualizado:new Date().toISOString()}};
  __save();return {f1,f2,f3}});
await p.goto('https://app.test/');await esc(900);
await T(()=>{S.tab='citas';S.citasTab='proximas';render()});await esc(900);

// 1. La tarjeta dice qué está confirmado, qué falta y la próxima acción
out.tarjeta=await texto('.cita .ce');
ok(/Confirmado:/.test(out.tarjeta)&&/Horario reservado/.test(out.tarjeta),'la tarjeta no dice qué está confirmado');
ok(/Pendiente:/.test(out.tarjeta)&&/propone otro horario/.test(out.tarjeta)&&/sigue vigente/.test(out.tarjeta),'la tarjeta no avisa de la propuesta pendiente');
ok(await p.$('.cita [data-act=centroAbrir]')!==null,'no hay acceso a la propuesta desde la tarjeta');
await foto('1-tarjeta');

// 2. Centro de cita: datos, pago, preparación con autor, accesibilidad, propuesta
await p.click('.cita [data-act=centroAbrir]');await esc(700);
out.centro=await texto('.sheet-centro');
ok(/hora del centro de México/.test(out.centro),'el centro no dice la zona horaria');
ok(/Saldo/.test(out.centro)&&/900/.test(out.centro),'el centro no muestra el saldo');
ok(/Llega 10 minutos antes/.test(out.centro)&&/Indicación de Dra\. Ana López Ruiz/.test(out.centro),'faltan las indicaciones con su autor');
ok(/Elevador y rampa/.test(out.centro),'falta la accesibilidad');
ok(/Tengo una cirugía/.test(out.centro)&&/Mismo servicio y precio/.test(out.centro),'la propuesta no muestra mensaje ni que conserva precio');
ok(!/Dolor de espalda/.test(out.centro),'el centro muestra el motivo clínico');
await foto('2-centro');

// 3. Aceptar el horario que ya se ocupó: la cita no cambia y se explica
await p.click('[data-act=propAceptar][data-v="pr1|0"]');await esc(700);
out.ocupado=await texto('.sheet-centro');
ok(/se ocupó mientras decidías/.test(out.ocupado),'no explica que el horario se ocupó');
ok((await T(()=>__T.citas.find(c=>c.id==='c1').fecha))===F.f1,'la cita cambió aunque el horario estaba ocupado');

// 4. Aceptar el otro horario (doble clic: una sola vez)
await T(()=>{const x=document.querySelector('[data-act=propAceptar][data-v="pr1|1"]');x.click();x.click()});await esc(900);
const c1=await T(()=>__T.citas.find(c=>c.id==='c1'));
ok(c1.fecha===F.f3&&c1.hora==='16:00','la cita no tomó el horario aceptado');
ok(c1.precio===900&&c1.origen==='app'&&c1.folio==='R1'&&c1.servicio_id==='s0','al aceptar se perdió precio, origen, folio o servicio');
ok((await T(()=>__T.hist27.filter(h=>h.evento==='propuesta_aceptada').length))===1,'el doble clic registró dos aceptaciones');
out.trasAceptar=await texto('.sheet-centro');
ok(!/Propuesta de cambio/.test(out.trasAceptar),'la propuesta sigue visible tras aceptarla');
ok(/Aceptaste el nuevo horario/.test(await T(()=>document.querySelector('.cc-hist')?.textContent||'')),'el historial no registra la aceptación');

// 5. Confirmar que iré
await p.click('.sheet-centro [data-act=asistire]');await esc(700);
ok(!!(await T(()=>__T.citas.find(c=>c.id==='c1').confirmo_asistir)),'«Confirmar que iré» no quedó guardado');
await T(()=>closeSheet());await esc(400);await T(()=>render(true));await esc(300);
ok(/Confirmaste que irás/.test(await texto('.cita .ce')),'la tarjeta no refleja la confirmación');

// 6. Rechazar una propuesta nueva: la cita sigue igual
await T(()=>{__T.prop27.push({id:'pr2',cita_id:'c1',quien:'Dra. Ana López Ruiz',opciones:[{fecha:new Date(Date.now()+6*864e5).toISOString().slice(0,10),hora:'09:00'}],mensaje:null,estado:'pendiente',vence:new Date(Date.now()+20*36e5).toISOString(),creada:new Date().toISOString()});__save()});
await T(()=>{openSheet({type:'centro',id:'c1'});cargarCentro('c1',true)});await esc(700);
await p.click('#sheetRoot [data-act=propRechazar]');await esc(700);
ok((await T(()=>__T.prop27.find(x=>x.id==='pr2').estado))==='rechazada','no se registró el rechazo');
ok((await T(()=>__T.citas.find(c=>c.id==='c1').hora))==='16:00','el rechazo movió la cita');
await T(()=>closeSheet());await esc(300);

// 7. Cancelada por el profesional: quién, cuándo, dinero, alternativas y caso de ayuda sin duplicados
await T(()=>{S.citasTab='pasadas';render(true)});await esc(400);
await T(()=>{openSheet({type:'centro',id:'c2'});cargarCentro('c2',true)});await esc(700);
out.cancel=await texto('.sheet-centro');
ok(/Cancelada por el profesional/.test(out.cancel),'no dice quién canceló');
ok(/Devolución de \$200 solicitada; aún no está hecha/.test(out.cancel),'no dice el estado real de la devolución');
ok(/Buscar otro horario con Dra\. Ana López Ruiz/.test(out.cancel)&&/Ver otros profesionales/.test(out.cancel),'faltan alternativas tras la cancelación');
await p.click('#sheetRoot [data-act=casoNuevo]');await esc(300);
await p.fill('#caso-msg','no');await p.click('#casoForm [type=submit]');await esc(200);
ok(!(await p.$eval('#casoErr',e=>e.hidden)),'acepta un caso sin explicación');
await p.selectOption('#caso-tipo','reembolso');await p.fill('#caso-msg','No me ha llegado la devolución del anticipo');await p.click('#casoForm [type=submit]');await esc(700);
ok((await T(()=>__T.caso27.length))===1,'no se abrió el caso');
ok(/Caso de devolución/.test(await texto('.sheet-centro')),'el caso no aparece en la cita');
out.dup=await T(()=>ST.abrirCaso('c2','reembolso','Otra vez lo mismo'));
ok(out.dup&&out.dup.existente===true&&(await T(()=>__T.caso27.length))===1,'se duplicó el caso');
await foto('3-cancelada');

// 8. Agendar de nuevo: conserva profesional/servicio/modalidad, revalida precio, no copia el motivo
await T(()=>{__T.doctores[0].servicios[0].p=950;__save()});await p.goto('https://app.test/');await esc(900);
await T(()=>{S.tab='citas';S.citasTab='pasadas';render()});await esc(600);
await T(()=>{openSheet({type:'centro',id:'c2'});cargarCentro('c2',true)});await esc(700);
await p.click('#sheetRoot [data-act=otraVez]');await esc(700);
out.otraVez=await T(()=>({serv:S.sheet.serv,modo:S.sheet.modo,motivo:S.sheet.motivo||'',aviso:document.querySelector('#sheetRoot .note')?.innerText||''}));
ok(out.otraVez.serv==='s0'&&out.otraVez.modo==='Presencial','no conserva servicio y modalidad');
ok(/antes \$900, ahora \$950/.test(out.otraVez.aviso),'no explica el cambio de precio');
ok(!out.otraVez.motivo,'copió el motivo de la cita anterior');
await foto('4-otra-vez');
await T(()=>closeSheet());await esc(300);
await T(()=>{__T.doctores[0].servicios=[{id:'s5',n:'Valoración inicial',p:700,min:30}];__save()});await p.goto('https://app.test/');await esc(900);
await T(()=>{S.tab='citas';S.citasTab='pasadas';render()});await esc(600);
await T(()=>{const c=S.citas.find(x=>x.id==='c2');openSheet(reservaDeNuevo(c,docById(c.doctorId)))});await esc(500);
ok(/ya no está disponible/.test(await texto('#sheetRoot .note')),'no avisa que el servicio ya no existe');

// 8b. Sin la actualización 27 en la base (sin la bandera), lo nuevo no se muestra
await T(()=>{__T.config_plataforma=__T.config_plataforma.map(x=>x.clave==='recorrido_activo'?{...x,valor:false}:x);__save()});await p.goto('https://app.test/');await esc(900);
await T(()=>{S.tab='citas';S.citasTab='proximas';render()});await esc(600);
ok(!(await p.$('.cita .ce'))&&!(await p.$('[data-act=centroAbrir]')),'sin la migración se muestran botones que fallarían');
await T(()=>{__T.config_plataforma.push({clave:'propuestas_cambio',valor:true});__save()});await p.goto('https://app.test/');await esc(900);
await T(()=>{S.tab='citas';render()});await esc(600);

// 9. Teclado: el centro se recorre con Tab y Escape lo cierra
await T(()=>closeSheet());await esc(300);await T(()=>{S.citasTab='proximas';render(true)});await esc(300);
await T(()=>{openSheet({type:'centro',id:'c1'});cargarCentro('c1',true)});await esc(700);
await p.keyboard.press('Tab');out.foco=await T(()=>!!document.activeElement.closest('.sheet'));
ok(out.foco,'el foco no queda dentro del centro de cita');
await p.keyboard.press('Escape');await esc(400);ok(!(await T(()=>!!S.sheet)),'Escape no cierra el centro');

out.errs=errs;
console.log(JSON.stringify(out,null,1).slice(0,1500));
console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN');
await b.close();
