// Recorrido visual de toda la app (paciente, médico, asistente y admin) para revisar el diseño.
// Uso: TOUR_DIR=/ruta ANCHO=390 TEMA=light node tests/tour.mjs app/fuente.html
// Toma capturas del tamaño de la pantalla, bajando por cada vista o ventana hasta el final.
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname);
const ANCHO=Number(process.env.ANCHO||390), TEMA=process.env.TEMA||'light', DIR=process.env.TOUR_DIR||'/tmp/tour', SOLO=process.env.SOLO||'';
const ALTO=ANCHO>=1100?860:ANCHO>=700?1000:844;
fs.mkdirSync(DIR,{recursive:true});
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'}).catch(()=>chromium.launch());
const ctx=await b.newContext({viewport:{width:ANCHO,height:ALTO},colorScheme:TEMA,deviceScaleFactor:1,acceptDownloads:true});
const p=await ctx.newPage();p.setDefaultTimeout(6000);
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(AQUI+'/mock5.js','utf8'),contentType:'text/javascript'}));
const src=fs.readFileSync(process.argv[2],'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
await p.route('https://app.test/**',r=>r.fulfill({body:src,contentType:'text/html'}));
const T=(f,a)=>p.evaluate(f,a); const esc=ms=>p.waitForTimeout(ms);
let n=0; const fallos=[];
// Captura la vista (o la ventana abierta) completa en tramos de una pantalla.
async function snap(nombre,max=6){
  n++; const id=String(n).padStart(2,'0');
  await esc(350);
  const enHoja=await T(()=>!!document.querySelector('#sheetBody'));
  const alto=await T(h=>{const s=document.querySelector('#sheetBody'); return s?s.scrollHeight:document.documentElement.scrollHeight},0);
  const vis=await T(()=>{const s=document.querySelector('#sheetBody'); return s?s.clientHeight:innerHeight});
  const pasos=Math.min(max,Math.max(1,Math.ceil((alto-10)/Math.max(200,vis-60))));
  for(let k=0;k<pasos;k++){
    await T(([k,vis])=>{const s=document.querySelector('#sheetBody'); const y=k*(vis-60); if(s) s.scrollTop=y; else window.scrollTo(0,y)},[k,vis]);
    await esc(enHoja?120:180);
    await p.screenshot({path:`${DIR}/${id}-${nombre}-${k+1}.png`});
  }
  await T(()=>{const s=document.querySelector('#sheetBody'); if(s) s.scrollTop=0; else window.scrollTo(0,0)});
}
async function paso(nombre,fn){if(SOLO&&!new RegExp(SOLO).test(nombre)) return; try{await fn()}catch(e){fallos.push(nombre+': '+String(e.message||e).split('\n')[0])}}
const cerrar=async()=>{await T(()=>{if(window.closeSheet&&S.sheet) closeSheet()});await esc(250)};
const FOTO_A='data:image/svg+xml;utf8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfe9ec"/><stop offset="1" stop-color="#9fd3d9"/></linearGradient></defs><rect width="400" height="500" fill="url(#g)"/><circle cx="200" cy="185" r="86" fill="#e8b996"/><path d="M114 168c0-80 172-96 172 4-26-40-140-44-172-4z" fill="#3b2a20"/><path d="M50 500c12-130 84-200 150-200s138 70 150 200z" fill="#ffffff"/><path d="M168 300l32 60 32-60" fill="#0B7D91"/><circle cx="170" cy="190" r="7" fill="#3b2a20"/><circle cx="230" cy="190" r="7" fill="#3b2a20"/><path d="M180 228q20 14 40 0" stroke="#a0522d" stroke-width="5" fill="none" stroke-linecap="round"/></svg>');

