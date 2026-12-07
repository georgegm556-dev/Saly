// Saly · Función "aviso-medico"
// Manda un correo al equipo cuando un médico se registra, con el enlace al panel "Revisar médicos".
// La llama la base de datos (actualización 12) justo después del registro.
//
// Seguridad: no confía en lo que recibe. Solo toma el id del médico y revisa en la base que exista,
// que se haya registrado hace menos de 30 minutos y que no se haya avisado antes. Así nadie puede
// usarla para mandar correos inventados ni repetidos. El correo no lleva teléfono ni correo del médico.
//
// Secretos: RESEND_API_KEY (de resend.com), AVISO_PARA (el correo que recibe los avisos),
//           APP_URL (la dirección de la app, por ejemplo https://georgegm556-dev.github.io/saly/).
// Opcional: AVISO_DE (remitente verificado en Resend; si no, usa onboarding@resend.dev).

import { createClient } from "npm:@supabase/supabase-js@2.99.3";

const admin = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  { auth: { persistSession: false } },
);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });

// Resend devuelve mensajes con correos; se quitan antes de responder.
const sinCorreos = (t: string) => t.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[correo]").slice(0, 300);

async function enviar(asunto: string, html: string) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": `Bearer ${Deno.env.get("RESEND_API_KEY") ?? ""}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: Deno.env.get("AVISO_DE") ?? "Saly <onboarding@resend.dev>",
      to: [Deno.env.get("AVISO_PARA") ?? ""],
      subject: asunto,
      html,
    }),
  });
  if (r.ok) return { ok: true as const };
  const detalle = await r.text().catch(() => "");
  console.error("resend", r.status, detalle);
  return { ok: false as const, status: r.status, detalle: sinCorreos(detalle) };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false }, 405);
  let cuerpo: { doctor_id?: unknown; prueba?: unknown } = {};
  try { cuerpo = await req.json(); } catch { return json({ ok: false }, 400); }

  // Prueba del correo: solo con el secreto del programador de Saly (CRON_SECRETO).
  if (cuerpo.prueba === true) {
    const sec = Deno.env.get("CRON_SECRETO") ?? "";
    if (sec.length < 24 || req.headers.get("x-saly-cron") !== sec) return json({ ok: false }, 401);
    const r = await enviar("Prueba de avisos de Saly", `<p style="font-family:Arial,sans-serif">Si te llegó este correo, los avisos de médicos nuevos ya funcionan.</p>`);
    return json(r, r.ok ? 200 : 502);
  }

  const id = String(cuerpo.doctor_id ?? "");
  if (!/^[a-z0-9-]{3,80}$/i.test(id)) return json({ ok: false }, 400);

  // Marca el aviso en un solo paso: si ya se avisó o es viejo, no hace nada.
  const desde = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const { data, error } = await admin.from("doctores")
    .update({ aviso_enviado: true })
    .eq("id", id).eq("aviso_enviado", false).gte("creado", desde)
    .select("id, nombre, especialidad, zona, cedula").maybeSingle();
  if (error) return json({ ok: false, error: "db" }, 500);
  if (!data) return json({ ok: true, omitido: true });

  const app = (Deno.env.get("APP_URL") ?? "").replace(/\/?$/, "/");
  const enlace = `${app}?admin=medicos&rev=${encodeURIComponent(String(data.id))}`;
  const nombre = esc(String(data.nombre ?? "Sin nombre"));
  const esp = esc(String(data.especialidad ?? ""));
  const zona = esc(String(data.zona ?? ""));
  const cedula = esc(String(data.cedula ?? ""));
  const boton = (href: string, txt: string, fondo: string) =>
    `<a href="${esc(href)}" style="background:${fondo};color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none;display:inline-block;margin:0 8px 8px 0">${txt}</a>`;
  const r = await enviar(
    `Nuevo médico por revisar: ${String(data.nombre ?? "").slice(0, 80)}`,
    `<div style="font-family:Arial,sans-serif;font-size:16px;color:#0E2A30">
      <p><b>${nombre}</b> se registró en Saly${esp ? ` como <b>${esp}</b>` : ""}${zona ? ` (${zona})` : ""}.</p>
      ${cedula ? `<p>Cédula: <b style="font-size:20px;letter-spacing:1px">${cedula}</b></p>` : ""}
      <p><b>1.</b> Búscala en la SEP y revisa que el nombre coincida.<br><b>2.</b> En Saly toca <b>"Coincide con la SEP"</b>. Aparece en la app en ese momento.</p>
      <p>${boton("https://cedulaprofesional.sep.gob.mx/", "Buscar en la SEP", "#3F5F66")}${boton(enlace, "Revisar en Saly", "#0B7D91")}</p>
      <p style="color:#3F5F66;font-size:13px">Sus datos de contacto están en el panel, no en este correo.</p></div>`,
  );
  if (!r.ok) {
    await admin.from("doctores").update({ aviso_enviado: false }).eq("id", id);  // se puede reintentar
    return json({ ok: false, error: "correo", status: r.status, detalle: r.detalle }, 502);
  }
  return json({ ok: true });
});
