// Saly · Función "sincronizar-calendario"
// Lee el calendario del médico (Google, iPhone u Outlook, por su enlace iCal secreto) y bloquea en Saly
// los horarios donde está ocupado, para que ningún paciente reserve encima de una cirugía o una junta.
//
// La llaman:
//   · La app, con la sesión del médico o de su asistente: { "doctor_id": "..." }  → sincroniza esa agenda.
//   · El programador (pg_cron) cada 30 minutos, con el encabezado x-saly-cron = CRON_SECRETO → sincroniza todas.
// Publicar SIN "Verify JWT": la función revisa la sesión ella misma.
// Secretos: CRON_SECRETO (una frase larga inventada; la misma que se pone en el programador).

import { createClient } from "npm:@supabase/supabase-js@2.99.3";

const URL_SB = Deno.env.get("SUPABASE_URL") ?? "";
const admin = createClient(URL_SB, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-saly-cron", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

//__ICS__

async function sincronizar(doctor: string, url: string) {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") throw new Error("El enlace debe empezar con https://");
    if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(u.hostname) || u.hostname.endsWith(".local") || u.hostname.endsWith(".internal")) throw new Error("Enlace no permitido");
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 15000);
    const r = await fetch(u, { signal: ctl.signal, redirect: "follow", headers: { "Accept": "text/calendar, */*" } }).finally(() => clearTimeout(tm));
    if (r.status === 404 || r.status === 403 || r.status === 401) throw new Error("Tu calendario no deja leer ese enlace. Revisa que sea la dirección secreta en formato iCal.");
    if (!r.ok) throw new Error("Tu calendario no respondió (" + r.status + "). Lo intentamos de nuevo más tarde.");
    const largo = Number(r.headers.get("content-length") || 0);
    if (largo > 8_000_000) throw new Error("Tu calendario es demasiado grande.");
    const texto = (await r.text()).slice(0, 8_000_000);
    if (!texto.includes("BEGIN:VCALENDAR")) throw new Error("Ese enlace no es un calendario. Copia la dirección secreta en formato iCal.");
    const ahora = Date.now();
    const eventos = ocupadosDeICS(texto, ahora, ahora + 120 * 86400000);
    const { data, error } = await admin.rpc("aplicar_calendario_externo", { p_doctor: doctor, p_eventos: eventos });
    if (error) throw new Error("No pudimos guardar los horarios.");
    return { doctor, ...data };
  } catch (e) {
    const msg = e instanceof Error ? (e.name === "AbortError" ? "Tu calendario tardó demasiado en responder." : e.message) : "Error";
    await admin.rpc("aplicar_calendario_externo", { p_doctor: doctor, p_eventos: [], p_error: msg });
    return { doctor, ok: false, error: msg };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ ok: false }, 405);
  const secreto = Deno.env.get("CRON_SECRETO") ?? "";
  if (secreto && req.headers.get("x-saly-cron") === secreto) {
    const { data } = await admin.rpc("calendarios_por_sincronizar");
    const res = [];
    for (const c of data ?? []) res.push(await sincronizar(c.doctor_id, c.url));
    return json({ ok: true, sincronizados: res.length });
  }
  // Desde la app: revisa con la sesión de quien llama que pueda manejar esa agenda.
  const auth = req.headers.get("Authorization") ?? "";
  let doctor = "";
  try { doctor = String((await req.json())?.doctor_id ?? ""); } catch { /* */ }
  if (!auth.startsWith("Bearer ") || !doctor) return json({ ok: false, error: "Falta la sesión." }, 401);
  const usuario = createClient(URL_SB, Deno.env.get("SUPABASE_ANON_KEY") ?? "", { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { error: noPuede } = await usuario.rpc("mi_calendario", { p_doctor: doctor });
  if (noPuede) return json({ ok: false, error: "No tienes permiso para esta agenda." }, 403);
  const { data: cd } = await admin.from("calendario_doctor").select("externo_url, externo_ultimo").eq("doctor_id", doctor).maybeSingle();
  if (!cd?.externo_url) return json({ ok: false, error: "No hay calendario conectado." }, 400);
  if (cd.externo_ultimo && Date.now() - Date.parse(cd.externo_ultimo) < 60_000) return json({ ok: true, reciente: true });
  return json(await sincronizar(doctor, cd.externo_url));
});