// ================= Invitado =================
await p.goto('https://app.test/');
await paso('splash',async()=>{await esc(120);n++;await p.screenshot({path:`${DIR}/${String(n).padStart(2,'0')}-splash-1.png`})});
await esc(1500);
await paso('inicio-invitado',()=>snap('inicio-invitado',5));
await paso('busqueda',async()=>{await p.click('#q');await p.fill('#q','me duele la cabeza');await esc(500);await snap('busqueda-sintoma',2);await p.fill('#q','me duelen los ojos');await esc(500);await snap('busqueda-sin-especialista',2);await p.fill('#q','xyzw');await esc(400);await snap('busqueda-sin-resultados',2);await p.fill('#q','');await esc(300)});
await paso('filtro-hoy',async()=>{await p.click('[data-act=disp][data-v=hoy]');await esc(400);await snap('filtro-hoy',2);await p.click('[data-act=disp][data-v=hoy]');await esc(300)});
await paso('perfil-demo',async()=>{await p.locator('#results .dc .dc-abrir').first().click();await esc(600);await snap('perfil-medico-demo',6);await cerrar()});
await paso('bienestar-invitado',async()=>{await p.click('[data-act=tab][data-v=salud]');await esc(600);await snap('bienestar',6)});
await paso('articulo',async()=>{await p.locator('[data-act=articulo]').first().click();await esc(500);await snap('articulo',4);await cerrar()});
await paso('ebook-saly',async()=>{await p.locator('[data-act=ebook]').first().click();await esc(500);await snap('ebook-saly',4);await cerrar()});
await paso('citas-invitado',async()=>{await p.click('[data-act=tab][data-v=citas]');await esc(400);await snap('citas-invitado',1)});
await paso('perfil-invitado',async()=>{await p.click('[data-act=tab][data-v=perfil]');await esc(400);await snap('perfil-invitado',3)});
await paso('servicios',async()=>{await p.click('[data-act=tab][data-v=descubrir]');await esc(300);await p.click('[data-act=tab][data-v=servicios]');await esc(500);await snap('servicios-labs',4)});
await paso('membresia-invitado',async()=>{await T(()=>{S.tab='membresia';render()});await esc(500);await snap('membresia',5)});
await paso('auth',async()=>{await p.click('#cuentaBtn');await esc(400);await snap('auth-entrar',2);await p.click('[data-act=authModo][data-v=crear]');await esc(300);await snap('auth-crear',2)});

