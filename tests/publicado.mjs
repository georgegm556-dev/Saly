// Comprueba el archivo que se publica TAL CUAL (sin cambiar claves): debe conectarse a la base y mostrar médicos reales.
import {createRequire} from 'module'; import fs from 'fs'; import path from 'path'; import {fileURLToPath} from 'url';
const {chromium}=await import(fs.existsSync('/opt/npm-tools/node_modules/playwright/index.mjs')?'/opt/npm-tools/node_modules/playwright/index.mjs':'playwright');
const R=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')+'/'; let mal=0;
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'}).catch(()=>chromium.launch());
for(const [f,ref] of [['index.html','kzajozfetwfmbxojgnol'],['pruebas/index.html','vysqslajstqbqivlenni']]){
  const p=await (await b.newContext({viewport:{width:390,height:844}})).newPage(); const src=fs.readFileSync(R+f,'utf8'); const base='https://app.test/'+(f.startsWith('pruebas')?'pruebas/':'');
  await p.route(/^https:\/\/(?!app\.test)/,r=>r.abort());
  await p.route('**/supabase.js',r=>r.fulfill({body:fs.readFileSync(R+'tests/mock5.js','utf8'),contentType:'text/javascript'}));
  await p.route('https://app.test/**',r=>r.request().url().split('?')[0]===base?r.fulfill({body:src,contentType:'text/html'}):r.abort());
  await p.goto(base); await p.waitForTimeout(600); await p.evaluate(d=>{__T.doctores=d;__save()},JSON.parse(fs.readFileSync(R+'tests/diseno-docs.json'))); await p.goto(base); await p.waitForTimeout(1500);
  const o=await p.evaluate(()=>({modo:S.store&&S.store.modo,reales:allDocs().filter(d=>d.db).length,tarjetas:document.querySelectorAll('.dc').length,url:CONFIG.SUPABASE_URL,clave:!!CONFIG.SUPABASE_ANON_KEY}));
  const ok=o.modo==='supabase'&&o.clave&&o.url.includes(ref)&&o.reales>0; if(!ok) mal++; console.log(ok?'BIEN':'MAL',f,JSON.stringify(o));
}
await b.close(); process.exit(mal?1:0);
