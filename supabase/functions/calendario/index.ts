// Saly · Función "calendario"
// Enlace privado para ver las citas de Saly en Google Calendar, iPhone u Outlook (suscripción iCal).
// El médico copia su enlace desde Saly (Mi perfil → Calendario). Quien tenga el enlace ve sus citas:
// por eso es un código largo imposible de adivinar, y el médico lo puede cambiar cuando quiera.
// Publicar SIN "Verify JWT" (los calendarios no mandan sesión).

import { createClient } from "npm:@supabase/supabase-js@2.99.3";

const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });

const escICS = (s: string) => String(s ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const fmt = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
// Líneas de máximo 75 octetos (regla de iCal).
function doblar(l: string): string {
  const enc = new TextEncoder(); if (enc.encode(l).length <= 75) return l;
  const out: string[] = []; let act = "";
  for (const ch of l) { if (enc.encode(act + ch).length > (out.length ? 74 : 75)) { out.push(act); act = ch; } else act += ch; }
  out.push(act); return out.join("\r\n ");
}

Deno.serve(async (req) => {
  const t = new URL(req.url).searchParams.get("t") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(t)) return new Response("Enlace no válido", { status: 404 });
  const { data, error } = await admin.rpc("calendario_feed", { p_token: t });
  if (error) return new Response("Error", { status: 500 });
  if (!data) return new Response("Enlace no válido o ya cambiado", { status: 404 });
  const ahora = fmt(new Date().toISOString());
  const l: string[] = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Saly//Agenda//ES", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${escICS("Saly · " + (data.medico ?? "Citas"))}`, "X-WR-TIMEZONE:America/Mexico_City",
    "REFRESH-INTERVAL;VALUE=DURATION:PT30M", "X-PUBLISHED-TTL:PT30M"];
  for (const c of data.citas ?? []) {
    const video = c.modalidad === "Videoconsulta";
    const origen = c.origen === "consultorio" ? "Agendada en consultorio" : c.origen === "enlace_medico" ? "Tu enlace (0% comisión)" : "Paciente de Saly";
    const desc = [`Servicio: ${c.servicio ?? "Consulta"}`, `Modalidad: ${video ? "Videoconsulta" : "En consultorio"}`, origen,
      c.contacto ? `Teléfono: ${c.contacto}` : "", `Folio: ${c.folio}`].filter(Boolean).join("\n");
    l.push("BEGIN:VEVENT", `UID:${c.id}@saly`, `DTSTAMP:${ahora}`, `LAST-MODIFIED:${fmt(c.actualizada ?? new Date().toISOString())}`,
      `DTSTART:${fmt(c.inicio)}`, `DTEND:${fmt(c.fin)}`,
      `SUMMARY:${escICS(`${c.paciente} · ${c.servicio ?? "Consulta"}${video ? " (video)" : ""}`)}`,
      `DESCRIPTION:${escICS(desc)}`, video ? "" : `LOCATION:${escICS(data.direccion ?? "")}`, "STATUS:CONFIRMED", "TRANSP:OPAQUE", "END:VEVENT");
  }
  l.push("END:VCALENDAR");
  return new Response(l.filter(Boolean).map(doblar).join("\r\n") + "\r\n", {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, max-age=300", "Content-Disposition": 'inline; filename="saly.ics"' },
  });
});
