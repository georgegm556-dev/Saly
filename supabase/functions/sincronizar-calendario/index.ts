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

// ---------- Lectura de calendarios iCal ----------
// Lectura de calendarios iCal (.ics): devuelve los intervalos OCUPADOS entre `desde` y `hasta`.
// Sirve para Google Calendar, iCloud (iPhone) y Outlook. Sin dependencias.
// - Respeta TRANSP:TRANSPARENT (eventos marcados como "disponible") y STATUS:CANCELLED.
// - Zonas horarias con TZID (vía Intl), horas UTC (Z) y horas "flotantes" (se toman en hora de CDMX).
// - Eventos de todo el día: solo bloquean si están marcados como ocupados (en Google, por defecto, no lo están).
// - Repeticiones (RRULE): DAILY, WEEKLY (BYDAY), MONTHLY (BYMONTHDAY o BYDAY con número), YEARLY; INTERVAL, COUNT, UNTIL,
//   EXDATE y excepciones con RECURRENCE-ID.

type Intervalo = { inicio: string; fin: string };
const ZONA_DEF = "America/Mexico_City";
const DIAS: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

type Prop = { valor: string; params: Record<string, string> };
type Evento = Record<string, Prop[]>;

function desdoblar(texto: string): string[] {
  return texto.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n[ \t]/g, "").split("\n");
}

function leerEventos(texto: string): Evento[] {
  const out: Evento[] = [];
  let ev: Evento | null = null;
  let anid = 0; // ignora VALARM y otros bloques dentro del evento
  for (const linea of desdoblar(texto)) {
    if (!linea) continue;
    if (linea === "BEGIN:VEVENT") { ev = {}; anid = 0; continue; }
    if (!ev) continue;
    if (linea.startsWith("BEGIN:")) { anid++; continue; }
    if (linea.startsWith("END:") && anid > 0) { anid--; continue; }
    if (linea === "END:VEVENT") { out.push(ev); ev = null; continue; }
    if (anid > 0) continue;
    const dos = linea.indexOf(":");
    if (dos < 0) continue;
    const cab = linea.slice(0, dos), valor = linea.slice(dos + 1);
    const [nombre, ...ps] = cab.split(";");
    const params: Record<string, string> = {};
    for (const p of ps) { const i = p.indexOf("="); if (i > 0) params[p.slice(0, i).toUpperCase()] = p.slice(i + 1).replace(/^"|"$/g, ""); }
    const k = nombre.toUpperCase();
    (ev[k] ||= []).push({ valor, params });
  }
  return out;
}

// Diferencia (minutos) entre la hora local de `zona` y UTC en el instante `t`.
const formatos = new Map<string, Intl.DateTimeFormat>();
function desfase(t: number, zona: string): number {
  let f = formatos.get(zona);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat("en-US", { timeZone: zona, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    } catch { f = formatos.get(ZONA_DEF) || new Intl.DateTimeFormat("en-US", { timeZone: ZONA_DEF, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }); }
    formatos.set(zona, f);
  }
  const p: Record<string, number> = {};
  for (const x of f.formatToParts(new Date(t))) if (x.type !== "literal") p[x.type] = Number(x.value);
  const local = Date.UTC(p.year, p.month - 1, p.day, p.hour === 24 ? 0 : p.hour, p.minute, p.second);
  return Math.round((local - t) / 60000);
}
// Hora de pared en `zona` → instante UTC (ms).
function aUTC(y: number, mo: number, d: number, h: number, mi: number, s: number, zona: string): number {
  const ingenuo = Date.UTC(y, mo, d, h, mi, s);
  let t = ingenuo - desfase(ingenuo, zona) * 60000;
  t = ingenuo - desfase(t, zona) * 60000;
  return t;
}

// Zonas de Windows/Outlook más comunes en México → IANA.
const ZONAS_WIN: Record<string, string> = {
  "Central Standard Time (Mexico)": "America/Mexico_City", "Central Standard Time": "America/Chicago",
  "Pacific Standard Time (Mexico)": "America/Tijuana", "Mountain Standard Time (Mexico)": "America/Mazatlan",
  "Eastern Standard Time (Mexico)": "America/Cancun", "Pacific Standard Time": "America/Los_Angeles",
  "Eastern Standard Time": "America/New_York", "UTC": "UTC",
};

