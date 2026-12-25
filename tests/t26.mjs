// Recomendaciones entre colegas: B recomienda a A; A lo ve ("Te recomiendan"), lo recomienda también,
// y en el perfil público de A sale "Lo recomiendan sus colegas" con la insignia.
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
await p.goto('https://app.test/');await esc(1300);
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.click('label.rol:has(input[value=medico])');
await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(700);
await p.evaluate(()=>altaIr(1));await p.fill('#d-nombre','Dra. Ana Torres');await p.fill('#d-ced','8765432');await p.selectOption('#d-esp','Medicina General');
await p.fill('#d-uni','UNAM');await p.fill('#d-exp','10');await p.evaluate(()=>altaIr(3));await p.fill('#d-cons','Consultorio 1');await p.fill('#d-zona','Tlalpan');await p.fill('#d-dir','Calzada de Tlalpan 4000, Tlalpan, CDMX');
await p.evaluate(()=>altaIr(4));await p.fill('[name=sv-n]','Consulta');await p.fill('[name=sv-p]','600');await p.evaluate(()=>altaIr(4));await p.check('#d-terms');await p.click('#donb-form button[type=submit]');await esc(800);
// La Dra. Ana queda verificada y se da de alta un colega (Dr. Beto) que ya la recomienda.
await T(()=>{const a=__T.doctores[0];a.verificado=true;a.tarjeta_ok=true;a.identidad_ok=true;
  __T.doctores.push({...JSON.parse(JSON.stringify(a)),id:'dr-beto',user_id:'otro-uid',nombre:'Dr. Beto Ruiz',especialidad:'Cardiología',cedula:'1234567',recomendados:[a.id]});__save()});
await p.goto('https://app.test/');await esc(1300);
await p.click('[data-act=tab][data-v=perfilmed]');await esc(900);
out.teRecomiendan=await T(()=>document.querySelector('#recomCard')?.innerText.includes('Te recomiendan')&&document.querySelector('#recomCard').innerText.includes('Dr. Beto Ruiz'));
ok(out.teRecomiendan,'la Dra. Ana no ve que el Dr. Beto la recomienda');
await p.evaluate(s=>{const b=document.querySelector('[data-act=pfIr][data-v='+s+']'); b&&b.click()},'cap');
await p.locator('#recomCard').scrollIntoViewIfNeeded();await foto('rec-1-panel');
await p.click('[data-act=recomDe][data-v=dr-beto]');await esc(900);
out.guardado=await T(()=>__T.doctores[0].recomendados);
ok(Array.isArray(out.guardado)&&out.guardado.includes('dr-beto'),'"Recomendar también" no guardó');
out.yaLo=await T(()=>document.querySelector('#recomCard')?.innerText.includes('Ya lo recomiendas')); ok(out.yaLo,'no cambia a "Ya lo recomiendas"');
await p.evaluate(s=>{const b=document.querySelector('[data-act=pfIr][data-v='+s+']'); b&&b.click()},'cap');
await p.locator('#recomCard').scrollIntoViewIfNeeded();await foto('rec-2-panel');
// Así la ven los pacientes
await p.evaluate(s=>{const b=document.querySelector('[data-act=pfIr][data-v='+s+']'); b&&b.click()},'pub');
await p.click('[data-act=docVista]');await esc(700);
out.perfil=await T(()=>{const t=document.querySelector('.sheet, [role=dialog]')?.innerText||document.body.innerText;return{seccion:t.includes('Lo recomiendan sus colegas'),insignia:t.includes('Recomendado por 1 colega'),miLista:t.includes('Médicos que recomiendo')}});
ok(out.perfil.seccion,'no aparece "Lo recomiendan sus colegas"');ok(out.perfil.insignia,'no aparece la insignia "Recomendado por 1 colega"');ok(out.perfil.miLista,'no aparece "Médicos que recomiendo"');
await foto('rec-3-perfil');
await p.evaluate(()=>[...document.querySelectorAll('h3')].find(h=>h.textContent==='Lo recomiendan sus colegas')?.scrollIntoView());await foto('rec-4-seccion');
console.log(JSON.stringify(out,null,1));console.log('errores:',errs);console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN');
await b.close();
