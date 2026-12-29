// Saly · Textos de los avisos operativos (sin datos clínicos: ni motivo, ni servicio, ni especialidad del médico).
// Funciones puras: se prueban con Node (tests/t_avisos.mjs) y las usa la función "notificaciones".

export type Aviso = {
  id: number; clave: string; tipo: string; token: string | null;
  fecha?: string | null; hora?: string | null; zona?: string | null; modalidad?: string | null;
  datos?: Record<string, unknown>;
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

export function fechaLarga(f?: string | null, h?: string | null, zona?: string | null): string {
  if (!f) return "";
  const [y, m, d] = f.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const z = zona === "America/Mexico_City" || !zona ? "hora del centro de México" : zona;
  return `${DIAS[dt.getUTCDay()]} ${d} de ${MESES[m - 1]}${h ? ` a las ${h} (${z})` : ""}`;
}

// Enlace a la app: el token va en el fragmento (#), así no llega a registros de servidores ni a vistas previas.
export function enlace(app: string, token: string): string {
  return `${app.replace(/\/?$/, "/")}#/a/${token}`;
}

// Avisos sin cita (transferencias, nueva oferta) no llevan token: abren la app y piden iniciar sesión.
export function enlaceApp(app: string, seccion?: string): string {
  return `${app.replace(/\/?$/, "/")}${seccion ? `?ir=${encodeURIComponent(seccion)}` : ""}`;
}

// «12:30» + 15 → «12:45» (para decir a qué hora empezaría la consulta si el consultorio va tarde).
export function horaMas(h: string, min: number): string {
  const [H, M] = h.split(":").map(Number); const t = (H * 60 + M + min) % 1440;
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

const ESTADO_TRANSFER: Record<string, string> = {
  validacion: "está en validación", programada: "quedó programada", realizada: "se registró como realizada", incidencia: "tiene una incidencia",
};

export function componer(a: Aviso, app: string): { asunto: string; html: string; texto: string } {
  const cuando = fechaLarga(a.fecha, a.hora, a.zona);
  const alMedico = a.tipo.startsWith("medico_");
  const url = a.token ? enlace(app, a.token) : enlaceApp(app, a.tipo === "transferencia" ? "pagos" : alMedico ? "agenda" : undefined);
  const como = a.modalidad === "Videoconsulta" ? "por videollamada" : "en tu consultorio";
  const linea = (t: string) => `<p style="margin:0 0 12px">${t}</p>`;
  let asunto = "Saly · Aviso sobre tu cita", cuerpo = "", boton = "Ver mi cita";
  switch (a.tipo) {
    case "reserva_confirmada": asunto = "Tu cita en Saly está confirmada"; cuerpo = `Tu cita quedó confirmada para el ${cuando}.`; break;
    case "recordatorio": asunto = "Recordatorio de tu cita"; cuerpo = `Te recordamos tu cita del ${cuando}. Si ya no puedes ir, cámbiala o cancélala desde Saly.`; boton = "Confirmar que iré"; break;
    case "propuesta_cambio": asunto = "Tu profesional propone otro horario"; cuerpo = `Tu profesional propone cambiar tu cita del ${cuando}. Tu cita actual sigue vigente hasta que respondas.`; boton = "Ver opciones"; break;
    case "cambio_aceptado": asunto = "Tu cita cambió de horario"; cuerpo = `Tu cita ahora es el ${cuando}.`; break;
    case "cancelacion": asunto = "Tu cita fue cancelada"; cuerpo = `La cita del ${cuando} quedó cancelada. En Saly ves quién la canceló, si hay devolución y otros horarios.`; break;
    case "accion_requerida": asunto = "Tu cita necesita una acción"; cuerpo = `Hay algo pendiente en tu cita del ${cuando}.`; boton = "Revisar"; break;
    // Al médico: sin nombre del paciente ni motivo. Eso lo ve dentro de su agenda, con sesión.
    case "medico_cita_nueva": asunto = `Cita nueva: ${fechaLarga(a.fecha)}, ${a.hora ?? ""}`; cuerpo = `Alguien agendó contigo para el ${cuando}, ${como}.`; boton = "Ver mi agenda"; break;
    case "medico_cita_cambio": asunto = `Una cita cambió: ${fechaLarga(a.fecha)}, ${a.hora ?? ""}`; cuerpo = `Un paciente cambió su cita. Ahora es el ${cuando}, ${como}.`; boton = "Ver mi agenda"; break;
    case "medico_cita_cancelada": asunto = `Se canceló una cita: ${fechaLarga(a.fecha)}, ${a.hora ?? ""}`; cuerpo = `Se canceló la cita del ${cuando}. Ese horario ya quedó libre en tu agenda.`; boton = "Ver mi agenda"; break;
    case "retraso": {
      const min = Number((a.datos ?? {}).min ?? 0);
      asunto = `Tu consulta va ${min} minutos tarde`; cuerpo = `El consultorio avisó que va ${min} minutos tarde. Tu cita de las ${a.hora ?? ""} empezaría cerca de las ${horaMas(a.hora ?? "0:00", min)}. Puedes salir un poco después.`; boton = "Ver a qué hora salir"; break;
    }
    case "nueva_oferta": asunto = "Ya hay profesionales para lo que buscabas"; cuerpo = "Pediste que te avisáramos cuando hubiera profesionales disponibles. Ya hay oferta en Saly. Este aviso no aparta ningún horario."; boton = "Ver profesionales"; break;
    case "oferta_espera": {
      // La lista de espera NO aparta horarios: la disponibilidad se confirma al completar la reserva.
      const d = a.datos ?? {};
      asunto = "Hay un horario disponible"; cuerpo = `Hay un horario disponible el ${fechaLarga(String(d.fecha ?? ""), String(d.hora ?? ""), a.zona)}. La disponibilidad se confirma al completar la reserva en Saly; mientras tanto, otra persona también puede reservarlo.`; boton = "Ver horario"; break;
    }
    case "transferencia": {
      const d = a.datos ?? {};
      const e = ESTADO_TRANSFER[String(d.estado ?? "")] ?? "cambió de estado";
      const f = d.estado === "programada" && d.fecha ? ` para el ${fechaLarga(String(d.fecha))}` : "";
      asunto = "Tu saldo a favor en Saly"; cuerpo = `La transferencia de tu saldo a favor ${e}${f}. Entra a Saly, sección Pagos, para ver el detalle.`; boton = "Ver en Saly"; break;
    }
  }
  const html = `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#222B38;max-width:520px">
    ${linea(esc(cuerpo))}
    <p style="margin:20px 0"><a href="${esc(url)}" style="background:#314C9C;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none;display:inline-block">${esc(boton)}</a></p>
    ${a.token ? `<p style="color:#5F6570;font-size:13px">Este enlace es personal y vence. Abrirlo no cambia tu cita: cualquier cambio se confirma con un botón dentro de Saly.</p>` : `<p style="color:#5F6570;font-size:13px">Por seguridad, el enlace te pide iniciar sesión.</p>`}
    <p style="color:#5F6570;font-size:13px">${alMedico ? "Recibes este correo porque atiendes en Saly. Puedes apagarlo en tu agenda, en «Tu enlace, cobros y avisos»." : "Recibes este correo porque tienes una cita o un aviso en Saly. No es publicidad."}</p></div>`;
  const texto = `${cuerpo}\n\n${boton}: ${url}\n\n${a.token ? "Este enlace es personal y vence. Abrirlo no cambia tu cita." : "Por seguridad, el enlace te pide iniciar sesión."}`;
  return { asunto, html, texto };
}

// Errores del proveedor que conviene reintentar. Un 409 por solicitud concurrente con la misma clave se reintenta;
// un 409 por clave reutilizada con otro contenido NO (queda para conciliar: nunca debería ocurrir con la solicitud guardada).
export const reintentable = (status: number, cuerpo = "") =>
  status === 429 || status >= 500 || status === 0 || (status === 409 && /concurrent_idempotent_requests/.test(cuerpo));

// Solicitud completa y estable de un aviso: se guarda en el primer intento y los reintentos la reutilizan tal cual.
export type Solicitud = { para: string; de: string; asunto: string; html: string; texto: string; idem: string };
export function solicitudDe(a: Aviso & { para?: string | null }, app: string, de: string): Solicitud {
  const m = componer(a, app);
  return { para: a.para ?? "", de, asunto: m.asunto, html: m.html, texto: m.texto, idem: a.clave };
}

// Eventos de Resend → eventos de Saly. Lo que no está aquí se ignora.
export const EVENTOS: Record<string, string> = {
  "email.delivered": "entregado", "email.bounced": "rebotado", "email.complained": "rechazado",
  "email.failed": "fallido", "email.delivery_delayed": "retrasado",
};

// Comparación en tiempo constante (secretos y firmas).
export function igualSeguro(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
}

// Resend firma sus webhooks con Svix: HMAC-SHA256 de "id.timestamp.cuerpo" con el secreto (whsec_…).
export async function firmaValida(secreto: string, id: string, ts: string, cuerpo: string, firmas: string): Promise<boolean> {
  if (!secreto || !id || !ts || !firmas) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const llave = Uint8Array.from(atob(secreto.replace(/^whsec_/, "")), (c) => c.charCodeAt(0));
  const k = await crypto.subtle.importKey("raw", llave, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${id}.${ts}.${cuerpo}`)));
  const esperada = btoa(String.fromCharCode(...sig));
  return firmas.split(" ").some((f) => igualSeguro(f.split(",")[1] ?? "", esperada));
}