type Fecha = { t: number; todoElDia: boolean; zona: string; y: number; mo: number; d: number; h: number; mi: number; s: number };
function leerFecha(p: Prop | undefined): Fecha | null {
  if (!p) return null;
  const v = p.valor.trim();
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const y = +m[1], mo = +m[2] - 1, d = +m[3];
  if (!m[4] || p.params.VALUE === "DATE") {
    const zona = ZONA_DEF;
    return { t: aUTC(y, mo, d, 0, 0, 0, zona), todoElDia: true, zona, y, mo, d, h: 0, mi: 0, s: 0 };
  }
  const h = +m[4], mi = +m[5], s = +(m[6] || 0);
  if (m[7]) return { t: Date.UTC(y, mo, d, h, mi, s), todoElDia: false, zona: "UTC", y, mo, d, h, mi, s };
  let zona = p.params.TZID || ZONA_DEF;
  zona = ZONAS_WIN[zona] || zona;
  return { t: aUTC(y, mo, d, h, mi, s, zona), todoElDia: false, zona, y, mo, d, h, mi, s };
}
function duracion(v: string | undefined): number {
  if (!v) return 0;
  const m = v.match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return 0;
  const ms = ((+(m[2] || 0)) * 7 * 86400 + (+(m[3] || 0)) * 86400 + (+(m[4] || 0)) * 3600 + (+(m[5] || 0)) * 60 + (+(m[6] || 0))) * 1000;
  return m[1] === "-" ? -ms : ms;
}

