// Saly · Función "notificaciones": trabajador de la cola de avisos operativos (actualizaciones 27 y 28).
//
// La llama el programador cada 5 minutos con el encabezado x-saly-cron = CRON_SECRETO.
// "Verify JWT" debe estar APAGADO para esta función (la llaman el programador y Resend, sin sesión);
// la autorización la hacen el secreto del programador y la firma Svix del webhook. Ver supabase/config.toml.
//
// Modos (los decide la base con las banderas, no esta función):
//   apagado     → no hace nada.
//   simulacion  → bandera notificaciones_prueba: compone los avisos para comprobarlos, NO llama al proveedor
//                 y NO cambia el estado de ningún aviso real (queda en notif_simulaciones).
//   real        → bandera notificaciones_envio: envía con Resend. Con notificaciones_piloto solo a esas cuentas.
//
// Reintentos estables: el primer intento guarda la solicitud completa (destinatario, remitente, asunto, cuerpo,
// enlace y clave de idempotencia) con notif_guardar_solicitud; todos los reintentos la reutilizan tal cual.
// Si el proveedor aceptó pero la respuesta se perdió, el reintento manda la misma clave y el mismo contenido,
// y Resend devuelve el mismo id (no hay correo duplicado).
//
// Secretos: CRON_SECRETO, APP_URL, RESEND_API_KEY, AVISO_DE (remitente verificado), RESEND_WEBHOOK_SECRET.
import { createClient } from "npm:@supabase/supabase-js@2.99.3";
import { EVENTOS, firmaValida, igualSeguro, reintentable, solicitudDe, type Aviso, type Solicitud } from "../_comun/avisos.ts";

const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
// Los registros nunca guardan correos ni tokens.
const limpio = (t: string) => t.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[correo]").replace(/[0-9a-f]{48}/g, "[token]").slice(0, 280);

type AvisoTomado = Aviso & { user_id: string; para?: string | null; solicitud?: Solicitud | null };

async function webhook(req: Request) {
  const cuerpo = await req.text();
  const svixId = req.headers.get("svix-id") ?? "";
  const ok = await firmaValida(Deno.env.get("RESEND_WEBHOOK_SECRET") ?? "", svixId,
    req.headers.get("svix-timestamp") ?? "", cuerpo, req.headers.get("svix-signature") ?? "");
  if (!ok) return json({ ok: false }, 401);
  let ev: { type?: string; created_at?: string; data?: { email_id?: string } } = {};
  try { ev = JSON.parse(cuerpo); } catch { return json({ ok: false }, 400); }
  const evento = EVENTOS[ev.type ?? ""];
  if (!evento || !ev.data?.email_id) return json({ ok: true, ignorado: true });
  // svix-id identifica el evento: un reenvío del mismo evento queda como duplicado.
  const { data, error } = await admin.rpc("notif_evento", {
    p_evento_id: svixId, p_proveedor_id: ev.data.email_id, p_evento: evento, p_ocurrido: ev.created_at ?? null,
  });
  return error ? json({ ok: false }, 500) : json({ ok: true, resultado: data });
}

async function enviarResend(s: Solicitud) {
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Authorization": `Bearer ${Deno.env.get("RESEND_API_KEY") ?? ""}`, "Content-Type": "application/json", "Idempotency-Key": s.idem },
      body: JSON.stringify({ from: s.de, to: [s.para], subject: s.asunto, html: s.html, text: s.texto }),
    });
    const txt = await r.text().catch(() => "");
    if (r.ok) { let id = ""; try { id = String(JSON.parse(txt).id ?? ""); } catch { /* sin id */ } return { ok: true as const, id }; }
    return { ok: false as const, status: r.status, cuerpo: txt, error: limpio(txt) };
  } catch (e) { return { ok: false as const, status: 0, cuerpo: "", error: limpio(String(e)) }; }
}

