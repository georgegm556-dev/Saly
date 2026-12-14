// Saly · Textos de los avisos operativos (sin datos clínicos: ni motivo, ni servicio, ni especialidad del médico).
// Funciones puras: se prueban con Node (tests/t_avisos.mjs) y las usa la función "notificaciones".

export type Aviso = {
  id: number; clave: string; tipo: string; token: string;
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

export function componer(a: Aviso, app: string): { asunto: string; html: string; texto: string } {
  const cuando = fechaLarga(a.fecha, a.hora, a.zona);
  const url = enlace(app, a.token);
  const linea = (t: string) => `<p style="margin:0 0 12px">${t}</p>`;
  let asunto = "Saly · Aviso sobre tu cita", cuerpo = "", boton = "Ver mi cita";
  switch (a.tipo) {
    case "reserva_confirmada": asunto = "Tu cita en Saly está confirmada"; cuerpo = `Tu cita quedó confirmada para el ${cuando}.`; break;
    case "recordatorio": asunto = "Recordatorio de tu cita"; cuerpo = `Te recordamos tu cita del ${cuando}. Si ya no puedes ir, cámbiala o cancélala desde Saly.`; boton = "Confirmar que iré"; break;
    case "propuesta_cambio": asunto = "Tu profesional propone otro horario"; cuerpo = `Tu profesional propone cambiar tu cita del ${cuando}. Tu cita actual sigue vigente hasta que respondas.`; boton = "Ver opciones"; break;
    case "cambio_aceptado": asunto = "Tu cita cambió de horario"; cuerpo = `Tu cita ahora es el ${cuando}.`; break;
    case "cancelacion": asunto = "Tu cita fue cancelada"; cuerpo = `La cita del ${cuando} quedó cancelada. En Saly ves quién la canceló, si hay devolución y otros horarios.`; break;
    case "accion_requerida": asunto = "Tu cita necesita una acción"; cuerpo = `Hay algo pendiente en tu cita del ${cuando}.`; boton = "Revisar"; break;
    case "nueva_oferta": asunto = "Ya hay profesionales para lo que buscabas"; cuerpo = "Pediste que te avisáramos cuando hubiera profesionales disponibles. Ya hay oferta en Saly. Este aviso no aparta ningún horario."; boton = "Ver profesionales"; break;
    case "oferta_espera": {
      const d = a.datos ?? {};
      asunto = "Se liberó un horario"; cuerpo = `Se liberó un horario el ${fechaLarga(String(d.fecha ?? ""), String(d.hora ?? ""), a.zona)}. Lo apartamos para ti por tiempo limitado; acéptalo en Saly para reservarlo.`; boton = "Ver horario"; break;
    }
  }
  const html = `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#222B38;max-width:520px">
    ${linea(esc(cuerpo))}
    <p style="margin:20px 0"><a href="${esc(url)}" style="background:#314C9C;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none;display:inline-block">${esc(boton)}</a></p>
    <p style="color:#5F6570;font-size:13px">Este enlace es personal y vence. Abrirlo no cambia tu cita: cualquier cambio se confirma con un botón dentro de Saly.</p>
    <p style="color:#5F6570;font-size:13px">Recibes este correo porque tienes una cita o un aviso en Saly. No es publicidad.</p></div>`;
  const texto = `${cuerpo}\n\n${boton}: ${url}\n\nEste enlace es personal y vence. Abrirlo no cambia tu cita.`;
  return { asunto, html, texto };
}

// Errores del proveedor que conviene reintentar.
export const reintentable = (status: number) => status === 429 || status >= 500 || status === 0;

// Resend firma sus webhooks con Svix: HMAC-SHA256 de "id.timestamp.cuerpo" con el secreto (whsec_…).
export async function firmaValida(secreto: string, id: string, ts: string, cuerpo: string, firmas: string): Promise<boolean> {
  if (!secreto || !id || !ts || !firmas) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const llave = Uint8Array.from(atob(secreto.replace(/^whsec_/, "")), (c) => c.charCodeAt(0));
  const k = await crypto.subtle.importKey("raw", llave, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${id}.${ts}.${cuerpo}`)));
  const esperada = btoa(String.fromCharCode(...sig));
  return firmas.split(" ").some((f) => f.split(",")[1] === esperada);
}
