// =====================================================================
//  Panel · Precios Caquetá (adhesivos de calzado)
//  Semana (viernes) × lugar: Afix vs Tekno/Hacsa/Ultragum/Pegsa/Otros,
//  historial, comparativo entre viernes y registro de llenados.
//  Tablas: caq_config, caq_precios, caq_equiv, caq_registro
// =====================================================================
(function () {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (n) => (n > 0 ? "S/ " + n.toFixed(2) : "—");
  const pct = (d) => (d > 0 ? "+" : "") + Math.round(d * 100) + "%";
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());
  const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const viernesDe = (iso) => { const dow = new Date(iso + "T12:00:00Z").getUTCDay(); return addDays(iso, -((dow - 5 + 7) % 7)); };
  const fCorto = (iso) => new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(iso + "T12:00:00Z"));
  const fLargo = (iso) => "Viernes " + fCorto(iso);
  const fDT = (s) => new Date(s).toLocaleString("es-PE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Lima" });
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const COLORS = { afix: "#74119e", tekno: "#2f6fd6", hacsa: "#d4a72c", ultragum: "#1f8a4c", pegsa: "#c93f3f", otros: "#6b6274" };
  const colorOf = (id, i) => COLORS[id] || ["#0e9aa7", "#f07a1a", "#8a5a44", "#444"][i % 4];
  const WEEKS_BACK = 16;

  let el = null, loaded = false, loading = false, err = "";
  let CFG = null, P = [], EQ = {}, REG = [];
  const st = { sem: viernesDe(hoy), cmp: "", lug: "__all", lin: "", soloDatos: true, prod: "", cfgOpen: false, regMax: 30 };
  const sb = () => API.client();

  async function reload() {
    loading = true; err = ""; render();
    try {
      const desde = addDays(viernesDe(hoy), -7 * WEEKS_BACK);
      const [c, p, e, r] = await Promise.all([
        sb().from("caq_config").select("*").eq("id", 1).maybeSingle(),
        sb().from("caq_precios").select("semana,lugar,producto,p,n,otros_marca,ejecutivo,actualizado,copiado").gte("semana", desde),
        sb().from("caq_equiv").select("producto,n,om,hist,updated_at"),
        sb().from("caq_registro").select("id,fecha,semana,lugar,producto,p,ejecutivo").order("fecha", { ascending: false }).limit(300),
      ]);
      for (const q of [c, p, e, r]) if (q.error) throw q.error;
      CFG = c.data || { productos: [], marcas: [], mercados: [] };
      CFG.mercados = (CFG.mercados || []).slice().sort((a, b) => (a.orden || 0) - (b.orden || 0));
      P = p.data || []; EQ = {}; (e.data || []).forEach((x) => (EQ[x.producto] = x)); REG = r.data || [];
      const conDatos = [...new Set(P.map((x) => x.semana))].sort().reverse();
      if (!P.some((x) => x.semana === st.sem) && conDatos.length) st.sem = conDatos[0];
      if (!st.cmp || st.cmp >= st.sem) st.cmp = conDatos.find((w) => w < st.sem) || addDays(st.sem, -7);
      loaded = true;
    } catch (er) { err = "No se pudieron cargar los precios de Caquetá: " + (er.message || er); }
    loading = false; render();
  }

  // Precio de un producto/marca en una semana; "__all" = promedio de todos los lugares con dato
  function precio(sem, lug, prod, m) {
    const vals = P.filter((r) => r.semana === sem && r.producto === prod && (lug === "__all" || r.lugar === lug)).map((r) => (r.p || {})[m]).filter((v) => v > 0);
    return vals.length ? avg(vals) : null;
  }
  const lugNombre = (id) => (id === "__all" ? "Todos los lugares (promedio)" : id === "todos" ? "Referencia general" : (CFG.mercados.find((m) => m.id === id) || {}).nombre || id);
  const nombreEq = (prod, m, sem) => {
    const r = P.find((x) => x.semana === sem && x.producto === prod && (st.lug === "__all" || x.lugar === st.lug) && x.n && x.n[m]);
    return (r && r.n[m]) || (EQ[prod] && EQ[prod].n && EQ[prod].n[m]) || "";
  };

  const omEq = (prod, sem) => {
    const r = P.find((x) => x.semana === sem && x.producto === prod && (st.lug === "__all" || x.lugar === st.lug) && x.otros_marca);
    return (r && r.otros_marca) || (EQ[prod] && EQ[prod].om) || "";
  };

  function compute(sem) {
    const comp = CFG.marcas || [];
    return CFG.productos.filter((p) => !st.lin || p.linea === st.lin).map((p) => {
      const afix = precio(sem, st.lug, p.id, "afix");
      const cells = comp.map((m) => ({ m, v: precio(sem, st.lug, p.id, m.id) }));
      const cv = cells.map((c) => c.v).filter((v) => v > 0);
      const prom = avg(cv), min = cv.length ? Math.min(...cv) : null;
      return { p, afix, cells, prom, min, gap: afix > 0 && prom > 0 ? afix / prom - 1 : null, has: afix > 0 || cv.length > 0 };
    });
  }

  function badge(afix, c) {
    if (!(afix > 0 && c > 0)) return "";
    const d = (c - afix) / afix;
    if (d < -0.05) return `<span class="pill bad" title="Más barato que Afix">▼ ${Math.abs(Math.round(d * 100))}%</span>`;
    if (d > 0.05) return `<span class="pill ok" title="Más caro que Afix">▲ ${Math.round(d * 100)}%</span>`;
    return '<span class="pill muted" title="±5%">≈</span>';
  }

  // Gráfico de líneas SVG
  function lineChart(series, labels, opt = {}) {
    const W = 900, H = opt.h || 280, L = 66, R = 14, T = 14, B = 30;
    const all = series.flatMap((s) => s.v.filter((v) => v != null));
    if (opt.base != null) all.push(opt.base);
    if (!all.length || labels.length < 1) return '<div class="empty">Aún no hay suficientes viernes con datos para graficar.</div>';
    let lo = Math.min(...all), hi = Math.max(...all); if (hi === lo) { hi += 1; lo -= 1; }
    const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
    const x = (i) => L + (labels.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (labels.length - 1));
    const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    let g = "";
    for (let k = 0; k <= 4; k++) { const v = lo + ((hi - lo) * k) / 4; g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#eee8f2"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#6b6274">${esc(opt.fmt ? opt.fmt(v) : v.toFixed(0))}</text>`; }
    if (opt.base != null) g += `<line x1="${L}" x2="${W - R}" y1="${y(opt.base)}" y2="${y(opt.base)}" stroke="#74119e" stroke-dasharray="5 4" stroke-width="1.5"/><text x="${L + 6}" y="${y(opt.base) - 6}" text-anchor="start" font-size="11" font-weight="700" fill="#74119e">${esc(opt.baseLbl || "")}</text>`;
    labels.forEach((l, i) => { if (labels.length <= 10 || i % Math.ceil(labels.length / 10) === 0) g += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#6b6274">${esc(l)}</text>`; });
    series.forEach((s) => {
      let d = "", pen = false;
      s.v.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1) + " "; pen = true; });
      g += `<path d="${d}" fill="none" stroke="${s.c}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;
      s.v.forEach((v, i) => { if (v != null) g += `<circle cx="${x(i)}" cy="${y(v)}" r="3.4" fill="#fff" stroke="${s.c}" stroke-width="2"><title>${esc(s.n)} · ${esc(labels[i])}: ${esc(opt.fmt ? opt.fmt(v) : v.toFixed(1))}</title></circle>`; });
    });
    const legend = series.map((s) => `<span><i style="background:${s.c}"></i>${esc(s.n)}</span>`).join("");
    return `<svg viewBox="0 0 ${W} ${H}" class="caq-chart" role="img">${g}</svg><div class="caq-legend">${legend}</div>`;
  }

  function histHtml() {
    const weeks = [...new Set(P.filter((r) => st.lug === "__all" || r.lugar === st.lug).map((r) => r.semana))].sort().slice(-12);
    const comp = CFG.marcas || [];
    // Índice: precio competidor / precio Afix × 100, promedio de productos con ambos precios
    const series = comp.map((m, i) => ({ n: m.nombre, c: colorOf(m.id, i), v: weeks.map((w) => {
      const r = CFG.productos.map((p) => { const a = precio(w, st.lug, p.id, "afix"), c = precio(w, st.lug, p.id, m.id); return a > 0 && c > 0 ? (c / a) * 100 : null; }).filter((v) => v != null);
      return r.length ? avg(r) : null;
    }) })).filter((s) => s.v.some((v) => v != null));
    const prods = CFG.productos.filter((p) => P.some((r) => r.producto === p.id));
    if (!st.prod || !prods.some((p) => p.id === st.prod)) st.prod = (prods[0] || {}).id || "";
    const pSeries = st.prod ? [{ id: "afix", nombre: "Afix" }, ...comp].map((m, i) => ({ n: m.nombre, c: colorOf(m.id, i), v: weeks.map((w) => precio(w, st.lug, st.prod, m.id)) })).filter((s) => s.v.some((v) => v != null)) : [];
    return `
      <div class="card panel">
        <div class="panel-head"><h3>Historial · precio de la competencia vs Afix</h3><span class="muted">Afix = 100. Bajo 100: la marca está más barata que Afix · ${esc(lugNombre(st.lug))}</span></div>
        ${series.length ? lineChart(series, weeks.map(fCorto), { base: 100, baseLbl: "Afix = 100", fmt: (v) => v.toFixed(0) }) : '<div class="empty">Se necesita al menos un viernes con precio de Afix y de la competencia.</div>'}
      </div>
      <div class="card panel">
        <div class="panel-head"><h3>Evolución por producto</h3>
          <select id="cqProd" class="caq-sel">${prods.map((p) => `<option value="${esc(p.id)}"${p.id === st.prod ? " selected" : ""}>${esc(p.nombre)}</option>`).join("") || "<option>Sin datos</option>"}</select></div>
        ${pSeries.length ? lineChart(pSeries, weeks.map(fCorto), { fmt: (v) => "S/ " + v.toFixed(2) }) : '<div class="empty">Sin precios registrados para este producto.</div>'}
        ${st.prod && EQ[st.prod] && (EQ[st.prod].hist || []).length ? `<div class="small muted" style="margin-top:8px">Nombres equivalentes anteriores: ${(EQ[st.prod].hist || []).slice(-3).reverse().map((h) => esc(Object.entries(h.n || {}).map(([k, v]) => `${k}: ${v}`).join(" · ") + (h.om ? ` · otros: ${h.om}` : "")) + ` <span class="muted">(hasta ${esc(fDT(h.hasta))})</span>`).join(" | ")}</div>` : ""}
      </div>`;
  }

  function cambiosHtml(cur) {
    if (!st.cmp) return "";
    const prev = compute(st.cmp);
    const out = [];
    cur.forEach((r, i) => {
      const o = prev[i];
      [["afix", "Afix", r.afix, o.afix], ...r.cells.map((c, j) => [c.m.id, c.m.nombre, c.v, o.cells[j].v])].forEach(([id, n, a, b]) => {
        if (a > 0 && b > 0 && Math.abs(a - b) / b >= 0.01) out.push({ p: r.p, n, id, a, b, d: (a - b) / b });
      });
    });
    out.sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
    return `<div class="card panel">
      <div class="panel-head"><h3>Cambios de precio · ${esc(fLargo(st.sem))} vs ${esc(fLargo(st.cmp))}</h3><span class="muted">Variaciones de 1% o más · ${esc(lugNombre(st.lug))}</span></div>
      ${out.length ? `<div class="table-wrap"><table class="ind-table"><thead><tr><th>Producto</th><th>Marca</th><th class="num">${esc(fCorto(st.cmp))}</th><th class="num">${esc(fCorto(st.sem))}</th><th class="num">Variación</th></tr></thead><tbody>
        ${out.slice(0, 60).map((x) => `<tr><td>${esc(x.p.nombre)}</td><td><strong${x.id === "afix" ? ' style="color:#74119e"' : ""}>${esc(x.n)}</strong></td><td class="num">${money(x.b)}</td><td class="num"><b>${money(x.a)}</b></td><td class="num"><span class="pill ${x.d > 0 ? "warn" : "ok"}">${x.d > 0 ? "▲" : "▼"} ${pct(x.d)}</span></td></tr>`).join("")}
      </tbody></table></div>` : '<div class="empty">Sin cambios de precio entre estos dos viernes (o falta información en alguno).</div>'}
    </div>`;
  }

  function registroHtml() {
    const R = REG.filter((r) => st.lug === "__all" || r.lugar === st.lug);
    const name = (id) => (CFG.productos.find((p) => p.id === id) || {}).nombre || id;
    // Agrupa ediciones seguidas del mismo producto (se guarda al escribir)
    const seen = new Set(), rows = [];
    for (const r of R) { const k = r.semana + r.lugar + r.producto + r.ejecutivo; if (seen.has(k)) continue; seen.add(k); rows.push(r); }
    const shown = rows.slice(0, st.regMax);
    return `<div class="card panel">
      <div class="panel-head"><h3>Registro de llenados</h3><span class="muted">Último cambio de cada producto por persona, viernes y lugar</span></div>
      ${shown.length ? `<div class="table-wrap"><table class="ind-table"><thead><tr><th>Fecha</th><th>Quién</th><th>Viernes</th><th>Lugar</th><th>Producto</th><th class="num">Afix</th><th class="num">Marcas con precio</th></tr></thead><tbody>
        ${shown.map((r) => `<tr><td class="nowrap small">${esc(fDT(r.fecha))}</td><td>${esc(r.ejecutivo || "—")}</td><td class="nowrap">${esc(fCorto(r.semana))}</td><td>${esc(lugNombre(r.lugar))}</td><td>${esc(name(r.producto))}</td><td class="num">${money((r.p || {}).afix)}</td><td class="num">${Object.keys(r.p || {}).filter((k) => k !== "afix" && r.p[k] > 0).length}</td></tr>`).join("")}
      </tbody></table></div>${rows.length > shown.length ? `<div style="text-align:center;margin-top:12px"><button class="btn btn-ghost" id="cqMore">Ver más</button></div>` : ""}` : '<div class="empty">Aún no hay llenados registrados.</div>'}
    </div>`;
  }

  function cfgHtml() {
    return `<details class="card panel caq-cfg"${st.cfgOpen ? " open" : ""}><summary><h3 style="display:inline">Columnas, mercados y productos</h3> <span class="muted small">· solo administradores</span></summary>
      <div class="caq-cfg-in">
        <div><div class="caq-sub">Nombre de las columnas de competencia</div>${(CFG.marcas || []).map((m, i) => `<div class="field"><input data-cm="${i}" value="${esc(m.nombre)}" maxlength="30"></div>`).join("")}</div>
        <div><div class="caq-sub">Mercados (en orden de ruta)</div>${CFG.mercados.map((m, i) => `<div class="field"><input data-cmk="${i}" value="${esc(m.nombre)}" maxlength="50"></div>`).join("")}</div>
        <div><div class="caq-sub">Agregar producto</div>
          <div class="field"><input id="cqNC" placeholder="Código" maxlength="20"></div>
          <div class="field"><input id="cqNN" placeholder="Nombre del producto" maxlength="90"></div>
          <div class="field"><select id="cqNL">${[...new Set(CFG.productos.map((p) => p.linea))].map((l) => `<option>${esc(l)}</option>`).join("")}</select></div>
        </div>
      </div>
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="btn btn-primary" id="cqSaveCfg">Guardar cambios</button><span class="small muted" id="cqCfgMsg">Cambiar un nombre no borra precios ya registrados.</span></div>
    </details>`;
  }

  function render() {
    if (!el) return;
    if (!loaded) { el.innerHTML = `<div class="card panel"><div class="empty">${loading ? "Cargando precios de Caquetá…" : esc(err)}</div></div>`; return; }
    const cur = compute(st.sem), comp = CFG.marcas || [];
    const vis = st.soloDatos ? cur.filter((r) => r.has) : cur;
    const conAfix = cur.filter((r) => r.afix > 0).length;
    const alertas = cur.flatMap((r) => r.cells.filter((c) => r.afix > 0 && c.v > 0 && c.v < r.afix * 0.95).map((c) => ({ r, c })));
    const gaps = cur.map((r) => r.gap).filter((g) => g != null);
    const idx = gaps.length ? avg(gaps) : null;
    const regSem = REG.filter((r) => r.semana === st.sem && (st.lug === "__all" || r.lugar === st.lug));
    const ult = regSem[0];
    const weeks = [...new Set([...P.map((r) => r.semana), viernesDe(hoy)])].sort().reverse();
    const lugares = [{ id: "__all", nombre: "Todos los lugares (promedio)" }, { id: "todos", nombre: "Referencia general" }, ...CFG.mercados];
    const llenados = new Set(P.filter((r) => r.semana === st.sem && r.p && r.p.afix > 0).map((r) => r.lugar));

    el.innerHTML = `
      <style>
        .caq-chart{width:100%;height:auto;display:block;max-height:340px}.caq-t td.num{white-space:nowrap}
        .caq-legend{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:12.5px;color:#3b2a45;margin-top:6px}
        .caq-legend i{display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:6px;vertical-align:-1px}
        .caq-sel{height:38px;border:1.5px solid var(--line);border-radius:10px;padding:0 10px;font:inherit;font-size:13.5px;max-width:100%}
        .caq-t td.cmp{min-width:118px}.caq-t .eqn{font-size:11.5px;color:var(--muted);max-width:170px;white-space:normal;line-height:1.25;margin-top:2px}
        .caq-t td.af{background:#faf6fc}.caq-t th.af{color:#74119e}
        .caq-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}.caq-chips button{border:1.5px solid var(--line);background:#fff;color:#74119e;border-radius:999px;padding:6px 11px;font:inherit;font-size:12.5px;font-weight:700;cursor:pointer}.caq-chips button.on{background:#74119e;border-color:#74119e;color:#fff}
        .caq-lug{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.caq-lug span{font-size:12px;border-radius:999px;padding:3px 10px;background:#f0edf2;color:#6b6274;font-weight:700}.caq-lug span.ok{background:#e5f5ec;color:#1f8a4c}
        .caq-cfg summary{cursor:pointer;list-style:none}.caq-cfg summary::-webkit-details-marker{display:none}
        .caq-cfg-in{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px;margin:14px 0}
        .caq-cfg .field{margin-bottom:8px}.caq-cfg .field input,.caq-cfg .field select{height:40px;font-size:14px}
        .caq-sub{font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:#74119e;margin-bottom:8px}
      </style>
      <div class="kpis">
        <div class="card kpi accent"><div class="lbl">Productos con precio Afix</div><div class="val">${conAfix}<small> / ${CFG.productos.length}</small></div><div class="sub">${esc(fLargo(st.sem))}</div></div>
        <div class="card kpi ${idx != null && idx > 0.02 ? "warn" : ""}"><div class="lbl">Afix vs prom. competencia</div><div class="val">${idx == null ? "—" : pct(idx)}</div><div class="sub">${idx == null ? "Faltan precios para comparar" : idx > 0.02 ? "Afix está más caro en promedio" : idx < -0.02 ? "Afix está más barato en promedio" : "A la par del mercado"}</div></div>
        <div class="card kpi warn"><div class="lbl">Competidor más barato</div><div class="val">${alertas.length}</div><div class="sub">casos con 5% o más bajo Afix</div></div>
        <div class="card kpi"><div class="lbl">Último llenado</div><div class="val sm">${ult ? esc(fDT(ult.fecha)) : "—"}</div><div class="sub">${ult ? esc(ult.ejecutivo || "") : "Sin llenados este viernes"}</div></div>
      </div>

      <div class="card panel ind-toolbar">
        <div class="field"><label for="cqSem">Viernes</label><select id="cqSem">${weeks.map((w) => `<option value="${w}"${w === st.sem ? " selected" : ""}>${esc(fLargo(w))}${P.some((r) => r.semana === w) ? "" : " · sin datos"}</option>`).join("")}</select></div>
        <div class="field"><label for="cqCmp">Comparar con</label><select id="cqCmp">${weeks.filter((w) => w < st.sem).map((w) => `<option value="${w}"${w === st.cmp ? " selected" : ""}>${esc(fLargo(w))}</option>`).join("") || `<option value="">—</option>`}</select></div>
        <div class="field"><label for="cqLug">Lugar</label><select id="cqLug">${lugares.map((l) => `<option value="${esc(l.id)}"${l.id === st.lug ? " selected" : ""}>${esc(l.nombre)}</option>`).join("")}</select></div>
        <div class="spacer"></div>
        <button class="btn btn-ghost" id="cqReload">Actualizar</button>
        <button class="btn btn-primary" id="cqCsv">Exportar (CSV)</button>
        <div style="flex-basis:100%"></div>
        <div class="caq-chips" id="cqLin"><button data-l=""${!st.lin ? ' class="on"' : ""}>Todas las líneas</button>${[...new Set(CFG.productos.map((p) => p.linea))].map((l) => `<button data-l="${esc(l)}"${st.lin === l ? ' class="on"' : ""}>${esc(l)}</button>`).join("")}</div>
        <div class="caq-lug" style="flex-basis:100%">${[{ id: "todos", nombre: "Referencia general" }, ...CFG.mercados].map((l) => `<span class="${llenados.has(l.id) ? "ok" : ""}">${llenados.has(l.id) ? "✓" : "○"} ${esc(l.nombre)}</span>`).join("")}</div>
      </div>

      ${alertas.length ? `<div class="alerts"><div class="alert-item bad"><b>▼ Competencia más barata que Afix (5% o más):</b><span>${alertas.slice(0, 12).map((a) => `${esc(a.c.m.nombre)} en ${esc(a.r.p.nombre)}: ${money(a.c.v)} vs ${money(a.r.afix)}`).join(" · ")}${alertas.length > 12 ? ` · y ${alertas.length - 12} más` : ""}</span></div></div>` : ""}

      <div class="card panel">
        <div class="panel-head"><h3>Precios Afix vs competencia · ${esc(fLargo(st.sem))}</h3>
          <label class="small muted" style="display:flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" id="cqSolo"${st.soloDatos ? " checked" : ""} style="width:16px;height:16px;accent-color:#74119e"> Solo productos con precios</label></div>
        <div class="small muted" style="margin:-4px 0 10px">${esc(lugNombre(st.lug))} · ▼ rojo: la marca está más barata que Afix · ▲ verde: más cara · ≈ diferencia menor a 5%</div>
        ${vis.length ? `<div class="table-wrap"><table class="ind-table caq-t">
          <thead><tr><th>Producto</th><th class="num af">Afix</th>${comp.map((m) => `<th class="num">${esc(m.nombre)}</th>`).join("")}<th class="num">Prom. competencia</th><th class="num">Afix vs prom.</th></tr></thead>
          <tbody>${vis.map((r) => `<tr><td><strong>${esc(r.p.nombre)}</strong><div class="small muted">${esc(r.p.codigo || "")} · ${esc(r.p.linea)}</div></td>
            <td class="num af"><b>${money(r.afix)}</b></td>
            ${r.cells.map((c) => { const nm = [c.m.libre ? omEq(r.p.id, st.sem) : "", nombreEq(r.p.id, c.m.id, st.sem)].filter(Boolean).join(" · "); return `<td class="num cmp">${c.v > 0 ? `<b>${money(c.v)}</b> ${badge(r.afix, c.v)}` : '<span class="muted">—</span>'}${nm ? `<div class="eqn">${esc(nm)}</div>` : ""}</td>`; }).join("")}
            <td class="num">${money(r.prom)}</td>
            <td class="num">${r.gap == null ? '<span class="muted">—</span>' : `<span class="pill ${r.gap > 0.05 ? "bad" : r.gap < -0.05 ? "ok" : "muted"}">${pct(r.gap)}</span>`}</td></tr>`).join("")}</tbody>
        </table></div>` : `<div class="empty">Aún no hay precios para ${esc(fLargo(st.sem))} en ${esc(lugNombre(st.lug))}. El ejecutivo los llena en el portal: Precios → Caquetá · adhesivos de calzado.</div>`}
      </div>

      ${cambiosHtml(cur)}
      ${histHtml()}
      ${registroHtml()}
      ${cfgHtml()}`;
    bind(cur);
  }

  function csv(cur) {
    const comp = CFG.marcas || [];
    const head = ["Viernes", "Lugar", "Código", "Producto", "Línea", "Afix", ...comp.flatMap((m) => (m.libre ? [m.nombre + " (marca)"] : []).concat([m.nombre, m.nombre + " (producto)"])), "Prom. competencia", "Afix vs prom. %"];
    const lines = [head, ...cur.filter((r) => r.has).map((r) => [st.sem, lugNombre(st.lug), r.p.codigo || "", r.p.nombre, r.p.linea, r.afix ? r.afix.toFixed(2) : "",
      ...r.cells.flatMap((c) => (c.m.libre ? [omEq(r.p.id, st.sem)] : []).concat([c.v ? c.v.toFixed(2) : "", nombreEq(r.p.id, c.m.id, st.sem)])), r.prom ? r.prom.toFixed(2) : "", r.gap == null ? "" : Math.round(r.gap * 100)])];
    const txt = "﻿" + lines.map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([txt], { type: "text/csv;charset=utf-8" }));
    a.download = `precios-caqueta-${st.sem}-${st.lug}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function bind(cur) {
    const q = (s) => el.querySelector(s);
    q("#cqSem").onchange = (e) => { st.sem = e.target.value; if (!st.cmp || st.cmp >= st.sem) st.cmp = [...new Set(P.map((r) => r.semana))].sort().reverse().find((w) => w < st.sem) || addDays(st.sem, -7); render(); };
    q("#cqCmp").onchange = (e) => { st.cmp = e.target.value; render(); };
    q("#cqLug").onchange = (e) => { st.lug = e.target.value; render(); };
    q("#cqSolo").onchange = (e) => { st.soloDatos = e.target.checked; render(); };
    q("#cqLin").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; st.lin = b.dataset.l; render(); };
    q("#cqReload").onclick = reload;
    q("#cqCsv").onclick = () => csv(cur);
    const pr = q("#cqProd"); if (pr) pr.onchange = (e) => { st.prod = e.target.value; render(); };
    const more = q("#cqMore"); if (more) more.onclick = () => { st.regMax += 40; render(); };
    const det = q(".caq-cfg"); det.ontoggle = () => (st.cfgOpen = det.open);
    q("#cqSaveCfg").onclick = async (e) => {
      const msg = q("#cqCfgMsg");
      const marcas = (CFG.marcas || []).map((m, i) => ({ ...m, nombre: (q(`[data-cm="${i}"]`).value.trim() || m.nombre).slice(0, 30) }));
      const mercados = CFG.mercados.map((m, i) => ({ ...m, nombre: (q(`[data-cmk="${i}"]`).value.trim() || m.nombre).slice(0, 50) }));
      const productos = CFG.productos.slice();
      const nc = q("#cqNC").value.trim(), nn = q("#cqNN").value.trim(), nl = q("#cqNL").value;
      if (nn) {
        const id = "c" + (nc || Date.now().toString(36)).replace(/[^\w]/g, "");
        if (productos.some((p) => p.id === id)) { msg.textContent = "Ya existe un producto con ese código."; return; }
        const at = productos.map((p) => p.linea).lastIndexOf(nl);
        productos.splice(at + 1, 0, { id, codigo: nc, nombre: nn.toUpperCase(), linea: nl });
      }
      e.target.disabled = true; msg.textContent = "Guardando…";
      const { error } = await sb().from("caq_config").update({ marcas, mercados, productos, updated_at: new Date().toISOString() }).eq("id", 1);
      e.target.disabled = false;
      if (error) { msg.textContent = "No se pudo guardar: " + error.message; return; }
      CFG.marcas = marcas; CFG.mercados = mercados; CFG.productos = productos;
      render(); const m2 = el.querySelector("#cqCfgMsg"); if (m2) m2.textContent = "✓ Guardado. El portal lo verá al recargar.";
    };
  }

  window.CaqAdmin = {
    mount(c) { el = c; },
    async show() { if (!loaded && !loading) await reload(); else render(); },
  };
})();
