// Pruebas de los textos y la firma de los avisos (sin red). Uso: node --experimental-strip-types tests/t_avisos.mjs
import {componer, enlace, firmaValida, reintentable, fechaLarga, solicitudDe, EVENTOS} from '../supabase/functions/_comun/avisos.ts';
import crypto from 'node:crypto';
const f=[];const ok=(c,m)=>{if(!c){f.push(m);console.log('  ✗',m)}};
const tipos=['reserva_confirmada','recordatorio','propuesta_cambio','cambio_aceptado','cancelacion','accion_requerida','oferta_espera'];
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
// Firma: secreto incorrecto, sin secreto o sin encabezados → rechazada
ok(!(await firmaValida('whsec_'+Buffer.from('otro').toString('base64'),id,ts,cuerpo,'v1,'+sig)),'rechaza una firma con otro secreto');
ok(!(await firmaValida('',id,ts,cuerpo,'v1,'+sig))&&!(await firmaValida(sec,'',ts,cuerpo,'v1,'+sig)),'sin secreto o sin id no hay firma válida');

// Lista de espera: sin promesas de apartado
const of=componer({id:2,clave:'k2',tipo:'oferta_espera',token:'c'.repeat(48),zona:'America/Mexico_City',datos:{fecha:'2026-12-17',hora:'10:00'}},'https://app.test/');
ok(/Hay un horario disponible/.test(of.asunto+of.html)&&/La disponibilidad se confirma al completar la reserva/.test(of.html),'la oferta usa la formulación acordada');
ok(!/apart|para ti|reservado para|exclusiv|garantiz/i.test(of.html+of.texto),'la oferta no promete apartado ni exclusividad');

// Transferencia: sin token, sin montos ni datos bancarios, enlace que pide sesión
const tr=componer({id:3,clave:'k3',tipo:'transferencia',token:null,datos:{estado:'programada',fecha:'2026-12-20',cobro:'x',version:2}},'https://app.test/Saly');
ok(tr.html.includes('https://app.test/Saly/?ir=pagos')&&!tr.html.includes('#/a/'),'el aviso de transferencia abre Pagos y pide sesión (sin token)');
ok(!/\$|monto|clabe|cuenta bancaria|referencia/i.test(tr.html+tr.texto)&&/programada para el domingo 20 de diciembre/.test(tr.html),'dice estado y fecha, sin montos ni datos bancarios');

// Reintento: la misma solicitud byte a byte, la misma clave
const av={id:9,clave:'cita:recordatorio:2:correo:24',tipo:'recordatorio',token:'d'.repeat(48),fecha:'2026-12-16',hora:'09:30',zona:'America/Mexico_City',para:'paciente@prueba.test'};
const s1=solicitudDe(av,'https://app.test/','Saly <avisos@saly.test>'), s2=solicitudDe({...av},'https://app.test/','Saly <avisos@saly.test>');
ok(JSON.stringify(s1)===JSON.stringify(s2)&&s1.idem===av.clave,'componer dos veces el mismo aviso da la misma solicitud y la misma clave');
// Proveedor simulado con la regla de idempotencia de Resend: misma clave + mismo cuerpo → mismo id; otro cuerpo → 409
const prov=new Map();let enviados=0;
const enviar=(sol)=>{const k=sol.idem, b=JSON.stringify(sol); if(prov.has(k)) return prov.get(k).b===b?{status:200,id:prov.get(k).id}:{status:409,cuerpo:'{"name":"invalid_idempotent_request"}'}; enviados++; const id='em_'+enviados; prov.set(k,{b,id}); return {status:200,id}};
const r1=enviar(s1);   // aceptado, pero la respuesta "se pierde"
const r2=enviar(s1);   // reintento con la solicitud guardada
ok(r1.id===r2.id&&enviados===1,'aceptado + respuesta perdida + reintento = un solo correo con el mismo id');
const r3=enviar({...s1,asunto:'Otro'});
ok(r3.status===409&&!reintentable(r3.status,r3.cuerpo),'si el contenido cambiara con la misma clave, el proveedor lo rechaza y no se reintenta');
ok(reintentable(409,'{"name":"concurrent_idempotent_requests"}'),'una solicitud concurrente con la misma clave sí se reintenta');
ok(EVENTOS['email.delivered']==='entregado'&&EVENTOS['email.bounced']==='rebotado'&&!EVENTOS['email.opened'],'solo se mapean eventos de entrega');

// Al médico (actualización 30): fecha y hora, sin nombre del paciente ni motivo, y entra a su agenda con sesión
for(const [t,asunto] of [['medico_cita_nueva',/^Cita nueva: /],['medico_cita_cambio',/^Una cita cambió: /],['medico_cita_cancelada',/^Se canceló una cita: /]]){const m=componer({id:5,clave:'k5',tipo:t,token:null,fecha:'2026-12-30',hora:'12:30',zona:'America/Mexico_City',modalidad:'Presencial',datos:{}},'https://app.test/Saly');
  ok(asunto.test(m.asunto)&&/miércoles 30 de diciembre, 12:30/.test(m.asunto),`${t}: el asunto dice el día y la hora`);
  ok(m.html.includes('https://app.test/Saly/?ir=agenda')&&!m.html.includes('#/a/'),`${t}: abre su agenda con sesión, no el enlace del paciente`);
  ok(!/motivo|diagn|especialidad|\$/i.test(m.html)&&/Puedes apagarlo en tu agenda/.test(m.html),`${t}: sin datos clínicos y dice cómo apagarlo`)}
const re=componer({id:6,clave:'k6',tipo:'retraso',token:'e'.repeat(48),fecha:'2026-12-30',hora:'12:50',zona:'America/Mexico_City',datos:{min:15}},'https://app.test/');
ok(/va 15 minutos tarde/.test(re.asunto+re.texto)&&/cerca de las 13:05/.test(re.texto)&&re.html.includes('#/a/'),'el retraso dice cuánto y a qué hora empezaría');

console.log(f.length?'FALLOS '+f.length:'TODO BIEN');process.exitCode=f.length?1:0;
