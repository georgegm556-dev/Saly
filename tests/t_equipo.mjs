// Correo al equipo (función aviso-medico): junta por doctor, abre lo que toca y no deja pasar código. Uso: node tests/t_equipo.mjs [captura.html]
import fs from 'fs'; import {stripTypeScriptTypes} from 'node:module';
const src=fs.readFileSync(new URL('../supabase/functions/aviso-medico/index.ts',import.meta.url),'utf8'), m=src.match(/\/\/ ---- correo del equipo[\s\S]*?\n([\s\S]*?)\/\/ ---- fin del correo/);
stripTypeScriptTypes(src);   // todo el archivo se puede leer
const componer=new Function(stripTypeScriptTypes(m[1])+'; return componerEquipo')(); const F=[], ok=(c,t)=>{if(!c){F.push(t);console.log('  ✗',t)}};
const A='https://app.test/Saly', d=(id,n)=>({doctor_id:id,medico:n}), J=d('jorge','Dr. Jorge García'), S=d('sofi','Dra. Sofía Ruiz');
let r=componer([1,2,3].map(()=>({tipo:'foto',...J})),A); ok(r.asunto==='Dr. Jorge García: 3 fotos esperan tu aprobación',r.asunto); ok(r.html.includes('href="https://app.test/Saly/?admin=contenido"'),'el botón no abre las fotos'); ok((r.html.match(/<a /g)||[]).length===1,'un doctor, un botón');
r=componer([{tipo:'foto_sola',...J},{tipo:'documento',...J},{tipo:'perfil',...S},{tipo:'caso'}],A); ok(r.asunto==='Por ver en Saly: Ayuda a pacientes y doctores y 2 más',r.asunto); ok(r.html.includes('?admin=medicos&amp;rev=jorge'),'lo que necesita revisión va primero'); ok(r.html.indexOf('Ayuda a pacientes')<r.html.indexOf('Jorge')&&r.html.indexOf('Jorge')<r.html.indexOf('Sofía'),'lo urgente va arriba');
r=componer([{tipo:'foto',doctor_id:'x"><script>',medico:'<img src=x onerror=1>\nBcc: a@b.mx'}],A); ok(!/<script|<img/.test(r.html)&&!/\n/.test(r.asunto),'deja pasar código');
r=componer([{tipo:'documento',...J}],A,true); ok(r.asunto==='Sigue esperando: Dr. Jorge García',r.asunto); ok(componer([{tipo:'raro',...J}],A).html.includes('Saly'),'un tipo nuevo no truena');
if(process.argv[2]) fs.writeFileSync(process.argv[2],componer([{tipo:'foto',...J},{tipo:'foto',...J},{tipo:'documento',...J},{tipo:'foto_sola',...S},{tipo:'perfil',...S}],A).html);
console.log(F.length?`FALLAN ${F.length}`:'TODO BIEN'); process.exit(F.length?1:0);
