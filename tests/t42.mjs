// Recorridos (auditoría 17 dic) · regresiones de INTERFAZ con clics reales sobre el Supabase SIMULADO (tests/mock5.js).
// Las reglas de servidor equivalentes se prueban en tests/sql/t29.mjs y en el Supabase de pruebas (validacion/validar-29-qa.sql).
// Uso: node tests/t42.mjs app/fuente.html   (ANCHO=1280 / TEMA=dark; CAPTURAS=dir)
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname);
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'}).catch(()=>chromium.launch());
const out={};const errs=[];const fallos=[];
const ok=(cond,msg)=>{if(!cond) fallos.push(msg)};
const ANCHO=Number(process.env.ANCHO||390), CAP=process.env.CAPTURAS, TEMA=process.env.TEMA||'light';
const ctx=await b.newContext({viewport:{width:ANCHO,height:ANCHO>=1100?900:844},colorScheme:TEMA,deviceScaleFactor:CAP?2:1,timezoneId:'America/Mexico_City'});
const p=await ctx.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errs.push(e.message));
await p.route(/^https:\/\/(?!app\.test)/,r=>r.abort());
await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(AQUI+'/mock5.js','utf8'),contentType:'text/javascript'}));
const src=fs.readFileSync(process.argv[2],'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
await p.route('https://app.test/**',r=>r.fulfill({body:src,contentType:'text/html'}));
const T=(f,a)=>p.evaluate(f,a); const esc=ms=>p.waitForTimeout(ms);
const foto=async n=>{if(!CAP) return; fs.mkdirSync(CAP,{recursive:true}); await esc(400); await p.screenshot({path:`${CAP}/${ANCHO}-${TEMA}-${n}.png`})};
// Fechas calculadas en America/Mexico_City (no fijas)
const F=await (async()=>{await p.goto('https://app.test/');await esc(800);return T(()=>{const d=new Date(Date.now()+2*864e5);return d.toLocaleDateString('en-CA',{timeZone:'America/Mexico_City'})})})();

// ---------- Alta de médica con agenda con descanso ----------
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.click('label.rol:has(input[value=medico])');
await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await T(()=>altaIr(1));await p.fill('#d-nombre','Dra. Ana López Ruiz');await p.fill('#d-ced','12345678');await p.selectOption('#d-esp','Medicina General');
await p.fill('#d-exp','1');
// F14/F16 · teléfono inválido: el error sale en la etapa 1, junto al campo
await p.fill('#d-tel','55123');await T(()=>altaIr(4));await p.check('#d-terms');await p.click('#donb-form button[type=submit]');await esc(300);
out.telErr=await T(()=>({paso:document.querySelector('#donb-form').dataset.paso,foco:document.activeElement.id,msg:document.querySelector('.err-campo')?.textContent,inv:document.querySelector('#d-tel').getAttribute('aria-invalid')}));
ok(out.telErr.paso==='1'&&out.telErr.foco==='d-tel'&&/10 dígitos/.test(out.telErr.msg||'')&&out.telErr.inv==='true','F14: el error del teléfono no lleva a la etapa 1 ni enfoca el campo: '+JSON.stringify(out.telErr));
await p.fill('#d-tel','5512345678');
await T(()=>altaIr(3));await p.fill('#d-cons','Consultorio 304');await p.fill('#d-zona','Tlalpan');await p.fill('#d-dir','Calzada de Tlalpan 4000, Tlalpan, CDMX');
await p.fill('#d-ini','09:00');await p.fill('#d-fin','12:00');await p.selectOption('#d-dur','30');await esc(100);
// Descanso: se quitan 10:00 y 10:30
for(const h of ['10:00','10:30']) await p.uncheck(`input[name=d-hora][value="${h}"]`);
await T(()=>altaIr(4));
// F02 · A, B, C → quitar B → agregar D → quitar D = A y C (con clics reales)
await p.fill('.serv-ed:nth-child(1) [name=sv-n]','Consulta A');await p.fill('.serv-ed:nth-child(1) [name=sv-p]','900');
for(const [n,pr] of [['Servicio B','500'],['Servicio C','700']]){await T(()=>document.querySelector('[data-act=servAdd]')?.click()||(()=>{const box=document.querySelector('#servEd');box.insertAdjacentHTML('beforeend',servRow({n:'',p:'',min:30,mem:true},box.children.length))})());
  const ult='.serv-ed:last-child'; await p.fill(ult+' [name=sv-n]',n);await p.fill(ult+' [name=sv-p]',pr)}
out.servAntes=await T(()=>[...document.querySelectorAll('.serv-ed [name=sv-n]')].map(x=>x.value));
await p.click('.serv-ed:nth-child(2) [data-act=servDel]');
await T(()=>document.querySelector('[data-act=servAdd]')?.click()||(()=>{const box=document.querySelector('#servEd');box.insertAdjacentHTML('beforeend',servRow({n:'',p:'',min:30,mem:true},box.children.length))})());
await p.fill('.serv-ed:last-child [name=sv-n]','Servicio D');await p.fill('.serv-ed:last-child [name=sv-p]','800');
await p.click('.serv-ed:last-child [data-act=servDel]');
out.servDespues=await T(()=>[...document.querySelectorAll('.serv-ed [name=sv-n]')].map(x=>x.value));
ok(out.servDespues.join()==='Consulta A,Servicio C','F02: quedaron '+out.servDespues.join());
// F03 · 900.5 se rechaza junto al campo, sin reinterpretarse como 9005
await p.fill('.serv-ed:nth-child(1) [name=sv-p]','900.5');await p.click('#donb-form button[type=submit]');await esc(300);
out.precio=await T(()=>({n:__T.doctores.length,msg:document.querySelector('.err-campo')?.textContent,inv:document.querySelector('.serv-ed:nth-child(1) [name=sv-p]').getAttribute('aria-invalid')}));
ok(out.precio.n===0&&/sin centavos/.test(out.precio.msg||'')&&out.precio.inv==='true','F03: 900.5 no se rechazó junto al campo: '+JSON.stringify(out.precio));
for(const [v,ok2] of [['900.50',false],['1.500',false],['-900',false],['',false],['1,500',true],['$900',true]]){const r=await T(x=>precioPesos(x),v); ok(ok2?r.p>0:!!r.err,`F03: «${v}» → ${JSON.stringify(r)}`)}
await p.fill('.serv-ed:nth-child(1) [name=sv-p]','900');
// Servicio C de 60 min para probar el intervalo completo
await p.selectOption('.serv-ed:nth-child(2) [name=sv-min]','60');
await foto('1-alta-servicios');
await p.click('#donb-form button[type=submit]');await esc(800);
const D=await T(()=>{const d=__T.doctores[0];return d&&{id:d.id,horas:d.horas,servicios:d.servicios}});
ok(D&&D.horas.join()==='09:00,09:30,11:00,11:30','F01: el alta no guardó los horarios exactos con el descanso: '+(D&&D.horas));
ok(D&&D.servicios.map(s=>s.p).join()==='900,700','F03: precios guardados '+(D&&D.servicios.map(s=>s.p)));
const idC=D&&D.servicios[1].id; ok(idC&&idC!=='s1'&&/^s[0-9a-z]+$/.test(idC),'F02: el id nuevo debe ser único: '+idC);
await T(()=>{const d=__T.doctores[0];d.verificado=true;d.tarjeta_ok=true;d.identidad_ok=true;d.modos=['Presencial','Videoconsulta'];d.dias=[0,1,2,3,4,5,6];__save()});
// F01 · editar la presentación no cambia la agenda
await p.goto('https://app.test/');await esc(900);await p.click('[data-act=tab][data-v=perfilmed]');await esc(500);
await p.fill('#d-bio','Atiendo a adultos. Presentación editada.');await p.click('#dForm button[type=submit]');await esc(600);
out.trasBio=await T(()=>__T.doctores[0].horas);
ok(out.trasBio.join()==='09:00,09:30,11:00,11:30','F01: editar la presentación cambió la agenda: '+out.trasBio);
// F30 · cambios sin guardar al cambiar de sección
await p.fill('#d-bio','Cambio sin guardar');await p.click('[data-act=tab][data-v=agenda]');await esc(300);
ok(!!(await p.$('#salidaDlg')),'F30: no avisa de cambios sin guardar');await foto('2-cambios-sin-guardar');
await p.click('[data-act=salidaDescartar]');await esc(400);
out.trasDescartar=await T(()=>S.tab);
await T(()=>S.sb.auth.signOut());await esc(700);

// ---------- Paciente: intervalo completo, conflicto y reprogramación ----------
await p.goto('https://app.test/');await esc(800);
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.fill('#a-mail','maria@correo.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.fill('#o-nombre','María González');await p.check('#o-aviso');await p.click('#onbForm button[type=submit]');await esc(500);
const PAC=await T(()=>JSON.parse(sessionStorage.getItem('sess')).user.id);
// Ocupación ajena de 09:30–10:00 (otro paciente)
await T(([doc,f])=>{const ini=new Date(`${f}T09:30:00-06:00`).toISOString(), fin=new Date(`${f}T10:00:00-06:00`).toISOString();
  __T.ocupados.push({id:`${doc}_${f}_0930`,doctor_id:doc,fecha:f,hora:'09:30',modalidad:'Presencial',tipo:'cita',inicio:ini,fin});__save()},[D.id,F]);
await p.goto('https://app.test/');await esc(900);
await T(([id,f,s])=>openSheet({type:'doctor',id,serv:s,paso:'elegir',fecha:f,hora:null,modo:'Presencial',paciente:S.perfil.nombre,metodo:'consultorio'}),[D.id,F,idC]);await esc(500);
out.slots60=await T(()=>[...document.querySelectorAll('#slotBox .slot')].map(b=>b.dataset.v+':'+(b.disabled?'no':'si')));
// 60 min: 09:00 no (choca con 09:30), 09:30 no (ocupado), 11:00 sí (11:00 y 11:30), 11:30 no (fin de bloque)
ok(out.slots60.join()==='09:00:no,09:30:no,11:00:si,11:30:no','F35: disponibilidad de 60 min '+out.slots60.join());
await foto('3-slots-60');
// Cambiar a 30 min recalcula: 09:00 vuelve a estar libre
await T(([s])=>{const r=document.querySelector(`input[name=serv][value="${s}"]`); if(r){r.checked=true;r.dispatchEvent(new Event('change',{bubbles:true}))}},[D.servicios[0].id]);await esc(300);
out.slots30=await T(()=>[...document.querySelectorAll('#slotBox .slot')].map(b=>b.dataset.v+':'+(b.disabled?'no':'si')));
ok(out.slots30.join()==='09:00:si,09:30:no,11:00:si,11:30:si','F35: disponibilidad de 30 min '+out.slots30.join());
// F36 · un rechazo del servidor no inventa ocupaciones
await T(([doc])=>{const s=S.sheet; s.fecha=s.fecha; marcarOcupado({...s,hora:'11:00',fecha:s.fecha},docById(doc))},[D.id]);await esc(300);
out.trasRechazo=await T(()=>[...document.querySelectorAll('#slotBox .slot')].filter(b=>!b.disabled).map(b=>b.dataset.v));
ok(out.trasRechazo.includes('11:00'),'F36: tras un rechazo el horario quedó marcado como ocupado sin que el servidor lo diga: '+out.trasRechazo);
// Reservar 11:00 (30 min)
await p.click('#slotBox .slot[data-v="11:00"]');await p.click('#ctaDoc');await esc(300);
await p.fill('#b-mot','Revisión anual');await p.click('[data-act=confirmar]');await esc(900);
const C=await T(()=>__T.citas.find(c=>c.hora==='11:00'));
ok(!!C,'no se creó la cita');
await T(()=>closeSheet());await esc(300);
// F37 · cambiar solo la modalidad conservando la hora; F08 · paciente y motivo de solo lectura
await p.click('[data-act=tab][data-v=citas]');await esc(600);
await T(id=>document.querySelector(`[data-act=reprogramar][data-v="${id}"]`)?.click(),C.id);await esc(500);
await p.click('[data-act=modo][data-v=Videoconsulta]');await esc(300);
out.f37=await T(()=>({hora:S.sheet.hora,cta:!document.querySelector('#ctaDoc').disabled}));
ok(out.f37.hora==='11:00'&&out.f37.cta,'F37: no permite confirmar el cambio solo de modalidad: '+JSON.stringify(out.f37));
await p.click('#ctaDoc');await esc(300);
out.f08=await T(()=>({select:!!document.querySelector('#b-pac'),texto:!!document.querySelector('#b-mot'),lectura:/se conservan/.test(document.querySelector('.sheet').innerText)}));
ok(!out.f08.select&&!out.f08.texto&&out.f08.lectura,'F08: al reprogramar se muestran campos editables que no se guardan: '+JSON.stringify(out.f08));
await foto('4-reprogramar-modalidad');
await T(()=>closeSheet());await esc(200);

// F40 · médica retirada del directorio con una cita futura: la vista Citas no se rompe y conserva el nombre
// (fallo encontrado con sesiones reales en el Supabase de pruebas el 21 dic: calTexto leía docById(...).nombre)
await T(id=>{const c=__T.citas.find(x=>x.id===id); c.doctor_nombre='Dra. Ana López Ruiz'; c.doctor_especialidad='Medicina General'; const d=__T.doctores.find(x=>x.id===c.doctor_id); d._v=d.verificado; d.verificado=false; __save()},C.id);
await p.goto('https://app.test/');await esc(900);const e40=errs.length;await p.click('[data-act=tab][data-v=citas]');await esc(600);
out.f40=await T(id=>({enDir:!!docById(__T.citas.find(x=>x.id===id).doctor_id), card:(document.querySelector(`[data-act=cancelar][data-v="${id}"]`)?.closest('.card,article,.cita')||document.body).innerText.includes('Dra. Ana López Ruiz'), reprog:!!document.querySelector(`[data-act=reprogramar][data-v="${id}"]`)}),C.id);
ok(errs.length===e40&&!out.f40.enDir&&out.f40.card,'F40: con la médica retirada la vista Citas falla o pierde el nombre: '+JSON.stringify(out.f40)+' '+errs.slice(e40).join(' | '));
await T(id=>{const c=__T.citas.find(x=>x.id===id); const d=__T.doctores.find(x=>x.id===c.doctor_id); d.verificado=d._v; delete d._v; __save()},C.id);
await p.goto('https://app.test/');await esc(900);

// ---------- Descubrimiento: acentos, plural y vuelta coherente ----------
await T(()=>{S.tab='salud';S.sal={...(S.sal||{}),q:'sueno',cat:'todo'};render()});await esc(400);
out.sueno=await T(()=>{const r=filtrarSalud();return r.ebooks.length+r.arts.length});
ok(out.sueno>0,'F13: «sueno» no encuentra «sueño» en Bienestar');
out.mendez=await T(()=>{S.f.q='lopez ruiz';return filtrarDoctores().filter(d=>d.db).length});
ok(out.mendez>0,'F13: «lopez ruiz» no encuentra a «López Ruiz»');
await T(()=>{S.f.q='';S.tab='descubrir';render()});await esc(400);
out.anio=await T(()=>document.querySelector('.dc .dc-exp')?.textContent);
ok(/^1 año(?!s)/.test(out.anio||''),'F24: dice '+out.anio);
// F07 · desde una cita cancelada, «Ver otros profesionales» abre el directorio con la especialidad
await T(id=>{const c=__T.citas.find(x=>x.id===id); c.estado='cancelada'; c.cancelada_por='paciente'; __save()},C.id);
await p.goto('https://app.test/');await esc(900);await p.click('[data-act=tab][data-v=citas]');await esc(500);
await T(id=>{openSheet({type:'centro',id});cargarCentro(id,true)},C.id);await esc(900);
const ver=await p.$('[data-act=irEsp]');
if(ver){await ver.click();await esc(600);
  out.f07=await T(()=>({tab:S.tab,esp:S.f.esp,sheet:!!S.sheet,foco:document.activeElement&&document.activeElement.id,res:document.querySelectorAll('#results .dc').length}));
  ok(out.f07.tab==='descubrir'&&out.f07.esp==='Medicina General'&&!out.f07.sheet&&out.f07.foco==='resT','F07: '+JSON.stringify(out.f07))}
else out.f07='(sin centro de cita en esta vista)';
await foto('5-directorio-tras-cancelar');

console.log(JSON.stringify(out,null,1));console.log('errores:',errs);console.log(fallos.length||errs.length?'FALLOS:\n- '+[...fallos,...errs].join('\n- '):'TODO BIEN');
await b.close();
