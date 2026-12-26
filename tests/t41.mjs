// Fiabilidad (actualización 28) · interfaz: textos según el envío real, lista de espera sin apartado, borradores de
// recepción, reserva de seguimiento ligada, cobertura, comprobante verificado y panel de métricas.
// Usa el Supabase simulado (tests/mock5.js): comprueba la INTERFAZ; las reglas se prueban en tests/sql/t28.mjs.
// Uso: node tests/t41.mjs app/fuente.html   (ANCHO=1280 / TEMA=dark; CAPTURAS=dir)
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
const flag=(k,v)=>T(([k,v])=>{const c=__T.config_plataforma.find(x=>x.clave===k); if(c) c.valor=v; else __T.config_plataforma.push({clave:k,valor:v}); __save()},[k,v]);
await p.goto('https://app.test/');await esc(900);

// Médica y paciente de prueba
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.click('label.rol:has(input[value=medico])');
await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.evaluate(()=>altaIr(1));await p.fill('#d-nombre','Dra. Ana López Ruiz');await p.fill('#d-ced','12345678');await p.selectOption('#d-esp','Medicina General');
await p.fill('#d-uni','UNAM');await p.fill('#d-exp','10');await p.evaluate(()=>altaIr(3));await p.fill('#d-cons','Consultorio 304');await p.fill('#d-zona','Tlalpan');await p.fill('#d-dir','Calzada de Tlalpan 4000, Tlalpan, CDMX');
await p.evaluate(()=>altaIr(4));await p.fill('[name=sv-n]','Consulta general');await p.fill('[name=sv-p]','900');await p.evaluate(()=>altaIr(4));await p.check('#d-terms');await p.click('#donb-form button[type=submit]');await esc(700);
const DOC=await T(()=>{const d=__T.doctores[0];d.verificado=true;d.tarjeta_ok=true;d.modos=['Presencial'];d.dias=[0,1,2,3,4,5,6];d.horas=['09:00','10:00','11:00','16:00','17:00'];
  d.servicios=[{id:'s0',n:'Consulta general',p:900,min:30},{id:'s1',n:'Revisión de estudios',p:500,min:20}];__save();return d.id});
