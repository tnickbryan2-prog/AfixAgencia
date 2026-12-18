// =====================================================================
//  Banner de bienvenida para todos los que tienen acceso (promotoras,
//  administradores, coordinadora de ruta y lectores). Datos: rpc mi_identidad.
//  Uso: Bienvenida.render(identidad, supabaseClient, { ancla })
// =====================================================================
(function () {
  const css = ".ses-banner{position:relative;display:flex;align-items:center;gap:14px;background:linear-gradient(120deg,#2a0a3e 0%,#3b0f58 60%,#2a0a3e 100%);border:1px solid rgba(255,255,255,.55);border-radius:16px;padding:14px 16px;margin:0 0 12px;color:#fff;box-shadow:0 10px 26px rgba(42,10,62,.28);overflow:hidden}" +
    ".ses-banner .av{flex:none;width:56px;height:56px;border-radius:12px;background:linear-gradient(140deg,#c58af0,#8d3fd0);display:grid;place-items:center;font-weight:900;font-size:22px;letter-spacing:.5px;color:#fff;box-shadow:inset 0 0 0 1px rgba(255,255,255,.35)}" +
    ".ses-banner .tx{flex:1;min-width:0}" +
    ".ses-banner h2{margin:0;font-family:Anton,'Arial Narrow',Impact,system-ui,sans-serif;font-weight:400;font-size:24px;line-height:1.05;letter-spacing:.3px;text-transform:uppercase;word-break:break-word;color:#fff}" +
    ".ses-banner .dt{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;margin-top:8px;font-size:12.5px}" +
    ".ses-banner .cod{font-weight:700;opacity:.95}" +
    ".ses-banner .cod b{font-family:ui-monospace,Menlo,Consolas,monospace;font-weight:700;letter-spacing:.3px}" +
    ".ses-banner .pl{background:rgba(255,255,255,.1);color:#e7b6ff;border-radius:8px;padding:4px 10px;font-weight:700}" +
    ".ses-banner .hoy{width:100%;color:#fff;opacity:.92}" +
    "@media (min-width:640px){.ses-banner{padding:18px 22px}.ses-banner .av{width:64px;height:64px;font-size:26px}.ses-banner h2{font-size:30px}}" +
    "@media (min-width:900px){.ses-banner .tx{display:flex;align-items:center;gap:22px}.ses-banner .dt{margin-top:0;margin-left:auto;padding-left:22px;border-left:1px solid rgba(255,255,255,.35);flex-direction:column;align-items:flex-start;max-width:52%}}";
  const ROL = { admin: "Administrador", coordinadora: "Coordinadora de ruta", lector: "Acceso de lectura", promotora: "Promotora", ejecutivo: "Ejecutiv@" };

  function render(id, sb, opts) {
    if (!id || !id.nombre || document.querySelector(".ses-banner")) return null;
    if (!document.getElementById("ses-banner-css")) {
      const st = document.createElement("style"); st.id = "ses-banner-css"; st.textContent = css; document.head.appendChild(st);
      const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "https://fonts.googleapis.com/css2?family=Anton&display=swap"; document.head.appendChild(l);
    }
    const ini = id.nombre.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
    const desde = id.desde ? new Intl.DateTimeFormat("es-PE", { day: "2-digit", month: "short", year: "numeric", timeZone: "America/Lima" }).format(new Date(id.desde)).replace(/\./g, "").toUpperCase() : "";
    const camps = id.campanas ? " " + id.campanas.map((x) => (x === "caqueta" ? "Caquetá" : "Sodimac")).join(" · ") : "";
    const b = document.createElement("section");
    b.className = "ses-banner";
    b.setAttribute("aria-label", "Bienvenida");
    b.innerHTML = '<div class="av"></div><div class="tx"><h2></h2><div class="dt"><span class="cod">Código de identificación: <b></b></span><span class="pl"></span></div></div>';
    b.querySelector(".av").textContent = ini;
    b.querySelector("h2").textContent = "¡Bienvenid@ " + id.nombre + "!";
    b.querySelector(".cod b").textContent = id.codigo || "—";
    b.querySelector(".pl").textContent = (ROL[id.rol] || "Usuario") + camps + (desde ? " desde el " + desde : "");
    const o = opts || {};
    const ancla = o.ancla || document.querySelector(".tabs-form, .tabs-top");
    if (o.prepend) o.prepend.prepend(b);
    else if (ancla) ancla.before(b);
    else { const m = document.querySelector("main"); if (m) m.prepend(b); else return null; }
    // Promotoras de Sodimac: su visita de hoy (si tiene ruta publicada)
    if (sb && (id.rol === "promotora" || id.rol === "ejecutivo") && (id.campanas || []).includes("sodimac")) {
      const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());
      sb.from("ruta_visitas").select("tienda,hora_inicio,orden").eq("fecha", hoy).order("orden").then(({ data }) => {
        if (!data || !data.length) return;
        const t = data.filter((v) => v.tienda);
        const d = document.createElement("span"); d.className = "hoy";
        d.textContent = t.length ? "Hoy: " + t.map((v) => v.tienda.replace(/^Sodimac\s+/i, "") + " " + String(v.hora_inicio).slice(0, 5)).join(" · ") : "Hoy: día de descanso";
        b.querySelector(".dt").appendChild(d);
      }, () => {});
    }
    return b;
  }
  window.Bienvenida = { render };
})();
