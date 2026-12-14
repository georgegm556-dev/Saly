(function(){
const K='mockdb';const T0=JSON.parse(sessionStorage.getItem(K)||'null')||{perfiles:[],citas:[],ocupados:[],resenas:[],doctores:[],cobros_medicos:[],config_plataforma:[{clave:'cobertura_membresia',valor:false},{clave:'venta_membresias',valor:false}],senales:[]};
const T=Object.assign({config_plataforma:[{clave:'cobertura_membresia',valor:false},{clave:'venta_membresias',valor:false}],senales:[],verificaciones_medico:[],lista_espera:[],medios_medico:[]},T0);if(!T.medios_medico)T.medios_medico=[];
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
  else if(op==='upsert'){if(t==='perfiles'&&'verificado_en' in payload)return{data:null,error:{code:'42501',message:'permission denied for table perfiles'}};const i=T[t].findIndex(r=>r.id===payload.id);if(i>=0)T[t][i]={...T[t][i],...payload};else T[t].push(t==='perfiles'?{nacimiento:null,foto_path:null,verificado_en:null,...payload}:{...payload});if(t==='perfiles')guardiaPerfil(T[t].find(r=>r.id===payload.id));out={data:null,error:null}}
  else if(op==='update'){T[t].filter(m).forEach(r=>Object.assign(r,payload));out={data:[],error:null}}
  else if(op==='delete'){T[t]=T[t].filter(r=>!m(r));out={data:null,error:null}}
  else{let rows=T[t];if(t==='doctores')rows=rows.filter(r=>(r.verificado&&r.tarjeta_ok)||r.user_id===sess.user.id);if(t==='medios_medico'){const uid=sess&&sess.user&&sess.user.id;rows=rows.filter(r=>{const d=T.doctores.find(x=>x.id===r.doctor_id);return d&&((r.estado==='aprobado'&&d.verificado&&d.tarjeta_ok&&!d.suspendido)||d.user_id===uid)})}
    if(t==='citas'&&!filters.length)rows=[];const d=rows.filter(m).map(r=>JSON.parse(JSON.stringify(r)));out=maybe?{data:d[0]||null,error:null}:{data:d,error:null}}
  save();return out}
 return q}
