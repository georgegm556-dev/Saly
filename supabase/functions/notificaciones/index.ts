// Saly · Función "notificaciones": trabajador de la cola de avisos operativos (actualización 27).
//
// La llama el programador cada 5 minutos con el encabezado x-saly-cron = CRON_SECRETO.
// 1. Vence propuestas de cambio y ofertas de lista de espera.
// 2. Toma avisos listos (notif_tomar). Si las banderas están apagadas no toma nada.
// 3. Modo "prueba" (bandera notificaciones_prueba): no envía nada; registra proveedor "prueba".
//    Modo "real" (bandera notificaciones_envio + RESEND_API_KEY): envía con Resend usando la clave
//    del aviso como Idempotency-Key, así un reintento no duplica el correo.
// 4. Webhook de Resend (?webhook=resend, firmado con RESEND_WEBHOOK_SECRET): marca entregado o rebotado.
//    Sin webhook configurado, los avisos quedan como "aceptada" (nunca se declaran entregados).
//
// Secretos: CRON_SECRETO, APP_URL, RESEND_API_KEY, AVISO_DE (remitente verificado),
//           RESEND_WEBHOOK_SECRET (opcional, para el seguimiento de entrega).
import { createClient } from "npm:@supabase/supabase-js@2.99.3";
import { componer, firmaValida, reintentable, type Aviso } from "../_comun/avisos.ts";

const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
const sinCorreos = (t: string) => t.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[correo]").slice(0, 280);

async function webhook(req: Request) {
  const cuerpo = await req.text();
  const ok = await firmaValida(Deno.env.get("RESEND_WEBHOOK_SECRET") ?? "", req.headers.get("svix-id") ?? "",
    req.headers.get("svix-timestamp") ?? "", cuerpo, req.headers.get("svix-signature") ?? "");
  if (!ok) return json({ ok: false }, 401);
  let ev: { type?: string; data?: { email_id?: string } } = {};
  try { ev = JSON.parse(cuerpo); } catch { return json({ ok: false }, 400); }
  const mapa: Record<string, string> = { "email.delivered": "entregado", "email.bounced": "rebotado", "email.complained": "rechazado", "email.failed": "fallido" };
  const evento = mapa[ev.type ?? ""];
  if (!evento || !ev.data?.email_id) return json({ ok: true, ignorado: true });
  const { data, error } = await admin.rpc("notif_entrega", { p_proveedor_id: ev.data.email_id, p_evento: evento });
  return error ? json({ ok: false }, 500) : json({ ok: true, resultado: data });
}

async function enviarResend(para: string, a: Aviso, app: string) {
  const m = componer(a, app);
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Authorization": `Bearer ${Deno.env.get("RESEND_API_KEY") ?? ""}`, "Content-Type": "application/json", "Idempotency-Key": a.clave },
      body: JSON.stringify({ from: Deno.env.get("AVISO_DE") ?? "Saly <onboarding@resend.dev>", to: [para], subject: m.asunto, html: m.html, text: m.texto }),
    });
    if (r.ok) { const j = await r.json().catch(() => ({})); return { ok: true, id: String((j as { id?: string }).id ?? "") }; }
    return { ok: false, status: r.status, error: sinCorreos(await r.text().catch(() => "")) };
  } catch (e) { return { ok: false, status: 0, error: sinCorreos(String(e)) }; }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false }, 405);
  if (new URL(req.url).searchParams.get("webhook") === "resend") return webhook(req);
  const sec = Deno.env.get("CRON_SECRETO") ?? "";
  if (sec.length < 24 || req.headers.get("x-saly-cron") !== sec) return json({ ok: false }, 401);

  await admin.rpc("vencer_propuestas");
  await admin.rpc("vencer_ofertas_espera");
  const { data, error } = await admin.rpc("notif_tomar", { p_limite: 25 });
  if (error) return json({ ok: false, error: "db" }, 500);
  const modo = (data as { modo: string }).modo;
  const avisos = (data as { avisos: Aviso[] & { user_id: string }[] }).avisos ?? [];
  if (modo === "apagado") return json({ ok: true, modo, enviados: 0 });
  const app = Deno.env.get("APP_URL") ?? "";
  const tieneProveedor = !!Deno.env.get("RESEND_API_KEY") && !!app;
  const resumen = { aceptados: 0, reintentos: 0, fallidos: 0, prueba: 0 };

  for (const a of avisos as (Aviso & { user_id: string })[]) {
    if (modo === "prueba" || !tieneProveedor) {
      // Modo prueba (o falta configurar el proveedor): no sale ningún correo.
      await admin.rpc("notif_resultado", modo === "prueba"
        ? { p_id: a.id, p_ok: true, p_proveedor: "prueba", p_proveedor_id: `prueba-${a.id}` }
        : { p_id: a.id, p_ok: false, p_proveedor: "resend", p_proveedor_id: null, p_error: "falta RESEND_API_KEY o APP_URL", p_reintentable: true });
      modo === "prueba" ? resumen.prueba++ : resumen.reintentos++;
      continue;
    }
    const { data: u } = await admin.auth.admin.getUserById(a.user_id);
    const correo = u?.user?.email;
    if (!correo) {
      await admin.rpc("notif_resultado", { p_id: a.id, p_ok: false, p_proveedor: "resend", p_proveedor_id: null, p_error: "sin correo", p_reintentable: false });
      resumen.fallidos++; continue;
    }
    const r = await enviarResend(correo, a, app);
    const { data: est } = await admin.rpc("notif_resultado", r.ok
      ? { p_id: a.id, p_ok: true, p_proveedor: "resend", p_proveedor_id: r.id }
      : { p_id: a.id, p_ok: false, p_proveedor: "resend", p_proveedor_id: null, p_error: `${r.status} ${r.error}`, p_reintentable: reintentable(r.status ?? 0) });
    if (est === "aceptada") resumen.aceptados++; else if (est === "reintento") resumen.reintentos++; else resumen.fallidos++;
  }
  return json({ ok: true, modo, ...resumen });
});
