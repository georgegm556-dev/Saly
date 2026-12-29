// Abre la app (app/fuente.html) sobre el Supabase SIMULADO de mock5.js con los 4 médicos de prueba de diseno-docs.json.
// Lo usan t51 en adelante. Uso en una prueba:  const {p,T,e,ok,fin,cuenta,foto}=await abre({hora:10});
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs'; import path from 'path';
export const AQUI=path.dirname(new URL(import.meta.url).pathname), REPO=path.join(AQUI,'..');
export const ANCHO=Number(process.env.ANCHO||390), TEMA=process.env.TEMA||'light', CAP=process.env.CAPTURAS;
export async function abre(o={}){
  const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'}).catch(()=>chromium.launch());
  const errs=[],fallos=[],out={},pedidos=[]; const ok=(c,m)=>{if(!c) fallos.push(m)};
  let src=fs.readFileSync(process.argv[2]||path.join(REPO,'app/fuente.html'),'utf8');
  if(!o.local) src=src.replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
  const W=o.w||ANCHO, ctx=await b.newContext({viewport:{width:W,height:o.h||(W>=1000?900:844)},colorScheme:TEMA,reducedMotion:o.mov?'no-preference':'reduce',timezoneId:'America/Mexico_City',hasTouch:W<1100,...(o.ctx||{})});
  const p=await ctx.newPage(); p.setDefaultTimeout(9000); p.on('pageerror',x=>errs.push(x.message));
  await p.route(/^https:\/\/(?!app\.test)/,r=>{pedidos.push(r.request().url()+' '+(r.request().postData()||'')); return r.abort()});
  await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(path.join(AQUI,'mock5.js'),'utf8'),contentType:'text/javascript'}));
  await p.route('https://app.test/**',r=>new URL(r.request().url()).pathname==='/'?r.fulfill({body:src,contentType:'text/html'}):r.abort());
  const T=(f,a)=>p.evaluate(f,a), e=m=>p.waitForTimeout(m);
  const foto=async n=>{if(!CAP) return; fs.mkdirSync(CAP,{recursive:true}); await e(300); await p.screenshot({path:`${CAP}/${n}-${W}-${TEMA}.png`})};
  // hora fija (10 → 10:05) para que los horarios libres sean siempre los mismos
  if(o.hora!==undefined){const [h,m]=new Date().toLocaleTimeString('en-GB',{timeZone:'America/Mexico_City',hour:'2-digit',minute:'2-digit'}).split(':').map(Number); await p.clock.install({time:new Date(Date.now()-(h-o.hora)*36e5-(m-5)*6e4)}); await p.clock.resume()}
  await p.goto('https://app.test/'); await e(700);
  if(!o.local){const docs=o.docs||JSON.parse(fs.readFileSync(path.join(AQUI,'diseno-docs.json'),'utf8')); await T(d=>{__T.doctores=d; __save()},docs); await p.goto('https://app.test/'); await e(1100)}
  const cuenta=async(mail='maria@correo.com',nom='María González')=>{await p.click('#cuentaBtn'); await e(250); await p.click('[data-act=authModo][data-v=crear]'); await e(150); await p.fill('#a-mail',mail); await p.fill('#a-pass','secreta123'); await p.click('#authForm button[type=submit]'); await e(600); await p.fill('#o-nombre',nom); await p.check('#o-aviso'); await p.click('#onbForm button[type=submit]'); await e(900)};
  const medico=async(o2={})=>{await p.click('#cuentaBtn'); await e(200); await p.click('[data-act=authModo][data-v=crear]'); await p.click('label.rol:has(input[value=medico])'); await p.fill('#a-mail','ana@clinica.com'); await p.fill('#a-pass','secreta123'); await p.click('#authForm button[type=submit]'); await e(600);
    await T(()=>altaIr(1)); await p.fill('#d-nombre',o2.nombre||'Dr. Marcos Prueba'); await p.fill('#d-ced','12345678'); await p.selectOption('#d-esp',o2.esp||'Nefrología'); await T(()=>altaIr(3)); await p.fill('#d-cons','Consultorio 304'); await p.fill('#d-zona','Tlalpan'); await p.fill('#d-dir','Calzada de Tlalpan 4000, Tlalpan, CDMX');
    if(o2.ini) await p.fill('#d-ini',o2.ini); if(o2.fin) await p.fill('#d-fin',o2.fin); if(o2.antes) await o2.antes();
    await T(()=>altaIr(4)); await p.fill('[name=sv-n]','Consulta general'); await p.fill('[name=sv-p]','900'); await p.check('#d-terms'); await p.click('#donb-form button[type=submit]'); await e(700)};
  const fin=async()=>{ok(!errs.length,'errores de página: '+errs.join(' | ')); console.log(JSON.stringify(out,null,1)); console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN'); await b.close(); process.exit(fallos.length?1:0)};
  return {b,ctx,p,T,e,ok,out,foto,cuenta,medico,fin,errs,pedidos,W};
}
