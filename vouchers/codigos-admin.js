// =====================================================================
//  Panel · Códigos de barra: catálogo EAN-13 que las promotoras muestran
//  en caja. Editar, agregar, activar/desactivar, ordenar y ver usos.
//  Tablas: codigos_productos, codigos_usos
// =====================================================================
(function () {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let el = null, P = [], U = {}, loaded = false, loading = false, err = "", msg = "";
  const st = { q: "", lin: "", edit: null, form: null };
  const sb = () => API.client();

  async function load() {
    loading = true; render();
    try {
      const desde = new Date(Date.now() - 30 * 86400000).toISOString();
      const [p, u] = await Promise.all([
        sb().from("codigos_productos").select("*").order("orden"),
        sb().from("codigos_usos").select("producto_id,cantidad").gte("fecha", desde),
      ]);
      if (p.error) throw p.error;
      P = p.data || []; U = {};
      (u.data || []).forEach((x) => { U[x.producto_id] = (U[x.producto_id] || 0) + 1; });
      loaded = true; err = "";
    } catch (e) { err = "No se pudo cargar el catálogo: " + (e.message || e); }
    loading = false; render();
  }

  const lineas = () => [...new Set(P.map((p) => p.linea))];
  function vacio() { const last = P[P.length - 1]; return { nombre: "", linea: st.lin || (last ? last.linea : ""), tamano: "", ean: "", color: (P.find((p) => p.linea === (st.lin || (last && last.linea))) || {}).color || "#c9c3cf", activo: true }; }

  function formHtml() {
    const f = st.form; if (!f) return `<h3 style="margin:0 0 6px">Editar producto</h3><div class="muted">Elige "Editar" en la tabla o pulsa "+ Agregar producto".</div>`;
    const v = EAN13.valido(f.ean), largo = (f.ean || "").length;
    const dup = v && P.find((p) => p.ean === f.ean && p.id !== st.edit);
    const m = !f.ean ? ["Escribe o pega los 13 dígitos del código de la lata.", "muted"] : largo < 13 ? [`Faltan dígitos (${largo} de 13).`, "muted"] : !v ? ["✗ El último dígito no cuadra: revisa el código.", "bad"] : dup ? [`✗ Ese código ya está en el catálogo (${dup.linea} ${dup.tamano}).`, "bad"] : ["✓ Código válido (dígito verificador correcto)", "ok"];
    return `<div class="small" style="font-weight:800;color:#74119e;text-transform:uppercase;letter-spacing:.05em">${st.edit ? "Editar producto" : "Nuevo producto"}</div>
      <h3 style="margin:2px 0 12px">${st.edit ? esc(f.linea + " · " + f.tamano) : "Agregar al catálogo"}</h3>
      <div class="field"><label for="cfNom">Nombre que ve la promotora</label><input id="cfNom" maxlength="120" value="${esc(f.nombre)}" placeholder="Ej. Adhesivo para PVC Afix Medium Azul lata x 4 onz"></div>
      <div class="cf-g2">
        <div class="field"><label for="cfLin">Línea</label><input id="cfLin" list="cfLineas" maxlength="60" value="${esc(f.linea)}" placeholder="Ej. Medium Azul"><datalist id="cfLineas">${lineas().map((l) => `<option value="${esc(l)}">`).join("")}</datalist></div>
        <div class="field"><label for="cfTam">Tamaño</label><input id="cfTam" maxlength="20" value="${esc(f.tamano)}" placeholder="Ej. 4 oz"></div>
      </div>
      <div class="field"><label for="cfEan">Código EAN-13 (13 dígitos)</label><input id="cfEan" inputmode="numeric" maxlength="13" value="${esc(f.ean)}" class="cf-ean ${m[1]}"></div>
      <div class="small cf-msg ${m[1]}" id="cfMsg">${esc(m[0])}</div>
      <div class="cf-prev"><div class="small muted" style="font-weight:700;margin-bottom:6px">Vista previa (así se verá en caja)</div><div id="cfBar">${v ? EAN13.svg(f.ean, { height: 90 }) + `<div class="cf-dig">${esc(EAN13.digitos(f.ean))}</div>` : '<div class="muted small" style="text-align:center;padding:24px 0">El código aparecerá cuando sea válido.</div>'}</div></div>
      <div class="cf-g2" style="align-items:end">
        <div class="field"><label for="cfCol">Color de la lata (para reconocerla)</label><input id="cfCol" type="color" value="${esc(f.color)}" style="height:44px;padding:2px 4px"></div>
        <label class="cf-act"><input type="checkbox" id="cfAct"${f.activo ? " checked" : ""}> Activo (visible para las promotoras)</label>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:4px"><button class="btn btn-primary" id="cfSave"${v && !dup ? "" : " disabled"}>Guardar</button><button class="btn btn-ghost" id="cfCancel">Cancelar</button></div>`;
  }

  function render() {
    if (!el) return;
    if (!loaded) { el.innerHTML = `<div class="card panel" style="margin-top:-36px"><div class="empty">${loading ? "Cargando catálogo…" : esc(err)}</div></div>`; return; }
    const q = st.q.toLowerCase();
    const F = P.filter((p) => (!st.lin || p.linea === st.lin) && (!q || (p.nombre + " " + p.ean + " " + p.linea + " " + p.tamano).toLowerCase().includes(q)));
    const usosTot = Object.values(U).reduce((a, x) => a + x, 0);
    el.innerHTML = `
      <style>
        .cf-g2{display:grid;grid-template-columns:1.3fr 1fr;gap:10px}
        .cf-ean{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:18px!important;letter-spacing:1px}
        .cf-ean.ok{border-color:#1f8a4c!important}.cf-ean.bad{border-color:#c93f3f!important}
        .cf-msg{font-weight:700;margin:-4px 0 10px}.cf-msg.ok{color:#1f7a45}.cf-msg.bad{color:#b42f2f}.cf-msg.muted{color:var(--muted)}
        .cf-prev{border:1px solid #f0ecf3;border-radius:10px;padding:10px;margin-bottom:10px;background:#fff}
        .cf-dig{text-align:center;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:18px;font-weight:700;letter-spacing:2px;margin-top:2px}
        .cf-act{display:flex;gap:8px;align-items:center;font-weight:700;font-size:14px;min-height:44px;margin:0 0 10px}
        .cf-act input{width:20px!important;height:20px!important;min-height:0!important;margin:0;accent-color:#74119e}
        .cf-dot{display:inline-block;width:11px;height:11px;border-radius:50%;border:1px solid rgba(0,0,0,.18);margin-right:6px;vertical-align:-1px}
        .cf-ord{display:flex;gap:4px}.cf-ord button,.cf-acts button{min-height:34px;padding:0 9px;font-size:13px}
        .cf-acts{display:flex;gap:6px;flex-wrap:wrap}
        .cf-mono{font-family:ui-monospace,Menlo,Consolas,monospace;font-weight:700;letter-spacing:.5px;white-space:nowrap}
        .cf-row-sel td{background:#faf6fc}
        .cf-two{display:flex;gap:16px;flex-wrap:wrap;align-items:flex-start}
        .cf-two>.card{min-width:0}
      </style>
      <div class="kpis">
        <div class="card kpi"><div class="lbl">Productos</div><div class="val">${P.length}</div></div>
        <div class="card kpi accent"><div class="lbl">Activos (visibles)</div><div class="val">${P.filter((p) => p.activo).length}</div></div>
        <div class="card kpi"><div class="lbl">Líneas</div><div class="val">${lineas().length}</div></div>
        <div class="card kpi"><div class="lbl">Mostrados en caja</div><div class="val">${usosTot}</div><div class="sub">últimos 30 días</div></div>
      </div>
      ${msg ? `<div class="small" style="margin:-6px 0 12px;font-weight:700;color:${msg.startsWith("✓") ? "#1f7a45" : "#b42f2f"}">${esc(msg)}</div>` : ""}
      <div class="cf-two">
        <div class="card panel" style="flex:999 1 620px">
          <div class="panel-head"><h3>Catálogo de códigos de barra</h3><span class="muted">Lo que cambies aquí les llega a las promotoras al instante</span></div>
          <div class="ind-toolbar" style="margin-bottom:10px">
            <div class="field"><label for="cfQ">Buscar</label><input id="cfQ" value="${esc(st.q)}" placeholder="Nombre o código"></div>
            <div class="field"><label for="cfFl">Línea</label><select id="cfFl"><option value="">Todas</option>${lineas().map((l) => `<option${st.lin === l ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></div>
            <div class="spacer"></div>
            <button class="btn btn-ghost" id="cfCsv">Exportar (CSV)</button>
            <button class="btn btn-primary" id="cfNew">+ Agregar producto</button>
          </div>
          <div class="table-wrap"><table class="ind-table">
            <thead><tr><th>Orden</th><th>Producto</th><th>Línea</th><th>Tamaño</th><th>EAN-13</th><th class="num">Usos 30 d</th><th>Estado</th><th>Acciones</th></tr></thead>
            <tbody>${F.map((p) => { const i = P.indexOf(p); return `<tr class="${st.edit === p.id ? "cf-row-sel" : ""}">
              <td><div class="cf-ord"><button class="btn btn-ghost" data-up="${esc(p.id)}" aria-label="Subir"${i === 0 ? " disabled" : ""}>↑</button><button class="btn btn-ghost" data-dn="${esc(p.id)}" aria-label="Bajar"${i === P.length - 1 ? " disabled" : ""}>↓</button></div></td>
              <td><strong>${esc(p.nombre)}</strong></td>
              <td class="nowrap"><span class="cf-dot" style="background:${esc(p.color)}"></span>${esc(p.linea)}</td>
              <td class="nowrap">${esc(p.tamano)}</td>
              <td class="cf-mono">${esc(p.ean)}</td>
              <td class="num">${U[p.id] || 0}</td>
              <td>${p.activo ? '<span class="pill ok">Activo</span>' : '<span class="pill muted">Oculto</span>'}</td>
              <td><div class="cf-acts"><button class="btn btn-ghost" data-ed="${esc(p.id)}">Editar</button><button class="btn btn-ghost" data-tg="${esc(p.id)}">${p.activo ? "Ocultar" : "Activar"}</button></div></td></tr>`; }).join("") || '<tr><td colspan="8" class="muted">Sin productos con ese filtro.</td></tr>'}</tbody>
          </table></div>
        </div>
        <div class="card panel" style="flex:1 1 340px;${st.form ? "border:2px solid #74119e" : ""}" id="cfForm">${formHtml()}</div>
      </div>`;
    bind();
  }

  function leer() {
    const q = (s) => el.querySelector(s);
    if (!st.form || !q("#cfNom")) return;
    st.form = { ...st.form, nombre: q("#cfNom").value.trim(), linea: q("#cfLin").value.trim(), tamano: q("#cfTam").value.trim(), ean: q("#cfEan").value.replace(/\D/g, "").slice(0, 13), color: q("#cfCol").value, activo: q("#cfAct").checked };
  }

  async function guardar(cambios, id) {
    const r = id ? await sb().from("codigos_productos").update(cambios).eq("id", id) : await sb().from("codigos_productos").insert(cambios);
    if (r.error) throw r.error;
  }

  function bind() {
    const q = (s) => el.querySelector(s);
    q("#cfQ").oninput = (e) => { st.q = e.target.value; const pos = e.target.selectionStart; render(); const i = q("#cfQ"); i.focus(); i.setSelectionRange(pos, pos); };
    q("#cfFl").onchange = (e) => { st.lin = e.target.value; render(); };
    q("#cfNew").onclick = () => { st.edit = null; st.form = vacio(); msg = ""; render(); q("#cfForm").scrollIntoView({ behavior: "smooth", block: "nearest" }); };
    el.querySelectorAll("[data-ed]").forEach((b) => (b.onclick = () => { const p = P.find((x) => x.id === b.dataset.ed); st.edit = p.id; st.form = { nombre: p.nombre, linea: p.linea, tamano: p.tamano, ean: p.ean, color: p.color, activo: p.activo }; msg = ""; render(); q("#cfForm").scrollIntoView({ behavior: "smooth", block: "nearest" }); }));
    el.querySelectorAll("[data-tg]").forEach((b) => (b.onclick = async () => {
      const p = P.find((x) => x.id === b.dataset.tg); b.disabled = true;
      try { await guardar({ activo: !p.activo }, p.id); msg = `✓ ${p.linea} ${p.tamano} ${p.activo ? "oculto para las promotoras" : "activo otra vez"}.`; await load(); }
      catch (e) { b.disabled = false; alert("No se pudo cambiar: " + e.message); }
    }));
    const mover = async (id, d) => {
      const i = P.findIndex((x) => x.id === id), j = i + d; if (j < 0 || j >= P.length) return;
      const arr = P.slice(); [arr[i], arr[j]] = [arr[j], arr[i]];
      try { await Promise.all(arr.map((p, k) => (p.orden !== (k + 1) * 10 ? guardar({ orden: (k + 1) * 10 }, p.id) : null))); await load(); }
      catch (e) { alert("No se pudo ordenar: " + e.message); }
    };
    el.querySelectorAll("[data-up]").forEach((b) => (b.onclick = () => mover(b.dataset.up, -1)));
    el.querySelectorAll("[data-dn]").forEach((b) => (b.onclick = () => mover(b.dataset.dn, 1)));
    q("#cfCsv").onclick = () => {
      const lines = [["Orden", "Producto", "Línea", "Tamaño", "EAN-13", "Activo", "Usos 30 días"], ...P.map((p, k) => [k + 1, p.nombre, p.linea, p.tamano, "'" + p.ean, p.activo ? "Sí" : "No", U[p.id] || 0])];
      const txt = "\ufeff" + lines.map((l) => l.map((x) => `"${String(x ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt], { type: "text/csv;charset=utf-8" })); a.download = "codigos-de-barra.csv"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    if (!st.form) return;
    const live = () => { leer(); const pos = q("#cfEan").selectionStart; q("#cfForm").innerHTML = formHtml(); bindForm(); const i = q("#cfEan"); i.focus(); i.setSelectionRange(pos, pos); };
    function bindForm() {
      q("#cfEan").oninput = live;
      q("#cfCancel").onclick = () => { st.form = null; st.edit = null; render(); };
      q("#cfSave").onclick = async (e) => {
        leer(); const f = st.form;
        if (f.nombre.length < 3 || f.linea.length < 2 || !f.tamano) { alert("Completa nombre, línea y tamaño."); return; }
        e.target.disabled = true;
        const datos = { nombre: f.nombre, linea: f.linea, tamano: f.tamano, ean: f.ean, color: f.color, activo: f.activo };
        if (!st.edit) { const misma = P.filter((p) => p.linea === f.linea); datos.orden = misma.length ? Math.max(...misma.map((p) => p.orden)) + 1 : (P.length + 1) * 10; }
        try { await guardar(datos, st.edit); msg = `✓ ${f.linea} ${f.tamano} ${st.edit ? "actualizado" : "agregado al catálogo"}.`; st.form = null; st.edit = null; await load(); }
        catch (er) { e.target.disabled = false; alert("No se pudo guardar: " + (er.message || er)); }
      };
    }
    bindForm();
  }

  window.CodigosAdmin = { mount(c) { el = c; }, show() { if (!loading) load(); } };
})();
