// Recomendación al médico «Que te conozcan antes de agendar»: aparece en Agenda y en Mi perfil, lleva a cada paso,
// cuenta lo que ya tiene, se puede posponer y desaparece de Agenda cuando el perfil está completo.
// Uso: node tests/t47.mjs app/fuente.html   (ANCHO=1280 para computadora, CAPTURAS=carpeta, TEMA=dark)
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname), W=Number(process.env.ANCHO||390), CAP=process.env.CAPTURAS;
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'}).catch(()=>chromium.launch());
const errs=[],fallos=[],out={};const ok=(c,m)=>{if(!c) fallos.push(m)};
const src=fs.readFileSync(process.argv[2],'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
const ctx=await b.newContext({viewport:{width:W,height:844},reducedMotion:'reduce'});const p=await ctx.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errs.push(e.message));
await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(AQUI+'/mock5.js','utf8'),contentType:'text/javascript'}));
await p.route('https://app.test/**',r=>r.fulfill({body:src,contentType:'text/html'}));
const T=(f,a)=>p.evaluate(f,a), esc=m=>p.waitForTimeout(m);
const foto=async n=>{if(!CAP) return;fs.mkdirSync(CAP,{recursive:true});await esc(300);await p.screenshot({path:`${CAP}/${n}-${W}${process.env.TEMA||''}.png`})};
await p.goto('https://app.test/');await esc(900);
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.click('label.rol:has(input[value=medico])');
await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await T(()=>altaIr(1));await p.fill('#d-nombre','Dra. Ana López Ruiz');await p.fill('#d-ced','12345678');await p.selectOption('#d-esp','Medicina General');await p.fill('#d-uni','UNAM');await p.fill('#d-exp','10');
await T(()=>altaIr(3));await p.fill('#d-cons','Consultorio 304');await p.fill('#d-zona','Tlalpan');await p.fill('#d-dir','Calzada de Tlalpan 4000, Tlalpan, CDMX');
await T(()=>altaIr(4));await p.fill('[name=sv-n]','Consulta general');await p.fill('[name=sv-p]','650');await T(()=>altaIr(4));await p.check('#d-terms');await p.click('#donb-form button[type=submit]');await esc(700);
if(process.env.TEMA) await T(t=>document.documentElement.setAttribute('data-theme',t),process.env.TEMA);
await T(()=>{const d=__T.doctores[0];d.verificado=true;d.tarjeta_ok=true;d.dias=[0,1,2,3,4,5,6];__save();S.miDoc.verificado=true;S.miDoc.tarjetaOk=true;S.tab='agenda';render()});await esc(6500);

// 1. Agenda: recomendación corta con un solo paso
const ag=()=>T(()=>{const c=document.querySelector('#confianza[data-corta]');return c&&{txt:c.innerText.replace(/\s+/g,' '),btn:c.querySelector('.btn')?.innerText}});
out.agenda=await ag();await foto('1-agenda');
ok(/Que te conozcan antes de agendar/.test(out.agenda?.txt||'')&&/0 de 6/.test(out.agenda.txt)&&out.agenda.btn==='Subir foto','Agenda no recomienda empezar por la foto de perfil');
ok(!/\d+ ?%|veces más/.test(out.agenda?.txt||''),'la recomendación promete una cifra que no tenemos');
ok(await T(()=>document.querySelectorAll('[data-act=irFoto]').length)===0,'sigue el aviso viejo de foto, repetido');

// 2. «Ver los otros» lleva a la lista completa en Mi perfil
await p.click('[data-act=cfTodo]');await esc(900);
out.lista=await T(()=>({tab:S.tab,items:[...document.querySelectorAll('.cf-pasos li')].map(x=>x.innerText.replace(/\s+/g,' ')),desb:document.documentElement.scrollWidth-innerWidth,tapado:document.querySelector('#cfT').getBoundingClientRect().top<document.querySelector('.mp .pf-ir').getBoundingClientRect().bottom}));await foto('2-perfil');
ok(out.lista.tab==='perfilmed'&&out.lista.items.length===6&&out.lista.desb<=0,'Mi perfil no enseña los 6 pasos o se desborda');ok(!out.lista.tapado,'la lista queda debajo de las pestañas');

// 3. Un paso no borra lo que se está escribiendo; lleva al campo correcto
await p.fill('#d-uni','Universidad La Salle');await p.click('[data-act=cfIr][data-v=bio]');await esc(600);
out.bio=await T(()=>({foco:document.activeElement.id,uni:document.querySelector('#d-uni').value}));
ok(out.bio.foco==='d-bio'&&out.bio.uni==='Universidad La Salle','ir a la presentación no enfoca el campo o borra lo escrito');
await p.click('[data-act=cfIr][data-v=video]');await esc(900);ok(await T(()=>S.sheet?.type==='medios'&&document.querySelector('#mvT').getBoundingClientRect().top<innerHeight*.6),'«Agregar video» no llega al video');
await p.click('.sheet [data-act=close]');await esc(300);

