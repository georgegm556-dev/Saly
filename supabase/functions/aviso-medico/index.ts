// Saly · Función "aviso-medico"
// Manda correos al equipo, con el enlace al panel de revisión:
//   · cuando un médico se registra (actualización 12, justo después del registro);
//   · {"equipo": true}: lo nuevo que subieron o cambiaron los médicos, junto en un correo (actualización 31, cada 2 minutos si hay algo);
//   · {"recordatorio": true}: lo que lleva casi un día sin revisarse (actualización 31, una vez al día).
//
// "Verify JWT" va APAGADO: la llama la base sin sesión. Los modos equipo y recordatorio tampoco confían en lo que reciben:
// la base decide qué toca avisar (equipo_tomar / equipo_recordatorio, solo con llave de servidor), así que llamarla de más no manda nada.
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

// ---- correo del equipo (función pura: la prueba tests/t_equipo.mjs lee lo que hay entre estas dos marcas) ----
type Cosa = { clave?: string; tipo: string; doctor_id?: string | null; medico?: string | null };
function componerEquipo(cosas: Cosa[], app: string, recordatorio = false): { asunto: string; html: string } {
  const e = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
  const base = app.replace(/\/?$/, "/"), id = (x: Cosa) => encodeURIComponent(String(x.doctor_id ?? ""));
  // [una, varias, qué abre, prioridad]
  const T: Record<string, [string, string, (x: Cosa) => string, number]> = {
    medico: ["Se registró y espera que revises su cédula", "", (x) => `?admin=medicos&rev=${id(x)}`, 0],
    cambio: ["Cambió su especialidad: no se ve en Saly hasta que lo revises", "", (x) => `?admin=medicos&rev=${id(x)}`, 0],
    reporte: ["Alguien reportó su perfil", "# reportes de su perfil", () => "?admin=reportes", 0],
    documento: ["Subió 1 documento por revisar", "Subió # documentos por revisar", (x) => `?admin=medicos&rev=${id(x)}`, 1],
    foto: ["1 foto espera tu aprobación", "# fotos esperan tu aprobación", () => "?admin=contenido", 1],
    video: ["1 video espera tu aprobación", "# videos esperan tu aprobación", () => "?admin=contenido", 1],
    ebook: ["1 e-book espera tu aprobación", "# e-books esperan tu aprobación", () => "?admin=contenido", 1],
    foto_sola: ["1 foto ya se publicó. Échale un ojo", "# fotos ya se publicaron. Échales un ojo", () => "?admin=contenido", 2],
    perfil: ["Cambió su foto de perfil o su portada. Ya se ve en Saly", "", () => "?admin=contenido", 2],
    caso: ["1 caso de ayuda abierto", "# casos de ayuda abiertos", () => "?admin=soporte", 0],
    prueba: ["Así te van a llegar los avisos", "", () => "?admin=contenido", 3],
  };
  const grupos = new Map<string, { nombre: string; lineas: Map<string, Cosa[]> }>();
  for (const x of cosas) {
    if (!T[x.tipo]) continue;
    const k = x.doctor_id ?? "-" + x.tipo, g = grupos.get(k) ?? { nombre: x.medico ?? (x.tipo === "caso" ? "Ayuda a pacientes y doctores" : "Equipo de Saly"), lineas: new Map() };
    g.lineas.set(x.tipo, [...(g.lineas.get(x.tipo) ?? []), x]); grupos.set(k, g);
  }
  const frase = (tipo: string, n: number) => n === 1 || !T[tipo][1] ? T[tipo][0] : T[tipo][1].replace("#", String(n));
  const bloques = [...grupos.values()].map((g) => {
    const l = [...g.lineas.entries()].sort((a, b) => T[a[0]][3] - T[b[0]][3]);
    return { nombre: g.nombre, lineas: l.map(([t, xs]) => frase(t, xs.length)), url: base + T[l[0][0]][2](l[0][1][0]), p: T[l[0][0]][3] };
  }).sort((a, b) => a.p - b.p);
  if (!bloques.length) bloques.push({ nombre: "Equipo de Saly", lineas: ["Hay algo por ver en el panel"], url: base + "?admin=medicos", p: 1 });
  const uno = bloques.length === 1 ? bloques[0] : null, corto = (s: string) => s.replace(/[\r\n]+/g, " ").slice(0, 60);
  const asunto = recordatorio ? (uno ? `Sigue esperando: ${corto(uno.nombre)}` : `Siguen esperando: ${corto(bloques[0].nombre)} y ${bloques.length - 1} más`)
    : uno ? `${corto(uno.nombre)}: ${uno.lineas[0].replace(/^./, (c) => c.toLowerCase())}` : `Por ver en Saly: ${corto(bloques[0].nombre)} y ${bloques.length - 1} más`;
  const F = "'Gabarito','Trebuchet MS',Verdana,Arial,sans-serif", R = "'Rethink Sans','Segoe UI',Helvetica,Arial,sans-serif";
  const titulo = recordatorio ? "Esto lleva casi un día esperando." : uno ? "Hay algo nuevo por ver." : "Hay cosas nuevas por ver.";
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"></head>
<body style="margin:0;background:#F8F5F0;color:#1F2937"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F8F5F0"><tr><td align="center" style="padding:20px 12px 32px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px">
<tr><td bgcolor="#314C9C" style="background:#314C9C;border-radius:28px 28px 0 0;padding:24px;color:#FFFFFF;font:500 24px/1.2 ${F}">${titulo}</td></tr>
<tr><td bgcolor="#FFFFFF" style="background:#FFFFFF;border-radius:0 0 28px 28px;padding:6px 24px 26px;font:400 17px/1.5 ${R};color:#1F2937">${bloques.map((b, i) => `
  <div style="padding:18px 0;${i ? "border-top:1px solid #E5E0D7" : ""}"><p style="margin:0 0 4px;font:500 19px/1.3 ${F}">${e(b.nombre)}</p>${b.lineas.map((x) => `<p style="margin:0 0 4px">${e(x)}.</p>`).join("")}
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:12px"><tr><td bgcolor="#314C9C" style="background:#314C9C;border-radius:18px 18px 5px 18px"><a href="${e(b.url)}" target="_blank" style="display:inline-block;padding:13px 22px;color:#FFFFFF;text-decoration:none;font:500 17px/1.2 ${F}">${b.p === 2 ? "Verlo" : "Revisar"}</a></td></tr></table></div>`).join("")}
</td></tr><tr><td style="padding:16px 24px 0;font:400 14px/1.5 ${R};color:#5B6472">Solo le llega al equipo de Saly. El botón pide entrar con la cuenta del equipo.</td></tr></table></td></tr></table></body></html>`;
  return { asunto, html };
}
// ---- fin del correo del equipo ----

async function avisarEquipo(recordatorio: boolean) {
  const { data, error } = await admin.rpc(recordatorio ? "equipo_recordatorio" : "equipo_tomar");
  if (error) return json({ ok: false, error: "db" }, 500);
  const cosas = (data ?? []) as Cosa[];
  if (!cosas.length) return json({ ok: true, nada: true });
  const { asunto, html } = componerEquipo(cosas, Deno.env.get("APP_URL") ?? "", recordatorio);
  const r = await enviar(asunto, html);
  if (!r.ok) return json({ ok: false, error: "correo", status: r.status, detalle: r.detalle }, 502);   // la base lo reintenta a los 10 minutos
  if (!recordatorio) await admin.rpc("equipo_enviado", { p_claves: cosas.map((x) => x.clave) });
  return json({ ok: true, avisos: cosas.length });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false }, 405);
  let cuerpo: { doctor_id?: unknown; prueba?: unknown; equipo?: unknown; recordatorio?: unknown } = {};
  try { cuerpo = await req.json(); } catch { return json({ ok: false }, 400); }
  if (cuerpo.equipo === true) return await avisarEquipo(false);
  if (cuerpo.recordatorio === true) return await avisarEquipo(true);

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
