// =====================================================================
//  Sesión de promotoras: las páginas de registro (vouchers, ruleta,
//  precios, nuevo análisis) solo se usan con login propio.
//  - Sin sesión → login.html
//  - Contraseña inicial sin cambiar → login.html?cambiar=1
//  - El nombre de la promotora sale de su usuario (no se elige)
//  Cargar DESPUÉS de config.js y ANTES de api.js / sos-api.js.
// =====================================================================
(function () {
  const CFG = window.APP_CONFIG || {};
  if (CFG.DEMO) return;
  const KEY = "v_perfil";
  const here = location.pathname.split("/").pop() || "index.html";
  const toLogin = (q) => location.replace("login.html?" + (q ? q + "&" : "") + "next=" + encodeURIComponent(here + location.search));
  const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  const del = (k) => { try { localStorage.removeItem(k); } catch {} };

  // Ocultar la página hasta confirmar la sesión
  const st = document.createElement("style");
  st.textContent = "html.ses-wait body{visibility:hidden}" +
    ".ses-chip{display:flex;align-items:center;gap:8px;margin-left:auto;background:rgba(255,255,255,.16);border-radius:999px;padding:5px 6px 5px 12px;font-size:13px;font-weight:700;color:#fff;max-width:60vw}" +
    ".ses-chip span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".ses-chip button{border:0;border-radius:999px;background:#fff;color:#74119e;font:inherit;font-size:12.5px;font-weight:800;padding:6px 11px;cursor:pointer;min-height:32px}" +
    ".ses-fija{display:flex;align-items:center;gap:10px;background:#f3e8f8;border-radius:12px;padding:10px 12px;font-size:14px;color:#3b2a45}" +
    ".ses-fija b{color:#1d1424}" +
    ".t5{overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch}.t5::-webkit-scrollbar{display:none}" +
    ".t5 a{flex:1 0 auto;padding-left:10px;padding-right:10px}" +
    ".t5.mas{-webkit-mask-image:linear-gradient(90deg,#000 82%,transparent);mask-image:linear-gradient(90deg,#000 82%,transparent)}" +
    ".tabs-hint{display:flex;align-items:center;justify-content:center;gap:6px;font-size:12px;font-weight:700;color:#74119e;margin:-6px 0 12px}" +
    ".tabs-top+.tabs-hint{color:#fff;opacity:.9;margin-top:-8px}" +
    ".tabs-hint i{font-style:normal;display:inline-block;animation:sesDesliza 1.2s ease-in-out infinite}" +
    "@keyframes sesDesliza{0%,100%{transform:translateX(0)}50%{transform:translateX(6px)}}" +
    "@media (prefers-reduced-motion:reduce){.tabs-hint i{animation:none}}";
  document.head.appendChild(st);
  document.documentElement.classList.add("ses-wait");

  // Perfil guardado en el celular: permite que la página arranque con el nombre correcto
  let perfil = null;
  try { perfil = JSON.parse(get(KEY) || "null"); } catch {}
  if (perfil && perfil.nombre) set("v_promotora", perfil.nombre);

  function client() {
    if (!window.__sbClient) {
      if (!window.supabase) return null;
      window.__sbClient = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
    }
    return window.__sbClient;
  }

  // Fija el nombre en los formularios: el campo queda bloqueado y se muestra "Registras como …"
  function lockForms(nombre) {
    const apply = () => {
      ["promotora", "wPromo"].forEach((id) => {
        const el = document.getElementById(id);
        if (!el || el.dataset.sesLocked) return;
        if (el.tagName === "SELECT" && ![...el.options].some((o) => o.value === nombre)) el.add(new Option(nombre, nombre));
        el.value = nombre;
        el.dispatchEvent(new Event("change", { bubbles: true }));
        el.disabled = true;
        el.dataset.sesLocked = "1";
        const field = el.closest(".field") || el.closest("#f-promotora");
        const box = document.createElement("div");
        box.className = "ses-fija";
        box.innerHTML = 'Registras como <b></b>';
        box.querySelector("b").textContent = nombre;
        if (field && field.id === "f-promotora") { field.style.display = "none"; field.after(box); }
        else { el.style.display = "none"; el.after(box); }
      });
    };
    apply();
    new MutationObserver(apply).observe(document.body, { childList: true, subtree: true });
  }

  function addChip(nombre) {
    const wrap = document.querySelector(".topbar .wrap");
    if (!wrap || wrap.querySelector(".ses-chip")) return;
    const chip = document.createElement("div");
    chip.className = "ses-chip";
    chip.innerHTML = '<span></span><button type="button">Salir</button>';
    chip.querySelector("span").textContent = nombre;
    chip.querySelector("button").onclick = async () => {
      try { await client().auth.signOut(); } catch {}
      del(KEY); del("v_promotora");
      location.replace("login.html");
    };
    wrap.appendChild(chip);
  }

  // Campañas: Sodimac (vouchers, ruleta, precios, análisis) y Caquetá (precios de calzado)
  const CAQ_PAGES = ["precios-caqueta.html"];
  const campOf = (page) => (CAQ_PAGES.includes(page) ? "caqueta" : "sodimac");
  const homeOf = (camps) => (camps.includes("sodimac") ? "index.html" : "precios-caqueta.html");
  // Ruta: primera pestaña del menú para administradores y promotoras de Sodimac.
  // Si el menú no entra en la pantalla, se avisa que hay que deslizarlo.
  function tabRuta(ok, codigos) {
    if (!ok) return;
    document.querySelectorAll(".tabs-form, .tabs-top").forEach((nav) => {
      if (nav.querySelector('a[href="ruta.html"]')) return;
      const a = document.createElement("a");
      a.href = "ruta.html"; a.textContent = "🗺 Ruta";
      if (here === "ruta.html") a.className = "active";
      nav.insertBefore(a, nav.firstElementChild);
      if (codigos && !nav.querySelector('a[href="codigos.html"]')) {
        const c = document.createElement("a");
        c.href = "codigos.html"; c.textContent = "▮▯ Códigos";
        if (here === "codigos.html") c.className = "active";
        a.after(c);
      }
      nav.classList.add("t5");
      const hint = document.createElement("div");
      hint.className = "tabs-hint"; hint.setAttribute("aria-hidden", "true");
      hint.innerHTML = "Desliza el menú para ver más opciones <i>→</i>";
      nav.after(hint);
      const upd = () => {
        const mas = nav.scrollWidth > nav.clientWidth + 2, fin = nav.scrollLeft + nav.clientWidth >= nav.scrollWidth - 4;
        nav.classList.toggle("mas", mas && !fin);
        hint.style.display = mas ? "" : "none";
        hint.innerHTML = fin ? "<i>←</i> Desliza para volver al inicio del menú" : "Desliza el menú para ver más opciones <i>→</i>";
      };
      nav.addEventListener("scroll", upd, { passive: true });
      window.addEventListener("resize", upd);
      const act = nav.querySelector("a.active");
      // Solo se desplaza si la pestaña activa queda fuera de la vista (Ruta siempre se ve primero)
      if (act && act.offsetLeft + act.offsetWidth > nav.clientWidth) nav.scrollLeft = act.offsetLeft + act.offsetWidth - nav.clientWidth + 24;
      upd(); setTimeout(upd, 300);
    });
  }

  // Banner de bienvenida (banner.js): para todos los que tienen acceso
  function banner() {
    if (!window.Bienvenida) return;
    client().rpc("mi_identidad").then(({ data }) => { if (data) window.Bienvenida.render(data, client()); }).catch(() => {});
  }
  function avisar(perfil, admin) {
    const sod = !!admin || !!(perfil && (perfil.campanas || ["sodimac"]).includes("sodimac"));
    tabRuta(sod, sod);
    window.SESION_ADMIN = !!admin;
    document.dispatchEvent(new CustomEvent("sesion", { detail: { perfil, admin: !!admin } }));
  }

  function ready(fn) { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn); else fn(); }

  async function check() {
    const c = client();
    if (!c) { document.documentElement.classList.remove("ses-wait"); return; }
    const { data } = await c.auth.getSession();
    if (!data || !data.session) { del(KEY); return toLogin(); }
    const r = await c.rpc("mi_perfil");
    const p = r.data;
    if (r.error) { document.documentElement.classList.remove("ses-wait"); return; } // sin red: deja usar la página
    if (!p) {
      // Administradores y lectores pueden ver el portal sin nombre fijo
      const rol = await c.rpc("mi_rol");
      if (rol.data === "admin" || rol.data === "lector") {
        // Coordinadora de ruta (lectora): también ve la pestaña Ruta en el portal
        let gestor = false;
        if (rol.data === "lector") { try { const g = await c.rpc("es_ruta_gestor"); gestor = g.data === true; } catch {} }
        del(KEY);
        ready(() => { addChip(rol.data === "admin" ? "Administrador" : gestor ? "Coordinadora de ruta" : "Lectura"); document.documentElement.classList.remove("ses-wait"); avisar(null, rol.data === "admin"); if (gestor) tabRuta(true); banner(); });
        return;
      }
      await c.auth.signOut(); del(KEY);
      return toLogin("e=sinacceso");
    }
    if (!p.activo) { await c.auth.signOut(); del(KEY); return toLogin("e=desactivado"); }
    set(KEY, JSON.stringify(p));
    set("v_promotora", p.nombre);
    if (p.debe_cambiar_clave) return toLogin("cambiar=1");
    const camps = Array.isArray(p.campanas) && p.campanas.length ? p.campanas : ["sodimac"];
    if (!camps.includes(campOf(here))) return location.replace(homeOf(camps));
    window.SESION = p;
    ready(() => { lockForms(p.nombre); addChip(p.nombre); banner(); document.documentElement.classList.remove("ses-wait"); avisar(p, false); });
  }
  check().catch(() => document.documentElement.classList.remove("ses-wait"));
})();