// ================= Médico =================
await paso('registro-medico',async()=>{
  await p.click('label.rol:has(input[value=medico])');await esc(200);await snap('auth-crear-medico',2);
  await p.fill('#a-mail','dra@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(800);
  await snap('registro-medico-vacio',8);
  await p.evaluate(()=>altaIr(1));await p.fill('#d-nombre','Dra. Ana López Ruiz');await p.fill('#d-ced','12345678');await p.selectOption('#d-esp','Dermatología');
  await p.fill('#d-uni','UNAM');await p.fill('#d-exp','12');await p.evaluate(()=>altaIr(3));await p.fill('#d-cons','Consultorio 304, Torre Médica Sur');await p.fill('#d-zona','Tlalpan');await p.fill('#d-dir','Calzada de Tlalpan 4000, Tlalpan, CDMX');
  await p.evaluate(()=>altaIr(4));await p.fill('[name=sv-n]','Consulta dermatológica');await p.fill('[name=sv-p]','900');await p.evaluate(()=>altaIr(4));await p.check('#d-terms');await p.click('#donb-form button[type=submit]');await esc(900);
  await snap('medico-recien-registrado',4);
});
await paso('medico-pendiente-perfil',async()=>{await p.click('[data-act=tab][data-v=perfilmed]');await esc(900);await snap('medico-pendiente-perfil',6)});
// Datos de una doctora ya verificada, con foto, citas y opiniones
await T((foto)=>{const d=__T.doctores[0];Object.assign(d,{verificado:true,tarjeta_ok:true,identidad_ok:true,foto_url:foto,dias:[1,2,3,4,5,6],horas:['09:00','09:30','10:00','10:30','11:00','11:30','12:00','16:00','16:30','17:00','17:30','18:00'],
  modos:['Presencial','Videoconsulta'],bio:'Dermatóloga certificada con 12 años de experiencia en acné, manchas y cáncer de piel. Explico cada tratamiento con calma y te doy un plan por escrito.',
  padecimientos:['Acné','Manchas','Lunares','Caída de cabello','Dermatitis'],seguros:['GNP','AXA'],idiomas:['Español','Inglés'],hospital:'Hospital Médica Sur',
  servicios:[{id:'s0',n:'Consulta dermatológica',p:900,min:30},{id:'s1',n:'Revisión de lunares',p:1200,min:45},{id:'s2',n:'Videoconsulta de seguimiento',p:600,min:20,modo:'Videoconsulta'}]});
  const hoy=new Date(), f=k=>{const x=new Date(hoy.getTime()+k*864e5);return x.toISOString().slice(0,10)};
  const pac=(i,nom,k,h,extra)=>({id:'c'+i,user_id:'pac'+i,doctor_id:d.id,fecha:f(k),hora:h,modalidad:'Presencial',paciente:nom,estado:'confirmada',precio:900,servicio:'Consulta dermatológica',origen:'app',folio:'F'+i,descuento:0,motivo:'Revisión de manchas en la cara',telefono:'5512345678',...extra});
  __T.citas.push(pac(1,'Carla Méndez',0,'10:00'),pac(2,'Jorge Ruiz',0,'12:00',{origen:'enlace_medico'}),pac(3,'Lucía Torres',1,'09:30',{modalidad:'Videoconsulta',precio:600,servicio:'Videoconsulta de seguimiento'}),
    pac(4,'Pedro Sánchez',-1,'17:00',{asistencia_medico:'asistio'}),pac(5,'Ana Pérez',-2,'11:00'),pac(6,'Rosa Díaz',-3,'16:00',{estado:'cancelada'}));
  __T.resenas.push({id:'r1',doctor_id:d.id,cita_id:'c4',user_id:'pac4',estrellas:5,puntualidad:5,trato:5,instalaciones:4,texto:'Muy clara al explicar y puntual. Me dio un plan por escrito.',fecha:f(-1)},
    {id:'r2',doctor_id:d.id,cita_id:'cx',user_id:'pac9',estrellas:4,puntualidad:4,trato:5,instalaciones:4,texto:'Excelente trato, el consultorio es muy limpio.',fecha:f(-20)});
  __T.config_plataforma.push({clave:'lealtad_activa',valor:true});__save()},FOTO_A);
await p.goto('https://app.test/');await esc(1400);
await paso('medico-agenda',async()=>{await p.click('[data-act=tab][data-v=agenda]');await esc(700);await snap('medico-agenda',6)});
await paso('medico-pagos',async()=>{await p.click('[data-act=tab][data-v=pagosmed]');await esc(900);await snap('medico-pagos',6)});
await paso('medico-perfil',async()=>{await p.click('[data-act=tab][data-v=perfilmed]');await esc(1200);await snap('medico-perfil',12)});
await paso('medico-portal',async()=>{await p.click('[data-act=tab][data-v=agenda]');await esc(600);await p.locator('[data-act=docHorarios]').first().click();await esc(600);await snap('medico-horarios-opiniones',6);await cerrar()});
await paso('medico-ebform',async()=>{await p.click('[data-act=tab][data-v=perfilmed]');await esc(900);await p.locator('[data-act=ebNuevo]').first().click();await esc(600);await snap('medico-crear-ebook',4);await cerrar()});
await paso('medico-terminos',async()=>{await T(()=>openSheet({type:'terminosMed'}));await esc(500);await snap('medico-terminos',4);await cerrar()});
await paso('medico-invita',async()=>{await p.fill('#eq-nombre','Laura');await p.click('[data-act=eqInvitar]');await esc(700);await p.locator('#equipo').scrollIntoViewIfNeeded();n++;await p.screenshot({path:`${DIR}/${String(n).padStart(2,'0')}-medico-equipo-invitado-1.png`})});
const tok=await T(()=>(__T.invs&&__T.invs[0]&&__T.invs[0].token)||'');
await T(()=>{const b=document.querySelector('[data-act=logout]'); if(b) b.click()});await esc(700);

// ================= Asistente =================
await paso('invitacion',async()=>{if(!tok) throw new Error('sin token');await p.goto('https://app.test/?asistente='+tok);await esc(1500);await snap('invitacion-asistente',3);
  await p.click('[data-act=invCuenta][data-v=crear]');await esc(400);await p.fill('#a-mail','laura@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(1200);
  await p.click('[data-act=invAceptar]');await esc(1300);await snap('recepcion',5);
  await p.click('[data-act=rcAgendar]');await esc(500);await snap('recepcion-agendar',4);await cerrar();
  await T(()=>{const b=document.querySelector('[data-act=logout]'); if(b) b.click()});await esc(700)});

// ================= Paciente =================
await p.goto('https://app.test/');await esc(1300);
await paso('registro-paciente',async()=>{await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.fill('#a-mail','maria@correo.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(700);
  await snap('onboarding-paciente',3);
  await p.fill('#o-nombre','María González');await p.check('#o-aviso');await p.click('#onbForm button[type=submit]');await esc(800)});
// citas propias de María: una próxima, una pasada atendida sin opinión, una cancelada; y puntos
await T(()=>{const u=__T.perfiles.find(x=>x.nombre==='María González')||__T.perfiles[__T.perfiles.length-1];const d=__T.doctores[0];
  const f=k=>new Date(Date.now()+k*864e5).toISOString().slice(0,10);
  __T.citas.push({id:'m1',user_id:u.id,doctor_id:d.id,fecha:f(2),hora:'10:30',modalidad:'Presencial',paciente:'María González',estado:'confirmada',precio:900,servicio:'Consulta dermatológica',origen:'app',folio:'MG01',descuento:0},
    {id:'m2',user_id:u.id,doctor_id:d.id,fecha:f(-12),hora:'11:00',modalidad:'Presencial',paciente:'María González',estado:'confirmada',precio:900,servicio:'Consulta dermatológica',origen:'app',folio:'MG02',descuento:0,asistencia_medico:'asistio',asistencia_paciente:'asistio'},
    {id:'m3',user_id:u.id,doctor_id:d.id,fecha:f(-30),hora:'09:00',modalidad:'Presencial',paciente:'María González',estado:'cancelada',precio:900,servicio:'Consulta dermatológica',origen:'app',folio:'MG03',descuento:0});
  __save()});
await p.goto('https://app.test/');await esc(1800);
await paso('puntos-animacion',async()=>{const v=await T(()=>!!document.querySelector('.pts-pop')); if(v){await snap('puntos-ganados',1);await p.click('[data-act=ptsCerrar]');await esc(300)}});
await paso('inicio-paciente',()=>snap('inicio-paciente',5));
await paso('perfil-real',async()=>{await p.fill('#q','Ana López');await esc(400);await snap('busqueda-nombre',2);await p.locator('.dc:has-text("Ana López") .dc-abrir').first().click();await esc(800);await snap('perfil-medico-real',8)});
await paso('agendar',async()=>{await p.click('.sheet .slot:not([disabled])');await esc(200);await snap('perfil-horario-elegido',1);await p.click('#ctaDoc');await esc(500);await snap('confirmar-cita',4);
  await p.click('[data-act=confirmar]');await esc(1600);await snap('cita-lista',3);await cerrar()});
await paso('citas',async()=>{await p.click('[data-act=tab][data-v=citas]');await esc(600);await snap('citas-proximas',5);
  await p.click('[data-act=citastab][data-v=historial]');await esc(400);await snap('citas-historial',5);await p.click('[data-act=citastab][data-v=proximas]');await esc(300)});
await paso('cancelar',async()=>{await p.locator('[data-act=cancelar]').first().click();await esc(400);await snap('cancelar-confirmar',2);await T(()=>{S.confirmCancel=null;render()})});
await paso('reprogramar',async()=>{await p.locator('[data-act=reprogramar]').first().click();await esc(700);await snap('reprogramar',4);await cerrar()});
await paso('opinar',async()=>{await p.locator('[data-act=opinar]').first().click();await esc(500);await p.click('.sheet [data-act=estrella][data-v="4"]');await esc(200);await snap('opinar',3);await cerrar()});
await paso('perfil-paciente',async()=>{await p.click('[data-act=tab][data-v=perfil]');await esc(1000);await snap('perfil-paciente',8)});
await paso('puntos-demo',async()=>{await p.locator('[data-act=puntosDemo]').first().click();await esc(600);await snap('puntos-ejemplo-1',1);await p.click('.sheet-foot .btn-primary');await esc(2900);await snap('puntos-ejemplo-2',1);await p.click('.sheet-foot .btn-primary');await esc(1600);await snap('puntos-ejemplo-3',1);await cerrar()});
for(const [act,nom] of [['editarPerfil','editar-perfil'],['seguros','seguros'],['notif','notificaciones'],['aviso','aviso-privacidad'],['borrar','borrar-datos']]){
  await paso(nom,async()=>{await p.locator(`[data-act=${act}]`).first().click();await esc(500);await snap(nom,4);await cerrar()});
}
await paso('membresia-paciente',async()=>{await T(()=>{S.tab='membresia';render()});await esc(700);await snap('membresia-paciente',5)});
await paso('bienestar-paciente',async()=>{await p.click('[data-act=tab][data-v=salud]');await esc(700);await snap('bienestar-paciente',3)});
await paso('reporte',async()=>{await p.click('[data-act=tab][data-v=descubrir]');await esc(400);await p.fill('#q','Ana López');await esc(400);await p.locator('.dc:has-text("Ana López") .dc-abrir').first().click();await esc(700);
  await p.locator('.sheet [data-act=reporte]').first().click();await esc(500);await snap('reportar-perfil',3);await cerrar()});
// Admin
await paso('admin',async()=>{await T(()=>{const u=__T.perfiles.find(x=>x.nombre==='María González');__T.admins=[u.id];__save()});await p.goto('https://app.test/?admin=medicos');await esc(1600);await snap('admin',6)});

fs.writeFileSync(`${DIR}/_resumen.json`,JSON.stringify({ancho:ANCHO,tema:TEMA,capturas:n,fallos,errores:errs},null,1));
console.log('capturas',n,'fallos',fallos.length,'errores',errs.length);console.log(fallos.join('\n'));console.log(errs.slice(0,10).join('\n'));
await b.close();
