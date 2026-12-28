// Cancelar una cita: aviso que se queda a la vista y sonido contrario al de confirmar (solo si los sonidos están activados).
// Uso: node tests/t45.mjs app/fuente.html   (CAPTURAS=dir guarda capturas y el sonido en WAV)
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs'; import fs from 'fs'; import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname), fallos=[], ok=(c,m)=>{if(!c) fallos.push(m)}, DIR=process.env.CAPTURAS;
const src=fs.readFileSync(process.argv[2],'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--autoplay-policy=no-user-gesture-required']}).catch(()=>chromium.launch());
const p=await (await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,timezoneId:'America/Mexico_City',colorScheme:process.env.OSCURO?'dark':'light'})).newPage(); p.setDefaultTimeout(8000); p.on('pageerror',e=>fallos.push(e.message));
await p.route(/^https:\/\/(?!app\.test)/,r=>r.abort()); await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(AQUI+'/mock5.js','utf8'),contentType:'text/javascript'}));
await p.route('https://app.test/**',r=>{const u=r.request().url().replace('https://app.test/','').split('?')[0], f=AQUI+'/../'+u; return u&&fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({body:fs.readFileSync(f),contentType:u.endsWith('.woff2')?'font/woff2':'application/octet-stream'}):r.fulfill({body:src,contentType:'text/html'})});
const T=(f,a)=>p.evaluate(f,a), esc=ms=>p.waitForTimeout(ms), foto=async n=>{if(DIR){fs.mkdirSync(DIR,{recursive:true});await esc(1300);await p.screenshot({path:`${DIR}/${n}.png`})}};
const dia=n=>new Date(Date.now()+n*864e5).toLocaleDateString('en-CA',{timeZone:'America/Mexico_City'});
await p.goto('https://app.test/'); await esc(700);
await T(d=>{__T.doctores=d;__save()},JSON.parse(fs.readFileSync(AQUI+'/diseno-docs.json'))); await p.goto('https://app.test/'); await esc(700);
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.fill('#a-mail','maria@correo.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.fill('#o-nombre','María González');await p.check('#o-aviso');await p.click('#onbForm button[type=submit]');await esc(500);
const cita=(id,f,x={})=>T(([id,f,x])=>{const u=JSON.parse(JSON.stringify(ST.uid)), d=__T.doctores.find(d=>d.verificado); __T.citas.push({id,user_id:u,doctor_id:d.id,fecha:f,hora:'10:00',modalidad:'Presencial',paciente:'María González',estado:'confirmada',precio:900,servicio:'Consulta general',servicio_id:'s0',descuento:0,folio:'HD'+id,origen:'app',...x});__save()},[id,f,x]);
await cita('k1',dia(3)); await cita('k2',dia(4)); await p.goto('https://app.test/'); await esc(900);
await T(()=>{window.__son=0; const o=sonidoCancelada; window.sonidoCancelada=function(){window.__son++; return o.apply(this,arguments)}});
const cancelar=async id=>{await p.click('[data-act=tab][data-v=citas]').catch(()=>{});await esc(250);await p.click(`[data-act=cancelar][data-v="${id}"]`);await esc(150);await p.click(`[data-act=cancelarSi][data-v="${id}"]`);await esc(500)};
// Si el servidor falla: no hay aviso de cancelada ni sonido, y la cita sigue
await T(()=>{window.__c=ST.cancelar; ST.cancelar=async()=>{throw new Error('red')}}); await cancelar('k1');
let o=await T(()=>({aviso:!!document.querySelector('.cx'),son:__son,estado:__T.citas.find(c=>c.id==='k1').estado,toast:document.querySelector('.toast')?.textContent}));
ok(!o.aviso&&o.son===0&&o.estado==='confirmada'&&/sigue en pie/.test(o.toast||''),'con error se anuncia una cancelación que no ocurrió: '+JSON.stringify(o)); await T(()=>{ST.cancelar=window.__c});
// Sonidos apagados: aviso sí, sonido no
await cancelar('k1'); o=await T(()=>({h:document.querySelector('.cx h2')?.textContent,rol:document.querySelector('.cx')?.getAttribute('role'),txt:document.querySelector('.sheet')?.innerText,son:__son,estado:__T.citas.find(c=>c.id==='k1').estado}));
ok(o.h==='Cancelaste tu cita'&&o.rol==='alert'&&o.estado==='cancelada','no aparece el aviso de cancelación: '+JSON.stringify(o)); ok(o.son===0,'suena aunque los sonidos están apagados');
ok(/quedó libre/.test(o.txt||'')&&/No se te cobra nada/.test(o.txt||''),'el aviso no dice qué pasó con el horario y el cobro'); await esc(3200); ok(await T(()=>!!document.querySelector('.cx')),'el aviso desaparece solo');
await foto('t45-cancelada');
// Activar sonidos desde el aviso toca el de cancelar; con sonidos activos suena al cancelar
await p.click('.cx [data-act=sonido]');await esc(150); ok(await T(()=>__son)===1,'al activar sonidos desde el aviso no se oye el de cancelar');
await p.click('.sheet-foot [data-act=close]');await esc(300); await cancelar('k2'); ok(await T(()=>__son)===2,'no suena al cancelar con los sonidos activados');
await p.click('.sheet-foot [data-act=doctor]');await esc(500); ok(await T(()=>S.sheet&&S.sheet.type==='doctor'),'«Elegir otro horario» no abre al profesional');
// Médico
await T(()=>openSheet({type:'cancelada',medico:true,c:{id:'z',doctorId:DOCS_DB[0].id,fecha:hoy(),hora:'10:00',paciente:'Jorge Ramírez'}}));await esc(200);
o=await T(()=>document.querySelector('.sheet').innerText); ok(/Cancelaste esta cita/.test(o)&&/Jorge Ramírez/.test(o)&&/paciente verá la cancelación/.test(o)&&!/Elegir otro horario/.test(o),'el aviso del médico no es el suyo'); await foto('t45-medico');
// Sonido: baja (termina más grave), dura poco y no satura
const w=await T(async()=>{const ac=new OfflineAudioContext(1,Math.round(44100*1.1),44100), m=ac.createGain(); m.gain.value=0.3; const c=ac.createDynamicsCompressor(); m.connect(c); c.connect(ac.destination); sonidoCancelada(ac,m,0.02); const d=(await ac.startRendering()).getChannelData(0);
  return {pico:d.reduce((a,x)=>Math.max(a,Math.abs(x)),0),final:d.slice(-4410).reduce((a,x)=>Math.max(a,Math.abs(x)),0),pcm:Array.from(d,x=>Math.round(Math.max(-1,Math.min(1,x))*32767))}});
ok(w.pico>0.05&&w.pico<1&&w.final<0.01,'el sonido no se oye, satura o no termina: '+w.pico+' '+w.final);
if(DIR){const n=w.pcm.length, B=Buffer.alloc(44+n*2); B.write('RIFF',0);B.writeUInt32LE(36+n*2,4);B.write('WAVEfmt ',8);B.writeUInt32LE(16,16);B.writeUInt16LE(1,20);B.writeUInt16LE(1,22);B.writeUInt32LE(44100,24);B.writeUInt32LE(88200,28);B.writeUInt16LE(2,32);B.writeUInt16LE(16,34);B.write('data',36);B.writeUInt32LE(n*2,40);w.pcm.forEach((x,i)=>B.writeInt16LE(x,44+i*2)); fs.writeFileSync(DIR+'/cancelar.wav',B)}
console.log(fallos.length?fallos.map(f=>'- '+f).join('\n'):'TODO BIEN'); await b.close(); process.exit(fallos.length?1:0);
