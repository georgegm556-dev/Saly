(function(){
const K='mockdb';const T0=JSON.parse(sessionStorage.getItem(K)||'null')||{perfiles:[],citas:[],ocupados:[],resenas:[],doctores:[],cobros_medicos:[],config_plataforma:[{clave:'cobertura_membresia',valor:false},{clave:'venta_membresias',valor:false}],senales:[]};
const T=Object.assign({config_plataforma:[{clave:'cobertura_membresia',valor:false},{clave:'venta_membresias',valor:false}],senales:[],verificaciones_medico:[],lista_espera:[]},T0);
const save=()=>sessionStorage.setItem(K,JSON.stringify(T));
let sess=JSON.parse(sessionStorage.getItem('sess')||'null');const subs=[];
const uidOf=e=>'u-'+e.replace(/[^a-z]/g,'');
function Q(t){let filters=[],op='select',payload=null,single=false,maybe=false;
 const q={select(){return q},eq(k,v){filters.push(r=>r[k]===v);return q},gte(k,v){filters.push(r=>r[k]>=v);return q},order(){return q},
 maybeSingle(){maybe=true;return q},single(){single=true;return q},
 insert(p){op='insert';payload=p;return q},upsert(p){op='upsert';payload=p;return q},update(p){op='update';payload=p;return q},delete(){op='delete';return q},
 then(res,rej){try{res(run())}catch(e){rej(e)}}};
 function run(){const m=r=>filters.every(f=>f(r));let out;
  if(op==='insert'){const p={...payload};
   // Igual que el servidor real: en reseñas solo se pueden escribir estas columnas (actualización 7).
   if(t==='resenas'){const ok=['doctor_id','cita_id','estrellas','texto','puntualidad','trato','instalaciones'];const mala=Object.keys(p).find(k=>!ok.includes(k));if(mala)return{data:null,error:{code:'42501',message:'permission denied for table resenas ('+mala+')'}}}if(t!=='perfiles'&&!p.id)p.id=Math.random().toString(36).slice(2);if(T[t].some(r=>r.id===p.id))return{error:{code:'23505',message:'dup'}};if(t!=='perfiles')p.user_id=sess.user.id;if(t==='doctores'){p.verificado=false;p.tarjeta_ok=false;p.suspendido=false}T[t].push(p);out={data:single?{id:p.id}:[p],error:null}}
  else if(op==='upsert'){const i=T[t].findIndex(r=>r.id===payload.id);if(i>=0)T[t][i]={...T[t][i],...payload};else T[t].push({...payload});out={data:null,error:null}}
  else if(op==='update'){T[t].filter(m).forEach(r=>Object.assign(r,payload));out={data:[],error:null}}
  else if(op==='delete'){T[t]=T[t].filter(r=>!m(r));out={data:null,error:null}}
  else{let rows=T[t];if(t==='doctores')rows=rows.filter(r=>(r.verificado&&r.tarjeta_ok)||r.user_id===sess.user.id);
    if(t==='citas'&&!filters.length)rows=[];const d=rows.filter(m).map(r=>JSON.parse(JSON.stringify(r)));out=maybe?{data:d[0]||null,error:null}:{data:d,error:null}}
  save();return out}
 return q}
const start=c=>{const [y,mo,d]=c.fecha.split('-').map(Number);const [H,M]=c.hora.split(':').map(Number);return new Date(y,mo-1,d,H,M).getTime()};
const est=c=>{if(c.estado==='cancelada')return 'sin_comision';if(c.origen==='enlace_medico')return 'paciente_propio';const t=start(c),n=Date.now();if(n<t)return 'pendiente';if(c.asistencia_medico==='no_asistio'&&c.asistencia_paciente==='asistio')return 'en_revision';if(c.asistencia_medico==='no_asistio')return 'no_asistio';if(c.asistencia_medico==='asistio')return 'cobrable';if(n>t+72*36e5)return 'cobrable';return 'por_confirmar'};
const rpcs={
 ebooks_publicos:()=>(T.ebs||[]).filter(e=>e.estado==='publicado').map(e=>{const d=T.doctores.find(x=>x.id===e.doctor_id);return{...e,autor:d.nombre,especialidad:d.especialidad}}),
 mis_compras_ebook:()=>(T.ceb||[]).filter(x=>x.u===sess.user.id).map(x=>x.e),
 precio_ebook:a=>{const e=T.ebs.find(x=>x.id===a.p_ebook);return{precio:e.precio,descuento:0,total:e.precio,motivo:null}},
 mis_ebooks:()=>{const d=T.doctores.find(x=>x.user_id===sess.user.id);return(T.ebs||[]).filter(e=>e.doctor_id===d.id).map(e=>({...e,ventas:(T.ceb||[]).filter(c=>c.e===e.id).length,ganado:(T.ceb||[]).filter(c=>c.e===e.id).length*e.precio*0.7}))},
 guardar_ebook:a=>{const d=T.doctores.find(x=>x.user_id===sess.user.id);if(!(d.verificado&&d.identidad_ok))throw new Error('sin_verificar');T.ebs=T.ebs||[];if(a.p_id){const e=T.ebs.find(x=>x.id===a.p_id);Object.assign(e,{titulo:a.p_titulo,descripcion:a.p_descripcion,tema:a.p_tema,precio:a.p_precio,estado:'borrador'});return e.id}
   const e={id:'e0b00000-0000-4000-8000-'+String(T.ebs.length+1).padStart(12,'0'),doctor_id:d.id,titulo:a.p_titulo,descripcion:a.p_descripcion,tema:a.p_tema,precio:a.p_precio,paginas:a.p_paginas,pdf_path:a.p_pdf_path,portada_url:a.p_portada_url,estado:'borrador'};T.ebs.push(e);return e.id},
 enviar_ebook_revision:a=>{T.ebs.find(x=>x.id===a.p_id).estado='en_revision';return null},
 retirar_ebook:a=>{T.ebs.find(x=>x.id===a.p_id).estado='retirado';return null},
 admin_ebooks:()=>(T.ebs||[]).filter(e=>e.estado==='en_revision').map(e=>{const d=T.doctores.find(x=>x.id===e.doctor_id);return{...e,autor:d.nombre,especialidad:d.especialidad}}),
 admin_revisar_ebook:a=>{const e=T.ebs.find(x=>x.id===a.p_id);e.estado=a.p_aprobar?'publicado':'rechazado';e.nota=a.p_nota;return null},
 mis_ventas_ebook:()=>[],
 reportar_medico:a=>{const d=T.doctores.find(x=>x.id===a.p_doctor);if(!sess&&!a.p_contacto)throw new Error('falta_contacto');if(a.p_tipo==='soy_yo'&&!a.p_contacto)throw new Error('falta_contacto');(T.reps=T.reps||[]).push({id:T.reps.length+1,doctor_id:d.id,medico:d.nombre,cedula:d.cedula,tipo:a.p_tipo,mensaje:a.p_mensaje,contacto:a.p_contacto,creado:new Date().toISOString(),quien:sess?sess.user.email:'Sin cuenta',identidad_ok:!!d.identidad_ok});let pausado=false;if(!d.identidad_ok&&d.verificado){d.verificado=false;pausado=true}const r=T.reps[T.reps.length-1];r.visible=!!(d.verificado&&d.tarjeta_ok);return{ok:true,pausado}},
 admin_reportes:()=>{if(!(T.admins||[]).includes(sess.user.id))throw new Error('no_admin');return(T.reps||[]).filter(r=>!r.resuelto)},
 admin_resolver_reporte:a=>{T.reps.find(r=>r.id===a.p_id).resuelto=true;return null},
 // Asistentes, recepción y calendario (actualización 13), versión simple.
 mis_agendas:()=>{const u=sess.user.id;T.asis=T.asis||[];const own=T.doctores.filter(d=>d.user_id===u).map(d=>({doctor_id:d.id,nombre:d.nombre,especialidad:d.especialidad,permiso:'medico',servicios:d.servicios,modos:d.modos,dias:d.dias,horas:d.horas}));
   return own.concat(T.asis.filter(x=>x.user_id===u).map(x=>{const d=T.doctores.find(y=>y.id===x.doctor_id);return{doctor_id:d.id,nombre:d.nombre,especialidad:d.especialidad,permiso:x.permiso,servicios:d.servicios,modos:d.modos,dias:d.dias,horas:d.horas,yo:x.nombre}}))},
 agenda_citas:a=>{const ag=rpcs.mis_agendas().map(x=>x.doctor_id);const esMed=id=>T.doctores.some(d=>d.id===id&&d.user_id===sess.user.id);
   return T.citas.filter(c=>ag.includes(c.doctor_id)&&c.fecha>=a.p_desde&&c.fecha<=a.p_hasta).map(c=>({id:c.id,doctor_id:c.doctor_id,fecha:c.fecha,hora:c.hora,inicio:c.inicio||new Date(c.fecha+'T'+c.hora+':00-06:00').toISOString(),fin:c.fin,modalidad:c.modalidad,paciente:c.paciente,servicio:c.servicio,estado:c.estado,origen:c.origen||'app',contacto:c.contacto||null,asistencia:c.asistencia_medico||null,precio:c.precio,descuento:c.descuento||0,cubierta:!!c.cubierta,anticipo:0,folio:c.folio,motivo:esMed(c.doctor_id)?c.motivo:null}))},
 agenda_cita_consultorio:a=>{const ag=rpcs.mis_agendas().find(x=>x.doctor_id===a.p_doctor);if(!ag||ag.permiso==='ver')throw new Error('no_permiso');const d=T.doctores.find(x=>x.id===a.p_doctor);const sv=d.servicios.find(x=>x.id===a.p_servicio);
   const key=d.id+'_'+a.p_fecha+'_'+a.p_hora.replace(':','');if(T.ocupados.some(o=>o.id===key))throw new Error('horario_ocupado');
   const c={id:'cc'+Math.random().toString(36).slice(2,8),user_id:d.user_id,doctor_id:d.id,fecha:a.p_fecha,hora:a.p_hora,modalidad:a.p_modalidad,paciente:a.p_paciente,servicio:sv.n,precio:sv.p,estado:'confirmada',origen:'consultorio',contacto:a.p_contacto||null,slot:key,folio:'CO1',inicio:new Date(a.p_fecha+'T'+a.p_hora+':00-06:00').toISOString()};
   T.citas.push(c);T.ocupados.push({id:key,doctor_id:d.id,fecha:a.p_fecha,hora:a.p_hora,tipo:'cita',user_id:d.user_id,inicio:c.inicio,fin:new Date(Date.parse(c.inicio)+(sv.min||30)*6e4).toISOString()});(T.bit=T.bit||[]).push({quien:ag.yo||'El médico',accion:'agendó a',detalle:a.p_paciente,creado:new Date().toISOString()});return c},
 agenda_mover:a=>{const c=T.citas.find(x=>x.id===a.p_cita);if(c.origen!=='consultorio')throw new Error('solo_consultorio');const key=c.doctor_id+'_'+a.p_fecha+'_'+a.p_hora.replace(':','');T.ocupados=T.ocupados.filter(o=>o.id!==c.slot);T.ocupados.push({id:key,doctor_id:c.doctor_id,fecha:a.p_fecha,hora:a.p_hora,tipo:'cita'});Object.assign(c,{fecha:a.p_fecha,hora:a.p_hora,slot:key,inicio:new Date(a.p_fecha+'T'+a.p_hora+':00-06:00').toISOString()});return c},
 agenda_bloquear:a=>{const key=a.p_doctor+'_'+a.p_fecha+'_'+a.p_hora.replace(':','');T.ocupados.push({id:key,doctor_id:a.p_doctor,fecha:a.p_fecha,hora:a.p_hora,tipo:'bloqueo',inicio:new Date(a.p_fecha+'T'+a.p_hora+':00-06:00').toISOString(),fin:new Date(Date.parse(a.p_fecha+'T'+a.p_hora+':00-06:00')+a.p_min*6e4).toISOString()});return null},
 agenda_liberar:a=>{T.ocupados=T.ocupados.filter(o=>!(o.doctor_id===a.p_doctor&&o.fecha===a.p_fecha&&o.hora===a.p_hora&&o.tipo==='bloqueo'));return null},
 invitar_asistente:a=>{const d=T.doctores.find(x=>x.user_id===sess.user.id);if(!d)throw new Error('no_medico');const tok='0b7d9100-aaaa-4bbb-8ccc-'+String(Math.floor(Math.random()*1e12)).padStart(12,'0');(T.invs=T.invs||[]).push({token:tok,doctor_id:d.id,nombre:a.p_nombre,permiso:a.p_permiso,vence:new Date(Date.now()+7*864e5).toISOString()});return tok},
 mi_equipo:()=>{const d=T.doctores.find(x=>x.user_id===sess.user.id);return{asistentes:(T.asis||[]).filter(x=>x.doctor_id===d.id),invitaciones:(T.invs||[]).filter(x=>x.doctor_id===d.id&&!x.usada&&!x.cancelada),historial:(T.bit||[]).slice().reverse()}},
 cambiar_asistente:a=>{if(a.p_permiso==='quitar')T.asis=T.asis.filter(x=>x.user_id!==a.p_user);else T.asis.find(x=>x.user_id===a.p_user).permiso=a.p_permiso;return null},
 cancelar_invitacion:a=>{T.invs.find(x=>x.token===a.p_token).cancelada=true;return null},
 ver_invitacion:a=>{const i=(T.invs||[]).find(x=>x.token===a.p_token);if(!i)return{valida:false};const d=T.doctores.find(x=>x.id===i.doctor_id);return{valida:!i.usada&&!i.cancelada,usada:!!i.usada,nombre:i.nombre,permiso:i.permiso,medico:d.nombre,especialidad:d.especialidad}},
 aceptar_invitacion:a=>{const i=(T.invs||[]).find(x=>x.token===a.p_token);if(!i||i.cancelada)throw new Error('invitacion_invalida');if(i.usada&&i.usada!==sess.user.id)throw new Error('invitacion_usada');i.usada=sess.user.id;T.asis=T.asis||[];if(!T.asis.some(x=>x.user_id===sess.user.id&&x.doctor_id===i.doctor_id))T.asis.push({doctor_id:i.doctor_id,user_id:sess.user.id,nombre:i.nombre,permiso:i.permiso});(T.bit=T.bit||[]).push({quien:i.nombre,accion:'aceptó la invitación',detalle:'',creado:new Date().toISOString()});return{doctor_id:i.doctor_id,permiso:i.permiso}},
 mi_calendario:a=>{T.cal=T.cal||{};const c=T.cal[a.p_doctor]||(T.cal[a.p_doctor]={token:'5a1e0000-1111-4222-8333-444455556666',externo_url:null});const med=T.doctores.some(d=>d.id===a.p_doctor&&d.user_id===sess.user.id);return{token:med?c.token:null,externo:!!c.externo_url,estado:c.estado||null,ultimo:c.ultimo||null,bloqueos:c.bloqueos||0,error:null}},
 nuevo_enlace_calendario:()=>{const d=T.doctores.find(x=>x.user_id===sess.user.id);T.cal[d.id].token='5a1e0000-9999-4222-8333-444455556666';return T.cal[d.id].token},
 guardar_calendario_externo:a=>{T.cal=T.cal||{};const c=T.cal[a.p_doctor]||(T.cal[a.p_doctor]={});if(!a.p_url){c.externo_url=null;return null}if(!/^(https|webcal):\/\//.test(a.p_url))throw new Error('url_invalida');c.externo_url=a.p_url;c.estado='pendiente';return null},
 es_admin:()=>!!sess&&(T.admins||[]).includes(sess.user.id),
 admin_medicos:a=>{if(!(T.admins||[]).includes(sess.user.id))throw new Error('no_admin');T.verifs=T.verifs||[];
   const ult=(d,p)=>{const v=T.verifs.filter(x=>x.doctor_id===d&&x.paso===p).pop();return v?v.resultado:'pendiente'};
   return T.doctores.filter(d=>a.p_todos||!(d.verificado&&d.identidad_ok&&d.tarjeta_ok)).map(d=>({id:d.id,nombre:d.nombre,especialidad:d.especialidad,cedula:d.cedula,telefono:d.telefono||'5512345678',email:'medico@ejemplo.mx',creado:new Date().toISOString(),zona:d.zona,universidad:d.universidad,verificado:!!d.verificado,identidad_ok:!!d.identidad_ok,tarjeta_ok:!!d.tarjeta_ok,suspendido:!!d.suspendido,publicado:!!(d.verificado&&d.tarjeta_ok&&!d.suspendido),cedula_sep:ult(d.id,'cedula_sep'),identidad:ult(d.id,'identidad'),documentos:(T.docs||[]).map(x=>({nombre:x.path})),historial:T.verifs.filter(x=>x.doctor_id===d.id).map(x=>({...x,revisor:'Arumi',creado:new Date().toISOString()}))}))},
 admin_verificar:a=>{if(!(T.admins||[]).includes(sess.user.id))throw new Error('no_admin');if((a.p_evidencia||'').trim().length<5)throw new Error('falta_evidencia');
   T.verifs=T.verifs||[];T.verifs.push({doctor_id:a.p_doctor,paso:a.p_paso,resultado:a.p_resultado,evidencia:a.p_evidencia});
   const d=T.doctores.find(x=>x.id===a.p_doctor);const ok=p=>{const v=T.verifs.filter(x=>x.doctor_id===d.id&&x.paso===p).pop();return!!v&&v.resultado==='aprobado'};
   d.verificado=ok('cedula_sep');d.identidad_ok=ok('identidad');if(a.p_resultado==='rechazado')d.verificacion_nota=a.p_nota;return{verificado:d.verificado}},
 verificar_credencial:a=>{const p=T.perfiles.find(x=>x.credencial===a.p_codigo);if(!p)return{valida:false};const n=(p.nombre||'').trim().split(' ');
   return {valida:true,vigente:!!p.plan&&['active','trialing'].includes(p.plan_estado),nombre:n[0]+(n[1]?' '+n[1][0]+'.':''),plan:p.plan==='familiar'?'Familiar':p.plan?'Plus':null,socio:p.socio,hasta:p.renovacion,miembros:[]}},

 // Tarjeta Saly (actualización 10), versión simple: 1 sello por cita de la app atendida.
 mi_lealtad:()=>{const u=sess.user.id;const cfg=k=>(T.config_plataforma.find(x=>x.clave===k)||{}).valor;if(!cfg('lealtad_activa'))return{activa:false};
   const ganadas=T.citas.filter(c=>c.user_id===u&&c.origen!=='enlace_medico'&&c.estado!=='cancelada'&&est(c)==='cobrable').sort((a,b)=>a.fecha.localeCompare(b.fecha));
   T.cupones=T.cupones||[];const mis=T.cupones.filter(x=>x.user_id===u);const ganados=ganadas.length*10,gastados=mis.reduce((a,x)=>a+(x.puntos||0),0);
   const PR=[['ebook10','10% en un e-book','En cualquier e-book escrito por los médicos de Saly. Lo paga Saly.',50,!!cfg('ebooks_venta_activa')],['consulta10','10% en tu próxima consulta','Hasta $150. Lo paga Saly: tu médico recibe su precio completo.',100,true],['membresia50','50% en un mes de membresía Plus','Muy pronto.',150,false]];
   const ult=ganadas[ganadas.length-1],dn=id=>(T.doctores.find(d=>d.id===id)||{}).nombre;
   const hist=ganadas.map(c=>({fecha:c.fecha+'T10:00:00Z',puntos:10,texto:'Consulta con '+dn(c.doctor_id)})).concat(mis.map(x=>({fecha:x.creado,puntos:-x.puntos,texto:'Canjeaste: '+x.titulo}))).sort((a,b)=>b.fecha.localeCompare(a.fecha));
   return {activa:true,modelo:'puntos',puntos:ganados-gastados,ganados,por_consulta:10,pesos_por_punto:20,monto_consulta:50,tope_consulta:150,pct_consulta:0.1,vencen:ult?new Date(Date.parse(ult.fecha)+365*864e5).toISOString():null,
     ultimo:ult?{puntos:10,doctor:dn(ult.doctor_id),fecha:ult.fecha}:null,premios:PR.map(x=>({tipo:x[0],titulo:x[1],detalle:x[2],puntos:x[3],disponible:x[4]})),
     cupones:mis.filter(x=>['disponible','reservado'].includes(x.estado)),historial:hist}},
 medicos_destacados:()=>{const n=id=>new Set(T.citas.filter(c=>c.doctor_id===id&&c.origen==='enlace_medico'&&c.estado!=='cancelada'&&c.asistencia_medico==='asistio').map(c=>c.user_id)).size;
   return T.doctores.filter(d=>d.verificado&&d.tarjeta_ok&&!d.suspendido&&!d.destacado_bloqueado).map(d=>[d.id,n(d.id)]).filter(x=>x[1]>=3).sort((a,b)=>b[1]-a[1]).map(x=>x[0])},
 mi_destacado:()=>{const d=T.doctores.find(x=>x.user_id===sess.user.id);if(!d)throw new Error('no_medico');
   const n=new Set(T.citas.filter(c=>c.doctor_id===d.id&&c.origen==='enlace_medico'&&c.estado!=='cancelada'&&c.asistencia_medico==='asistio').map(c=>c.user_id)).size;
   return {puntos:n,meta:3,dias:90,destacado:n>=3&&!!d.verificado&&!!d.tarjeta_ok,bloqueado:false,tiene_foto:!!d.foto_url,hasta:n>=3?new Date(Date.now()+80*864e5).toISOString().slice(0,10):null}},
 canjear_puntos:a=>{const L=rpcs.mi_lealtad();if(!L.activa)throw new Error('lealtad_apagada');const pr=L.premios.find(x=>x.tipo===a.p_tipo);if(!pr)throw new Error('premio_invalido');if(!pr.disponible)throw new Error('premio_no_disponible');
   if(L.puntos<pr.puntos)throw new Error('puntos_insuficientes');T.cupones.push({id:'cup'+Math.random().toString(36).slice(2,8),user_id:sess.user.id,tipo:pr.tipo,titulo:pr.titulo,estado:'disponible',puntos:pr.puntos,creado:new Date().toISOString(),vence:new Date(Date.now()+365*864e5).toISOString()});return rpcs.mi_lealtad()},
 usar_cupon:a=>{const c=T.citas.find(x=>x.id===a.p_cita&&x.user_id===sess.user.id);if(!c)throw new Error('cita_no_encontrada');if(c.descuento>0)throw new Error('ya_tiene_descuento');
   const u=(T.cupones||[]).find(x=>x.id===a.p_cupon);if(!u||u.estado!=='disponible'||!/^consulta(10|50)$/.test(u.tipo))throw new Error('cupon_invalido');
   u.estado='reservado';u.cita_id=c.id;c.descuento=u.tipo==='consulta50'?Math.min(50,c.precio):Math.min(150,Math.round(c.precio*0.1));return c},

 // Simulación de las funciones del servidor (actualización 7): precio y servicio salen del catálogo del médico.
 reservar_cita:a=>{const u=sess.user.id;const prev=T.citas.find(c=>c.user_id===u&&c.idem_key===a.p_idem);if(prev)return prev;
   const d=T.doctores.find(x=>x.id===a.p_doctor);if(!d||!d.verificado||!d.tarjeta_ok||d.suspendido)throw new Error('medico_no_disponible');
   const sv=(d.servicios||[]).find(x=>x.id===a.p_servicio);if(!sv)throw new Error('servicio_invalido');
   if(!(d.horas||[]).includes(a.p_hora))throw new Error('fuera_de_agenda');
   const key=d.id+'_'+a.p_fecha+'_'+a.p_hora.replace(':','');if(T.ocupados.some(o=>o.id===key))throw new Error('horario_ocupado');
   if(a.p_usar_membresia)throw new Error('sin_cobertura');
   const c={id:Math.random().toString(36).slice(2),user_id:u,doctor_id:d.id,fecha:a.p_fecha,hora:a.p_hora,modalidad:a.p_modalidad,paciente:a.p_paciente,motivo:a.p_motivo,estado:'confirmada',cubierta:false,precio:sv.p,servicio:sv.n,servicio_id:sv.id,slot:key,folio:'HD'+Math.random().toString(36).slice(2,8).toUpperCase(),idem_key:a.p_idem,creada:new Date().toISOString()};
   c.origen=a.p_origen==='enlace_medico'?'enlace_medico':'app';const ant=(T.config_plataforma.find(x=>x.clave==='anticipo_activo')||{}).valor===true;c.anticipo=ant?Math.min(200,sv.p):0;c.anticipo_estado=ant?'pendiente':'no_requerido';window.__ultimaReserva=a;T.ocupados.push({id:key,doctor_id:d.id,fecha:a.p_fecha,hora:a.p_hora,modalidad:a.p_modalidad,tipo:'cita',user_id:u});T.citas.push(c);return c},
 reprogramar_cita:a=>{const c=T.citas.find(x=>x.id===a.p_cita&&x.user_id===sess.user.id);if(!c)throw new Error('cita_no_encontrada');
   const key=c.doctor_id+'_'+a.p_fecha+'_'+a.p_hora.replace(':','');if(T.ocupados.some(o=>o.id===key))throw new Error('horario_ocupado');
   T.ocupados=T.ocupados.filter(o=>o.id!==c.slot);T.ocupados.push({id:key,doctor_id:c.doctor_id,fecha:a.p_fecha,hora:a.p_hora,tipo:'cita',user_id:c.user_id});Object.assign(c,{fecha:a.p_fecha,hora:a.p_hora,modalidad:a.p_modalidad,slot:key});return c},
 cancelar_cita:a=>{const c=T.citas.find(x=>x.id===a.p_cita&&x.user_id===sess.user.id);if(!c)throw new Error('cita_no_encontrada');c.estado='cancelada';c.cancelada_por='paciente';T.ocupados=T.ocupados.filter(o=>o.id!==c.slot);return c},
 bloquear_horario:a=>{const d=T.doctores.find(x=>x.user_id===sess.user.id);if(!d)throw new Error('no_medico');const key=d.id+'_'+a.p_fecha+'_'+a.p_hora.replace(':','');if(T.ocupados.some(o=>o.id===key))throw new Error('horario_ocupado');T.ocupados.push({id:key,doctor_id:d.id,fecha:a.p_fecha,hora:a.p_hora,tipo:'bloqueo',user_id:sess.user.id});return null},
 liberar_bloqueo:a=>{const d=T.doctores.find(x=>x.user_id===sess.user.id);T.ocupados=T.ocupados.filter(o=>!(o.doctor_id===d.id&&o.fecha===a.p_fecha&&o.hora===a.p_hora&&o.tipo==='bloqueo'));return null},
 borrar_mis_datos:()=>{const u=sess.user.id;T.citas.filter(c=>c.user_id===u&&c.estado==='confirmada').forEach(c=>{c.estado='cancelada';T.ocupados=T.ocupados.filter(o=>o.id!==c.slot)});T.citas.filter(c=>c.user_id===u).forEach(c=>{c.paciente='Paciente';c.motivo=null});T.perfiles=T.perfiles.filter(p=>p.id!==u);return null},
 mis_resenas:()=>T.resenas.filter(r=>r.user_id===sess.user.id).map(r=>({id:r.id,cita_id:r.cita_id})),
 mi_doctor:()=>T.doctores.filter(d=>d.user_id===sess.user.id),
 marcar_asistencia:({p_cita,p_valor})=>{const c=T.citas.find(x=>x.id===p_cita);c.asistencia_medico=p_valor;return null},
 confirmar_asistencia:({p_cita,p_valor})=>{const c=T.citas.find(x=>x.id===p_cita);c.asistencia_paciente=p_valor;return null},
 cancelar_por_medico:({p_cita})=>{const c=T.citas.find(x=>x.id===p_cita);c.estado='cancelada';c.cancelada_por='medico';T.ocupados=T.ocupados.filter(o=>o.id!==c.slot);return null},
 estado_cuenta:({p_desde,p_hasta})=>{const d=T.doctores.find(x=>x.user_id===sess.user.id);return T.citas.filter(c=>c.doctor_id===d.id&&c.fecha>=p_desde&&c.fecha<=p_hasta).map(c=>{const e=est(c);return {cita_id:c.id,fecha:c.fecha,hora:c.hora,paciente:c.paciente,servicio:c.servicio,precio:c.precio,cubierta:c.cubierta,estado:e,comision:e==='cobrable'&&!c.cubierta?c.precio*0.1:0,credito:e==='cobrable'&&c.cubierta?c.precio*0.9:0}})}
};
window.supabase={createClient(){return{
 auth:{async getSession(){return{data:{session:sess}}},onAuthStateChange(cb){subs.push(cb)},
  async signUp({email,options}){sess={user:{id:uidOf(email),email,user_metadata:(options&&options.data)||{}}};sessionStorage.setItem('meta-'+email,JSON.stringify(sess.user.user_metadata));sessionStorage.setItem('sess',JSON.stringify(sess));subs.forEach(f=>f('SIGNED_IN',sess));return{data:{session:sess},error:null}},
  async signInWithPassword({email}){sess={user:{id:uidOf(email),email,user_metadata:JSON.parse(sessionStorage.getItem('meta-'+email)||'{}')}};sessionStorage.setItem('sess',JSON.stringify(sess));subs.forEach(f=>f('SIGNED_IN',sess));return{error:null}},
  async signOut(){sess=null;sessionStorage.removeItem('sess');subs.forEach(f=>f('SIGNED_OUT',null));return{error:null}}},
 rpc:async(n,a)=>{if(!rpcs[n])return{data:null,error:{code:'PGRST202',message:'not found'}};try{const r=rpcs[n](a||{});save();return{data:r,error:null}}catch(e){return{data:null,error:{code:'P0001',message:e.message||String(e)}}}},
 functions:{async invoke(n,{body}){(window.__inv=window.__inv||[]).push({n,body});if(n==='pagos'&&body.accion==='ebook'){(T.ceb=T.ceb||[]).push({e:body.ebook,u:sess.user.id});save();return{data:{gratis:true}}}if(n==='sincronizar-calendario'&&T.cal&&T.cal[body.doctor_id]){Object.assign(T.cal[body.doctor_id],{estado:'ok',ultimo:new Date().toISOString(),bloqueos:3});save()}return{data:{ok:true}}}},
 storage:{from(b){return{async upload(path,blob){if(b==='documentos-medicos'||b==='ebooks-pdf'){(T.docs=T.docs||[]).push({bucket:b,path,type:blob.type});save();return{error:null}}const r=new FileReader();const u=await new Promise(ok=>{r.onload=()=>ok(r.result);r.readAsDataURL(blob)});sessionStorage.setItem('foto:'+path,u);return{error:null}},async list(folder){if(b!=='documentos-medicos')return{data:[],error:null};return{data:(T.docs||[]).filter(x=>x.path.startsWith(folder+'/')).map(x=>({name:x.path.slice(folder.length+1)})),error:null}},async createSignedUrl(path){return{data:{signedUrl:'https://example.supabase.co/storage/v1/object/sign/'+b+'/'+path},error:null}},getPublicUrl(path){return{data:{publicUrl:'https://example.supabase.co/storage/v1/object/public/fotos-medicos/'+path}}},async remove(){return{}}}}},
 from:t=>Q(t),channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){}}}};
window.__T=T;window.__save=save;})();