await p.click('[data-act=tab][data-v=perfilmed]');await esc(300);await p.click('[data-act=logout]');await esc(500);
await p.goto('https://app.test/');await esc(900);
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.fill('#a-mail','maria@correo.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.fill('#o-nombre','María González');await p.check('#o-aviso');await p.click('#onbForm button[type=submit]');await esc(500);
const PAC=await T(()=>JSON.parse(sessionStorage.getItem('sess')).user.id);
const ymd=n=>new Date(Date.now()+n*864e5).toISOString().slice(0,10);
await T(([u,doc,f1,f0,f4])=>{const base={doctor_id:doc,estado:'confirmada',precio:900,servicio:'Consulta general',servicio_id:'s0',descuento:0,origen:'app',modalidad:'Presencial',paciente:'María González',user_id:u};
  __T.citas.push({...base,id:'c1',fecha:f1,hora:'10:00',folio:'R1',slot:doc+'_'+f1+'_1000',version:1});
  __T.citas.push({...base,id:'c2',fecha:f4,hora:'16:00',folio:'R2',cubierta:true,descuento:50,version:1,slot:doc+'_'+f4+'_1600'});
  __T.citas.push({...base,id:'c0',fecha:f0,hora:'11:00',folio:'R0',asistencia_medico:'asistio'});
  __T.seg27=[{id:'sg1',cita_id:'c0',doctor_id:doc,user_id:u,paciente:'María González',requiere:true,periodo:'en 2 semanas',servicio_id:'s1',estado:'indicado',creado_por:'Dra. Ana López Ruiz',creado:new Date().toISOString()}];
  __T.prop27=[{id:'pr1',cita_id:'c2',quien:'Dra. Ana López Ruiz',opciones:[{fecha:f4,hora:'17:00'}],estado:'pendiente',vence:new Date(Date.now()+30*36e5).toISOString(),creada:new Date().toISOString()}];
  __T.ocupados.push({id:doc+'_'+f1+'_1000',doctor_id:doc,fecha:f1,hora:'10:00',tipo:'cita',user_id:u},{id:doc+'_'+f4+'_1600',doctor_id:doc,fecha:f4,hora:'16:00',tipo:'cita',user_id:u});
  __T.__sinCobertura=true; __save()},[PAC,DOC,ymd(2),ymd(-6),ymd(4)]);

// 1. Preferencias: dicen el canal real y si los envíos están activos
await p.goto('https://app.test/');await esc(900);
await T(()=>openSheet({type:'notif'}));await esc(300);
out.pref0=await texto('#sheetRoot');
ok(/Por correo/.test(out.pref0)&&/todavía no están activos/.test(out.pref0)&&!/por mensaje|activemos/.test(out.pref0),'con el envío apagado, la preferencia no promete recordatorios');
await T(()=>closeSheet());
await flag('notificaciones_envio',true);await p.goto('https://app.test/');await esc(900);
await T(()=>openSheet({type:'notif'}));await esc(300);
out.pref1=await texto('#sheetRoot');
ok(/Por correo, un día y 2 horas antes/.test(out.pref1),'con el envío activo, dice el canal y las horas reales');
await foto('1-preferencias');
await T(()=>closeSheet());await flag('notificaciones_envio',false);

// 2. Cobertura: saldo 0 y una propuesta fuera de la membresía no cambia la cita
await p.goto('https://app.test/');await esc(900);
await T(()=>{S.tab='citas';S.citasTab='proximas';render()});await esc(700);
await T(()=>{openSheet({type:'centro',id:'c2'});cargarCentro('c2',true)});await esc(800);
out.cub=await texto('.sheet-centro');
ok(/Incluida en tu membresía/.test(out.cub)&&/Saldo\s*\$0/.test(out.cub),'consulta cubierta: incluida y saldo $0');
await p.click('[data-act=propAceptar][data-v="pr1|0"]');await esc(700);
ok(/fuera de lo que cubre tu membresía/.test(await texto('.sheet-centro')),'explica que el horario queda fuera de la cobertura');
ok((await T(()=>__T.citas.find(c=>c.id==='c2').hora))==='16:00','la cita cubierta no cambió');
await foto('2-cobertura');
await T(()=>closeSheet());

// Inicio del paciente que regresa: sus médicos y lo pendiente de su plan de cuidado
await T(()=>{S.tab='descubrir';render()});await esc(1500);
out.regreso=await T(()=>({pend:!!document.querySelector('.pend-cuidado'),med:document.querySelectorAll('.tus-med .tm').length}));
ok(out.regreso.med>=1,'el inicio muestra «Tus médicos»: '+JSON.stringify(out.regreso));
await T(()=>document.querySelector('#regresoSlot')?.firstElementChild?.scrollIntoView({block:'start'}));await foto('2b-inicio-regreso');
// 3. Reservar el seguimiento indicado: servicio y paciente fijos; queda ligado
await T(()=>{S.citasTab='historial';render(true);openSheet({type:'centro',id:'c0'});cargarCentro('c0',true)});await esc(800);
ok(!!(await T(()=>document.querySelector('.sheet-centro .plan-cuidado #pcT'))),'la cita pasada muestra «Tu plan de cuidado»');
await T(()=>document.querySelector('.plan-cuidado')?.scrollIntoView({block:'start'}));await foto('3a-plan-cuidado');
await p.click('#sheetRoot [data-act=segReservar]');await esc(700);
out.seg=await T(()=>({seg:S.sheet.seguimiento,serv:S.sheet.serv,servs:document.querySelectorAll('#sheetRoot .serv-list .serv').length,pacDis:!!document.querySelector('#b-pac')?.disabled}));
ok(out.seg.seg==='sg1'&&out.seg.serv==='s1','la reserva lleva el seguimiento y el servicio indicado');
ok(out.seg.servs<=1,'no se puede cambiar el servicio del seguimiento');
await T(()=>document.querySelector('#slotBox .slot:not([disabled])').click());await esc(200);
await T(()=>document.querySelector('[data-act=continuar]').click());await esc(500);
ok(!!(await T(()=>document.querySelector('#b-pac')?.disabled)),'el paciente del seguimiento no se cambia');
await foto('3-seguimiento');
await T(()=>document.querySelector('[data-act=confirmar]').click());await esc(1500);
out.seg2=await T(()=>({e:__T.seg27[0].estado,c:__T.seg27[0].cita_reservada,serv:(__T.citas.find(x=>x.id===__T.seg27[0].cita_reservada)||{}).servicio_id,ev:(__T.hist27||[]).some(h=>h.evento==='seguimiento_reservado')}));
ok(out.seg2.e==='reservado'&&out.seg2.c&&out.seg2.serv==='s1'&&out.seg2.ev,'la cita queda ligada al seguimiento con su servicio');
await p.goto('https://app.test/');await esc(900);   // tras confirmar, cerrar la hoja vuelve atrás en el historial

// 4. Lista de espera: la oferta no promete apartado; si otra persona reservó, sigue en la lista
await flag('lista_espera_citas',true);
await T(([u,doc,f])=>{__T.esp27=[{id:'es1',user_id:u,doctor_id:doc,servicio_id:'s0',modalidad:'Presencial',desde:f,hasta:f,franjas:['manana'],estado:'ofertada',creado:new Date().toISOString(),
  oferta:{id:'of1',fecha:f,hora:'09:00',estado:'enviada',vence:new Date(Date.now()+90*6e4).toISOString()}}];
  __T.ocupados.push({id:doc+'_'+f+'_0900',doctor_id:doc,fecha:f,hora:'09:00',tipo:'cita',user_id:'otra'});__save()},[PAC,DOC,ymd(3)]);
await p.goto('https://app.test/');await esc(900);
await T(()=>{S.tab='citas';S.citasTab='proximas';S.esperaCitas=null;render()});await esc(900);
out.esp=await texto('.espera');
ok(/Hay un horario disponible/.test(out.esp)&&/La disponibilidad se confirma al completar la reserva/.test(out.esp),'la oferta usa la formulación acordada');
ok(!/Es tuyo|apart|para ti/i.test(out.esp)&&/Intentar reservar/.test(out.esp),'sin promesas de apartado');
await foto('4-espera');
await p.click('[data-act=ofertaAceptar]');await esc(800);
out.toast=await T(()=>document.querySelector('#toast,.toast')?.innerText||'');
ok(/Otra persona reservó ese horario antes\. Sigues en la lista/.test(out.toast),'informa el resultado real y conserva la inscripción');
await T(()=>{const d=docById(__T.doctores[0].id);openSheet({type:'espera',doctor:d.id,serv:'s0',modo:'Presencial'})});await esc(300);
out.consent=await texto('#sheetRoot');
ok(/no aparta el horario/.test(out.consent)&&/la disponibilidad se confirma al completar la reserva/.test(out.consent)&&/aún no están activos/.test(out.consent),'el consentimiento no promete apartado ni correos apagados');
await T(()=>closeSheet());

// 5. Recepción prepara; el profesional publica
await p.click('[data-act=tab][data-v=perfil]').catch(()=>{});await T(()=>{S.tab='perfil';render()});await esc(300);
await p.click('[data-act=logout]');await esc(500);
await p.goto('https://app.test/');await esc(800);
await p.click('#cuentaBtn');await esc(200);await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(900);
await T(()=>{__T.__recepcion=true;__save()});
await T(()=>openSheet({type:'equipo',id:'c1',modo:'indicar'}));await esc(700);
out.rec=await texto('#sheetRoot');
ok(/Borrador de indicaciones/.test(out.rec)&&/Guardar borrador/.test(out.rec),'recepción ve que guarda un borrador');
await p.fill('#eq-texto','Llega 15 minutos antes y trae tus estudios.');await p.click('#eqIndForm [type=submit]');await esc(600);
ok(/Borrador guardado/.test(await T(()=>document.querySelector('#toast,.toast')?.innerText||'')),'confirma que quedó como borrador');
ok(!(await T(()=>__T.indc27.c1&&__T.indc27.c1.texto)),'el borrador no se publica');
await T(()=>{__T.__recepcion=false;__save()});
await T(()=>openSheet({type:'equipo',id:'c1',modo:'indicar'}));await esc(700);
out.doc=await texto('#sheetRoot');
ok(/Borrador de Recepción Laura/.test(out.doc)&&!!(await p.$('[data-act=eqAprobar]')),'el profesional ve el borrador y puede aprobarlo');
await foto('5-borrador');
await p.click('[data-act=eqAprobar]');await esc(700);
ok((await T(()=>__T.indc27.c1&&__T.indc27.c1.texto))==='Llega 15 minutos antes y trae tus estudios.','al aprobar queda publicado');
await T(()=>closeSheet());

// 6. Comprobante: solo si el archivo existe
await T(([doc])=>{__T.cobros_medicos.push({id:'cb1',doctor_id:doc,periodo_inicio:'2026-11-01',periodo_fin:'2026-11-30',consultas:2,comisiones:0,creditos:540,neto:-540,estado:'a_favor_medico',
  transferencia_estado:'realizada',transferencia_realizada:new Date().toISOString(),transferencia_ref:'SPEI-123',comprobante_path:'cb1/x.pdf'});__save()},[DOC]);
await p.goto('https://app.test/');await esc(900);
await p.click('[data-act=tab][data-v=pagosmed]');await esc(1200);
out.sinArch=await texto('.traza');
ok(!/Descargar comprobante/.test(out.sinArch),'una ruta sin archivo no se anuncia como comprobante');
ok(/no enviamos correos automáticos/.test(out.sinArch),'con el correo apagado no promete avisos');
await T(()=>{(__T.archivos27=__T.archivos27||{})['cb1/x.pdf']=true;__save();S.comprob={}});
await p.goto('https://app.test/');await esc(900);await p.click('[data-act=tab][data-v=pagosmed]');await esc(1200);
await T(()=>{window.__abierto=null;window.open=u=>{window.__abierto=u}});
ok(!!(await p.$('.traza [data-act=comprobante]')),'con el archivo, se ofrece descargarlo');
await p.click('.traza [data-act=comprobante]');await esc(400);
out.abierto=await T(()=>(window.__abierto||'')+' / '+(document.querySelector('#toast,.toast')?.innerText||''));ok(/\/storage\/v1\/object\/sign\/comprobantes\/cb1\/x\.pdf/.test(out.abierto),'abre un enlace firmado del almacenamiento privado');
await foto('6-comprobante');

// 7. Panel de métricas: periodo, definiciones, numerador y denominador, exclusiones
const met=await T(()=>{S.metDias=30;S.metricas={dias:30,r:{periodo:{desde:'2026-11-16',hasta:'2026-12-15',zona:'America/Mexico_City'},excluye:{eventos_prueba:3,simulaciones:12,cuentas_prueba:2},
  busquedas_con_oferta:80,busquedas_sin_oferta:20,avisos_oferta_pedidos:5,reservas_iniciadas:40,reservas_confirmadas:30,citas_atendidas:24,cancelaciones:3,propuestas_enviadas:4,propuestas_aceptadas:3,
  recordatorios:{programados:60,aceptados:58,entregados:55,confirmaron_asistir:30},altas_iniciadas:6,perfiles_listos:2,seguimientos_indicados:10,seguimientos_reservados:4,horarios_recuperados_espera:1,casos_resueltos:5,horas_mediana_resolucion:6.5}};
  const box=document.createElement('div');box.id='metPrueba';box.innerHTML=adminMetricasHTML();document.querySelector('#view').prepend(box);return box.innerText});
ok(/Excluye 3 eventos de prueba, 12 simulaciones de avisos y 2 cuentas de prueba/.test(met),'el panel dice qué excluye');
ok(/75%/.test(met)&&/30 de 40/.test(met)&&/Aceptado no es entregado/.test(met),'cada indicador muestra porcentaje, numerador/denominador y definición');
await T(()=>document.querySelector('#metPrueba').scrollIntoView());await foto('7-metricas');

out.errs=errs;
console.log(JSON.stringify(out,null,1).slice(0,1200));
console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN');
await b.close();
