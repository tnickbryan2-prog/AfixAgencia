// Edge Function: gestión de usuarios de promotoras (solo administradores del panel).
// Acciones: crear, restablecer contraseña, activar / desactivar, editar nombre y tiendas.
// La contraseña inicial la escribe el administrador en el panel: no se guarda en el código.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (d: unknown, status = 200) =>
  new Response(JSON.stringify(d), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

async function adminEmail(req: Request): Promise<string | null> {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data } = await sb.auth.getUser(token);
  const email = data?.user?.email?.toLowerCase();
  if (!email) return null;
  const { data: rows } = await sb.from("admin_emails").select("email");
  return rows?.some((r: { email: string }) => r.email.toLowerCase() === email) ? email : null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clave = (p: unknown) => typeof p === "string" && p.length >= 8 && p.length <= 72;
const tiendas = (t: unknown) => (Array.isArray(t) ? t.map(String).map((s) => s.trim()).filter(Boolean).slice(0, 30) : []);
const campanas = (c: unknown) => {
  const v = (Array.isArray(c) ? c : ["sodimac"]).map(String).filter((x) => ["sodimac", "caqueta"].includes(x));
  return v.length ? v : ["sodimac"];
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);
  const admin = await adminEmail(req);
  if (!admin) return json({ error: "Solo administradores del panel" }, 403);

  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { return json({ error: "Solicitud inválida" }, 400); }
  const accion = String(b.accion || "");

  try {
    if (accion === "crear") {
      const email = String(b.email || "").trim().toLowerCase();
      const nombre = String(b.nombre || "").trim();
      if (!EMAIL.test(email)) return json({ error: "Correo no válido" }, 400);
      if (nombre.length < 2 || nombre.length > 80) return json({ error: "Escribe el nombre completo" }, 400);
      if (!clave(b.clave)) return json({ error: "La contraseña inicial debe tener al menos 8 caracteres" }, 400);
      const { data: ya } = await sb.from("admin_emails").select("email").ilike("email", email);
      if (ya && ya.length) return json({ error: "Ese correo es de un administrador" }, 400);
      const { data, error } = await sb.auth.admin.createUser({
        email, password: b.clave as string, email_confirm: true,
        user_metadata: { rol: "promotora", nombre, creado_por: admin },
      });
      if (error) return json({ error: /already/i.test(error.message) ? "Ese correo ya tiene usuario" : error.message }, 400);
      const { error: e2 } = await sb.from("promotoras_perfil").insert({
        user_id: data.user!.id, email, nombre, tiendas: tiendas(b.tiendas), campanas: campanas(b.campanas),
        rol: b.rol === "ejecutivo" ? "ejecutivo" : "promotora", debe_cambiar_clave: true,
      });
      if (e2) { await sb.auth.admin.deleteUser(data.user!.id); return json({ error: e2.message }, 400); }
      return json({ ok: true });
    }

    const id = String(b.user_id || "");
    const { data: perfil } = await sb.from("promotoras_perfil").select("user_id").eq("user_id", id).maybeSingle();
    if (!perfil) return json({ error: "Usuario no encontrado" }, 404);

    if (accion === "restablecer") {
      if (!clave(b.clave)) return json({ error: "La contraseña debe tener al menos 8 caracteres" }, 400);
      const { error } = await sb.auth.admin.updateUserById(id, { password: b.clave as string });
      if (error) return json({ error: error.message }, 400);
      await sb.from("promotoras_perfil").update({ debe_cambiar_clave: true }).eq("user_id", id);
      return json({ ok: true });
    }
    if (accion === "activar" || accion === "desactivar") {
      const on = accion === "activar";
      const { error } = await sb.auth.admin.updateUserById(id, { ban_duration: on ? "none" : "876000h" });
      if (error) return json({ error: error.message }, 400);
      await sb.from("promotoras_perfil").update({ activo: on }).eq("user_id", id);
      return json({ ok: true });
    }
    if (accion === "editar") {
      const nombre = String(b.nombre || "").trim();
      if (nombre.length < 2 || nombre.length > 80) return json({ error: "Escribe el nombre completo" }, 400);
      const { error } = await sb.from("promotoras_perfil")
        .update({ nombre, tiendas: tiendas(b.tiendas), campanas: campanas(b.campanas) }).eq("user_id", id);
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }
    return json({ error: "Acción desconocida" }, 400);
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
