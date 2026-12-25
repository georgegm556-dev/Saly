// Recorrido · Fases 3–6 (equipo del médico): proponer otro horario, indicaciones y enlace de video por cita,
// indicaciones por servicio, accesibilidad, corregir asistencia (dentro y fuera de 72 h) e indicar seguimiento.
// Uso: node tests/t37.mjs app/fuente.html   (ANCHO=1280 / TEMA=dark; CAPTURAS=dir)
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
const D=await T(()=>{const d=__T.doctores[0];d.verificado=true;d.tarjeta_ok=true;d.modos=['Presencial','Videoconsulta'];d.dias=[0,1,2,3,4,5,6];d.horas=['09:00','10:00','11:00','12:00','16:00','17:00'];
  d.servicios=[{id:'s0',n:'Consulta general',p:900,min:30},{id:'s1',n:'Certificado médico',p:300,min:15}];
  const ymd=n=>new Date(Date.now()+n*864e5).toISOString().slice(0,10);
  const base={doctor_id:d.id,paciente:'María González',estado:'confirmada',precio:900,servicio:'Consulta general',servicio_id:'s0',descuento:0,user_id:'pac-1'};
  __T.citas.push({...base,id:'f1',fecha:ymd(2),hora:'10:00',modalidad:'Presencial',origen:'app',folio:'F1',slot:d.id+'_'+ymd(2)+'_1000'});
  __T.citas.push({...base,id:'f2',fecha:ymd(3),hora:'12:00',modalidad:'Videoconsulta',origen:'enlace_medico',folio:'F2'});
  __T.citas.push({...base,id:'p1',fecha:ymd(-1),hora:'10:00',modalidad:'Presencial',origen:'app',folio:'P1',asistencia_medico:'asistio'});
  __T.citas.push({...base,id:'p2',fecha:ymd(-6),hora:'10:00',modalidad:'Presencial',origen:'app',folio:'P2',asistencia_medico:'asistio'});
  __T.ocupados.push({id:d.id+'_'+ymd(2)+'_1000',doctor_id:d.id,fecha:ymd(2),hora:'10:00',tipo:'cita',user_id:'pac-1'});
  __save();return {id:d.id}});
await p.goto('https://app.test/');await esc(1000);
await T(()=>{S.tab='agenda';render()});await esc(700);

// 1. Acciones visibles según el estado de cada cita
out.acc=await T(()=>[...document.querySelectorAll('.eq-acts button')].map(x=>x.dataset.v));
ok(out.acc.includes('f1|proponer')&&out.acc.includes('f1|indicar'),'faltan acciones en la cita próxima');
ok(out.acc.includes('f2|indicar'),'falta «Indicaciones y enlace de video» en la videoconsulta');
await foto('1-agenda');

// 2. Proponer otro horario: hasta 3, se envía una vez, la cita no se mueve
await T(()=>{openSheet({type:'equipo',id:'f1',modo:'proponer'})});await esc(400);
out.chips=await T(()=>document.querySelectorAll('#sheetRoot [data-act=eqSel]').length);
ok(out.chips>=4,'no aparecen horarios libres para proponer');
for(let i=0;i<4;i++) await T(i=>document.querySelectorAll('#sheetRoot [data-act=eqSel]')[i].click(),i);
await esc(200);
out.sel=await T(()=>S.sheet.sel.length);ok(out.sel===3,'deja elegir más de 3 horarios');
await p.fill('#eq-msg','Tengo una cirugía ese día');
await foto('2-proponer');
await p.click('#sheetRoot [data-act=eqProponer]');await esc(600);
out.prop=await T(()=>__T.prop27.map(x=>({c:x.cita_id,n:x.opciones.length,e:x.estado,m:x.mensaje})));
ok(out.prop.length===1&&out.prop[0].n===3&&out.prop[0].m==='Tengo una cirugía ese día','la propuesta no se guardó bien');
ok((await T(()=>__T.citas.find(c=>c.id==='f1').hora))==='10:00','proponer movió la cita');
ok(/sigue en su horario hasta que acepte/.test(await texto('#sheetRoot')),'no explica que la cita sigue vigente');
await T(()=>closeSheet());await esc(300);

