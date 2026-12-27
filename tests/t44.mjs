// Bienestar en el celular: la fila de temas solo se desliza a los lados. No sube ni baja, no regresa al inicio al tocar
// un tema y no cambia de lugar al filtrar.  Uso: node tests/t44.mjs app/fuente.html
import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs'; import fs from 'fs'; import path from 'path';
const AQUI=path.dirname(new URL(import.meta.url).pathname), fallos=[], ok=(c,m)=>{if(!c) fallos.push(m)};
const src=fs.readFileSync(process.argv[2],'utf8').replace(/SUPABASE_URL: '[^']*'/,"SUPABASE_URL: 'https://example.supabase.co'").replace(/SUPABASE_ANON_KEY: '[^']*'/,"SUPABASE_ANON_KEY: 'x'");
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'}).catch(()=>chromium.launch());
for(const w of [320,390]){const p=await (await b.newContext({viewport:{width:w,height:844},hasTouch:true,isMobile:true})).newPage(); p.on('pageerror',e=>fallos.push(e.message));
  await p.route(/^https:\/\/(?!app\.test)/,r=>r.abort()); await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(AQUI+'/mock5.js','utf8'),contentType:'text/javascript'}));
  await p.route('https://app.test/**',r=>r.fulfill({body:src,contentType:'text/html'})); await p.goto('https://app.test/'); await p.waitForTimeout(800);
  await p.evaluate(()=>{S.tab='salud';render();scrollTo(0,0)}); await p.waitForTimeout(300);
  const est=()=>p.evaluate(()=>{const r=document.getElementById('salTemas'),a=r.querySelector('[aria-pressed=true]'),R=r.getBoundingClientRect(),A=a.getBoundingClientRect();r.scrollTop=50;const sube=r.scrollTop;r.scrollTop=0;
    return {x:Math.round(r.scrollLeft),max:r.scrollWidth-r.clientWidth,y:Math.round(R.top),sube,visible:A.left>=R.left-3&&A.right<=R.right+3}});
  const a=await est(); ok(a.max>50,w+': la fila debe poder deslizarse a los lados'); ok(a.sube===0,w+': la fila se mueve hacia arriba o abajo');
  await p.evaluate(()=>{document.getElementById('salTemas').scrollLeft=9999}); const d=await est();
  await p.locator('#salTemas .chip').last().tap(); await p.waitForTimeout(400); const t=await est();
  ok(t.x>=d.x-2&&t.visible,w+': al tocar un tema la fila regresa al inicio '+JSON.stringify([d,t])); ok(t.y===d.y,w+': al filtrar la fila cambia de lugar '+JSON.stringify([d,t]));}
console.log(fallos.length?fallos.map(f=>'- '+f).join('\n'):'TODO BIEN'); await b.close(); process.exit(fallos.length?1:0);
