// Pruebas de los textos y la firma de los avisos (sin red). Uso: node --experimental-strip-types tests/t_avisos.mjs
import {componer, enlace, firmaValida, reintentable, fechaLarga} from '../supabase/functions/_comun/avisos.ts';
import crypto from 'node:crypto';
const f=[];const ok=(c,m)=>{if(!c){f.push(m);console.log('  ✗',m)}};
const tipos=['reserva_confirmada','recordatorio','propuesta_cambio','cambio_aceptado','cancelacion','accion_requerida','nueva_oferta','oferta_espera'];
for(const t of tipos){const m=componer({id:1,clave:'k',tipo:t,token:'a'.repeat(48),fecha:'2026-12-16',hora:'09:30',zona:'America/Mexico_City',datos:{fecha:'2026-12-17',hora:'10:00'}},'https://app.test/Saly');
  ok(m.asunto&&m.html.includes('#/a/'+'a'.repeat(48)),`${t}: lleva enlace`);
  ok(!/motivo|diagn|especialidad/i.test(m.html),`${t}: sin datos clínicos`);
  ok(m.html.includes('Abrirlo no cambia tu cita'),`${t}: explica que abrir no cambia nada`)}
ok(enlace('https://x.test/Saly','b'.repeat(48))==='https://x.test/Saly/#/a/'+'b'.repeat(48),'el token va en el fragmento');
ok(fechaLarga('2026-12-16','09:30','America/Mexico_City')==='miércoles 16 de diciembre a las 09:30 (hora del centro de México)','fecha con zona explícita');
ok(reintentable(503)&&reintentable(429)&&!reintentable(422),'reintenta solo errores temporales');
const sec='whsec_'+Buffer.from('secreto-de-prueba-123').toString('base64');const id='msg_1',ts=String(Math.floor(Date.now()/1000)),cuerpo='{"type":"email.delivered"}';
const sig=crypto.createHmac('sha256',Buffer.from('secreto-de-prueba-123')).update(`${id}.${ts}.${cuerpo}`).digest('base64');
ok(await firmaValida(sec,id,ts,cuerpo,'v1,'+sig),'acepta una firma válida');
ok(!(await firmaValida(sec,id,ts,cuerpo+' ','v1,'+sig)),'rechaza un cuerpo alterado');
ok(!(await firmaValida(sec,id,String(Number(ts)-1000),cuerpo,'v1,'+sig)),'rechaza firmas viejas');
console.log(f.length?'FALLOS '+f.length:'TODO BIEN');process.exitCode=f.length?1:0;
