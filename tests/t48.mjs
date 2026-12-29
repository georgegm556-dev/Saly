// Especialidades en orden alfabético y ruta real (Google Maps incrustado) desde la ubicación del paciente hasta el hospital.
// Google se simula: aquí se comprueba qué se le manda y cuándo. Uso: node tests/t48.mjs app/fuente.html (ANCHO, TEMA, CAPTURAS)
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs'; import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname), W=Number(process.env.ANCHO||390), CAP=process.env.CAPTURAS, TEMA=process.env.TEMA||'light';
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'}).catch(()=>chromium.launch());
const errs=[],fallos=[],out={},maps=[];const ok=(c,m)=>{if(!c) fallos.push(m)};
const src=fs.readFileSync(process.argv[2],'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
const ctx=await b.newContext({viewport:{width:W,height:W>=1100?900:844},colorScheme:TEMA,reducedMotion:'reduce',timezoneId:'America/Mexico_City',geolocation:{latitude:19.346712,longitude:-99.161733},permissions:['geolocation']});
const p=await ctx.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errs.push(e.message));
await p.route(/^https:\/\/(?!app\.test)/,r=>{const u=r.request().url();if(/google\.com\/maps/.test(u)){maps.push(u);return r.fulfill({body:'<body style="margin:0;background:#dfe6df;font:16px sans-serif"><p style="padding:20px">Mapa simulado</p>',contentType:'text/html'})}return r.abort()});
await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(AQUI+'/mock5.js','utf8'),contentType:'text/javascript'}));
await p.route('https://app.test/**',r=>r.fulfill({body:src,contentType:'text/html'}));
const T=(f,a)=>p.evaluate(f,a), esc=m=>p.waitForTimeout(m), foto=async n=>{if(!CAP) return;fs.mkdirSync(CAP,{recursive:true});await esc(300);await p.screenshot({path:`${CAP}/${n}-${W}-${TEMA}.png`})};
const h=Number(new Date().toLocaleTimeString('en-GB',{timeZone:'America/Mexico_City',hour:'2-digit'}).slice(0,2));if(h>=20||h<7){await p.clock.install({time:new Date(Date.now()-(h-10)*36e5)});await p.clock.resume()}
await p.goto('https://app.test/');await esc(900);
// Médica con hospital
await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.click('label.rol:has(input[value=medico])');await p.fill('#a-mail','ana@clinica.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await T(()=>altaIr(1));await p.fill('#d-nombre','Dra. Ana López Ruiz');await p.fill('#d-ced','12345678');
out.alta=await T(()=>[...document.querySelectorAll('#d-esp option')].map(o=>o.textContent));ok(out.alta.join()===[...out.alta].sort((a,b)=>a.localeCompare(b,'es')).join(),'la lista del alta médica no está en orden alfabético');delete out.alta;
await p.selectOption('#d-esp','Pediatría');await T(()=>altaIr(3));await p.fill('#d-hosp','Hospital Santa Elena');await p.fill('#d-cons','Consultorio 304');await p.fill('#d-zona','Tlalpan');await p.fill('#d-dir','Calzada de Tlalpan 4000, Tlalpan, CDMX');
await T(()=>altaIr(4));await p.fill('[name=sv-n]','Consulta general');await p.fill('[name=sv-p]','650');await p.check('#d-terms');await p.click('#donb-form button[type=submit]');await esc(700);
await T(()=>{const d=__T.doctores[0];d.verificado=true;d.tarjeta_ok=true;d.dias=[0,1,2,3,4,5,6];__save();S.tab='perfilmed';render()});await p.click('[data-act=logout]');await esc(500);
// Paciente
await p.goto('https://app.test/');await esc(900);await p.click('#cuentaBtn');await esc(200);await p.click('[data-act=authModo][data-v=crear]');await p.fill('#a-mail','maria@correo.com');await p.fill('#a-pass','secreta123');await p.click('#authForm button[type=submit]');await esc(600);
await p.fill('#o-nombre','María González');await p.check('#o-aviso');await p.click('#onbForm button[type=submit]');await esc(600);

// 1. Especialidades
const chips=()=>T(()=>[...document.querySelectorAll('#espRow .esp-chip')].map(x=>x.innerText.trim())), orden=l=>l[0]==='Todas'&&l.slice(1).join()===l.slice(1).sort((a,b)=>a.localeCompare(b,'es',{sensitivity:'base'})).join();
out.cerrada=await chips();ok(out.cerrada.join()==='Todas,Pediatría,¿Otra?','la fila enseña especialidades sin doctor o no deja pedir otra: '+out.cerrada);
// Con más doctores: en orden alfabético y sin especialidades vacías
await T(()=>{const d=__T.doctores[0];['Urología','Cardiología','Ginecología','Alergología','Dermatología','Nutrición','Psicología','Ortopedia','Oftalmología','Neurología','Nefrología','Neumología','Medicina General'].forEach((e,i)=>__T.doctores.push({...JSON.parse(JSON.stringify(d)),id:'x'+i,user_id:'ux'+i,nombre:'Dra. Prueba '+e,especialidad:e,cedula:'9000000'+i}));__save()});await p.goto('https://app.test/');await esc(900);
out.cerrada=await chips();const conDoc=l=>l.filter(x=>x!=='¿Otra?');ok(orden(conDoc(out.cerrada))&&out.cerrada.length>=12&&out.cerrada.at(-1)==='¿Otra?','con más doctores la fila no va en orden alfabético: '+out.cerrada);await foto('1-esp');
out.filas=await T(()=>{const f={};document.querySelectorAll('#espRow .esp-chip').forEach(c=>{const r=c.getBoundingClientRect();(f[Math.round(r.top)]=f[Math.round(r.top)]||[]).push([r.left,c.innerText.trim()])});return Object.keys(f).map(Number).sort((a,b)=>a-b).flatMap(k=>f[k].sort((a,b)=>a[0]-b[0]).map(x=>x[1]))});ok(orden(conDoc(out.filas)),'leídas de izquierda a derecha no están en orden: '+out.filas);
if(await p.$('[data-act=espMas]')){await p.click('[data-act=espMas]');await esc(300)}const todas=await chips();out.total=todas.length;ok(orden(conDoc(todas))&&conDoc(todas).length===15,'«Ver todas» no está en orden alfabético o trae especialidades sin doctor: '+todas);await foto('2-todas');
await p.click('#espRow [data-act=esp][data-v="Urología"]');await esc(600);out.sel=await T(()=>{const r=document.querySelector('#espRow'),c=r.querySelector('[aria-pressed=true]'),a=c.getBoundingClientRect(),z=r.getBoundingClientRect();return {t:c.innerText.trim(),ve:a.left>=z.left-1&&a.right<=z.right+1}});
ok(orden(conDoc(await chips()))&&out.sel.t==='Urología'&&out.sel.ve,'la especialidad elegida se sale del orden o no queda a la vista');
await p.click('#espRow [data-act=esp][data-v="Todas"]');await esc(200);

// 2. Confirmar cita: el mapa real espera a que lo pidan
await p.fill('#q','Ana López');await esc(400);await p.click('.dc:has-text("Ana López") .dc-abrir');await esc(800);await p.click('#slotBox .slot:not([disabled]) >> nth=-1');await esc(200);await p.click('#ctaDoc');await esc(300);await p.click('.sheet-foot [data-act=confirmar]');await esc(900);
ok(maps.length===0&&!!(await p.$('.rt-mapa'))&&!(await p.$('.rt-real')),'se cargó Google Maps sin que el paciente lo pidiera');
await p.locator('#rutaTiempo').scrollIntoViewIfNeeded();await foto('3-antes');
await p.click('[data-act=rutaUbicacion]');await p.waitForSelector('.rt-real iframe');await esc(500);
out.url=maps[0]&&decodeURIComponent(maps[0]);ok(/saddr=19\.34671,-99\.16173&/.test(out.url||'')&&/daddr=Hospital Santa Elena, Calzada de Tlalpan 4000/.test(out.url||''),'la ruta no va de la ubicación del paciente al hospital');
await p.locator('#rutaTiempo').scrollIntoViewIfNeeded();await foto('4-ruta');
out.nav=await T(()=>decodeURIComponent(document.querySelector('#rutaTiempo a.btn').href));ok(/origin=19\.34671/.test(out.nav)&&/destination=Hospital Santa Elena/.test(out.nav),'«Navegar» no lleva la misma ruta');
// elegir los minutos no vuelve a cargar el mapa
const n0=maps.length;await p.click('[data-act=camino][data-v="45"]');await esc(400);out.min=await T(()=>({p:document.querySelector('[data-act=camino][aria-pressed=true]').dataset.v,foco:document.activeElement.dataset.v}));ok(maps.length===n0&&out.min.p==='45'&&out.min.foco==='45','elegir los minutos recarga el mapa o pierde el foco');
ok(!(await T(()=>JSON.stringify(localStorage)+JSON.stringify(sessionStorage)+JSON.stringify(__T))).includes('19.346'),'la ubicación quedó guardada');
ok(await T(()=>document.documentElement.scrollWidth<=innerWidth&&document.querySelector('#sheetBody').scrollWidth<=document.querySelector('#sheetBody').clientWidth),'la ruta se desborda');

// 3. Otra salida, escrita
await p.click('[data-act=rutaCambiar]');await esc(200);ok(await T(()=>document.activeElement.id==='rt-desde'),'«Cambiar salida» no enfoca el campo');
await p.fill('#rt-desde','a');await p.keyboard.press('Enter');await esc(200);ok(/calle, colonia/.test(await T(()=>document.querySelector('.rt-err')?.textContent||'')),'acepta una salida vacía');
await p.fill('#rt-desde','Metro <b>Coyoacán</b>');await p.keyboard.press('Enter');await p.waitForSelector('.rt-real iframe');await esc(300);ok(/saddr=Metro <b>Coyoacán<\/b>&/.test(decodeURIComponent(maps.at(-1)))&&!(await p.$('.rt-tramo b')),'la salida escrita no se usa o no se escapa');

// 4. Mis citas: «Ver mi ruta»
await p.click('[data-act=verCitas]');await esc(700);await p.click('.cita [data-act=rutaCita]');await esc(500);out.citas=await T(()=>document.querySelector('.sheet').innerText.replace(/\s+/g,' ').slice(0,200));ok(/Tu ruta/.test(out.citas)&&/Dra\. Ana López/.test(out.citas)&&!!(await p.$('.rt-real')),'Mis citas no abre la ruta de esa cita');await foto('5-mis-citas');

// 5. Sin permiso
await ctx.clearPermissions();await T(()=>{S.salida=null;S.salidaUI={};navigator.geolocation.getCurrentPosition=(a,z)=>z({code:1});pintaRuta()});await p.click('[data-act=rutaUbicacion]');await esc(200);
out.no=await T(()=>({e:document.querySelector('.rt-err')?.textContent,f:document.activeElement.id}));ok(/No diste permiso/.test(out.no.e||'')&&out.no.f==='rt-desde','sin permiso no explica ni ofrece escribir la salida');await foto('6-sin-permiso');
// 6. Aviso de privacidad
await T(()=>openSheet({type:'aviso'}));await esc(200);ok(/Tu ubicación \(solo si la pides\)/.test(await T(()=>document.querySelector('.sheet').innerText)),'el aviso no explica el uso de la ubicación');

console.log(JSON.stringify(out,null,1));console.log('errores:',errs);ok(!errs.length,'errores de página');
console.log(fallos.length?'FALLOS:\n- '+fallos.join('\n- '):'TODO BIEN');await b.close();
