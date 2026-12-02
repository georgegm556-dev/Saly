// Saly · Función "ebook-descarga"
// Entrega el e-book a quien lo compró (o a su autor / al equipo Saly) con una marca de agua discreta
// en cada página: nombre y correo del comprador y la fecha. Nunca se comparte el PDF original.
// La llama la app con la sesión del usuario: POST { "ebook_id": "..." }.
// Publicar con "Verify JWT" APAGADO: la función revisa la sesión ella misma.

import { createClient } from "npm:@supabase/supabase-js@2.99.3";
import { PDFDocument, StandardFonts, rgb, degrees } from "npm:pdf-lib@1.17.1";

const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Expose-Headers": "content-disposition" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
// Las fuentes estándar de PDF no traen todos los caracteres: se quitan los que no puede dibujar.
const limpio = (s: string) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\x20-\x7E]/g, "");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: auth } = await admin.auth.getUser(token);
  if (!auth?.user) return json({ error: "Inicia sesión para leer tu e-book." }, 401);
  let id = "";
  try { id = String((await req.json())?.ebook_id ?? ""); } catch { /* */ }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "E-book no válido." }, 400);

  const { data: info, error } = await admin.rpc("ebook_para_descarga", { p_ebook: id, p_user: auth.user.id });
  if (error) return json({ error: "No pudimos revisar tu compra." }, 500);
  if (!info) return json({ error: "Este e-book no está en tu biblioteca." }, 403);

  const { data: archivo, error: eDesc } = await admin.storage.from("ebooks-pdf").download(info.pdf_path);
  if (eDesc || !archivo) return json({ error: "No encontramos el archivo del e-book." }, 404);

  try {
    const pdf = await PDFDocument.load(new Uint8Array(await archivo.arrayBuffer()), { ignoreEncryption: true });
    const fuente = await pdf.embedFont(StandardFonts.Helvetica);
    const hoy = new Date().toLocaleDateString("es-MX", { timeZone: "America/Mexico_City", day: "numeric", month: "long", year: "numeric" });
    const marca = limpio(`Comprado por ${info.comprador || "paciente"} (${info.correo || ""}) el ${hoy} en Saly. Uso personal: no se permite compartirlo.`);
    for (const pag of pdf.getPages()) {
      const { width, height } = pag.getSize();
      const t = Math.max(6, Math.min(8, width / 80));
      pag.drawText(marca, { x: 24, y: 14, size: t, font: fuente, color: rgb(0.35, 0.42, 0.45), opacity: 0.8, maxWidth: width - 48 });
      pag.drawText(limpio(`Saly - ${info.comprador || ""}`), { x: width / 2 - 120, y: height / 2, size: 26, font: fuente, color: rgb(0.04, 0.49, 0.57), opacity: 0.05, rotate: degrees(35) });
    }
    pdf.setTitle(info.titulo); pdf.setAuthor(info.autor); pdf.setProducer("Saly"); pdf.setSubject(limpio(`Copia personal de ${info.comprador}`));
    const bytes = await pdf.save();
    const nombre = limpio(info.titulo).replace(/[^A-Za-z0-9 -]/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "ebook";
    return new Response(bytes, { headers: { ...cors, "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${nombre}.pdf"`, "Cache-Control": "private, no-store" } });
  } catch (e) {
    console.error("ebook-descarga", e);
    return json({ error: "No pudimos preparar tu e-book. Inténtalo de nuevo." }, 500);
  }
});