// 3. Indicaciones y enlace de video por cita
await T(()=>openSheet({type:'equipo',id:'f2',modo:'indicar'}));await esc(600);
await p.fill('#eq-texto','Ten a la mano tus estudios de sangre.');await p.fill('#eq-video','http://inseguro.com/sala');await p.click('#eqIndForm [type=submit]');await esc(300);
ok(/https:\/\//.test(await texto('#sheetRoot .err')),'acepta un enlace sin https');
await p.fill('#eq-video','https://meet.google.com/abc-defg-hij');await p.click('#eqIndForm [type=submit]');await esc(600);
out.ind=await T(()=>({t:(__T.indc27.f2||{}).texto,v:__T.citas.find(c=>c.id==='f2').video_url}));
ok(out.ind.t==='Ten a la mano tus estudios de sangre.'&&out.ind.v==='https://meet.google.com/abc-defg-hij','no se guardaron indicaciones o enlace de la cita');

// 4. Indicaciones por servicio y accesibilidad desde Mi perfil
await T(()=>{S.tab='perfilmed';render()});await esc(600);
await p.evaluate(s=>{const b=document.querySelector('[data-act=pfIr][data-v='+s+']'); b&&b.click()},'disp');
await p.fill('#d-acc','Elevador y rampa en la entrada');
await T(()=>document.querySelector('#dForm').requestSubmit());await esc(700);
ok((await T(()=>__T.doctores[0].accesibilidad))==='Elevador y rampa en la entrada','no se guardó la accesibilidad');
out.ids=await T(()=>__T.doctores[0].servicios.map(x=>x.id+':'+x.n));
ok(out.ids.join()==='s0:Consulta general,s1:Certificado médico','guardar el perfil cambió los identificadores de servicio');
await T(()=>{S.tab='perfilmed';render()});await esc(400);
await p.evaluate(s=>{const b=document.querySelector('[data-act=pfIr][data-v='+s+']'); b&&b.click()},'serv');
await p.click('[data-act=indServ]');await esc(600);
await p.fill('.ind-serv[data-id=s0] [name=is-prep]','Llega 10 minutos antes.');await p.fill('.ind-serv[data-id=s0] [name=is-docs]','Identificación');
await foto('3-ind-serv');
await p.click('#indServForm [type=submit]');await esc(600);
out.indServ=await T(()=>Object.keys(__T.ind27));
ok(out.indServ.length===1&&out.indServ[0].endsWith('|s0'),'las indicaciones por servicio no se guardaron (o se guardó el que no cambió)');
// Quitar el primer servicio no debe reasignar el identificador del segundo
await T(()=>{S.tab='perfilmed';render()});await esc(400);
await T(()=>{document.querySelector('.serv-ed[data-i="0"]').remove();document.querySelector('#dForm').requestSubmit()});await esc(700);
out.ids2=await T(()=>__T.doctores[0].servicios.map(x=>x.id+':'+x.n));
ok(out.ids2.join()==='s1:Certificado médico','al quitar un servicio, el otro cambió de identificador');
await T(()=>{__T.doctores[0].servicios=[{id:'s0',n:'Consulta general',p:900,min:30},{id:'s1',n:'Certificado médico',p:300,min:15}];__save()});

// 5. Corregir asistencia dentro de 72 h: motivo y confirmación obligatorios
await p.goto('https://app.test/');await esc(1000);await T(()=>{S.tab='agenda';render()});await esc(600);
await T(()=>openSheet({type:'equipo',id:'p1',modo:'corregir'}));await esc(300);
await p.click('#eqCorrForm [type=submit]');await esc(200);
ok(/motivo/.test(await texto('#eqErr')),'corrige sin motivo');
await p.fill('#eq-motivo','Marqué al paciente equivocado');await p.click('#eqCorrForm [type=submit]');await esc(200);
ok(/Confirma/.test(await texto('#eqErr')),'corrige sin confirmación');
await p.check('#eq-ok');await foto('4-corregir');await p.click('#eqCorrForm [type=submit]');await esc(600);out.corr=await texto('#sheetRoot');
ok((await T(()=>__T.citas.find(c=>c.id==='p1').asistencia_medico))==='no_asistio','no se corrigió la asistencia');
ok((await T(()=>__T.hist27.filter(h=>h.evento==='asistencia_corregida'&&h.detalle.motivo).length))===1,'la corrección no quedó auditada con motivo');
await T(()=>closeSheet());await esc(200);

// 6. Fuera de 72 h: solicitud controlada, sin cambiar la cita; sin duplicar
for(let i=0;i<2;i++){await T(()=>openSheet({type:'equipo',id:'p2',modo:'corregir'}));await esc(300);
  ok(/72 horas/.test(await texto('#sheetRoot')),'no avisa que está fuera de las 72 h');
  await p.fill('#eq-motivo','El paciente sí llegó tarde');await p.check('#eq-ok');await p.click('#eqCorrForm [type=submit]');await esc(600);
  ok(/solicitud/.test(await texto('#sheetRoot')),'no informa la solicitud');await T(()=>closeSheet());await esc(200)}
ok((await T(()=>__T.citas.find(c=>c.id==='p2').asistencia_medico))==='asistio','fuera de plazo cambió la cita');
ok((await T(()=>__T.caso27.filter(k=>k.tipo==='asistencia'&&k.cita_id==='p2').length))===1,'la solicitud se duplicó');

// 7. Indicar seguimiento
await T(()=>openSheet({type:'equipo',id:'p2',modo:'seguir'}));await esc(300);
await p.fill('#eq-periodo','en 2 semanas');await p.fill('#eq-segtxt','Trae tus estudios nuevos');await p.click('#eqSegForm [type=submit]');await esc(600);
out.seg=await T(()=>__T.seg27.map(s=>({c:s.cita_id,e:s.estado,p:s.periodo,r:s.requiere})));
ok(out.seg.length===1&&out.seg[0].e==='indicado'&&out.seg[0].p==='en 2 semanas'&&out.seg[0].r===true,'el seguimiento no quedó indicado');

out.errs=errs;
console.log(JSON.stringify(out,null,1).slice(0,1400));
console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN');
await b.close();
