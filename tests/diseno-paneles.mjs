// Capturas de los paneles de paciente y médico (Supabase simulado, datos ficticios): Mis citas, Agenda, Pagos y Mi perfil.
// Uso: node tests/diseno-paneles.mjs <fuente.html> <carpeta> [anchos=390,1440] [temas=light,dark]
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname), RAIZ=path.resolve(AQUI,'..');
const [,,file,dir,anchosA='390,1440',temasA='light,dark']=process.argv; fs.mkdirSync(dir,{recursive:true});
const src=fs.readFileSync(file,'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'}).catch(()=>chromium.launch());
const ymd=n=>new Date(Date.now()+n*864e5).toISOString().slice(0,10); const out=[];
for(const TEMA of temasA.split(',')) for(const W of anchosA.split(',').map(Number)){
  const ctx=await b.newContext({viewport:{width:W,height:W>=1100?900:844},colorScheme:TEMA,deviceScaleFactor:W>=1100?1:2});
  const p=await ctx.newPage();p.setDefaultTimeout(8000);const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.route(/^https:\/\/(?!app\.test)/,r=>r.abort());
  await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(path.join(AQUI,'mock5.js'),'utf8'),contentType:'text/javascript'}));
  await p.route('https://app.test/**',r=>{const u=r.request().url().replace('https://app.test/','').split('?')[0]; if(!u) return r.fulfill({body:src,contentType:'text/html'}); const f=path.join(RAIZ,decodeURIComponent(u)); const ct={svg:'image/svg+xml',woff2:'font/woff2'}[f.split('.').pop()]; return fs.existsSync(f)?r.fulfill({body:fs.readFileSync(f),contentType:ct}):r.fulfill({status:404,body:''})});
  const esc=ms=>p.waitForTimeout(ms), foto=n=>p.screenshot({path:`${dir}/${n}-${W}-${TEMA}.png`});
  await p.goto('https://app.test/');await esc(900);
  await p.click('#cuentaBtn');await esc(200);await foto('p0-crear-cuenta');await p.click('[data-act=authModo][data-v=crear]');await p.click('label.rol:has(input[value=medico])');
  await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
  await p.evaluate(()=>altaIr(1));await p.fill('#d-nombre','Dra. Ana López Ruiz');await p.fill('#d-ced','12345678');await p.selectOption('#d-esp','Medicina General');
  await p.fill('#d-uni','UNAM');await p.fill('#d-exp','10');await p.evaluate(()=>altaIr(3));await p.fill('#d-cons','Consultorio 304');await p.fill('#d-zona','Tlalpan');await p.fill('#d-dir','Calzada de Tlalpan 4000, Tlalpan, CDMX');
  await p.evaluate(()=>altaIr(4));await p.fill('[name=sv-n]','Consulta general');await p.fill('[name=sv-p]','900');await p.evaluate(()=>altaIr(4));await p.check('#d-terms');await p.click('#donb-form button[type=submit]');await esc(700);
  const DOC=await p.evaluate(()=>{const d=__T.doctores[0];d.verificado=true;d.tarjeta_ok=true;d.modos=['Presencial'];d.dias=[0,1,2,3,4,5,6];d.horas=['09:00','10:00','11:00','16:00','17:00'];__save();return d.id});
  await p.evaluate(([doc,f1,f2])=>{const base={doctor_id:doc,estado:'confirmada',precio:900,servicio:'Consulta general',servicio_id:'s0',descuento:0,origen:'app',modalidad:'Presencial',paciente:'María González',user_id:'u-maria'};
    __T.citas.push({...base,id:'c1',fecha:f1,hora:'10:00',folio:'R1'},{...base,id:'c2',fecha:f2,hora:'16:00',folio:'R2',paciente:'Jorge Ramírez Ortega'});__save()},[DOC,ymd(0),ymd(1)]);
  await p.goto('https://app.test/');await esc(900);
  for(const t of ['agenda','pagosmed','perfilmed']){await p.click(`[data-act=tab][data-v=${t}]`);await esc(500);await foto('m-'+t)}
  await p.click('[data-act=logout]');await esc(500);
  await p.goto('https://app.test/');await esc(900);
  await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.fill('#a-mail','maria@correo.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
  await p.fill('#o-nombre','María González');await p.check('#o-aviso');await p.click('#onbForm button[type=submit]');await esc(500);
  const PAC=await p.evaluate(()=>JSON.parse(sessionStorage.getItem('sess')).user.id);
  await p.evaluate(([u,doc,f])=>{__T.citas.push({doctor_id:doc,estado:'confirmada',precio:900,servicio:'Consulta general',servicio_id:'s0',descuento:0,origen:'app',modalidad:'Presencial',paciente:'María González',user_id:u,id:'c9',fecha:f,hora:'11:00',folio:'R9'});__save()},[PAC,DOC,ymd(2)]);
  await p.goto('https://app.test/');await esc(900);await foto('p1-inicio-con-cita');
  await p.click('[data-act=tab][data-v=citas]');await esc(500);await foto('p2-citas');
  await p.click('[data-act=tab][data-v=perfil]');await esc(500);await foto('p3-perfil');
  out.push({W,TEMA,errs});await ctx.close();
}
await b.close(); console.log(JSON.stringify(out));