// Instancias de una repetición: devuelve instantes de inicio (ms) entre [desde, hasta).
function repetir(f: Fecha, regla: string, desde: number, hasta: number, dur: number, excluir: Set<number>): number[] {
  const r: Record<string, string> = {};
  for (const par of regla.split(";")) { const i = par.indexOf("="); if (i > 0) r[par.slice(0, i).toUpperCase()] = par.slice(i + 1); }
  const freq = r.FREQ, intervalo = Math.max(1, +(r.INTERVAL || 1)), cuenta = r.COUNT ? +r.COUNT : Infinity;
  let hastaRegla = Infinity;
  if (r.UNTIL) { const u = leerFecha({ valor: r.UNTIL, params: {} }); if (u) hastaRegla = u.todoElDia ? u.t + 86400000 - 1 : u.t; }
  const limite = Math.min(hasta, hastaRegla);
  const out: number[] = [];
  let n = 0;
  const hora = (y: number, mo: number, d: number) => f.todoElDia ? aUTC(y, mo, d, 0, 0, 0, f.zona) : aUTC(y, mo, d, f.h, f.mi, f.s, f.zona);
  const mete = (t: number) => {
    if (t < f.t) return true;
    if (t > limite || n >= cuenta) return false;
    n++;
    if (t + dur > desde && t < hasta && !excluir.has(t)) out.push(t);
    return true;
  };
  const base = new Date(Date.UTC(f.y, f.mo, f.d));
  const byday = (r.BYDAY || "").split(",").filter(Boolean);
  for (let paso = 0; paso < 5000 && n < cuenta; paso++) {
    if (freq === "DAILY") {
      const dt = new Date(base); dt.setUTCDate(dt.getUTCDate() + paso * intervalo);
      const t = hora(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
      if (byday.length && !byday.some((b) => DIAS[b.slice(-2)] === dt.getUTCDay())) { if (t > limite) break; continue; }
      if (!mete(t)) break;
    } else if (freq === "WEEKLY") {
      const ini = new Date(base); ini.setUTCDate(ini.getUTCDate() - ini.getUTCDay() + paso * 7 * intervalo); // domingo de esa semana
      const dias = byday.length ? byday.map((b) => DIAS[b.slice(-2)]).filter((x) => x !== undefined).sort((a, b) => a - b) : [base.getUTCDay()];
      let seguir = true;
      for (const dw of dias) {
        const dt = new Date(ini); dt.setUTCDate(dt.getUTCDate() + dw);
        if (!mete(hora(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate()))) { seguir = false; break; }
      }
      if (!seguir) break;
    } else if (freq === "MONTHLY") {
      const y = f.y, mo = f.mo + paso * intervalo;
      const primero = new Date(Date.UTC(y, mo, 1));
      const yy = primero.getUTCFullYear(), mm = primero.getUTCMonth();
      const diasMes = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate();
      const fechas: number[] = [];
      if (byday.length) {
        for (const b of byday) {
          const mt = b.match(/^([+-]?\d+)?([A-Z]{2})$/); if (!mt) continue;
          const dw = DIAS[mt[2]], k = mt[1] ? +mt[1] : 0;
          const todos: number[] = [];
          for (let d = 1; d <= diasMes; d++) if (new Date(Date.UTC(yy, mm, d)).getUTCDay() === dw) todos.push(d);
          if (k > 0 && todos[k - 1]) fechas.push(todos[k - 1]); else if (k < 0 && todos[todos.length + k]) fechas.push(todos[todos.length + k]); else if (!k) fechas.push(...todos);
        }
      } else {
        const dias = (r.BYMONTHDAY || String(f.d)).split(",").map(Number);
        for (const d of dias) { const dd = d < 0 ? diasMes + d + 1 : d; if (dd >= 1 && dd <= diasMes) fechas.push(dd); }
      }
      let seguir = true;
      for (const d of fechas.sort((a, b) => a - b)) if (!mete(hora(yy, mm, d))) { seguir = false; break; }
      if (!seguir) break;
    } else if (freq === "YEARLY") {
      const yy = f.y + paso * intervalo;
      if (new Date(Date.UTC(yy, f.mo, f.d)).getUTCMonth() !== f.mo) continue; // 29 de febrero
      if (!mete(hora(yy, f.mo, f.d))) break;
    } else break;
  }
  return out;
}

function ocupadosDeICS(texto: string, desde: number, hasta: number): Intervalo[] {
  const eventos = leerEventos(texto);
  // Excepciones (RECURRENCE-ID): reemplazan una instancia de la serie.
  const reemplazos = new Map<string, Set<number>>();
  for (const ev of eventos) {
    const rid = leerFecha(ev["RECURRENCE-ID"]?.[0]);
    const uid = ev.UID?.[0]?.valor;
    if (rid && uid) { if (!reemplazos.has(uid)) reemplazos.set(uid, new Set()); reemplazos.get(uid)!.add(rid.t); }
  }
  const out: Intervalo[] = [];
  for (const ev of eventos) {
    const ini = leerFecha(ev.DTSTART?.[0]);
    if (!ini) continue;
    const estado = (ev.STATUS?.[0]?.valor || "").toUpperCase();
    const transp = (ev.TRANSP?.[0]?.valor || (ini.todoElDia ? "TRANSPARENT" : "OPAQUE")).toUpperCase();
    // Microsoft marca así los eventos "libres": X-MICROSOFT-CDO-BUSYSTATUS:FREE
    const ms = (ev["X-MICROSOFT-CDO-BUSYSTATUS"]?.[0]?.valor || "").toUpperCase();
    const esSerieCancelada = estado === "CANCELLED";
    let dur: number;
    const fin = leerFecha(ev.DTEND?.[0]);
    if (fin) dur = fin.t - ini.t; else if (ev.DURATION) dur = duracion(ev.DURATION[0].valor); else dur = ini.todoElDia ? 86400000 : 0;
    if (dur <= 0) continue;
    const ocupa = !esSerieCancelada && transp !== "TRANSPARENT" && ms !== "FREE" && ms !== "WORKINGELSEWHERE";
    const rid = ev["RECURRENCE-ID"];
    const regla = ev.RRULE?.[0]?.valor;
    if (!regla || rid) {
      if (ocupa && ini.t < hasta && ini.t + dur > desde) out.push({ inicio: new Date(ini.t).toISOString(), fin: new Date(ini.t + dur).toISOString() });
      continue;
    }
    if (!ocupa) continue;
    const excluir = new Set<number>(reemplazos.get(ev.UID?.[0]?.valor || "") || []);
    for (const ex of ev.EXDATE || []) for (const parte of ex.valor.split(",")) {
      const e = leerFecha({ valor: parte, params: ex.params }); if (e) excluir.add(e.t);
    }
    for (const t of repetir(ini, regla, desde, hasta, dur, excluir)) out.push({ inicio: new Date(t).toISOString(), fin: new Date(t + dur).toISOString() });
    if (out.length > 5000) break;
  }
  return out.slice(0, 5000);
}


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
