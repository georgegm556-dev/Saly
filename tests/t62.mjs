// El doctor sube una foto: si ya es de confianza se publica al momento y se lo dice; si no, espera revisión. Y si el equipo quitó su foto de perfil, sabe por qué.
// Uso: node tests/t62.mjs app/fuente.html (ANCHO, TEMA, CAPTURAS)
import {abre,REPO} from './comun.mjs'; import path from 'path';
const {p,T,e,ok,out,foto,medico,fin}=await abre({hora:10}); await medico(); const mio=()=>T(()=>__T.doctores.find(d=>d.user_id===ST.uid)?.id);
const D=await mio(); ok(!!D,'no quedó registrado');
const sube=async(cat,txt)=>{await T(()=>openSheet({type:'medios'})); await e(500); await p.click(`[data-act=medioNueva][data-v=${cat}]`); await e(250); await p.setInputFiles('#mc-file',path.join(REPO,'iconos/icono-512.png')); await e(900); if(txt) await p.fill('#mc-txt',txt); await p.check('#mc-nopac'); await p.click('[data-act=medioEnviar]'); await e(900); const r=await T(()=>({aviso:document.querySelector('.sheet .save')?.innerText,est:[...document.querySelectorAll('.sheet .med-est')].map(x=>x.textContent),err:document.querySelector('.sheet .msg.err')?.innerText})); return r};
out.nueva=await sube('con','Sala de espera'); ok(/La revisamos/.test(out.nueva.aviso||'')&&/En revisión/.test(out.nueva.est[0]),'sin confianza no espera: '+JSON.stringify(out.nueva));
await T(D=>{__T.confianza=[D]; __save()},D); await foto('t62-medios');
out.sola=await sube('tec','Ultrasonido'); ok(/ya se ve en tu perfil/i.test(out.sola.aviso||'')&&out.sola.est.some(x=>/Publicada/.test(x)),'de confianza y no dice que se publicó: '+JSON.stringify(out.sola));
out.cir=await sube('cir','Artroscopia'); ok(/La revisamos/.test(out.cir.aviso||''),'una cirugía se publicó sola: '+JSON.stringify(out.cir));
await p.keyboard.press('Escape'); await T(D=>{const d=__T.doctores.find(x=>x.id===D); d.verificado=true; d.tarjeta_ok=true; d.identidad_ok=true; d.foto_url=null; d.verificacion_nota='Quitamos tu foto de perfil: No se ve tu cara. Sube otra cuando quieras.'; __save()},D); await p.goto('https://app.test/'); await e(1300);
out.nota=await T(()=>[...document.querySelectorAll('.note')].map(x=>x.innerText).find(x=>/Quitamos/.test(x))); await foto('t62-nota'); ok(/No se ve tu cara/.test(out.nota||''),'el doctor no sabe por qué le quitaron la foto');
await fin();
