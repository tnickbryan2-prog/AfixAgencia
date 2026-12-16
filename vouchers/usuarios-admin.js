// =====================================================================
//  Pestaña Usuarios · accesos de promotoras al portal (solo administradores)
//  Lista: rpc admin_usuarios · Cambios: Edge Function usuarios-admin
// =====================================================================
(function () {
  const CFG = window.APP_CONFIG;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const TIENDAS = (CFG.TIENDAS || []).map((t) => (typeof t === "string" ? t : t.tienda));
  const fDT = (s) => (s ? new Date(s).toLocaleString("es-PE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Lima" }) : "Nunca");
  const corto = (t) => t.replace(/^Sodimac\s+/i, "");

  let el = null, rows = [], loading = false, err = "", msg = "", editId = null;

  async function load() {
    loading = true; err = ""; render();
    try {
      const { data, error } = await API.client().rpc("admin_usuarios");
      if (error) throw new Error(error.message);
      rows = data || [];
    } catch (e) { err = "No se pudo cargar la lista: " + e.message; }
    loading = false; render();
  }

  async function call(body) {
    const { data, error } = await API.client().functions.invoke("usuarios-admin", { body });
    if (error) {
      let m = error.message;
      try { const j = await error.context.json(); if (j && j.error) m = j.error; } catch {}
      throw new Error(m);
    }
    if (data && data.error) throw new Error(data.error);
    return data;
  }

  function estado(r) {
    if (!r.activo) return '<span class="u-tag off">Desactivada</span>';
    if (r.debe_cambiar_clave) return '<span class="u-tag pend">Contraseña inicial</span>';
    return '<span class="u-tag ok">Activa</span>';
  }

  function tiendasPicker(id, sel) {
    return `<div class="u-tiendas" id="${id}">${TIENDAS.map((t) => `<label><input type="checkbox" value="${esc(t)}"${sel.includes(t) ? " checked" : ""}> ${esc(corto(t))}</label>`).join("")}</div>`;
  }
  const CAMPS = [["sodimac", "Sodimac · vouchers, ruleta, precios y análisis"], ["caqueta", "Caquetá · precios de calzado"]];
  function campPicker(id, sel) {
    return `<div class="u-tiendas u-camps" id="${id}">${CAMPS.map(([v, l]) => `<label><input type="checkbox" value="${v}"${sel.includes(v) ? " checked" : ""}> ${esc(l)}</label>`).join("")}</div>`;
  }
  const campTxt = (c) => (c || ["sodimac"]).map((x) => (x === "caqueta" ? "Caquetá" : "Sodimac")).join(" + ");
  const picked = (id) => [...el.querySelectorAll(`#${id} input:checked`)].map((i) => i.value);

  function render() {
    if (!el) return;
    const act = rows.filter((r) => r.activo), pend = rows.filter((r) => r.activo && r.debe_cambiar_clave);
    el.innerHTML = `
      <style>
        .u-tag{display:inline-block;font-size:12px;font-weight:700;border-radius:999px;padding:3px 10px;white-space:nowrap}
        .u-tag.ok{background:#e3f4ea;color:#1f7a45}.u-tag.pend{background:#fff4e0;color:#7a5200}.u-tag.off{background:#eef0f4;color:#4f5563}
        .u-tiendas{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:6px 14px;font-size:14px;margin-top:4px}
        .u-tiendas label{display:flex;gap:8px;align-items:center;justify-content:flex-start;font-weight:500;margin:0;text-align:left}
        .u-tiendas input{width:18px!important;height:18px!important;min-height:0!important;padding:0!important;margin:0;flex:none;accent-color:#74119e}
        .u-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
        .u-acts{display:flex;gap:6px;flex-wrap:wrap}.u-acts .btn{padding:6px 10px;font-size:13px;min-height:36px}
        .u-msg{font-size:14px;margin:10px 0 0}.u-msg.ok{color:#1f7a45}.u-msg.bad{color:#b42f2f}
        .u-edit td{background:#faf6fc}
      </style>
      <div class="kpis">
        <div class="card kpi"><div class="lbl">Usuarios del portal</div><div class="val">${rows.length}</div></div>
        <div class="card kpi accent"><div class="lbl">Activas</div><div class="val">${act.length}</div></div>
        <div class="card kpi"><div class="lbl">Aún con contraseña inicial</div><div class="val">${pend.length}</div></div>
        <div class="card kpi"><div class="lbl">Desactivadas</div><div class="val">${rows.length - act.length}</div></div>
      </div>

      <div class="card panel">
        <div class="panel-head"><h3>Crear usuario</h3><span class="muted">La promotora entra con su correo y esta contraseña inicial; el portal le pide cambiarla en su primer ingreso.</span></div>
        <div class="u-grid">
          <div class="field"><label for="uNombre">Nombre completo</label><input id="uNombre" maxlength="80" placeholder="Ej. Sheyla Borjas"></div>
          <div class="field"><label for="uEmail">Correo personal</label><input id="uEmail" type="email" placeholder="nombre@gmail.com"></div>
          <div class="field"><label for="uClave">Contraseña inicial</label><input id="uClave" type="text" autocomplete="off" placeholder="Mínimo 8 caracteres"></div>
        </div>
        <div class="field"><label>Acceso a campañas</label>${campPicker("uCamps", ["sodimac"])}</div>
        <div class="field"><label>Tiendas de referencia <span class="muted">(puede registrar en cualquiera; estas aparecen primero)</span></label>${tiendasPicker("uTiendas", [])}</div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="btn btn-primary" id="uCrear">Crear usuario</button><span class="u-msg ${msg.startsWith("✓") ? "ok" : "bad"}" id="uMsg">${esc(msg)}</span></div>
      </div>

      <div class="card panel">
        <div class="panel-head"><h3>Promotoras con acceso</h3><span class="muted">Desactivar cierra su acceso sin borrar lo que registró.</span></div>
        ${loading ? '<div class="empty">Cargando…</div>' : err ? `<div class="alert alert-error">${esc(err)}</div>` : ""}
        <div class="table-wrap"><table class="ind-table">
          <thead><tr><th>Nombre</th><th>Correo</th><th>Campañas</th><th>Tiendas de referencia</th><th>Estado</th><th>Último ingreso</th><th>Acciones</th></tr></thead>
          <tbody>${rows.map((r) => r.user_id === editId ? `
            <tr class="u-edit"><td colspan="7">
              <div class="u-grid"><div class="field"><label for="eNombre">Nombre</label><input id="eNombre" maxlength="80" value="${esc(r.nombre)}"></div></div>
              <div class="field"><label>Acceso a campañas</label>${campPicker("eCamps", r.campanas || ["sodimac"])}</div>
              <div class="field"><label>Tiendas de referencia</label>${tiendasPicker("eTiendas", r.tiendas || [])}</div>
              <div class="u-acts"><button class="btn btn-primary" data-save="${esc(r.user_id)}">Guardar</button><button class="btn btn-ghost" data-cancel>Cancelar</button></div>
            </td></tr>` : `
            <tr><td><strong>${esc(r.nombre)}</strong></td><td>${esc(r.email)}</td>
              <td class="small">${esc(campTxt(r.campanas))}</td>
              <td class="muted small">${esc((r.tiendas || []).map(corto).join(" · ") || "—")}</td>
              <td>${estado(r)}</td><td class="muted small">${esc(fDT(r.ultimo_ingreso))}</td>
              <td><div class="u-acts">
                <button class="btn btn-ghost" data-edit="${esc(r.user_id)}">Editar</button>
                <button class="btn btn-ghost" data-reset="${esc(r.user_id)}">Restablecer contraseña</button>
                ${r.activo ? `<button class="btn btn-ghost" data-off="${esc(r.user_id)}">Desactivar</button>` : `<button class="btn btn-ghost" data-on="${esc(r.user_id)}">Reactivar</button>`}
              </div></td></tr>`).join("") || (loading ? "" : '<tr><td colspan="7" class="muted">Aún no hay usuarios.</td></tr>')}
          </tbody></table></div>
      </div>`;
    bind();
  }

  function setMsg(t) { msg = t; const m = el.querySelector("#uMsg"); if (m) { m.textContent = t; m.className = "u-msg " + (t.startsWith("✓") ? "ok" : "bad"); } }

  function bind() {
    el.querySelector("#uCrear").onclick = async (e) => {
      const nombre = el.querySelector("#uNombre").value.trim(), email = el.querySelector("#uEmail").value.trim(), clave = el.querySelector("#uClave").value;
      if (nombre.length < 2 || !email || clave.length < 8) { setMsg("Completa nombre, correo y una contraseña inicial de 8 caracteres o más."); return; }
      e.target.disabled = true; setMsg("Creando…");
      try {
        const campanas = picked("uCamps");
        if (!campanas.length) { setMsg("Marca al menos una campaña."); e.target.disabled = false; return; }
        await call({ accion: "crear", nombre, email, clave, tiendas: picked("uTiendas"), campanas });
        msg = `✓ Usuario creado para ${nombre}. Compártele su correo y la contraseña inicial por un medio privado.`;
        await load();
      } catch (er) { setMsg(er.message); e.target.disabled = false; }
    };
    el.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = () => { editId = b.dataset.edit; render(); }));
    el.querySelectorAll("[data-cancel]").forEach((b) => (b.onclick = () => { editId = null; render(); }));
    el.querySelectorAll("[data-save]").forEach((b) => (b.onclick = async () => {
      const campanas = picked("eCamps");
      if (!campanas.length) { alert("Marca al menos una campaña."); return; }
      b.disabled = true;
      try { await call({ accion: "editar", user_id: b.dataset.save, nombre: el.querySelector("#eNombre").value, tiendas: picked("eTiendas"), campanas }); editId = null; msg = "✓ Cambios guardados."; await load(); }
      catch (er) { b.disabled = false; alert(er.message); }
    }));
    el.querySelectorAll("[data-reset]").forEach((b) => (b.onclick = async () => {
      const r = rows.find((x) => x.user_id === b.dataset.reset);
      const clave = prompt(`Nueva contraseña temporal para ${r.nombre} (mínimo 8 caracteres). Al entrar, el portal le pedirá cambiarla:`);
      if (clave == null) return;
      if (clave.length < 8) { alert("Debe tener al menos 8 caracteres."); return; }
      b.disabled = true;
      try { await call({ accion: "restablecer", user_id: r.user_id, clave }); msg = `✓ Contraseña de ${r.nombre} restablecida.`; await load(); }
      catch (er) { b.disabled = false; alert(er.message); }
    }));
    el.querySelectorAll("[data-off],[data-on]").forEach((b) => (b.onclick = async () => {
      const on = !!b.dataset.on, id = b.dataset.on || b.dataset.off, r = rows.find((x) => x.user_id === id);
      if (!on && !confirm(`¿Desactivar el acceso de ${r.nombre}? Sus registros se conservan.`)) return;
      b.disabled = true;
      try { await call({ accion: on ? "activar" : "desactivar", user_id: id }); msg = `✓ ${r.nombre} ${on ? "reactivada" : "desactivada"}.`; await load(); }
      catch (er) { b.disabled = false; alert(er.message); }
    }));
  }

  window.UsuariosAdmin = {
    mount(node) { el = node; },
    show() { if (!rows.length && !loading) load(); else render(); },
  };
})();