const start=c=>{const [y,mo,d]=c.fecha.split('-').map(Number);const [H,M]=c.hora.split(':').map(Number);return new Date(y,mo-1,d,H,M).getTime()};
const est=c=>{if(c.estado==='cancelada')return 'sin_comision';if(c.origen==='enlace_medico')return 'paciente_propio';const t=start(c),n=Date.now();if(n<t)return 'pendiente';if(c.asistencia_medico==='no_asistio'&&c.asistencia_paciente==='asistio')return 'en_revision';if(c.asistencia_medico==='no_asistio')return 'no_asistio';if(c.asistencia_medico==='asistio')return 'cobrable';if(n>t+72*36e5)return 'cobrable';return 'por_confirmar'};
function guardiaPerfil(r){if(!r)return;const ok=/\S+\s+\S+/.test(r.nombre||'')&&/^[0-9]{10}$/.test(r.telefono||'')&&r.nacimiento&&r.foto_path;if(r.verificado_en&&!ok)r.verificado_en=null;T.citas.filter(c=>c.user_id===r.id&&(c.origen||'app')!=='consultorio').forEach(c=>{c.paciente_verificado=!!r.verificado_en;c.paciente_foto=r.verificado_en&&r.foto_path&&c.paciente.trim().toLowerCase()===r.nombre.trim().toLowerCase()?r.foto_path:null})}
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
 mis_agendas:()=>{const u=sess.user.id;T.asis=T.asis||[];const own=T.doctores.filter(d=>d.user_id===u).map(d=>({doctor_id:d.id,nombre:d.nombre,especialidad:d.especialidad,permiso:'medico',servicios:d.servicios,modos:d.modos,dias:d.dias,horas:d.horas,sedes:d.sedes||[]}));
   return own.concat(T.asis.filter(x=>x.user_id===u).map(x=>{const d=T.doctores.find(y=>y.id===x.doctor_id);return{doctor_id:d.id,nombre:d.nombre,especialidad:d.especialidad,permiso:x.permiso,servicios:d.servicios,modos:d.modos,dias:d.dias,horas:d.horas,sedes:d.sedes||[],yo:x.nombre}}))},
 agenda_citas:a=>{const ag=rpcs.mis_agendas().map(x=>x.doctor_id);const esMed=id=>T.doctores.some(d=>d.id===id&&d.user_id===sess.user.id);
   return T.citas.filter(c=>ag.includes(c.doctor_id)&&c.fecha>=a.p_desde&&c.fecha<=a.p_hasta).map(c=>({id:c.id,doctor_id:c.doctor_id,fecha:c.fecha,hora:c.hora,inicio:c.inicio||new Date(c.fecha+'T'+c.hora+':00-06:00').toISOString(),fin:c.fin,modalidad:c.modalidad,paciente:c.paciente,servicio:c.servicio,estado:c.estado,origen:c.origen||'app',contacto:c.contacto||null,asistencia:c.asistencia_medico||null,precio:c.precio,descuento:c.descuento||0,cubierta:!!c.cubierta,anticipo:0,folio:c.folio,verificado:!!c.paciente_verificado,foto:c.paciente_foto||null,motivo:esMed(c.doctor_id)?c.motivo:null}))},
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
 medio_guardar:a=>{const d=T.doctores.find(x=>x.user_id===sess.user.id);if(!d)throw new Error('no_medico');const txt=(a.p_texto||'').trim()||null;
   let sede=a.p_sede||'p',orden=a.p_orden||1;if(a.p_tipo==='video'){sede='p';orden=1;if(!/^[A-Za-z0-9_-]{11}$/.test(a.p_video||''))throw new Error('video_invalido');if((txt||'').length<10)throw new Error('falta_resumen')}
   else{if(!/^[^/]+\/[a-z0-9]{8,40}\.(webp|jpg)$/.test(a.p_foto||'')||a.p_foto.split('/')[0]!==sess.user.id)throw new Error('medio_invalido');if(a.p_tipo==='ruta'&&(txt||'').length<3)throw new Error('falta_instruccion');if((txt||'').length>90)throw new Error('texto_largo')}
   if(orden<1||orden>(a.p_tipo==='lugar'?4:a.p_tipo==='ruta'?5:1))throw new Error('medio_invalido');
   if(sede!=='p'&&!(d.sedes||[]).some(s=>s.id===sede))throw new Error('medio_invalido');
   const borrar=T.medios_medico.filter(m=>m.doctor_id===d.id&&m.tipo===a.p_tipo&&m.sede===sede&&m.orden===orden&&m.estado!=='aprobado').map(m=>m.foto).filter(Boolean);
   T.medios_medico=T.medios_medico.filter(m=>!(m.doctor_id===d.id&&m.tipo===a.p_tipo&&m.sede===sede&&m.orden===orden&&m.estado!=='aprobado'));
   const m={id:'m'+Math.random().toString(36).slice(2,10),doctor_id:d.id,tipo:a.p_tipo,sede,orden,texto:txt,foto:a.p_tipo==='video'?null:a.p_foto,video:a.p_tipo==='video'?a.p_video:null,muestra:a.p_tipo==='video'?[]:(a.p_muestra||[]),estado:'pendiente',motivo:null,creado:new Date().toISOString()};
   T.medios_medico.push(m);save();return{id:m.id,borrar}},
 medio_borrar:a=>{const m=T.medios_medico.find(x=>x.id===a.p_id&&T.doctores.some(d=>d.id===x.doctor_id&&d.user_id===sess.user.id));if(!m)throw new Error('no_encontrado');T.medios_medico=T.medios_medico.filter(x=>x!==m);save();return m.foto},
 admin_medios:()=>{if(!(T.admins||[]).includes(sess.user.id))throw new Error('no_admin');return T.medios_medico.filter(m=>m.estado==='pendiente').map(m=>{const d=T.doctores.find(x=>x.id===m.doctor_id);return{...m,medico:d.nombre,cedula:d.cedula,lugar:[d.hospital,d.consultorio,d.direccion].filter(Boolean).join(' · ')}})},
 admin_revisar_medio:a=>{if(!(T.admins||[]).includes(sess.user.id))throw new Error('no_admin');const m=T.medios_medico.find(x=>x.id===a.p_id&&x.estado==='pendiente');if(!m)throw new Error('no_encontrado');
   if(!a.p_aprobar){if((a.p_motivo||'').trim().length<3)throw new Error('falta_nota');m.estado='rechazado';m.motivo=a.p_motivo;save();return{borrar:[]}}
   const viejos=T.medios_medico.filter(x=>x!==m&&x.doctor_id===m.doctor_id&&x.tipo===m.tipo&&x.sede===m.sede&&x.orden===m.orden&&x.estado==='aprobado');T.medios_medico=T.medios_medico.filter(x=>!viejos.includes(x));m.estado='aprobado';m.motivo=null;save();return{borrar:viejos.map(x=>x.foto).filter(Boolean)}},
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
 verificar_mi_perfil:()=>{const u=sess.user.id;const p=T.perfiles.find(x=>x.id===u);if(!p)throw new Error('sin_perfil');const f=[];if(!/\S+\s+\S+/.test(p.nombre||''))f.push('nombre');if(!/^[0-9]{10}$/.test(p.telefono||''))f.push('telefono');if(!p.nacimiento)f.push('nacimiento');if(!p.foto_path||!(T.fotosPac||{})[p.foto_path])f.push('foto');
   if(f.length)return{verificado:false,faltan:f,puntos:0};if(!p.verificado_en)p.verificado_en=new Date().toISOString();guardiaPerfil(p);T.verifPts=T.verifPts||{};let pts=0;const on=(T.config_plataforma.find(x=>x.clave==='lealtad_activa')||{}).valor;if(on&&!T.verifPts[u]){T.verifPts[u]=new Date().toISOString();pts=10}save();return{verificado:true,faltan:[],puntos:pts}},
 mi_lealtad:()=>{const u=sess.user.id;const cfg=k=>(T.config_plataforma.find(x=>x.clave===k)||{}).valor;if(!cfg('lealtad_activa'))return{activa:false};
   const ganadas=T.citas.filter(c=>c.user_id===u&&c.origen!=='enlace_medico'&&c.estado!=='cancelada'&&est(c)==='cobrable').sort((a,b)=>a.fecha.localeCompare(b.fecha));
   T.cupones=T.cupones||[];const mis=T.cupones.filter(x=>x.user_id===u);const vf=(T.verifPts||{})[u];const ganados=ganadas.length*10+(vf?10:0),gastados=mis.reduce((a,x)=>a+(x.puntos||0),0);
   const PR=[['ebook10','10% en un e-book','En cualquier e-book escrito por los médicos de Saly. Lo paga Saly.',50,!!cfg('ebooks_venta_activa')],['consulta10','10% en tu próxima consulta','Hasta $150. Lo paga Saly: tu médico recibe su precio completo.',100,true],['membresia50','50% en un mes de membresía Plus','Con membresía: $75 menos en tu siguiente cobro. Sin ella: tu primer mes de Plus a mitad de precio.',150,false]];
   const ult=ganadas[ganadas.length-1],dn=id=>(T.doctores.find(d=>d.id===id)||{}).nombre;
   const hist=ganadas.map(c=>({fecha:c.fecha+'T10:00:00Z',puntos:10,texto:'Consulta con '+dn(c.doctor_id)})).concat(vf?[{fecha:vf,puntos:10,texto:'Verificaste tu perfil'}]:[]).concat(mis.map(x=>({fecha:x.creado,puntos:-x.puntos,texto:'Canjeaste: '+x.titulo}))).sort((a,b)=>b.fecha.localeCompare(a.fecha));
   return {activa:true,modelo:'puntos',puntos:ganados-gastados,ganados,por_consulta:10,pesos_por_punto:20,monto_consulta:50,tope_consulta:150,pct_consulta:0.1,vencen:ult?new Date(Date.parse(ult.fecha)+365*864e5).toISOString():null,
     ultimo:vf&&(!ult||vf>ult.fecha)?{puntos:10,tipo:'verificacion',fecha:vf.slice(0,10)}:ult?{puntos:10,doctor:dn(ult.doctor_id),fecha:ult.fecha}:null,por_verificacion:10,premios:PR.map(x=>({tipo:x[0],titulo:x[1],detalle:x[2],puntos:x[3],disponible:x[4]})),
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
   const dow=new Date(a.p_fecha+'T12:00:00').getDay();const sedeM=[{id:'p',hospital:d.hospital,consultorio:d.consultorio,direccion:d.direccion,dias:d.dias,horas:d.horas},...(d.sedes||[])].find(x=>(x.dias||[]).map(Number).includes(dow)&&(x.horas||[]).includes(a.p_hora));
   if(!sedeM)throw new Error('fuera_de_agenda');
   const key=d.id+'_'+a.p_fecha+'_'+a.p_hora.replace(':','');if(T.ocupados.some(o=>o.id===key))throw new Error('horario_ocupado');
   if(a.p_usar_membresia)throw new Error('sin_cobertura');
   const c={id:Math.random().toString(36).slice(2),user_id:u,doctor_id:d.id,fecha:a.p_fecha,hora:a.p_hora,modalidad:a.p_modalidad,paciente:a.p_paciente,motivo:a.p_motivo,estado:'confirmada',cubierta:false,precio:sv.p,servicio:sv.n,servicio_id:sv.id,slot:key,folio:'HD'+Math.random().toString(36).slice(2,8).toUpperCase(),idem_key:a.p_idem,creada:new Date().toISOString()};{const pf=T.perfiles.find(x=>x.id===u);c.paciente_verificado=!!(pf&&pf.verificado_en);c.paciente_foto=pf&&pf.verificado_en&&pf.foto_path&&c.paciente.trim().toLowerCase()===pf.nombre.trim().toLowerCase()?pf.foto_path:null}
   c.sede=sedeM.id;c.lugar=a.p_modalidad==='Videoconsulta'?null:[[sedeM.hospital,sedeM.consultorio].filter(Boolean).join(' · '),sedeM.direccion].filter(Boolean).join(', ');c.origen=a.p_origen==='enlace_medico'?'enlace_medico':'app';const ant=(T.config_plataforma.find(x=>x.clave==='anticipo_activo')||{}).valor===true;c.anticipo=ant?Math.min(200,sv.p):0;c.anticipo_estado=ant?'pendiente':'no_requerido';window.__ultimaReserva=a;T.ocupados.push({id:key,doctor_id:d.id,fecha:a.p_fecha,hora:a.p_hora,modalidad:a.p_modalidad,tipo:'cita',user_id:u});T.citas.push(c);return c},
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

// ---- Actualización 27 (recorrido): misma forma de respuesta que el servidor, lógica simplificada ----
const E27=()=>{T.av27=T.av27||[];T.ev27=T.ev27||[];T.prop27=T.prop27||[];T.caso27=T.caso27||[];T.ind27=T.ind27||{};T.indc27=T.indc27||{};T.seg27=T.seg27||[];T.bor27=T.bor27||{};T.hist27=T.hist27||[];T.esp27=T.esp27||[]};
const err=(c,d)=>{const e=new Error(c);e.details=d;throw e};
const yo=()=>sess&&sess.user&&sess.user.id;
const docDe=uid=>T.doctores.find(d=>d.user_id===uid);
const equipo=c=>{const d=docDe(yo());return !!d&&d.id===c.doctor_id};
const hist=(c,ev,det,rol)=>{E27();T.hist27.push({cita_id:c.id,evento:ev,detalle:det||{},rol:rol||'sistema',creado:new Date().toISOString()})};
Object.assign(rpcs,{
 registrar_evento:a=>{E27();T.ev27.push({e:a.p_evento,p:a.p_props});return null},
 pedir_aviso_oferta:a=>{E27();if(!yo())err('sin_sesion','Inicia sesión');if(!a.p_consentimiento)err('sin_permiso','Necesitamos tu permiso');let x=T.av27.find(v=>v.user_id===yo()&&v.especialidad===a.p_especialidad&&(v.modalidad||'')===(a.p_modalidad||'')&&v.estado==='activo');if(!x){x={id:'av'+(T.av27.length+1),user_id:yo(),especialidad:a.p_especialidad,modalidad:a.p_modalidad||null,estado:'activo',consentimiento:new Date().toISOString()};T.av27.push(x)}return x},
 mis_avisos_oferta:()=>{E27();return T.av27.filter(v=>v.user_id===yo()&&v.estado!=='cancelado')},
 cancelar_aviso_oferta:a=>{E27();T.av27.filter(v=>v.id===a.p_id&&v.user_id===yo()).forEach(v=>v.estado='cancelado');return null},
 confirmar_que_asistire:a=>{const c=T.citas.find(x=>x.id===a.p_cita&&x.user_id===yo());if(!c)err('cita_no_encontrada','No encontramos esa cita');if(!c.confirmo_asistir){c.confirmo_asistir=new Date().toISOString();hist(c,'confirmo_asistir',{via:'app'},'paciente')}return{estado:'confirmada'}},
 proponer_cambio:a=>{E27();const c=T.citas.find(x=>x.id===a.p_cita);if(!c||!equipo(c))err('no_permiso','No tienes permiso');if(c.origen==='consultorio')err('solo_saly','Las citas de consultorio se mueven directamente');
   for(const o of a.p_opciones){const k=c.doctor_id+'_'+o.fecha+'_'+o.hora.replace(':','');if(T.ocupados.some(x=>x.id===k))err('horario_ocupado','Uno de los horarios propuestos ya está ocupado')}
   T.prop27.filter(p=>p.cita_id===c.id&&p.estado==='pendiente').forEach(p=>p.estado='retirada');
   const p={id:'pr'+(T.prop27.length+1),cita_id:c.id,quien:'El médico',opciones:a.p_opciones,mensaje:a.p_mensaje||null,estado:'pendiente',vence:new Date(Date.now()+48*36e5).toISOString(),creada:new Date().toISOString()};T.prop27.push(p);hist(c,'cambio_propuesto',{propuesta:p.id},'equipo');return p},
 responder_propuesta:a=>{E27();const p=T.prop27.find(x=>x.id===a.p_propuesta);if(!p)err('no_encontrada','No encontramos esa propuesta');const c=T.citas.find(x=>x.id===p.cita_id);if(c.user_id!==yo())err('no_permiso','Esta propuesta no es tuya');
   if(p.estado==='aceptada'&&p.idem===a.p_idem)return{estado:'aceptada',cita:c};if(p.estado!=='pendiente')return{estado:p.estado};if(new Date(p.vence)<new Date()){p.estado='vencida';return{estado:'vencida'}}
   if(a.p_decision==='rechazar'){p.estado='rechazada';p.idem=a.p_idem;hist(c,'propuesta_rechazada',{},'paciente');return{estado:'rechazada'}}
   const o=p.opciones[a.p_opcion];if(!o)err('opcion_invalida','Elige uno de los horarios propuestos');const k=c.doctor_id+'_'+o.fecha+'_'+o.hora.replace(':','');
   if(T.ocupados.some(x=>x.id===k))return{estado:'ocupado',libres:p.opciones.filter(x=>!T.ocupados.some(y=>y.id===c.doctor_id+'_'+x.fecha+'_'+x.hora.replace(':','')))};
   T.ocupados=T.ocupados.filter(x=>x.id!==c.slot);T.ocupados.push({id:k,doctor_id:c.doctor_id,fecha:o.fecha,hora:o.hora,tipo:'cita',user_id:c.user_id});
   const antes={fecha:c.fecha,hora:c.hora};Object.assign(c,{fecha:o.fecha,hora:o.hora,modalidad:o.modalidad||c.modalidad,slot:k,confirmo_asistir:null,version:(c.version||1)+1});p.estado='aceptada';p.idem=a.p_idem;p.elegida=o;hist(c,'propuesta_aceptada',{antes},'paciente');return{estado:'aceptada',cita:c}},
 retirar_propuesta:a=>{E27();const p=T.prop27.find(x=>x.id===a.p_propuesta);if(p&&p.estado==='pendiente')p.estado='retirada';return null},
 abrir_caso:a=>{E27();if(!yo())err('sin_sesion','Inicia sesión');const c=a.p_cita?T.citas.find(x=>x.id===a.p_cita):null;if(c&&c.user_id!==yo()&&!equipo(c))err('no_permiso','No tienes acceso');
   let k=T.caso27.find(x=>x.user_id===yo()&&x.tipo===a.p_tipo&&x.estado!=='resuelto'&&(x.cita_id||x.cobro_id)===(a.p_cita||a.p_cobro));if(k)return{...k,existente:true};
   k={id:'cs'+(T.caso27.length+1),cita_id:a.p_cita||null,cobro_id:a.p_cobro||null,user_id:yo(),tipo:a.p_tipo,mensaje:a.p_mensaje,estado:'abierto',creado:new Date().toISOString()};T.caso27.push(k);if(c)hist(c,'caso_abierto',{tipo:a.p_tipo},'paciente');return k},
 mis_casos:()=>{E27();return T.caso27.filter(x=>x.user_id===yo())},
 guardar_indicaciones_servicio:a=>{E27();const d=docDe(yo());if(!d||d.id!==a.p_doctor)err('no_permiso','No tienes permiso');T.ind27[a.p_doctor+'|'+a.p_servicio]={preparacion:a.p_preparacion||null,documentos:a.p_documentos||null,actualizado_por:'El médico',servicio_id:a.p_servicio,actualizado:new Date().toISOString()};return null},
 indicaciones_de:a=>{E27();return Object.entries(T.ind27).filter(([k])=>k.startsWith(a.p_doctor+'|')).map(([,v])=>v)},
 guardar_indicaciones_cita:a=>{E27();const c=T.citas.find(x=>x.id===a.p_cita);if(!c||!equipo(c))err('no_permiso','No tienes permiso');if(a.p_texto)T.indc27[c.id]={texto:a.p_texto,autor:'El médico',actualizado:new Date().toISOString()};else delete T.indc27[c.id];if(a.p_video!=null){if(a.p_video&&!/^https:\/\//.test(a.p_video))err('enlace_invalido','El enlace debe empezar con https://');c.video_url=a.p_video||null}return null},
 indicar_seguimiento:a=>{E27();const c=T.citas.find(x=>x.id===a.p_cita);if(!c||!equipo(c))err('no_permiso','No tienes permiso');if(c.asistencia_medico!=='asistio')err('sin_atencion','Primero marca que el paciente asistió');
   let s=T.seg27.find(x=>x.cita_id===c.id);const v={requiere:!!a.p_requiere,periodo:a.p_periodo||null,fecha_sugerida:a.p_fecha||null,servicio_id:a.p_servicio||null,indicaciones:a.p_indicaciones||null,estado:a.p_requiere?'indicado':'cerrado',creado_por:'El médico'};
   if(s)Object.assign(s,v);else{s={id:'sg'+(T.seg27.length+1),cita_id:c.id,doctor_id:c.doctor_id,user_id:c.user_id,creado:new Date().toISOString(),...v};T.seg27.push(s)}return s},
 responder_seguimiento:a=>{E27();const s=T.seg27.find(x=>x.id===a.p_id&&x.user_id===yo());if(!s)err('no_encontrado','No encontramos ese seguimiento');s.estado=a.p_decision;return s},
 seguimientos_de:a=>{E27();return T.seg27.filter(s=>s.doctor_id===a.p_doctor&&s.requiere).map(s=>({...s,paciente:(T.citas.find(c=>c.id===s.cita_id)||{}).paciente}))},
 guardar_borrador_alta:a=>{E27();if(!yo())err('sin_sesion','Inicia sesión');const b=T.bor27[yo()];if(T.__fallaBorrador){T.__fallaBorrador--;err('red','Sin conexión')}
   if(!b){T.bor27[yo()]={datos:a.p_datos,version:1,actualizado:new Date().toISOString()};return{ok:true,version:1}}
   if((a.p_version||0)!==b.version)return{ok:false,conflicto:true,version:b.version,datos:b.datos,actualizado:b.actualizado};b.datos=a.p_datos;b.version++;b.actualizado=new Date().toISOString();return{ok:true,version:b.version}},
 mi_borrador_alta:()=>{E27();return T.bor27[yo()]||null},
 corregir_asistencia:a=>{const c=T.citas.find(x=>x.id===a.p_cita);if(!c||!equipo(c))err('no_permiso','No tienes permiso');if(!a.p_confirmo)err('sin_confirmar','Confirma el cambio');if(!a.p_motivo||a.p_motivo.trim().length<5)err('sin_motivo','Escribe el motivo del cambio');
   const ini=start(c);if(c.liquidada||Date.now()>ini+72*36e5){E27();let k=T.caso27.find(x=>x.tipo==='asistencia'&&x.cita_id===c.id&&x.estado!=='resuelto');if(!k){k={id:'cs'+(T.caso27.length+1),cita_id:c.id,user_id:yo(),tipo:'asistencia',mensaje:a.p_motivo,estado:'abierto',creado:new Date().toISOString()};T.caso27.push(k)}return{estado:'solicitud',caso:k.id}}
   const antes=c.asistencia_medico;c.asistencia_medico=a.p_valor;hist(c,'asistencia_corregida',{antes,despues:a.p_valor,motivo:a.p_motivo},'equipo');return{estado:'corregida'}},
 centro_cita:a=>{E27();const c=T.citas.find(x=>x.id===a.p_cita);if(!c)err('cita_no_encontrada','No encontramos esa cita');const rol=c.user_id===yo()?'paciente':equipo(c)?'equipo':null;if(!rol)err('no_permiso','No tienes acceso');
   const d=T.doctores.find(x=>x.id===c.doctor_id)||{};const i=T.ind27[c.doctor_id+'|'+c.servicio_id];const ant=c.anticipo_estado==='pagado'?(c.anticipo||0):0;
   return{rol,cita:{...c,saldo:Math.max(0,(c.precio||0)-(c.descuento||0)-ant),zona:'America/Mexico_City'},accesibilidad:d.accesibilidad||null,
     indicaciones_servicio:i?{preparacion:i.preparacion,documentos:i.documentos,autor:i.actualizado_por,actualizado:i.actualizado}:null,indicaciones_cita:T.indc27[c.id]||null,
     propuesta:T.prop27.filter(p=>p.cita_id===c.id).slice(-1)[0]||null,seguimiento:T.seg27.find(s=>s.cita_id===c.id)||null,
     casos:T.caso27.filter(k=>k.cita_id===c.id&&(rol!=='paciente'||k.user_id===yo())),historial:T.hist27.filter(h=>h.cita_id===c.id)}},
 avisos_de_cita:()=>[],
 enlace_ver:a=>{const e=(T.enl27||{})[a.p_token];if(!e)return{estado:'invalido'};if(new Date(e.vence)<new Date())return{estado:'vencido'};const c=T.citas.find(x=>x.id===e.cita_id);return{estado:e.usado?'usado':'vigente',accion:e.accion,cita:c&&{id:c.id,fecha:c.fecha,hora:c.hora,estado:c.estado,modalidad:c.modalidad}}},
 enlace_usar:a=>{const e=(T.enl27||{})[a.p_token];if(!e)err('enlace_invalido','Este enlace no es válido');if(new Date(e.vence)<new Date())err('enlace_vencido','Este enlace ya venció');if(a.p_accion!==e.accion)err('accion_no_permitida','Este enlace no permite esa acción');if(e.usado)return{estado:'ya_confirmada'};e.usado=true;const c=T.citas.find(x=>x.id===e.cita_id);c.confirmo_asistir=new Date().toISOString();return{estado:'confirmada'}},
 inscribir_espera:a=>{E27();if(!(T.config_plataforma.find(x=>x.clave==='lista_espera_citas')||{}).valor)err('funcion_apagada','La lista de espera aún no está activa');if(!a.p_consentimiento)err('sin_permiso','Necesitamos tu permiso');
   let e=T.esp27.find(x=>x.user_id===yo()&&x.doctor_id===a.p_doctor&&x.servicio_id===a.p_servicio&&['activa','ofertada'].includes(x.estado));const v={modalidad:a.p_modalidad,desde:a.p_desde,hasta:a.p_hasta,franjas:a.p_franjas||['manana','tarde','noche']};
   if(e)Object.assign(e,v);else{e={id:'es'+(T.esp27.length+1),user_id:yo(),doctor_id:a.p_doctor,servicio_id:a.p_servicio,estado:'activa',creado:new Date().toISOString(),...v};T.esp27.push(e)}return e},
 mi_espera_citas:()=>{E27();return T.esp27.filter(x=>x.user_id===yo()&&['activa','ofertada'].includes(x.estado))},
 salir_espera:a=>{E27();T.esp27.filter(x=>x.id===a.p_id&&x.user_id===yo()).forEach(x=>x.estado='retirada');return null},
});
window.supabase={createClient(){return{
 auth:{async getSession(){return{data:{session:sess}}},onAuthStateChange(cb){subs.push(cb)},
  async signUp({email,options}){sess={user:{id:uidOf(email),email,user_metadata:(options&&options.data)||{}}};sessionStorage.setItem('meta-'+email,JSON.stringify(sess.user.user_metadata));sessionStorage.setItem('sess',JSON.stringify(sess));subs.forEach(f=>f('SIGNED_IN',sess));return{data:{session:sess},error:null}},
  async signInWithPassword({email}){sess={user:{id:uidOf(email),email,user_metadata:JSON.parse(sessionStorage.getItem('meta-'+email)||'{}')}};sessionStorage.setItem('sess',JSON.stringify(sess));subs.forEach(f=>f('SIGNED_IN',sess));return{error:null}},
  async signOut(){sess=null;sessionStorage.removeItem('sess');subs.forEach(f=>f('SIGNED_OUT',null));return{error:null}}},
 rpc:async(n,a)=>{if(!rpcs[n])return{data:null,error:{code:'PGRST202',message:'not found'}};try{const r=rpcs[n](a||{});save();return{data:r,error:null}}catch(e){return{data:null,error:{code:'P0001',message:e.message||String(e)}}}},
 functions:{async invoke(n,{body}){(window.__inv=window.__inv||[]).push({n,body});if(n==='pagos'&&body.accion==='ebook'){(T.ceb=T.ceb||[]).push({e:body.ebook,u:sess.user.id});save();return{data:{gratis:true}}}if(n==='sincronizar-calendario'&&T.cal&&T.cal[body.doctor_id]){Object.assign(T.cal[body.doctor_id],{estado:'ok',ultimo:new Date().toISOString(),bloqueos:3});save()}return{data:{ok:true}}}},
 storage:{from(b){return{async upload(path,blob){if(b==='documentos-medicos'||b==='ebooks-pdf'){(T.docs=T.docs||[]).push({bucket:b,path,type:blob.type});save();return{error:null}}const r=new FileReader();const u=await new Promise(ok=>{r.onload=()=>ok(r.result);r.readAsDataURL(blob)});sessionStorage.setItem('foto:'+path,u);if(b==='fotos-pacientes'){(T.fotosPac=T.fotosPac||{})[path]=true;save()}return{error:null}},async list(folder){if(b!=='documentos-medicos')return{data:[],error:null};return{data:(T.docs||[]).filter(x=>x.path.startsWith(folder+'/')).map(x=>({name:x.path.slice(folder.length+1)})),error:null}},async createSignedUrls(paths){return{data:paths.map(p=>({path:p,signedUrl:sessionStorage.getItem('foto:'+p)||null})),error:null}},async createSignedUrl(path){return{data:{signedUrl:'https://example.supabase.co/storage/v1/object/sign/'+b+'/'+path},error:null}},getPublicUrl(path){if(b==='fotos-perfil')return{data:{publicUrl:sessionStorage.getItem('foto:'+path)||('https://example.supabase.co/storage/v1/object/public/fotos-perfil/'+path)}};return{data:{publicUrl:'https://example.supabase.co/storage/v1/object/public/fotos-medicos/'+path}}},async remove(l){if(b==='fotos-perfil'){(T.removidos=T.removidos||[]).push(...(l||[]));save()}return{}}}}},
 from:t=>Q(t),channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){}}}};
window.__T=T;window.__save=save;})();
