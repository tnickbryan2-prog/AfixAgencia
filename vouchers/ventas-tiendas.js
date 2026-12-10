// =====================================================================
//  Ventas Sodimac por SKU y tienda (Excel mensual, carga manual)
//   · VentasUpload  → botón y historial de cargas en la pestaña Precios
//   · TiendasAdmin  → pestaña "Análisis tiendas" del admin (Afix vs. Oatey)
// =====================================================================
(function () {
  const CFG = window.APP_CONFIG;
  const XLSX_URL = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
  const MES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
  const MES_L = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
  const MES_RE = { ene: 0, feb: 1, mar: 2, abr: 3, may: 4, jun: 5, jul: 6, ago: 7, sep: 8, set: 8, oct: 9, nov: 10, dic: 11 };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const nrm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
  const fmt = (n) => (n == null || !isFinite(n) ? "—" : Math.round(n).toLocaleString("es-PE"));
  const pct = (n, sign = true) => (n == null || !isFinite(n) ? "—" : (sign && n > 0 ? "+" : "") + Math.round(n * 100) + "%");
  const sum = (a) => a.reduce((x, y) => x + (Number(y) || 0), 0);
  const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0; };
  const shortSku = (d) => String(d || "").replace(/\.$/, "").replace(/^Pegamento\s+/i, "").replace(/\s+(Reg|Med)\.?$/i, "").trim();
  const todayLima = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());
  const fdc = (k) => (k ? (() => { const d = new Date(String(k).slice(0, 10) + "T12:00:00"); return `${d.getDate()} ${MES[d.getMonth()].toLowerCase()} ${d.getFullYear()}`; })() : "sin fecha");
  const fdt = (iso) => new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

  // ---------- Carga perezosa de SheetJS ----------
  let xlsxP = null;
  function loadXLSX() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (!xlsxP) xlsxP = new Promise((ok, ko) => {
      const s = document.createElement("script");
      s.src = XLSX_URL; s.onload = () => ok(window.XLSX); s.onerror = () => { xlsxP = null; ko(new Error("No se pudo cargar el lector de Excel (revisa tu conexión).")); };
      document.head.appendChild(s);
    });
    return xlsxP;
  }

  // ---------- Descarga del informe en PDF (html2pdf: html2canvas + jsPDF) ----------
  const PDF_URL = "https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js";
  let pdfP = null;
  function loadPDF() {
    if (window.html2pdf) return Promise.resolve(window.html2pdf);
    if (!pdfP) pdfP = new Promise((ok, ko) => {
      const s = document.createElement("script");
      s.src = PDF_URL; s.onload = () => ok(window.html2pdf); s.onerror = () => { pdfP = null; ko(new Error("No se pudo cargar el generador de PDF (revisa tu conexión).")); };
      document.head.appendChild(s);
    });
    return pdfP;
  }

  // ---------- Lectura del Excel crudo ----------
  // Formato esperado (hoja tipo "DATA VS PROM"): una fila por tienda × SKU, columnas de meses
  // abreviados (Ene, Feb, … Sept) antes de "Total general"/"Promedio" = venta mensual;
  // meses con nombre completo después de "Promedio" (Octubre, Noviembre) = avance del mes en curso.
  function monthOf(h) {
    const m = nrm(h).replace(/\.$/, "").match(/^(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)[a-z]*$/);
    return m ? MES_RE[m[1]] : null;
  }

  function parseSheet(aoa, hoja) {
    let hr = -1;
    for (let i = 0; i < Math.min(15, aoa.length); i++) {
      const r = (aoa[i] || []).map(nrm);
      if (r.includes("tienda") && r.includes("sku")) { hr = i; break; }
    }
    if (hr < 0) return null;
    const H = aoa[hr].map((h) => String(h ?? "").trim());
    const N = H.map(nrm);
    const col = (f) => N.findIndex(f);
    const cT = col((h) => h === "tienda"), cS = col((h) => h === "sku");
    const cCT = col((h) => h.includes("cod") && h.includes("tienda"));
    const cD = col((h) => h.startsWith("descrip"));
    const cA = col((h) => h === "afix");
    const cAct = col((h) => h === "activo");
    const cTot = col((h) => h.startsWith("total")), cProm = col((h) => h.startsWith("promedio"));
    const limit = Math.max(cTot, cProm);

    const hist = [], av = [];
    H.forEach((h, i) => {
      const m = monthOf(h); if (m == null) return;
      const isAv = limit >= 0 ? i > limit : nrm(h).length > 5;
      if (isAv) { if (!av.some((x) => x.i === m)) av.push({ i: m, lbl: MES_L[m], col: i }); }
      else if (!hist.some((x) => x.i === m)) hist.push({ i: m, lbl: MES[m], col: i, head: h });
    });
    if (!hist.length) throw new Error(`En la hoja "${hoja}" no encontré columnas de meses (Ene, Feb, …).`);
    hist.sort((a, b) => a.i - b.i); av.sort((a, b) => a.i - b.i);

    const num = (v) => { const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(",", ".")); return isFinite(n) ? n : 0; };
    const filas = [];
    for (let r = hr + 1; r < aoa.length; r++) {
      const row = aoa[r] || [];
      const tRaw = String(row[cT] ?? "").trim(), sku = String(row[cS] ?? "").trim();
      if (!tRaw || !sku) continue;
      if (cAct >= 0 && nrm(row[cAct]) === "no") continue;
      const mt = tRaw.match(/^(\d+)\s*-\s*(.+)$/);
      filas.push({
        ct: cCT >= 0 && row[cCT] != null && row[cCT] !== "" ? String(row[cCT]) : mt ? mt[1] : "",
        t: (mt ? mt[2] : tRaw).trim(),
        sku,
        cod: cA >= 0 && row[cA] != null ? String(row[cA]) : "",
        d: cD >= 0 ? String(row[cD] ?? "").trim() : sku,
        m: hist.map((h) => num(row[h.col])),
        a: av.map((h) => num(row[h.col])),
      });
    }
    if (filas.some((f) => f.cod)) filas.splice(0, filas.length, ...filas.filter(comparable));
    if (!filas.length) throw new Error(`La hoja "${hoja}" no tiene filas de tienda y SKU.`);

    // Mes incompleto: el último mes si vende < 60% de la mediana de los demás
    const tot = hist.map((_, k) => sum(filas.map((f) => f.m[k])));
    const meses = hist.map((h, k) => ({ i: h.i, lbl: h.lbl, head: h.head, parcial: false }));
    if (meses.length > 2) { const last = tot.length - 1; if (tot[last] < 0.6 * median(tot.slice(0, last))) meses[last].parcial = true; }
    const ordenRaro = hist.some((h, k) => k > 0 && h.col < hist[k - 1].col);
    return { meses, avance: av.map(({ i, lbl }) => ({ i, lbl })), filas, hoja, ordenRaro };
  }

  // Reporte diario de Sodimac (hoja "DATA ORIGEN": Date, Item ID, ID Local, Cantidad…): trae solo Afix.
  // Se cruza por código de tienda y código Afix con la última carga, que aporta el historial de Oatey.
  function readDaily(aoa, hoja) {
    const hr = aoa.slice(0, 15).findIndex((r) => { const n = (r || []).map(nrm); return n.includes("item id") && n.includes("id local") && n.includes("cantidad") && n.includes("date"); });
    if (hr < 0) return null;
    const N = aoa[hr].map(nrm), c = (h) => N.indexOf(h), cF = c("date"), cI = c("item id"), cL = c("id local"), cQ = c("cantidad");
    const iso = (v) => {
      if (typeof v === "number") return new Date(Math.round((Math.floor(v) - 25569) * 864e5)).toISOString().slice(0, 10);
      const t = String(v ?? "").trim(), m = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
      return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : null;
    };
    const rows = aoa.slice(hr + 1).map((r) => ({ f: iso(r[cF]), cod: String(r[cI] ?? "").trim().toUpperCase(), ct: String(r[cL] ?? "").trim(), q: typeof r[cQ] === "number" ? r[cQ] : parseFloat(String(r[cQ] ?? "").replace(",", ".")) || 0 })).filter((r) => r.f && r.cod && r.ct);
    if (!rows.length) throw new Error(`La hoja "${hoja}" no tiene ventas con fecha.`);
    return { rows, hoja };
  }

  const diasMes = (y, i) => new Date(y, i + 1, 0).getDate();
  function buildDaily(raw, base, corte) {
    if (!base) throw new Error("Este archivo solo trae la venta Afix. Carga primero el Excel con el historial de Oatey.");
    const B = base.datos, anio = B.anio, BA = B.avance || [];
    const rows = raw.rows.filter((r) => r.f <= corte && +r.f.slice(0, 4) === anio);
    if (!rows.length) throw new Error(`El archivo no tiene ventas de ${anio} hasta el ${fdc(corte)}.`);
    const codsB = new Set(B.filas.map((f) => f.ct + "|" + String(f.cod).toUpperCase()));
    const min = raw.rows.reduce((m, r) => (r.f < m ? r.f : m), "9999"), mMin = +min.slice(5, 7) - 1, dMin = +min.slice(8);
    const mesesArch = [...new Set(rows.map((r) => +r.f.slice(5, 7) - 1))], mMax = +corte.slice(5, 7) - 1;
    // Un mes que el archivo trae incompleto desde el inicio no reemplaza al que ya estaba cargado
    const usa = (i) => mesesArch.includes(i) && !(i === mMin && dMin > 1 && BA.some((a) => a.i === i));
    const ms = [...new Set([...BA.map((a) => a.i), ...mesesArch])].filter((i) => i <= mMax).sort((a, b) => a - b);
    const q = {}; let hit = 0;
    rows.forEach((r) => { const k = r.ct + "|" + r.cod; if (!codsB.has(k)) return; hit += 1; const kk = k + "|" + (+r.f.slice(5, 7) - 1); q[kk] = (q[kk] || 0) + r.q; });
    if (!hit) throw new Error("Ninguna venta del archivo coincide con las tiendas y los códigos Afix de la última carga.");
    const avance = ms.map((i) => {
      const b = BA.find((a) => a.i === i);
      if (!usa(i)) return { ...b };
      const o = { i, lbl: MES_L[i] };
      if (i === mMin && dMin > 1) o.dias = diasMes(anio, i) - dMin + 1;
      return o;
    });
    const filas = B.filas.map((f) => ({ ...f, a: ms.map((i) => (usa(i) ? q[f.ct + "|" + String(f.cod).toUpperCase() + "|" + i] || 0 : f.a[BA.findIndex((a) => a.i === i)] || 0)) }));
    return { meses: B.meses.map((m) => ({ ...m, head: B.base_oatey ? B.base_oatey.archivo : "Historial de " + (B.base_archivo || base.archivo) })), avance, filas, hoja: raw.hoja, ordenRaro: false, raw, anio, fija: B.base_oatey, mesesHist: B.meses_hist, baseArchivo: B.base_archivo || base.archivo };
  }

  // Base fija: la venta mensual de Oatey que definió Marketing se usa para comparar todos los meses.
  // Las cargas nuevas la heredan de la última; los meses que traiga el Excel quedan en "mh" solo como historial.
  function baseFija(p) {
    const B = cargas[0] && cargas[0].datos;
    if (!B || !B.base_oatey) return p;
    const key = (f) => f.ct + "|" + String(f.cod).toUpperCase(), o = {};
    B.filas.forEach((f) => (o[key(f)] = f.m[0]));
    const falta = p.filas.filter((f) => o[key(f)] == null);
    if (falta.length) throw new Error(`${falta.length} filas no tienen venta mensual de Oatey definida (por ejemplo, ${falta[0].d} en ${falta[0].t}).`);
    return { ...p, anio: B.anio, meses: B.meses.map((m) => ({ ...m, head: B.base_oatey.archivo })), filas: p.filas.map((f) => ({ ...f, mh: f.m, m: [o[key(f)]] })), mesesHist: p.meses.map(({ i, lbl, parcial }) => ({ i, lbl, parcial })), fija: B.base_oatey };
  }

  async function parseFile(file) {
    const X = await loadXLSX();
    const wb = X.read(await file.arrayBuffer(), { type: "array" });
    const errs = [];
    for (const name of wb.SheetNames) {
      try {
        const aoa = X.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null, blankrows: false });
        const p = parseSheet(aoa, name);
        if (p) { await ensure(); return baseFija(p); }
        const d = readDaily(aoa, name);
        if (d) {
          await ensure();
          const corte = d.rows.reduce((m, r) => (r.f > m ? r.f : m), "");
          return { ...buildDaily(d, cargas[0], corte), corte };
        }
      } catch (e) { errs.push(e.message); }
    }
    throw new Error(errs[0] || "No encontré una hoja con columnas 'Tienda' y 'SKU', ni el reporte diario de Sodimac (Date, Item ID, ID Local, Cantidad).");
  }

  // Solo se comparan productos que existen en ambas marcas; CPVC y Heavy quedan fuera (config.VENTAS.EXCLUIR)
  const EXCL = new RegExp((CFG.VENTAS && CFG.VENTAS.EXCLUIR) || "cpvc|heavy", "i");
  const comparable = (f) => !!String(f.cod || "").trim() && !EXCL.test(f.d);

  // ---------- Datos compartidos ----------
  let cargas = [], loaded = false, loading = false, err = "";
  const listeners = new Set();
  async function reload() {
    loading = true; err = ""; listeners.forEach((f) => f());
    try { cargas = (await API.listVentasCargas()).map((c) => ({ ...c, datos: { ...c.datos, filas: c.datos.filas.filter(comparable) } })).sort((a, b) => String(b.corte || "").localeCompare(String(a.corte || "")) || String(b.created_at).localeCompare(String(a.created_at))); loaded = true; } catch (e) { err = "No se pudieron leer las ventas: " + e.message; }
    loading = false; listeners.forEach((f) => f());
  }
  const ensure = () => (!loaded && !loading ? reload() : Promise.resolve());

  // Tiendas del Excel que tienen activación (están en config.TIENDAS)
  const cfgTiendas = (CFG.TIENDAS || []).map((t) => nrm(typeof t === "string" ? t : t.tienda));
  function enActivacion(nombre) {
    const k = nrm(nombre).replace(/^(sodimac|maestro|homecenter)\s+/, "");
    if (!k) return false;
    const re = new RegExp(`(^|[\\s(])${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[\\s)])`);
    return cfgTiendas.some((c) => re.test(c));
  }

  // =====================================================================
  //  Botón de carga (pestaña Precios)
  // =====================================================================
  let upEl = null, preview = null, upMsg = "", saving = false;

  function renderUpload() {
    if (!upEl) return;
    const last = cargas[0];
    let body = "";
    if (preview) {
      const p = preview.p;
      const tiendas = new Set(p.filas.map((f) => f.t)).size, skus = new Set(p.filas.map((f) => f.sku)).size;
      const tot = p.meses.map((_, k) => sum(p.filas.map((f) => f.m[k])));
      body = `
        <div class="alert-item info" style="margin-bottom:12px"><b>Vista previa · ${esc(preview.file)}</b><span>Hoja "${esc(p.hoja)}": ${p.filas.length} filas · ${tiendas} tiendas · ${skus} SKUs. Revisa los meses y guarda.</span></div>
        ${p.raw ? `<div class="alert-item info" style="margin-bottom:12px"><b>Venta Afix del reporte diario</b><span>El historial de Oatey se toma de ${esc(p.baseArchivo)}. Para guardar un mes cerrado, pon como corte su último día.</span></div>` : ""}
        ${p.ordenRaro ? `<div class="alert-item warn" style="margin-bottom:12px"><b>Ojo:</b><span>Las columnas de meses no venían en orden en el Excel; las ordené por calendario.</span></div>` : ""}
        <div class="ind-toolbar" style="margin-bottom:12px">
          <div class="field"><label for="vAnio">Año de los datos</label><input id="vAnio" type="number" min="2020" max="2100" value="${preview.anio}" /></div>
          <div class="field"><label for="vCorte">Fecha de corte del avance Afix</label><input id="vCorte" type="date" value="${preview.corte}" /></div>
          <p class="small muted" style="margin:0;max-width:340px">La fecha de corte permite proyectar el cierre del mes y comparar con la carga de la semana anterior.</p>
        </div>
        <div class="table-wrap"><table class="ind-table"><thead><tr><th>Marca · mes</th><th>Columna en Excel</th><th class="num">Unidades</th><th>¿Mes incompleto?</th></tr></thead><tbody>
          ${p.meses.map((m, k) => `<tr><td><strong>Oatey ${m.lbl}</strong></td><td class="muted">${esc(m.head)}</td><td class="num">${fmt(tot[k])}</td><td><label style="display:inline-flex;gap:6px;align-items:center;font-weight:400"><input type="checkbox" data-parc="${k}"${m.parcial ? " checked" : ""}/> parcial (corte a mitad de mes)</label></td></tr>`).join("")}
          ${p.avance.map((a, k) => `<tr><td><strong>Afix ${a.lbl}</strong></td><td class="muted">${esc(a.lbl)}</td><td class="num">${fmt(sum(p.filas.map((f) => f.a[k])))}</td><td class="muted">Avance a la fecha</td></tr>`).join("")}
        </tbody></table></div>
        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap">
          <button class="btn btn-ghost" id="vCancel">Cancelar</button>
          <button class="btn btn-primary" id="vSave"${saving ? " disabled" : ""}>${saving ? "Guardando…" : "Guardar y ver análisis"}</button>
        </div>`;
    } else {
      body = `
        <p class="small muted" style="margin:0 0 12px">Sube cada semana el Excel crudo de venta Sodimac (una fila por tienda × SKU): meses Ene, Feb, … = venta Oatey; columnas de avance (Octubre, Noviembre…) = venta Afix. También acepta el reporte diario de Sodimac (DATA ORIGEN), que actualiza solo Afix. Se guarda en el historial y el análisis de arriba se actualiza con la nueva carga.</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
          <button class="btn btn-primary" id="vPick">📥 Cargar Excel de ventas por SKU</button>
          <input type="file" id="vFile" accept=".xlsx,.xls,.xlsm,.csv" class="hidden" />
          ${last ? `<span class="small muted">Última carga: <b>${esc(last.archivo)}</b> · corte ${fdc(last.corte)} · ${fdt(last.created_at)}</span>` : ""}
        </div>
        ${upMsg ? `<div class="alert-item ${upMsg.startsWith("✓") ? "info" : "bad"}" style="margin-top:12px"><span>${esc(upMsg)}</span></div>` : ""}
        ${cargas.length ? `<div class="table-wrap" style="margin-top:14px"><table class="ind-table"><thead><tr><th>Fecha de carga</th><th>Corte avance Afix</th><th>Archivo</th><th>Periodo</th><th class="num">Filas</th><th>Por</th><th></th></tr></thead><tbody>
          ${cargas.map((c) => `<tr><td class="nowrap">${fdt(c.created_at)}</td><td><input type="date" data-corte="${esc(c.id)}" value="${esc(c.corte || "")}" style="height:34px;border:1px solid var(--line);border-radius:8px;padding:0 8px"${c.corte ? "" : ' title="Falta la fecha de corte"'} /></td><td>${esc(c.archivo)}</td><td>${esc(c.periodo || "")}</td><td class="num">${c.filas}</td><td class="small muted">${esc(c.creado_por || "")}</td>
            <td><button class="icon-btn" data-cdel="${esc(c.id)}" title="Eliminar esta carga"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg></button></td></tr>`).join("")}
        </tbody></table></div>` : ""}`;
    }
    upEl.innerHTML = `<div class="card panel" id="ventasCard"><div class="panel-head"><h3>Ventas Sodimac por SKU y tienda</h3><span class="muted">Carga manual semanal · solo admins</span></div>${loading && !loaded ? '<div class="empty">Cargando…</div>' : err ? `<div class="empty">${esc(err)}</div>` : body}</div>`;

    const $ = (id) => upEl.querySelector("#" + id);
    if (preview) {
      $("vCancel").onclick = () => { preview = null; renderUpload(); };
      $("vAnio").onchange = (e) => { preview.anio = parseInt(e.target.value, 10) || preview.anio; };
      $("vCorte").onchange = (e) => {
        const v = e.target.value; if (!v) return;
        if (preview.p.raw) { try { preview.p = buildDaily(preview.p.raw, cargas[0], v); } catch (ex) { alert(ex.message); return renderUpload(); } }
        preview.corte = v; if (preview.p.raw) renderUpload();
      };
      upEl.querySelectorAll("[data-parc]").forEach((c) => (c.onchange = () => { preview.p.meses[+c.dataset.parc].parcial = c.checked; }));
      $("vSave").onclick = save;
    } else if ($("vPick")) {
      $("vPick").onclick = () => $("vFile").click();
      $("vFile").onchange = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        upMsg = "Leyendo " + f.name + "…"; renderUpload();
        try {
          const p = await parseFile(f);
          const now = new Date(), y = now.getFullYear(), maxM = Math.max(...p.meses.map((m) => m.i));
          upMsg = ""; preview = { p, file: f.name, anio: p.anio || (maxM > now.getMonth() + 1 ? y - 1 : y), corte: p.corte || todayLima() };
          setTimeout(() => document.getElementById("ventasCard")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
        } catch (ex) { upMsg = "No se pudo leer el archivo: " + ex.message; }
        renderUpload();
      };
      upEl.querySelectorAll("[data-corte]").forEach((i) => (i.onchange = async () => {
        try { await API.updateVentasCarga(i.dataset.corte, { corte: i.value || null }); await reload(); } catch (ex) { alert("No se pudo guardar la fecha: " + ex.message); }
      }));
      upEl.querySelectorAll("[data-cdel]").forEach((b) => (b.onclick = async () => {
        const c = cargas.find((x) => x.id === b.dataset.cdel);
        if (!c || !confirm(`¿Eliminar la carga "${c.archivo}" (${c.periodo || ""})? El análisis usará la carga anterior.`)) return;
        try { await API.deleteVentasCarga(c.id); await reload(); } catch (ex) { alert("No se pudo eliminar: " + ex.message); }
      }));
    }
  }

  async function save() {
    const { p, file, anio, corte } = preview;
    const first = p.meses[0], last = p.meses[p.meses.length - 1];
    const av = p.avance[p.avance.length - 1];
    const periodo = p.raw || p.fija ? `${av.lbl}${+corte.slice(5, 7) - 1 === av.i && +corte.slice(8) === diasMes(anio, av.i) ? " cerrado" : " a la fecha"} · Afix ${anio}` : `${first.lbl}–${last.lbl}${last.parcial ? " (parcial)" : ""} ${anio}`;
    const datos = { v: 1, anio, corte, hoja: p.hoja, marcas: { base: "Oatey", propia: "Afix" }, meses: p.meses.map(({ i, lbl, parcial }) => ({ i, lbl, parcial })), avance: p.avance, filas: p.filas, ...(p.raw ? { base_archivo: p.baseArchivo } : {}), ...(p.fija ? { base_oatey: p.fija, meses_hist: p.mesesHist } : {}) };
    saving = true; renderUpload();
    try {
      await API.addVentasCarga({ archivo: file, anio, periodo, corte, filas: p.filas.length, datos });
      preview = null; upMsg = `✓ Carga guardada (${periodo}).`;
      await reload();
      st.carga = null; render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) { alert("No se pudo guardar: " + e.message); }
    saving = false; renderUpload();
  }

  window.VentasUpload = {
    mount(c) { upEl = c; listeners.add(renderUpload); },
    async show() { renderUpload(); await ensure(); },
  };

  // =====================================================================
  //  Pestaña "Análisis tiendas"
  // =====================================================================
  let el = null;
  const st = { carga: null, alcance: "", tienda: "" };
  const META = (CFG.VENTAS && CFG.VENTAS.META_PARTICIPACION) || 0.25;
  // En el Excel "DATA VS PROM": meses Ene–Oct = venta OATEY por SKU Sodimac;
  // columnas de avance (Octubre, Noviembre, desde la hoja AVANCE AFIX) = venta AFIX del producto equivalente.
  const marcas = (D) => ({ base: (D.marcas && D.marcas.base) || "Oatey", propia: (D.marcas && D.marcas.propia) || "Afix" });
  const money = (n) => (n == null || !isFinite(n) ? "—" : "S/ " + Math.round(n).toLocaleString("es-PE"));
  const pp = (n) => (n == null || !isFinite(n) ? "—" : (n > 0 ? "+" : "") + (n * 100).toFixed(1).replace(".", ",") + " pp");
  const pct1 = (n) => (n == null || !isFinite(n) ? "—" : (n * 100).toFixed(1).replace(".", ",") + "%");
  const shortT = (t) => String(t).replace(/^Sodimac\s+/i, "").replace(/^Maestro\s+(.+)$/i, "$1 (M)");

  // ---------- Precios (pestaña Precios) para valorizar en soles ----------
  let precios = null, preciosLoading = false;
  const skuKey = (s) => {
    const n = nrm(s), oz = (n.match(/(\d+)\s*oz/) || [])[1];
    const c = /cpvc|naranja/.test(n) ? "naranja" : /\baz(ul)?\b/.test(n) ? "azul" : /\bdor(ado)?\b/.test(n) ? "dorado" : /\bneg(ro)?\b/.test(n) ? "negro" : "";
    return oz && c ? `${oz}|${c}` : null;
  };
  function priceMap(rows) {
    const lim = new Date(); lim.setDate(lim.getDate() - 60); const L = lim.toISOString().slice(0, 10);
    const g = {};
    rows.filter((r) => r.disponible !== false && String(r.fecha).slice(0, 10) >= L).forEach((r) => {
      const v = r.precio_promo != null ? Number(r.precio_promo) : r.precio_regular != null ? Number(r.precio_regular) : null;
      const k = skuKey(r.sku), m = nrm(r.marca);
      if (v == null || !isFinite(v) || v <= 0 || !k) return;
      (g[m + "#" + k] = g[m + "#" + k] || []).push(v);
    });
    const out = {}; Object.entries(g).forEach(([k, xs]) => (out[k] = median(xs)));
    return out;
  }
  async function loadPrecios() {
    if (precios || preciosLoading) return; preciosLoading = true;
    try { precios = priceMap(await API.listPrecios()); } catch { precios = {}; }
    preciosLoading = false; render();
  }

  // ---------- Cálculo ----------
  function factorProy(corte, anio, mesI) {
    if (!corte) return null;
    const d = new Date(String(corte).slice(0, 10) + "T12:00:00");
    if (d.getFullYear() === anio && d.getMonth() === mesI) return new Date(anio, mesI + 1, 0).getDate() / d.getDate();
    if (d > new Date(anio, mesI + 1, 0)) return 1;
    return null;
  }

  function analyze(C) {
    const D = C.datos, MK = marcas(D), meses = D.meses, afx = D.avance || [];
    const full = meses.map((m, k) => (m.parcial ? null : k)).filter((k) => k != null);
    const lastFull = full[full.length - 1];
    const nA = afx.length, LA = nA - 1, PA = nA - 2;
    const corte = C.corte || D.corte || null;
    const fac = nA ? factorProy(corte, D.anio, afx[LA].i) : null;
    const cerrado = fac === 1;
    // Mes previo con venta parcial (p. ej. octubre: 15 días): se compara por día y se lleva a mes completo
    const prevM = nA > 1 ? afx[PA] : null, prevK = prevM && prevM.dias ? diasMes(D.anio, prevM.i) / prevM.dias : 1;
    const dAct = nA ? (fac && !cerrado ? diasMes(D.anio, afx[LA].i) / fac : diasMes(D.anio, afx[LA].i)) : 1;
    const porDia = !!(prevM && prevM.dias && fac);
    const P = precios || {};
    const pr = (marca, desc) => { const k = skuKey(desc); return k ? P[nrm(marca) + "#" + k] ?? null : null; };

    let F = D.filas.map((f) => ({ ...f, act: enActivacion(f.t), pA: pr(MK.propia, f.d), pO: pr(MK.base, f.d) }));
    const tiendasAll = [...new Set(F.map((f) => f.t))];
    if (st.alcance === "act") F = F.filter((f) => f.act);
    if (st.alcance === "ctrl") F = F.filter((f) => !f.act);
    if (st.tienda) F = F.filter((f) => f.t === st.tienda);

    const avgFull = (m) => (full.length ? sum(full.map((k) => m[k])) / full.length : 0);
    const trend = (m) => { const a = full.slice(-3), b = full.slice(-6, -3); if (!a.length || !b.length) return null; const x = sum(a.map((k) => m[k])) / a.length, y = sum(b.map((k) => m[k])) / b.length; return y ? x / y - 1 : null; };
    const shareOf = (a, o) => (a != null && o > 0 ? a / o : null); // Afix ÷ Oatey
    const rowStats = (f) => {
      const oProm = avgFull(f.m), aLast = nA ? f.a[LA] : 0, aProj = fac ? aLast * fac : aLast, target = META * oProm;
      return { oProm, aLast, aProj, target, gapU: target - aProj, gapS: f.pA != null ? (target - aProj) * f.pA : null, oS: f.pO != null ? oProm * f.pO : null, aS: f.pA != null ? aProj * f.pA : null };
    };
    F.forEach((f) => Object.assign(f, rowStats(f)));
    const agg = (xs) => {
      const m = meses.map((_, k) => sum(xs.map((f) => f.m[k]))), a = afx.map((_, i) => sum(xs.map((f) => f.a[i])));
      const oProm = avgFull(m), aLast = nA ? a[LA] : null, aPrev = nA > 1 ? a[PA] : null, aProj = aLast != null ? (fac ? aLast * fac : aLast) : null;
      const sumN = (k) => { const v = xs.map((f) => f[k]).filter((x) => x != null); return v.length ? sum(v) : null; };
      return { m, a, oProm, oTrend: trend(m), oLast: lastFull != null ? m[lastFull] : null, aLast, aPrev, aProj, aGrow: aPrev ? (porDia ? (aLast / dAct) / (aPrev / prevM.dias) : aLast / aPrev) - 1 : null,
        share: shareOf(aProj, oProm), sharePrev: aPrev != null ? shareOf(aPrev * prevK, oProm) : null, gapU: sum(xs.map((f) => f.gapU)),
        gapS: sumN("gapS"), oS: sumN("oS"), aS: sumN("aS"), conPrecio: xs.filter((f) => f.pA != null).length / Math.max(1, xs.length) };
    };
    const group = (keyF, labelF) => {
      const g = {}; F.forEach((f) => (g[keyF(f)] = g[keyF(f)] || []).push(f));
      return Object.entries(g).map(([k, xs]) => ({ k, lbl: labelF(xs[0]), act: xs[0].act, cod: xs[0].cod, pA: xs[0].pA, pO: xs[0].pO, filas: xs, ...agg(xs) }));
    };
    const tot = agg(F);
    const tiendas = group((f) => f.t, (f) => (f.ct ? f.ct + " - " : "") + f.t).sort((a, b) => (b.share ?? -1) - (a.share ?? -1));
    const skus = group((f) => f.sku, (f) => f.d).sort((a, b) => b.oProm - a.oProm);

    const all = D.filas.map((f) => { const x = { ...f, act: enActivacion(f.t), pA: pr(MK.propia, f.d), pO: pr(MK.base, f.d) }; return Object.assign(x, rowStats(x)); });
    const actVs = { act: { n: new Set(all.filter((f) => f.act).map((f) => f.t)).size, ...agg(all.filter((f) => f.act)) }, ctrl: { n: new Set(all.filter((f) => !f.act).map((f) => f.t)).size, ...agg(all.filter((f) => !f.act)) } };

    // Semana anterior: carga previa (corte más antiguo) del mismo mes de avance
    let prev = null;
    if (corte && nA) {
      const older = cargas.filter((c) => c.id !== C.id && (c.corte || c.datos.corte) && (c.corte || c.datos.corte) < corte);
      const pc = older[0];
      if (pc) {
        const PD = pc.datos, pafx = PD.avance || [], pLA = pafx.length - 1;
        if (pLA >= 0) {
          const xs = PD.filas.filter((f) => (!st.alcance || (st.alcance === "act") === enActivacion(f.t)) && (!st.tienda || f.t === st.tienda));
          const pFull = PD.meses.map((m, k) => (m.parcial ? null : k)).filter((k) => k != null);
          const pO = pFull.length ? sum(xs.flatMap((f) => pFull.map((k) => f.m[k]))) / pFull.length : 0;
          const pa = sum(xs.map((f) => f.a[pLA])), pfac = factorProy(pc.corte || PD.corte, PD.anio, pafx[pLA].i);
          prev = { corte: pc.corte || PD.corte, mismoMes: pafx[pLA].i === afx[LA].i, aLast: pa, share: shareOf(pfac ? pa * pfac : pa, pO) };
        }
      }
    }

    // Evolución de la participación: cierres de meses previos + proyección de cada carga del mes en curso
    const evol = [];
    afx.slice(0, -1).forEach((a, i) => evol.push({ lbl: a.lbl.slice(0, 3) + (a.dias ? ` (${a.dias} días)` : ""), v: shareOf(tot.a[i] * (a.dias ? diasMes(D.anio, a.i) / a.dias : 1), tot.oProm), tipo: a.dias ? "semana" : "mes" }));
    if (nA) {
      const mismas = cargas.filter((c) => (c.corte || c.datos.corte) && (c.datos.avance || []).length && c.datos.avance[c.datos.avance.length - 1].i === afx[LA].i && (c.corte || c.datos.corte) <= (corte || "9999"))
        .sort((a, b) => String(a.corte || a.datos.corte).localeCompare(String(b.corte || b.datos.corte)));
      mismas.forEach((c) => {
        const PD = c.datos, pLA = PD.avance.length - 1;
        const xs = PD.filas.filter((f) => (!st.alcance || (st.alcance === "act") === enActivacion(f.t)) && (!st.tienda || f.t === st.tienda));
        const pFull = PD.meses.map((m, k) => (m.parcial ? null : k)).filter((k) => k != null);
        const pO = pFull.length ? sum(xs.flatMap((f) => pFull.map((k) => f.m[k]))) / pFull.length : 0;
        const pfac = factorProy(c.corte || PD.corte, PD.anio, PD.avance[pLA].i), pa = sum(xs.map((f) => f.a[pLA]));
        evol.push({ lbl: fdc(c.corte || PD.corte).replace(/ \d{4}$/, ""), v: shareOf(pfac ? pa * pfac : pa, pO), tipo: pfac === 1 ? "mes" : "semana" });
      });
      if (!mismas.length) evol.push({ lbl: afx[LA].lbl.slice(0, 3) + (fac ? " (proy.)" : " (a la fecha)"), v: tot.share, tipo: "semana" });
    }

    const sinAfix = nA ? F.filter((f) => !f.aLast && f.oProm >= 3).sort((a, b) => b.oProm - a.oProm) : [];
    const xMed = median(tiendas.map((t) => t.oProm));
    tiendas.forEach((t) => (t.cuad = t.oProm >= xMed ? (t.share >= META ? "Defender" : "Atacar") : t.share >= META ? "Mantener" : "Desarrollar"));
    return { cerrado, porDia, MK, meses, afx, full, lastFull, LA, PA, nA, corte, fac, tot, tiendas, skus, actVs, prev, evol, sinAfix, tiendasAll, avgFull, xMed };
  }

  function acciones(A) {
    const X = A.MK.propia, O = A.MK.base, out = [];
    const atacar = A.tiendas.filter((t) => t.cuad === "Atacar").sort((a, b) => b.gapU - a.gapU).slice(0, 3);
    if (atacar.length) out.push({ t: `Atacar ${atacar.map((t) => shortT(t.k)).join(", ")}`, d: `Tiendas grandes con ${X} bajo la meta: ${O} vende ${fmt(sum(atacar.map((t) => t.oProm)))} u./mes y ${X} ${A.cerrado ? "vendió" : A.fac ? "proyecta" : "lleva"} ${fmt(sum(atacar.map((t) => t.aProj)))}. Priorizar turnos de promotora y exhibición adicional.`, r: "Trade Marketing + Agencia Fuego" });
    const sk = A.skus.slice().sort((a, b) => (b.gapS ?? b.gapU) - (a.gapS ?? a.gapU))[0];
    if (sk && sk.gapU > 0) out.push({ t: `Empujar ${shortSku(sk.lbl)}`, d: `Es la mayor brecha a la meta: ${fmt(sk.gapU)} u./mes${sk.gapS != null ? ` (${money(sk.gapS)})` : ""}.${sk.pA != null && sk.pO != null ? ` ${X} a S/ ${sk.pA.toFixed(2)} vs. ${O} a S/ ${sk.pO.toFixed(2)}: ${sk.pA < sk.pO ? `usar el ${Math.round((1 - sk.pA / sk.pO) * 100)}% de ahorro como argumento de venta` : "revisar precio"}.` : ""}`, r: "Marketing" });
    if (A.sinAfix.length) out.push({ t: `Revisar stock en ${A.sinAfix.length} puntos sin venta ${X}`, d: `Combinaciones tienda × producto donde ${O} vende y ${X} no registró venta. Empezar por ${shortSku(A.sinAfix[0].d)} en ${shortT(A.sinAfix[0].t)} (${O} ${fmt(A.sinAfix[0].oProm)} u./mes).`, r: "Comercial / KAM Sodimac" });
    const { act, ctrl } = A.actVs;
    if (act.share != null && ctrl.share != null && ctrl.n && act.share > ctrl.share * 1.3 && !st.tienda) out.push({ t: "Evaluar activación en provincias", d: `Con activación ${X} llega a ${pct1(act.share)} de la venta de ${O} vs. ${pct1(ctrl.share)} sin activación (hipótesis: efecto promotoras).`, r: "Gerencia de Marketing" });
    return out.slice(0, 4);
  }

  // ---------- Gráficos ----------
  const semCls = (share) => (share == null ? "neu" : share >= META ? "ok" : share >= META * 0.6 ? "warn" : "bad");

  function scatter(A) {
    const W = 600, H = 360, P = { l: 48, r: 16, t: 16, b: 40 }, T = A.tiendas.filter((t) => t.share != null);
    const xMax = Math.max(1, ...T.map((t) => t.oProm)) * 1.08, yMax = Math.max(META * 1.6, ...T.map((t) => t.share)) * 1.1;
    const x = (v) => P.l + (v / xMax) * (W - P.l - P.r), y = (v) => H - P.b - (v / yMax) * (H - P.t - P.b);
    const xm = x(A.xMed), ym = y(META);
    let g = `<rect x="${xm}" y="${ym}" width="${W - P.r - xm}" height="${H - P.b - ym}" fill="#fbeaea" opacity=".7"/><rect x="${xm}" y="${P.t}" width="${W - P.r - xm}" height="${ym - P.t}" fill="#e5f5ec" opacity=".6"/>`;
    for (let i = 0; i <= 4; i++) { const v = (yMax / 4) * i; g += `<line class="grid" x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${P.l - 6}" y="${y(v) + 4}" text-anchor="end">${Math.round(v * 100)}%</text>`; }
    for (let i = 0; i <= 4; i++) { const v = (xMax / 4) * i; g += `<text class="axis" x="${x(v)}" y="${H - P.b + 16}" text-anchor="middle">${fmt(v)}</text>`; }
    g += `<line x1="${xm}" x2="${xm}" y1="${P.t}" y2="${H - P.b}" stroke="#cfc5d6" stroke-dasharray="4 4"/><line class="goal" x1="${P.l}" x2="${W - P.r}" y1="${ym}" y2="${ym}"/>`;
    g += `<text class="goal-lbl" x="${P.l + 4}" y="${ym - 5}">Meta ${Math.round(META * 100)}%</text>`;
    const q = (txt, xx, yy, anchor, col) => `<text x="${xx}" y="${yy}" text-anchor="${anchor}" font-size="11" font-weight="800" letter-spacing=".06em" fill="${col}">${txt}</text>`;
    g += q("DEFENDER", W - P.r - 6, P.t + 14, "end", "#1f8a4c") + q("ATACAR", W - P.r - 6, H - P.b - 8, "end", "#c93f3f") + q("MANTENER", xm - 6, P.t + 14, "end", "#6b6274") + q("DESARROLLAR", xm - 6, H - P.b - 8, "end", "#6b6274");
    g += `<text class="axis" x="${(P.l + W - P.r) / 2}" y="${H - 6}" text-anchor="middle">Tamaño de la tienda: venta ${A.MK.base} (u./mes)</text><text class="axis" transform="translate(12 ${(P.t + H - P.b) / 2}) rotate(-90)" text-anchor="middle">${A.MK.propia} ÷ ${A.MK.base}</text>`;
    let dots = "";
    const placed = T.map((t) => ({ x0: x(t.oProm) - 8, x1: x(t.oProm) + 8, y: y(t.share) + 4 }));
    T.slice().sort((a, b) => b.share - a.share).forEach((t) => {
      const cx = x(t.oProm), cy = y(t.share), right = cx > W - 120, lw = shortT(t.k).length * 5.6 + 4;
      const x0 = right ? cx - 10 - lw : cx + 10;
      let ly = cy + 4;
      const hit = (yy) => placed.some((p) => Math.abs(p.y - yy) < 11 && x0 < p.x1 && x0 + lw > p.x0);
      for (let k = 1; k < 10 && hit(ly); k++) ly = cy + 4 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 11;
      placed.push({ x0, x1: x0 + lw, y: ly });
      if (Math.abs(ly - cy - 4) > 1) g += `<line x1="${cx}" y1="${cy}" x2="${right ? cx - 9 : cx + 9}" y2="${ly - 4}" stroke="#cfc5d6"/>`;
      dots += `<g class="dot" tabindex="0" role="button" data-t="${esc(t.k)}" aria-describedby="storeTip" aria-label="${esc(t.k)}: Afix ÷ Oatey ${pct1(t.share)}, ${t.cuad}"><circle cx="${cx}" cy="${cy}" r="11" fill="transparent"/><circle class="pt" cx="${cx}" cy="${cy}" r="7" fill="${t.act ? "var(--purple)" : "#9b93a3"}" stroke="#fff" stroke-width="1.5"/></g>`;
      g += `<text x="${right ? cx - 10 : cx + 10}" y="${ly}" font-size="10.5" fill="#1d1424" pointer-events="none" text-anchor="${right ? "end" : "start"}">${esc(shortT(t.k))}</text>`;
    });
    return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="group" aria-label="Matriz de prioridades por tienda">${g}${dots}</svg>
      <div class="legend"><span><i style="background:var(--purple)"></i>Con activación</span><span><i style="background:#9b93a3"></i>Sin activación</span><span><i style="background:#fbeaea"></i>Prioridad: grande y bajo meta</span></div>`;
  }

  // ---------- Ficha de la tienda al pasar el mouse por la matriz ----------
  const CUAD = {
    Atacar: ["bad", "Tienda grande con AFIX bajo la meta: es donde más venta hay por ganar."],
    Defender: ["ok", "Tienda grande y en meta: hay que proteger lo ganado."],
    Desarrollar: ["warn", "Tienda de menor volumen y bajo la meta: crecer sin quitar foco a las grandes."],
    Mantener: ["ok", "Tienda de menor volumen y en meta: sostener con poco esfuerzo."],
  };
  function fichaTienda(A, t) {
    const X = A.MK.propia, O = A.MK.base, ok = t.share >= META, li = [];
    const nm = (f) => { const k = skuKey(f.d); return k ? k.replace("|", " oz ") : esc(shortSku(f.d)); };
    const falta = t.filas.filter((f) => f.gapU > 0).sort((a, b) => b.gapU - a.gapU), totF = sum(falta.map((f) => f.gapU));
    const sin = t.filas.filter((f) => !f.aLast && f.oProm >= 3).sort((a, b) => b.oProm - a.oProm), pSin = totF ? sum(sin.map((f) => Math.max(0, f.gapU))) / totF : 0;
    const fuertes = t.filas.filter((f) => f.gapU < 0).sort((a, b) => a.gapU - b.gapU), top = falta[0];
    li.push(`<b>Tamaño:</b> ${O} vende ${fmt(t.oProm)} u./mes; la tienda mediana, ${fmt(A.xMed)}.`);
    let factor;
    if (ok) {
      factor = fuertes.length ? `buena venta de ${fuertes.slice(0, 2).map(nm).join(" y ")}` : "venta pareja en todos los productos";
      if (top) li.push(`<b>Por cuidar:</b> ${nm(top)} sigue bajo la meta (${X} ${fmt(top.aProj)} u. vs. ${O} ${fmt(top.oProm)}).`);
    } else {
      factor = pSin >= 0.4 ? `${sin.length} productos sin venta ${X}` : top ? `poca venta de ${nm(top)}` : "venta baja";
      if (top) { const d = falta.slice(0, 2); li.push(`<b>Dónde se pierde:</b> ${d.map((f) => `${nm(f)} (${X} ${fmt(f.aProj)} vs. ${O} ${fmt(f.oProm)})`).join(" y ")}: ${Math.round((sum(d.map((f) => f.gapU)) / totF) * 100)}% de las brechas por producto.`); }
    }
    if (sin.length) li.push(`<b>Sin venta ${X}:</b> ${sin.slice(0, 2).map(nm).join(", ")}${sin.length > 2 ? ` y ${sin.length - 2} más` : ""}. Posible falta de stock o exhibición.`);
    if (t.aGrow != null) li.push(`<b>Ritmo ${X}:</b> ${pct(t.aGrow)} ${A.porDia ? "por día " : ""}vs. ${A.afx[A.PA].lbl.toLowerCase()}${t.oTrend != null && Math.abs(t.oTrend) >= 0.1 ? `; ${O} ${t.oTrend > 0 ? "sube" : "baja"} ${pct(Math.abs(t.oTrend), false)} en el último trimestre` : ""}.`);
    const ah = top && top.pA != null && top.pO != null && top.pA < top.pO ? Math.round((1 - top.pA / top.pO) * 100) : 0;
    const que = {
      Atacar: `Reforzar ${t.act ? "turnos de promotora y exhibición" : "exhibición y evaluar promotora"}${top ? `, empezando por ${nm(top)}${ah ? ` (${ah}% más barato que ${O})` : ""}` : ""}.`,
      Defender: `Asegurar stock y exhibición${fuertes[0] ? ` de ${nm(fuertes[0])}` : ""}.`,
      Desarrollar: sin.length ? `Revisar stock de ${nm(sin[0])}${top && top !== sin[0] ? ` y empujar ${nm(top)}` : ""}.` : top ? `Empujar ${nm(top)} en las visitas actuales.` : "Mantener visitas.",
      Mantener: "Conservar las visitas actuales y vigilar el stock.",
    }[t.cuad];
    const k = (l, v, x) => `<div><span>${l}</span><b>${v}</b><em>${x}</em></div>`;
    return `<div class="stip-h"><strong>${esc(t.k)}</strong><span class="pill ${CUAD[t.cuad][0]}">${t.cuad}</span></div>
      <div class="stip-k">${k(`${X} ÷ ${O}`, pct1(t.share), `meta ${Math.round(META * 100)}%`)}${k(X, fmt(t.aProj) + " u.", A.cerrado ? "mes cerrado" : A.fac ? "proyección" : "a la fecha")}${k(O, fmt(t.oProm) + " u.", "mes promedio")}${k(ok ? "Sobre la meta" : "Falta", fmt(Math.abs(t.gapU)) + " u.", !ok && t.gapS > 0 ? money(t.gapS) : "por mes")}</div>
      <p class="stip-f"><b>Factor principal:</b> ${factor}.</p>
      <p>${CUAD[t.cuad][1].replace("AFIX", esc(X))}</p>
      <ul>${li.map((x) => `<li>${x}</li>`).join("")}</ul>
      <p class="stip-a"><b>Qué hacer:</b> ${que}</p>
      <div class="stip-n">${t.act ? "Con activación" : "Sin activación"} · las causas son hipótesis por validar en tienda</div>`;
  }

  let tip = null;
  const hideTip = () => { if (tip) tip.classList.remove("on"); el?.querySelectorAll(".dot.on").forEach((d) => d.classList.remove("on")); };
  function bindMatriz(A) {
    if (!tip) {
      tip = document.createElement("div"); tip.className = "stip"; tip.id = "storeTip"; tip.setAttribute("role", "tooltip"); document.body.appendChild(tip);
      window.addEventListener("scroll", hideTip, { passive: true });
      document.addEventListener("keydown", (e) => e.key === "Escape" && hideTip());
      document.addEventListener("pointerdown", (e) => { if (!e.target.closest?.(".dot")) hideTip(); });
    }
    hideTip();
    el.querySelectorAll(".dot").forEach((d) => {
      const show = () => {
        const t = A.tiendas.find((x) => x.k === d.dataset.t); if (!t) return;
        hideTip(); tip.innerHTML = fichaTienda(A, t); d.classList.add("on"); tip.classList.add("on");
        const r = d.querySelector(".pt").getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, W = document.documentElement.clientWidth, H = window.innerHeight;
        let x = r.right + 12; if (x + w > W - 8) x = r.left - w - 12;
        let y = r.top + r.height / 2 - h / 2;
        if (x < 8) { x = Math.max(8, Math.min(W - w - 8, r.left + r.width / 2 - w / 2)); y = r.bottom + 12 + h <= H - 8 ? r.bottom + 12 : r.top - h - 12; }
        tip.style.left = x + "px"; tip.style.top = Math.max(8, Math.min(H - h - 8, y)) + "px";
      };
      d.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && show());
      d.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && hideTip());
      d.addEventListener("focus", show); d.addEventListener("blur", hideTip); d.addEventListener("click", show);
    });
  }

  function rankBars(A) {
    const T = A.tiendas.filter((t) => t.share != null), mx = Math.max(META * 1.4, ...T.map((t) => t.share));
    return `<div class="rank">${T.map((t) => `<div class="rank-row"><span class="name" title="${esc(t.lbl)}">${esc(shortT(t.k))}${t.act ? '<i class="act-dot" title="Con activación"></i>' : ""}</span>
      <div class="rank-track"><div class="rank-fill ${semCls(t.share)}" style="width:${(t.share / mx) * 100}%"></div><div class="rank-meta" style="left:${(META / mx) * 100}%"></div></div>
      <span class="n">${pct1(t.share)}</span><span class="s" title="Venta ${A.MK.propia} en soles · ${A.MK.base}: ${money(t.oS)}">${money(t.aS)}</span></div>`).join("")}</div>
      <div class="legend"><span><i style="background:var(--ok)"></i>En meta</span><span><i style="background:#e0a21b"></i>Cerca (≥ ${Math.round(META * 60)}%)</span><span><i style="background:var(--coral)"></i>Lejos</span><span><i style="background:var(--coral);width:2px;height:12px;border-radius:0"></i>Meta ${Math.round(META * 100)}%</span><span>S/ = venta ${A.MK.propia} (unidades × precio de góndola)</span></div>`;
  }

  function evolChart(A) {
    const pts = A.evol.filter((p) => p.v != null);
    if (!pts.length) return '<div class="empty">Sin datos de avance.</div>';
    const W = 560, H = 220, P = { l: 40, r: 16, t: 20, b: 30 }, n = pts.length, yMax = Math.max(META * 1.4, ...pts.map((p) => p.v)) * 1.15;
    const x = (i) => P.l + (n === 1 ? (W - P.l - P.r) / 2 : (i / (n - 1)) * (W - P.l - P.r)), y = (v) => H - P.b - (v / yMax) * (H - P.t - P.b);
    let g = "";
    for (let i = 0; i <= 4; i++) { const v = (yMax / 4) * i; g += `<line class="grid" x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${P.l - 6}" y="${y(v) + 4}" text-anchor="end">${Math.round(v * 100)}%</text>`; }
    g += `<line class="goal" x1="${P.l}" x2="${W - P.r}" y1="${y(META)}" y2="${y(META)}"/><text class="goal-lbl" x="${W - P.r}" y="${y(META) - 5}" text-anchor="end">Meta ${Math.round(META * 100)}%</text>`;
    if (n > 1) g += `<polyline points="${pts.map((p, i) => `${x(i)},${y(p.v)}`).join(" ")}" fill="none" stroke="var(--purple)" stroke-width="2.5"/>`;
    pts.forEach((p, i) => (g += `<circle cx="${x(i)}" cy="${y(p.v)}" r="5" fill="${p.tipo === "mes" ? "#fff" : "var(--purple)"}" stroke="var(--purple)" stroke-width="2"/><text class="val" x="${x(i)}" y="${y(p.v) - 10}" text-anchor="middle">${pct1(p.v)}</text><text class="axis" x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc(p.lbl)}</text>`));
    return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Evolución de Afix vs. Oatey">${g}</svg>
      <div class="legend"><span><i style="background:#fff;border:2px solid var(--purple)"></i>Cierre de mes</span><span><i style="background:var(--purple)"></i>Corte semanal (proyección de cierre)</span></div>`;
  }

  function valueBars(A) {
    const S = A.skus.filter((s) => s.oS != null || s.aS != null).sort((a, b) => (b.oS || 0) - (a.oS || 0)).slice(0, 8);
    if (!S.length) return `<div class="empty">Aún no hay precios relevados para valorizar. Se toman de la pestaña Precios (mediana de los últimos 60 días).</div>`;
    const mx = Math.max(1, ...S.map((s) => Math.max(s.oS || 0, s.aS || 0)));
    return `<div class="vbars">${S.map((s) => `<div class="vrow"><div class="vname">${esc(shortSku(s.lbl))}<span>${s.gapS != null && s.gapS > 0 ? `brecha a meta ${money(s.gapS)}` : s.gapS != null ? "en meta" : "sin precio Afix"}</span></div>
      <div class="vtracks"><div class="vtrack"><div class="vfill o" style="width:${((s.oS || 0) / mx) * 100}%"></div><b>${money(s.oS)}</b></div><div class="vtrack"><div class="vfill a" style="width:${((s.aS || 0) / mx) * 100}%"></div><b>${money(s.aS)}</b></div></div></div>`).join("")}</div>
      <div class="legend"><span><i style="background:#9b93a3"></i>${A.MK.base} (mes promedio)</span><span><i style="background:var(--purple)"></i>${A.MK.propia} (${A.cerrado ? "mes cerrado" : A.fac ? "proyección del mes" : "mes a la fecha"})</span></div>`;
  }

  function heat(A) {
    const T = A.tiendas.slice().sort((a, b) => b.oProm - a.oProm), S = A.skus.slice(0, 14);
    const cell = {}; T.forEach((t) => t.filas.forEach((f) => (cell[t.k + "|" + f.sku] = f)));
    return `<div class="table-wrap"><table class="ind-table heat"><thead><tr><th>Tienda</th>${S.map((s) => `<th class="num" title="${esc(s.lbl)}">${esc(shortSku(s.lbl).replace(/^Pvc\s+/i, "").replace(/^Soldadura Pvc\s+/i, "Sold. "))}</th>`).join("")}</tr></thead><tbody>
      ${T.map((t) => `<tr><td class="nowrap"><strong>${esc(shortT(t.k))}</strong></td>${S.map((s) => {
        const f = cell[t.k + "|" + s.k]; if (!f || !f.oProm) return '<td class="num muted">—</td>';
        const r = f.aProj / f.oProm, bg = r >= META ? "#74119e" : r >= META * 0.6 ? "#a46bc0" : r >= META * 0.3 ? "#dcc8e7" : r > 0 ? "#f3e8f8" : "#fdecec";
        return `<td class="num" style="background:${bg};color:${r >= META * 0.6 ? "#fff" : "inherit"}" title="${esc(t.k)} · ${esc(s.lbl)}: ${A.MK.propia} ${fmt(f.aProj)} u. vs ${A.MK.base} ${f.oProm.toFixed(1)} u./mes">${Math.round(r * 100)}%</td>`;
      }).join("")}</tr>`).join("")}
    </tbody></table></div>`;
  }

  // ---------- Render ----------
  function render() {
    if (!el) return;
    if (!loaded) { el.innerHTML = `<div class="card panel" style="margin-top:-36px"><div class="empty">${loading ? "Cargando ventas…" : esc(err)}</div></div>`; return; }
    if (!cargas.length) {
      el.innerHTML = `<div class="card panel" style="margin-top:-36px"><div class="empty">Aún no hay ventas cargadas. Usa <b>📥 Cargar Excel de ventas por SKU</b> (abajo) para subir el primero.</div></div>`;
      return;
    }
    const C = cargas.find((c) => c.id === st.carga) || cargas[0]; st.carga = C.id;
    const A = analyze(C), T = A.tot, X = A.MK.propia, O = A.MK.base;
    const mesAv = A.nA ? MES_L[A.afx[A.LA].i] : "";
    const enMeta = A.tiendas.filter((t) => t.share != null && t.share >= META).length;
    const titular = A.nA
      ? `${X} ${A.cerrado ? "cerró" : A.fac ? "proyecta cerrar" : "lleva"} ${mesAv.toLowerCase()} con el <span>${pct1(T.share)}</span> de la venta de ${O}${T.aGrow != null ? ` y ${T.aGrow >= 0 ? "crece" : "cae"} ${pct(T.aGrow)} ${A.porDia ? "por día " : ""}vs. ${A.afx[A.PA].lbl.toLowerCase()}` : ""}.`
      : `Sin datos de ${X} en esta carga.`;
    const ac = acciones(A);
    // Participación en soles: solo productos con precio relevado de ambas marcas
    const cp = A.tiendas.flatMap((t) => t.filas).filter((f) => f.pA != null && f.pO != null), sA = sum(cp.map((f) => f.aS)), sO = sum(cp.map((f) => f.oS));
    const shareS = sO > 0 ? sA / sO : null, nSku = new Set(cp.map((f) => f.sku)).size;
    const wk = A.prev;

    el.innerHTML = `
      <div class="exec">
        <div class="exec-top">
          <div>
            <div class="exec-kicker">${A.cerrado ? `Cierre de ${mesAv.toLowerCase()}` : "Informe semanal"} · ${X} vs. ${O} en Sodimac · corte ${esc(fdc(A.corte))}${st.alcance === "act" ? " · tiendas con activación" : st.alcance === "ctrl" ? " · tiendas sin activación" : ""}${st.tienda ? " · " + esc(st.tienda) : ""}</div>
            <h2 class="exec-title">${titular}</h2>
          </div>
        </div>
        ${!A.corte ? `<div class="exec-warn">Falta la fecha de corte de esta carga: el porcentaje se calcula con el avance a la fecha (sin proyectar). Agrégala en Precios → historial de cargas.</div>` : ""}
        <div class="exec-kpis">
          <div class="xk"><div class="xk-l"><i class="sem ${semCls(T.share)}"></i>${X} vs. ${O} (${X} ÷ ${O})</div><div class="xk-duo"><div><div class="xk-v">${pct1(T.share)}</div><div class="xk-u">en unidades</div></div><div><div class="xk-v">${pct1(shareS)}</div><div class="xk-u" title="Unidades × precio de góndola relevado; ${nSku} de ${A.skus.length} productos tienen precio de ambas marcas">en soles</div></div></div><div class="xk-s">Meta ${Math.round(META * 100)}% en unidades · ${wk && wk.mismoMes ? `${pp(T.share - wk.share)} vs. proyección al ${fdc(wk.corte).replace(/ \d{4}$/, "")}` : T.sharePrev != null ? `${A.afx[A.PA].lbl}: ${pct1(T.sharePrev)}` : ""}</div></div>
          <div class="xk"><div class="xk-l"><i class="sem ${T.aGrow == null ? "neu" : T.aGrow >= 0 ? "ok" : "bad"}"></i>${X} ${mesAv.toLowerCase()}</div><div class="xk-v">${fmt(A.fac ? T.aProj : T.aLast)}<small> u.</small></div><div class="xk-s">${A.cerrado ? "mes cerrado" : A.fac ? `proyección · ${fmt(T.aLast)} u. a la fecha` : "a la fecha"}${wk && wk.mismoMes ? ` · +${fmt(T.aLast - wk.aLast)} u. desde el ${fdc(wk.corte).replace(/ \d{4}$/, "")}` : ""}</div></div>
          <div class="xk"><div class="xk-l"><i class="sem ${T.gapU <= 0 ? "ok" : "bad"}"></i>Brecha a la meta</div><div class="xk-v">${T.gapU <= 0 ? "Cumplida" : T.gapS != null ? money(T.gapS) : fmt(T.gapU) + "<small> u.</small>"}</div><div class="xk-s">${T.gapU <= 0 ? `${fmt(-T.gapU)} u./mes sobre la meta` : `${fmt(T.gapU)} u./mes por capturar`}${T.gapS != null && T.conPrecio < 0.99 ? ` · precio en ${Math.round(T.conPrecio * 100)}% de SKUs` : ""}</div></div>
          <div class="xk"><div class="xk-l"><i class="sem ${enMeta >= A.tiendas.length / 2 ? "ok" : enMeta ? "warn" : "bad"}"></i>Tiendas en meta</div><div class="xk-v">${enMeta}<small> / ${A.tiendas.length}</small></div><div class="xk-s">${O} vende ${fmt(T.oProm)} u./mes${T.oS != null ? ` (${money(T.oS)})` : ""}</div></div>
        </div>
        ${A.nA && T.share != null ? `<div class="exec-cmp">
          <div class="cmp-h"><span><b>${X}</b> ${fmt(T.aProj)} u.${T.aS != null ? ` · ${money(T.aS)}` : ""}</span><span>${T.oS != null ? `${money(T.oS)} · ` : ""}${fmt(T.oProm)} u. <b>${O}</b></span></div>
          <div class="cmp-bar"><div style="width:${Math.min(100, T.share * 100)}%"></div><i style="left:${META * 100}%" title="Meta ${Math.round(META * 100)}%"></i></div>
          <div class="cmp-f">Por cada 100 unidades de ${O}, ${X} vende ${Math.round(T.share * 100)}. ${X}: ${mesAv.toLowerCase()} ${A.cerrado ? "cerrado" : A.fac ? "proyectado" : "a la fecha"}; ${O}: ${C.datos.base_oatey ? "venta mensual fija, la misma para todos los meses" : `promedio mensual ${A.full.length ? `${A.meses[A.full[0]].lbl.toLowerCase()}–${A.meses[A.lastFull].lbl.toLowerCase()}` : ""} del historial`}.${A.porDia ? ` ${A.afx[A.PA].lbl} solo tiene ${A.afx[A.PA].dias} días de venta, por eso se compara por día.` : ""}</div>
        </div>` : ""}
        ${ac.length ? `<div class="exec-acts"><div class="exec-acts-h">Prioridades de la semana</div><div class="acts">${ac.map((a, i) => `<div class="act"><span class="act-n">${i + 1}</span><div><b>${esc(a.t)}</b><p>${esc(a.d)}</p><span class="act-r">${esc(a.r)}</span></div></div>`).join("")}</div></div>` : ""}
      </div>

      <div class="card panel ind-toolbar">
        <div class="field"><label for="tCarga">Semana (carga)</label><select id="tCarga">${cargas.map((c) => `<option value="${esc(c.id)}"${c.id === C.id ? " selected" : ""}>Corte ${esc(fdc(c.corte || c.datos.corte))} · ${esc(c.archivo)}</option>`).join("")}</select></div>
        <div class="field"><label for="tAlc">Tiendas</label><select id="tAlc"><option value="">Todas (${A.tiendasAll.length})</option><option value="act"${st.alcance === "act" ? " selected" : ""}>Con activación ${X}</option><option value="ctrl"${st.alcance === "ctrl" ? " selected" : ""}>Sin activación</option></select></div>
        <div class="field"><label for="tTienda">Tienda</label><select id="tTienda"><option value="">Todas</option>${A.tiendasAll.slice().sort((a, b) => a.localeCompare(b, "es")).map((t) => `<option${t === st.tienda ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></div>
        <div class="spacer"></div>
        <button class="btn btn-ghost" id="tPdf" title="Descarga el informe completo en PDF">⬇ Descargar PDF</button>
        <button class="btn btn-ghost" id="tPrint">Imprimir</button>
        <button class="btn btn-ghost" id="tUp" title="Subir el Excel semanal de venta Sodimac">📥 Cargar Excel</button>
        <button class="btn btn-primary" id="tCsv">Exportar (CSV)</button>
      </div>

      ${!st.tienda ? `<div class="grid2">
        <div class="card panel"><div class="panel-head"><h3>Matriz de prioridades por tienda</h3><span class="muted">Pasa el mouse o toca un círculo para ver el porqué</span></div>${scatter(A)}</div>
        <div class="card panel"><div class="panel-head"><h3>${X} vs. ${O} por tienda</h3><span class="muted">${X} ÷ ${O} en unidades · ${A.cerrado ? "mes cerrado" : A.fac ? "proyección del mes" : "a la fecha"}</span></div>${rankBars(A)}</div>
      </div>` : ""}

      <div class="grid2">
        <div class="card panel"><div class="panel-head"><h3>Evolución de ${X} vs. ${O}</h3><span class="muted">Cierres mensuales y cortes semanales</span></div>${evolChart(A)}</div>
        <div class="card panel"><div class="panel-head"><h3>¿Cuánto vale la brecha?</h3><span class="muted">Venta mensual en soles por producto · precios de góndola relevados</span></div>${valueBars(A)}</div>
      </div>

      ${A.nA && A.actVs.act.n && A.actVs.ctrl.n && !st.tienda && !st.alcance ? `<div class="card panel">
        <div class="panel-head"><h3>Efecto de la activación</h3><span class="muted">${X} ÷ ${O} por grupo de tiendas</span></div>
        <div class="duo">${[["Con activación", A.actVs.act, "var(--purple)"], ["Sin activación", A.actVs.ctrl, "#9b93a3"]].map(([n, g, c]) => `<div class="duo-c"><div class="duo-l">${n} · ${g.n} tiendas</div><div class="duo-v" style="color:${c}">${pct1(g.share)}</div><div class="duo-s">${A.nA > 1 ? `${A.afx[A.PA].lbl}: ${pct1(g.sharePrev)} → ${mesAv}: ${pct1(g.share)}` : ""}</div></div>`).join("")}</div>
        <p class="small muted" style="margin:10px 0 0">Hipótesis: la diferencia refleja el trabajo de las promotoras; validar con la misma fecha de corte en ambos grupos.</p>
      </div>` : ""}

      <details class="card panel det"><summary>Detalle por tienda</summary>
        <div class="table-wrap"><table class="ind-table"><thead><tr><th>Tienda</th><th>Cuadrante</th><th class="num">${O} u./mes</th><th class="num">Tend. ${O}</th>${A.afx.map((a) => `<th class="num">${X} ${esc(a.lbl.slice(0, 3))}</th>`).join("")}${A.fac && !A.cerrado ? `<th class="num">${X} proy.</th>` : ""}<th class="num">${X} ÷ ${O}</th><th class="num">Brecha u.</th><th class="num">Brecha S/</th></tr></thead><tbody>
          ${A.tiendas.map((t) => `<tr><td><strong>${esc(t.lbl)}</strong>${t.act ? ' <span class="pill ok">activación</span>' : ""}</td><td><span class="pill ${t.cuad === "Atacar" ? "bad" : t.cuad === "Defender" ? "ok" : "muted"}">${t.cuad}</span></td><td class="num">${fmt(t.oProm)}</td><td class="num">${pct(t.oTrend)}</td>${t.a.map((v) => `<td class="num">${fmt(v)}</td>`).join("")}${A.fac && !A.cerrado ? `<td class="num"><b>${fmt(t.aProj)}</b></td>` : ""}<td class="num"><span class="pill ${semCls(t.share) === "warn" ? "warn" : semCls(t.share)}">${pct1(t.share)}</span></td><td class="num">${fmt(Math.max(0, t.gapU))}</td><td class="num">${t.gapS != null ? money(Math.max(0, t.gapS)) : "—"}</td></tr>`).join("")}
        </tbody></table></div>
      </details>

      <details class="card panel det"><summary>Detalle por producto</summary>
        <div class="table-wrap"><table class="ind-table"><thead><tr><th>Producto</th><th class="num">${O} u./mes</th><th class="num">Precio ${O}</th><th class="num">Precio ${X}</th>${A.afx.map((a) => `<th class="num">${X} ${esc(a.lbl.slice(0, 3))}</th>`).join("")}<th class="num">${X} ÷ ${O}</th><th class="num">Brecha u.</th><th class="num">Brecha S/</th></tr></thead><tbody>
          ${A.skus.map((s) => `<tr><td><strong>${esc(s.lbl)}</strong><div class="small muted">SKU ${esc(s.k)}${s.cod ? ` · cód. ${X} ${esc(s.cod)}` : ""}</div></td><td class="num">${fmt(s.oProm)}</td><td class="num">${s.pO != null ? "S/ " + s.pO.toFixed(2) : "—"}</td><td class="num">${s.pA != null ? "S/ " + s.pA.toFixed(2) : "—"}</td>${s.a.map((v) => `<td class="num">${fmt(v)}</td>`).join("")}<td class="num"><span class="pill ${semCls(s.share)}">${pct1(s.share)}</span></td><td class="num">${fmt(Math.max(0, s.gapU))}</td><td class="num">${s.gapS != null ? money(Math.max(0, s.gapS)) : "—"}</td></tr>`).join("")}
        </tbody></table></div>
      </details>

      ${A.nA && A.tiendas.length > 1 ? `<details class="card panel det"><summary>Mapa tienda × producto (${X} ÷ ${O})</summary>
        <p class="small muted">Morado = en meta · lila = cerca · rojo claro = ${X} sin venta.</p>${heat(A)}</details>` : ""}

      <details class="card panel det"${A.sinAfix.length ? "" : " hidden"}><summary>${X} sin venta donde ${O} sí vende (${A.sinAfix.length})</summary>
        <div class="table-wrap"><table class="ind-table"><thead><tr><th>Tienda</th><th>Producto</th><th class="num">${O} u./mes</th>${A.nA > 1 ? `<th class="num">${X} ${esc(A.afx[A.PA].lbl)}</th>` : ""}</tr></thead><tbody>
          ${A.sinAfix.map((f) => `<tr><td>${esc(f.t)}${f.act ? ' <span class="pill ok">activación</span>' : ""}</td><td>${esc(f.d)}</td><td class="num">${f.oProm.toFixed(1)}</td>${A.nA > 1 ? `<td class="num">${fmt(f.a[A.PA])}</td>` : ""}</tr>`).join("")}
        </tbody></table></div>
      </details>

      <p class="small muted" style="margin:6px 4px 20px">Fuente: Excel de venta Sodimac (${esc(C.archivo)}${C.datos.base_archivo ? `; historial ${O}: ${esc(C.datos.base_archivo)}` : ""}${C.datos.base_oatey ? `; venta mensual ${O}: ${esc(C.datos.base_oatey.archivo)}` : ""}). ${O}: venta mensual por SKU; ${X}: avance del producto equivalente al corte. Porcentaje = ${X} ÷ ${O} (${C.datos.base_oatey ? "venta mensual" : "mes promedio de los meses completos"}). Proyección = avance × días del mes ÷ día de corte. Soles = unidades × precio de góndola mediano relevado por las promotoras (últimos 60 días). Solo se comparan los productos que existen en ambas marcas; no incluye CPVC ni Heavy. Meta configurable en config.js.</p>`;

    const $ = (id) => el.querySelector("#" + id);
    bindMatriz(A);
    $("tCarga").onchange = (e) => { st.carga = e.target.value; st.tienda = ""; render(); };
    $("tAlc").onchange = (e) => { st.alcance = e.target.value; st.tienda = ""; render(); };
    $("tTienda").onchange = (e) => { st.tienda = e.target.value; render(); };
    $("tPdf").onclick = async (e) => {
      const b = e.currentTarget, txt = b.textContent; b.disabled = true; b.textContent = "Generando PDF…";
      const box = document.createElement("div"), wrap = document.createElement("div"); wrap.className = "pdf-wrap";
      try {
        const h2p = await loadPDF();
        // Copia del informe sin controles, con los detalles abiertos y los colores de las variables resueltos
        box.className = "pdf-tiendas"; box.innerHTML = el.innerHTML;
        box.querySelectorAll(".ind-toolbar, details[hidden]").forEach((n) => n.remove());
        box.querySelectorAll("details").forEach((d) => (d.open = true));
        // Los gráficos SVG pasan a imagen con sus estilos copiados, para que el PDF los dibuje igual que en pantalla
        el.querySelectorAll(".dot.on").forEach((d) => d.classList.remove("on"));
        const orig = [...el.querySelectorAll("svg.chart")], copias = [...box.querySelectorAll("svg.chart")];
        await Promise.all(copias.map((svg, i) => {
          const o = orig[i], ns = [o, ...o.querySelectorAll("*")], cs = [svg, ...svg.querySelectorAll("*")];
          ns.forEach((n, k) => { const st = getComputedStyle(n), c = cs[k]; if (!c) return;
            ["fill", "stroke", "stroke-width", "stroke-dasharray", "opacity", "font-size", "font-weight", "font-family", "letter-spacing"].forEach((p) => c.style.setProperty(p, st.getPropertyValue(p))); });
          svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
          const [, , w, h] = (svg.getAttribute("viewBox") || "0 0 600 360").split(/\s+/).map(Number);
          svg.setAttribute("width", w * 2); svg.setAttribute("height", h * 2);
          const img = new Image(); img.style.cssText = "width:100%;height:auto;display:block";
          return new Promise((ok) => { img.onload = img.onerror = ok; img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg.outerHTML); svg.replaceWith(img); });
        }));
        const foot = document.createElement("p"); foot.className = "small muted"; foot.textContent = `Artecola Perú · Marketing · Generado el ${fdt(new Date().toISOString())} (Lima)`; box.appendChild(foot);
        wrap.appendChild(box); document.body.appendChild(wrap);
        await h2p().set({
          margin: [16, 0, 20, 0], // en px: el ancho útil queda igual al de la copia (1180 px) y no se recorta filename: `afix_vs_oatey_corte_${C.corte || C.datos.corte || "sin_fecha"}.pdf`,
          image: { type: "jpeg", quality: 0.95 }, html2canvas: { scale: 2, useCORS: true, backgroundColor: "#f7f5f9", scrollX: 0, scrollY: 0 },
          jsPDF: { unit: "px", format: [1180, 1669], orientation: "portrait", hotfixes: ["px_scaling"] }, pagebreak: { mode: ["css", "legacy"], avoid: [".card", ".xk", ".exec-acts", ".exec-cmp", "tr"] },
        }).from(box).save(`afix_vs_oatey_corte_${C.corte || C.datos.corte || "sin_fecha"}.pdf`);
      } catch (ex) { alert("No se pudo generar el PDF: " + ex.message); }
      wrap.remove(); b.disabled = false; b.textContent = txt;
    };
    $("tPrint").onclick = () => { el.querySelectorAll("details").forEach((d) => (d.open = true)); document.body.classList.add("print-tiendas"); window.print(); setTimeout(() => document.body.classList.remove("print-tiendas"), 500); };
    $("tUp").onclick = () => { document.getElementById("ventasCard")?.scrollIntoView({ behavior: "smooth", block: "start" }); document.getElementById("vFile")?.click(); };
    $("tCsv").onclick = () => {
      const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const D = C.datos, dec = (n) => (n == null || !isFinite(n) ? "" : String(Math.round(n * 1000) / 1000).replace(".", ","));
      const head = ["Cod. tienda", "Tienda", "Activación", "SKU Sodimac", "Cod. " + X, "Producto", ...D.meses.map((m) => O + " " + m.lbl + (m.parcial ? " (parcial)" : "")), O + " prom. meses completos", ...(D.avance || []).map((a) => X + " " + a.lbl), X + " proyección", X + " ÷ " + O, "Precio " + O, "Precio " + X, "Brecha a meta (u.)", "Brecha a meta (S/)"];
      const rows = analyze({ ...C }).tiendas.flatMap((t) => t.filas);
      const lines = rows.map((f) => [f.ct, f.t, f.act ? "Sí" : "No", f.sku, f.cod, f.d, ...f.m, dec(f.oProm), ...f.a, dec(f.aProj), dec(f.oProm ? f.aProj / f.oProm : null), dec(f.pO), dec(f.pA), dec(f.gapU), dec(f.gapS)].map(q).join(";"));
      const csv = "﻿" + head.map(q).join(";") + "\n" + lines.join("\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      a.download = `afix_vs_oatey_corte_${C.corte || C.datos.corte || "sin_fecha"}.csv`;
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
  }

  window.TiendasAdmin = {
    mount(c) { el = c; listeners.add(render); },
    async show() { render(); await ensure(); loadPrecios(); },
    _parseSheet: parseSheet, _readDaily: readDaily, _buildDaily: buildDaily, // para pruebas
  };
})();