// 4. Al subir una foto el avance cambia sin perder lo escrito
const png=Buffer.from((await T(()=>{const c=document.createElement('canvas');c.width=900;c.height=600;const x=c.getContext('2d');x.fillStyle='#cde';x.fillRect(0,0,900,600);x.fillStyle='#246';for(let i=0;i<900;i+=50)x.fillRect(i,100,25,400);return c.toDataURL('image/png').split(',')[1]})),'base64');
await p.click('[data-act=cfIr][data-v=fotos]');await esc(500);await p.click('[data-act=medioNueva][data-v=cir]');await esc(300);await p.setInputFiles('#mc-file',{name:'f.png',mimeType:'image/png',buffer:png});await p.waitForSelector('.cap-prev');await p.check('#mc-nopac');await p.click('.sheet-foot [data-act=medioEnviar]');await esc(600);await p.click('.sheet [data-act=close]');await esc(300);
out.una=await T(()=>({txt:document.querySelector('#confianza').innerText.replace(/\s+/g,' '),card:document.querySelector('button.card[data-act=mediosAbrir]').innerText,uni:document.querySelector('#d-uni').value}));
ok(/Llevas 1 de 3/.test(out.una.txt)&&/1 de 9 fotos/.test(out.una.card)&&out.una.uni==='Universidad La Salle','después de subir una foto no se actualiza el avance o se borra lo escrito');

// 5. Avance parcial y foto con cambios pedidos
await T(()=>{const m=__T.medios_medico[0],d=__T.doctores[0];__T.medios_medico=[{...m,id:'a',estado:'aprobado'},{...m,id:'b',orden:2,estado:'rechazado',motivo:'Muy oscura o borrosa'}];__save();Object.assign(S.miDoc,{fotoUrl:'https://app.test/perfil.jpg?v=1',bio:'Atiendo a familias completas y explico cada paso de tu tratamiento.'});S.medios.clear();S.tab='agenda';render()});await esc(700);
out.parcial=await ag();await foto('3-parcial');ok(/2 de 6/.test(out.parcial?.txt||'')&&/Te pedimos cambiar una foto/.test(out.parcial.txt),'no cuenta lo que ya tiene o no avisa de la foto con cambios pedidos');

// 6. Con pacientes hoy, la jornada va primero
await T(()=>{const now=new Date(),h=String(Math.min(23,now.getHours())).padStart(2,'0');S._f=S.citasDoc;S.citasDoc=[{id:'x1',doctorId:S.miDoc.id,fecha:hoy(),hora:'23:59',estado:'confirmada',precio:650,servicio:'Consulta general',pacienteNombre:'María',modalidad:'Presencial',min:30}];render()});await esc(300);
out.orden=await T(()=>{const c=document.querySelector('#confianza'),j=document.querySelector('.ag-jornada');return c&&j&&!!(j.compareDocumentPosition(c)&Node.DOCUMENT_POSITION_FOLLOWING)});ok(out.orden,'con pacientes hoy la recomendación tapa la jornada');
await T(()=>{S.citasDoc=[];render()});await esc(200);

// 7. «Ahora no» la guarda 14 días en Agenda; en Mi perfil sigue
await p.click('[data-act=cfLuego]');await esc(300);ok(!await ag(),'«Ahora no» no la quita de Agenda');
await T(()=>{localStorage.setItem('saly_conf_'+S.miDoc.id,String(Date.now()-15*864e5));render()});await esc(200);ok(!!await ag(),'no vuelve a recordar después de 14 días');

// 8. Si las fotos no cargan, no afirma que faltan
await T(()=>{S.medios.set(S.miDoc.id,'error');render()});await esc(200);out.err=await ag();ok(out.err&&!/Fotos de tu trabajo|video/i.test(out.err.txt)&&/de 4/.test(out.err.txt),'si falla la carga dice que faltan fotos');

// 9. Perfil completo
await T(()=>{const m=__T.medios_medico[0];S.medios.set(S.miDoc.id,[1,2,3].map(o=>({...m,id:'c'+o,orden:o,estado:'aprobado'})).concat([{...m,id:'v',tipo:'video',orden:1,estado:'pendiente',texto:'Hola',video:'dQw4w9WgXcQ'}]));Object.assign(S.miDoc,{fotoUrl:'https://app.test/fotos-medicos/u1/perfil.jpg?v=1&portada=5',padecimientos:['Hipertensión']});render()});await esc(200);
ok(!await ag(),'con el perfil completo sigue pidiendo en Agenda');
await T(()=>{S.tab='perfilmed';S.mpSec='pub';render()});await esc(300);out.fin=await T(()=>document.querySelector('#confianza').innerText);await foto('4-completo');ok(/completo/.test(out.fin),'Mi perfil no dice que está completo');

console.log(JSON.stringify(out,null,1).slice(0,3000));console.log('errores:',errs);ok(!errs.length,'errores de página');
console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN');
await b.close();
