// Perfil verificado del paciente (actualización 22): tarjeta en Perfil, hoja con foto, celular y nacimiento,
// +10 puntos una sola vez, insignia, y el médico ve "Verificado" y la foto en su agenda.
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname);
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
const out={};const errs=[];const fallos=[];const ok=(c,m)=>{if(!c) fallos.push(m)};
const CAP=process.env.CAPTURAS;
const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:CAP?2:1});
const p=await ctx.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errs.push(e.message));
await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(AQUI+'/mock5.js','utf8'),contentType:'text/javascript'}));
const src=fs.readFileSync(process.argv[2],'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
await p.route('https://app.test/**',r=>r.fulfill({body:src,contentType:'text/html'}));
const T=(f,a)=>p.evaluate(f,a); const esc=ms=>p.waitForTimeout(ms);
const foto=async n=>{if(!CAP) return; fs.mkdirSync(CAP,{recursive:true}); await esc(400); await p.screenshot({path:`${CAP}/${n}.png`})};
// Premios para quien ya tiene membresía: el e-book dice "Ya lo tienes" y la meta pasa a la consulta.
await p.goto('https://app.test/');await esc(1300);
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.fill('#a-mail','sara@correo.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.fill('#o-nombre','Sara Socia');await p.check('#o-aviso');await p.click('#onbForm button[type=submit]');await esc(600);
await T(()=>{const u=__T.perfiles[0];u.plan='familiar';u.plan_estado='active';u.socio='S-1';u.renovacion=new Date(Date.now()+20*864e5).toISOString();
  __T.config_plataforma.push({clave:'lealtad_activa',valor:true},{clave:'ebooks_venta_activa',valor:true});
  __T.doctores.push({id:'dr-x',user_id:'otro',nombre:'Dra. Eva Ríos',especialidad:'Medicina General',verificado:true,tarjeta_ok:true,servicios:[{id:'s0',n:'Consulta',p:600}],dias:[1],horas:['10:00']});
  for(let i=1;i<=6;i++){const f=new Date(Date.now()-i*9*864e5).toISOString().slice(0,10);__T.citas.push({id:'c'+i,user_id:u.id,doctor_id:'dr-x',fecha:f,hora:'10:00',modalidad:'Presencial',paciente:'Sara Socia',estado:'confirmada',precio:600,origen:'app',asistencia_medico:'asistio',asistencia_paciente:'asistio',folio:'F'+i,descuento:0})}
  localStorage.setItem('saly_pts_'+u.id,'60');__save()});
await p.goto('https://app.test/');await esc(1300);
await p.click('[data-act=tab][data-v=perfil]');await esc(1200);
out.card=await T(()=>{const c=document.querySelector('#tarjetaSaly');const pr=[...c.querySelectorAll('.premio')].map(x=>x.innerText.replace(/\s+/g,' '));return{pts:c.querySelector('.pc-num')?.dataset.cuenta,meta:c.innerText.match(/Te faltan [^\n]+/)?.[0],pr,canjear:[...c.querySelectorAll('[data-act=canjear]')].map(b=>b.dataset.v)}});
ok(out.card.pr[0]&&/Ya lo tienes/.test(out.card.pr[0]),'el premio de e-book no dice "Ya lo tienes"');
ok(!out.card.canjear.includes('ebook10'),'aún deja canjear el e-book');
ok(/consulta/.test(out.card.meta||''),'la meta no es la consulta: '+out.card.meta);
ok(out.card.pr.length===1&&!out.card.pr.some(x=>/membresía Plus/.test(x)),'anuncia el premio de una membresía que todavía no está a la venta');
await p.locator('#tarjetaSaly .premios').scrollIntoViewIfNeeded();await foto('socio-premios');
console.log(JSON.stringify(out,null,1));console.log('errores:',errs);console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN');
await b.close();
