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

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false }, 405);
  let id = "";
  try { id = String((await req.json())?.doctor_id ?? ""); } catch { return json({ ok: false }, 400); }
  if (!/^[a-z0-9-]{3,80}$/i.test(id)) return json({ ok: false }, 400);

  // Marca el aviso en un solo paso: si ya se avisó o es viejo, no hace nada.
  const desde = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const { data, error } = await admin.from("doctores")
    .update({ aviso_enviado: true })
    .eq("id", id).eq("aviso_enviado", false).gte("creado", desde)
    .select("nombre, especialidad, zona").maybeSingle();
  if (error) return json({ ok: false, error: "db" }, 500);
  if (!data) return json({ ok: true, omitido: true });

  const app = (Deno.env.get("APP_URL") ?? "").replace(/\/?$/, "/");
  const enlace = `${app}?admin=medicos`;
  const nombre = esc(String(data.nombre ?? "Sin nombre"));
  const esp = esc(String(data.especialidad ?? ""));
  const zona = esc(String(data.zona ?? ""));
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": `Bearer ${Deno.env.get("RESEND_API_KEY") ?? ""}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: Deno.env.get("AVISO_DE") ?? "Saly <onboarding@resend.dev>",
      to: [Deno.env.get("AVISO_PARA") ?? ""],
      subject: `Nuevo médico por revisar: ${String(data.nombre ?? "").slice(0, 80)}`,
      html: `<div style="font-family:Arial,sans-serif;font-size:16px;color:#0E2A30">
        <p><b>${nombre}</b> se registró en Saly${esp ? ` como <b>${esp}</b>` : ""}${zona ? ` (${zona})` : ""}.</p>
        <p>Revisa su cédula para que aparezca en la app.</p>
        <p><a href="${esc(enlace)}" style="background:#0B7D91;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none;display:inline-block">Revisar médico</a></p>
        <p style="color:#3F5F66;font-size:13px">Sus datos de contacto están en el panel, no en este correo.</p></div>`,
    }),
  });
  if (!r.ok) {
    await admin.from("doctores").update({ aviso_enviado: false }).eq("id", id);  // se puede reintentar
    return json({ ok: false, error: "correo", status: r.status }, 502);
  }
  return json({ ok: true });
});