// Qué falta para enviar de verdad (solo nombres, nunca valores).
function faltantes(): string[] {
  return ["RESEND_API_KEY", "APP_URL", "AVISO_DE"].filter((k) => !Deno.env.get(k));
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false }, 405);
  if (new URL(req.url).searchParams.get("webhook") === "resend") return webhook(req);
  const sec = Deno.env.get("CRON_SECRETO") ?? "";
  if (sec.length < 24 || !igualSeguro(req.headers.get("x-saly-cron") ?? "", sec)) return json({ ok: false }, 401);

  await admin.rpc("vencer_propuestas");
  await admin.rpc("vencer_ofertas_espera");

  // Con el envío real activo pero sin configuración completa, no se toma nada (no se gastan intentos).
  const { data: est, error: errEst } = await admin.rpc("estado_avisos");
  if (errEst) return json({ ok: false, error: "estado" }, 503);   // sin saber el modo, no se toma nada
  const falta = faltantes();
  if ((est as { correo_activo?: boolean } | null)?.correo_activo && falta.length) {
    return json({ ok: false, modo: "real", falta }, 503);
  }

  const { data, error } = await admin.rpc("notif_tomar", { p_limite: 25 });
  if (error) return json({ ok: false, error: "db" }, 500);
  const modo = (data as { modo: string }).modo;
  const avisos = ((data as { avisos?: AvisoTomado[] }).avisos) ?? [];
  if (modo === "apagado") return json({ ok: true, modo, enviados: 0 });
  const app = Deno.env.get("APP_URL") ?? "https://example.invalid/";
  const de = Deno.env.get("AVISO_DE") ?? "Saly <avisos@example.invalid>";

  if (modo === "simulacion") {
    // Solo comprueba que cada aviso se puede componer. Nada sale y nada cambia en la cola.
    let compuestos = 0;
    for (const a of avisos) { solicitudDe(a, app, de); compuestos++; }
    return json({ ok: true, modo, simulados: compuestos });
  }

  const resumen = { aceptados: 0, reintentos: 0, fallidos: 0, invalidados: 0 };
  for (const a of avisos) {
    // 1. Solicitud estable: la guardada, o la de este primer intento (si otro intento guardó antes, gana la suya).
    let s = a.solicitud ?? null;
    if (!s) {
      const propia = solicitudDe(a, app, de);
      const { data: g, error: e } = await admin.rpc("notif_guardar_solicitud", { p_id: a.id, p_solicitud: propia });
      if (e || !g) {
        await admin.rpc("notif_resultado", { p_id: a.id, p_ok: false, p_proveedor: "resend", p_proveedor_id: null, p_error: "no se pudo guardar la solicitud", p_reintentable: true });
        resumen.reintentos++; continue;
      }
      s = g as Solicitud;
    }
    if (!s.para) {
      await admin.rpc("notif_resultado", { p_id: a.id, p_ok: false, p_proveedor: "resend", p_proveedor_id: null, p_error: "sin correo", p_reintentable: false });
      resumen.fallidos++; continue;
    }
    // 2. Última revisión: la cita o la preferencia pudieron cambiar desde que se tomó.
    const { data: v } = await admin.rpc("notif_antes_de_enviar", { p_id: a.id });
    if (v !== "ok") { resumen.invalidados++; continue; }
    // 3. Envío con la clave de idempotencia de la solicitud guardada.
    const r = await enviarResend(s);
    const { data: res } = await admin.rpc("notif_resultado", r.ok
      ? { p_id: a.id, p_ok: true, p_proveedor: "resend", p_proveedor_id: r.id }
      : { p_id: a.id, p_ok: false, p_proveedor: "resend", p_proveedor_id: null, p_error: `${r.status} ${r.error}`, p_reintentable: reintentable(r.status, r.cuerpo) });
    if (res === "aceptada") resumen.aceptados++; else if (res === "reintento") resumen.reintentos++; else resumen.fallidos++;
  }
  return json({ ok: true, modo, ...resumen });
});
