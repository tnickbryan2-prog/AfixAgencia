// =====================================================================
//  Panel · Ruta (beta): armar la ruta semanal de las promotoras y ver
//  sus check-ins con foto. Solo administradores.
//  Tablas: ruta_visitas, ruta_publicacion, ruta_checkins · bucket "ruta"
// =====================================================================
(function () {
  const CFG = window.APP_CONFIG || {};
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const TIENDAS = (CFG.TIENDAS || []).map((t) => (typeof t === "string" ? t : t.tienda));
  const corto = (t) => String(t || "").replace(/^Sodimac\s+/i, "").replace(/\s*\(.*\)\s*$/, "");
  const limaHoy = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());
  const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const lunesDe = (iso) => { const dow = new Date(iso + "T12:00:00Z").getUTCDay(); return addDays(iso, -((dow + 6) % 7)); };
  const fmt = (iso, o) => new Intl.DateTimeFormat("es-PE", { timeZone: "UTC", ...o }).format(new Date(iso + "T12:00:00Z"));
  const hm = (t) => (t ? String(t).slice(0, 5) : "");
  const hLima = (ts) => new Date(ts).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Lima" });
  const fDT = (ts) => new Date(ts).toLocaleString("es-PE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Lima" });
  const DOW = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

  let el = null, loading = false, err = "", msg = "";
  let P = [], V = [], C = {}, PUB = null, URLS = {};
  const st = { vista: "armar", sem: lunesDe(limaHoy()), edit: null, dia: limaHoy(), foto: null };
  const sb = () => API.client();

  async function load() {
    loading = true; err = ""; render();
    try {
      if (!P.length) {
        const r = await sb().rpc("admin_usuarios");
        if (r.error) throw r.error;
        P = (r.data || []).filter((u) => u.activo && (u.campanas || ["sodimac"]).includes("sodimac"));
      }
      const [v, p] = await Promise.all([
        sb().from("ruta_visitas").select("*").eq("semana", st.sem),
        sb().from("ruta_publicacion").select("*").eq("semana", st.sem).maybeSingle(),
      ]);
      if (v.error) throw v.error;
      V = v.data || []; PUB = p.data || null; C = {};
      if (V.length) {
        const c = await sb().from("ruta_checkins").select("*").in("visita_id", V.map((x) => x.id)).order("fecha_hora");
        if (c.error) throw c.error;
        (c.data || []).forEach((x) => { if (!C[x.visita_id] || x.validacion !== "rechazada") C[x.visita_id] = x; });
        const paths = Object.values(C).map((x) => x.foto_path).filter((x) => x && !URLS[x]);
        if (paths.length) {
          const s = await sb().storage.from("ruta").createSignedUrls(paths, 3600);
          (s.data || []).forEach((x) => { if (x.signedUrl) URLS[x.path] = x.signedUrl; });
        }
      }
    } catch (e) { err = "No se pudo cargar la ruta: " + (e.message || e); }
    loading = false; render();
  }

  const dias = () => Array.from({ length: 7 }, (_, i) => addDays(st.sem, i));
  const visita = (uid, d) => V.find((v) => v.user_id === uid && v.fecha === d);
  function estado(v) {
    const hoy = limaHoy();
    if (!v || !v.tienda) return null;
    const c = C[v.id];
    if (c && c.validacion === "rechazada") return { k: "bad", t: "Foto rechazada" };
    if (c) return c.tarde ? { k: "warn", t: `Tarde · ${c.minutos_tarde} min` } : { k: "ok", t: "✓ A tiempo" };
    if (v.fecha < hoy) return { k: "bad", t: "Sin check-in" };
    if (v.fecha === hoy) {
      const now = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Lima", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
      return now > hm(v.hora_inicio) ? { k: "bad", t: "Sin check-in" } : { k: "muted", t: "Pendiente" };
    }
    return { k: "muted", t: "Programada" };
  }

  function semanas() {
    const l0 = lunesDe(limaHoy());
    return [-4, -3, -2, -1, 0, 1, 2, 3].map((k) => addDays(l0, 7 * k));
  }
  const semLbl = (l) => `${fmt(l, { day: "numeric", month: "short" })} – ${fmt(addDays(l, 6), { day: "numeric", month: "short", year: "numeric" })}`;

  function head() {
    return `<style>
        .rt-sub{display:inline-flex;background:#fff;border:1px solid var(--line);border-radius:12px;padding:4px;gap:4px}
        .rt-sub button{border:0;background:transparent;color:#74119e;border-radius:9px;padding:9px 16px;font:inherit;font-weight:800;font-size:14px;cursor:pointer}
        .rt-sub button.on{background:#74119e;color:#fff}
        .rt-plan{width:100%;min-width:980px;border-collapse:separate;border-spacing:0}
        .rt-plan th,.rt-plan td{border-bottom:1px solid #f0ecf3;padding:6px 5px;vertical-align:middle;text-align:left}
        .rt-plan thead th{font-size:12.5px;color:var(--muted);border-bottom:1px solid var(--line)}
        .rt-plan thead th.hoy{color:#74119e}
        .rt-plan tbody th{text-transform:none;letter-spacing:0;font-size:14px;color:inherit;background:transparent}
        .rt-cell{width:100%;min-height:52px;border:1px solid #e2d3ec;background:#f8f1fc;border-radius:10px;padding:6px 8px;font:inherit;text-align:left;cursor:pointer;display:flex;flex-direction:column;gap:2px}
        .rt-cell b{font-size:12.5px;line-height:1.25}.rt-cell span{font-size:11.5px;color:var(--muted)}
        .rt-cell.off{background:#f4f2f6;border-color:#f4f2f6;color:#8a8191;align-items:center;justify-content:center;font-weight:700;font-size:12.5px}
        .rt-cell.empty{background:#fff;border:1px dashed #d9cfe0;color:#8a8191;align-items:center;justify-content:center;font-size:12.5px}
        .rt-cell.sel{border:2px solid #74119e;background:#fff}
        .rt-dot{display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:4px;vertical-align:1px}
        .rt-two{display:flex;gap:16px;flex-wrap:wrap;align-items:flex-start}
        .rt-two>.card{flex:1 1 420px;min-width:0}
        .rt-chips{display:flex;flex-wrap:wrap;gap:6px}
        .rt-ed .g2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
        .rt-ed .field{margin-bottom:10px}
        .rt-ed textarea{width:100%;box-sizing:border-box;border:1.5px solid var(--line);border-radius:12px;padding:10px;font:inherit;font-size:14.5px;min-height:64px}
        .rt-thumb{width:64px;height:48px;border-radius:8px;object-fit:cover;border:1px solid var(--line);cursor:pointer;background:#e9e2ef;display:block}
        .rt-thumb.sel{outline:2px solid #74119e;outline-offset:1px}
        .rt-big{width:100%;max-height:340px;object-fit:contain;background:#f1edf4;border-radius:12px;display:block}
        .rt-msg{font-size:14px}.rt-msg.ok{color:#1f7a45}.rt-msg.bad{color:#b42f2f}
        .rt-beta{font-size:11px;font-weight:800;background:#74119e;color:#fff;border-radius:999px;padding:2px 7px;margin-left:6px;vertical-align:2px}
      </style>
      <div class="card panel" style="margin-top:-36px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
        <div><h3 style="margin:0">Ruta semanal <span class="rt-beta">BETA</span></h3><div class="small muted">Solo la ven los administradores. Las promotoras la verán cuando se active su acceso beta. <a href="ruta.html" target="_blank" rel="noopener">Ver como la promotora →</a></div></div>
        <div class="rt-sub" role="tablist"><button role="tab" data-v="armar" class="${st.vista === "armar" ? "on" : ""}" aria-selected="${st.vista === "armar"}">Armar ruta</button><button role="tab" data-v="checkins" class="${st.vista === "checkins" ? "on" : ""}" aria-selected="${st.vista === "checkins"}">Check-ins</button></div>
      </div>`;
  }

  function armarHtml() {
    const D = dias(), hoy = limaHoy();
    const prog = V.filter((v) => v.tienda), desc = V.filter((v) => !v.tienda);
    const conRuta = new Set(V.map((v) => v.user_id)).size;
    const cuenta = {}; prog.forEach((v) => (cuenta[v.tienda] = (cuenta[v.tienda] || 0) + 1));
    const pend = PUB ? V.filter((v) => new Date(v.updated_at) > new Date(PUB.publicada_at)).length : 0;
    const stTxt = !PUB ? (V.length ? "Borrador · sin publicar" : "Sin ruta todavía") : pend ? `Publicada ${fDT(PUB.publicada_at)} · ${pend} cambio${pend === 1 ? "" : "s"} sin publicar` : `Publicada ${fDT(PUB.publicada_at)}`;
    const stCls = !PUB || pend ? "warn" : "ok";
    const ed = st.edit && P.find((p) => p.user_id === st.edit.uid);
    const ev = st.edit && visita(st.edit.uid, st.edit.d);
    return `
      <div class="card panel ind-toolbar">
        <div class="field"><label for="rtSem">Semana</label><select id="rtSem">${semanas().map((l) => `<option value="${l}"${l === st.sem ? " selected" : ""}>${esc(semLbl(l))}${l === lunesDe(hoy) ? " · actual" : ""}</option>`).join("")}</select></div>
        <button class="btn btn-ghost" id="rtCopy">Copiar semana anterior</button>
        <div class="spacer"></div>
        <span class="pill ${stCls}">${esc(stTxt)}</span>
        <button class="btn btn-primary" id="rtPub"${V.length ? "" : " disabled"}>${PUB ? "Publicar cambios" : "Publicar ruta"}</button>
      </div>
      ${msg ? `<div class="rt-msg ${msg.startsWith("✓") ? "ok" : "bad"}" style="margin:-6px 0 12px">${esc(msg)}</div>` : ""}
      <div class="kpis" style="margin-top:0">
        <div class="card kpi"><div class="lbl">Promotoras con ruta</div><div class="val">${conRuta}<small> / ${P.length}</small></div></div>
        <div class="card kpi accent"><div class="lbl">Visitas programadas</div><div class="val">${prog.length}</div></div>
        <div class="card kpi"><div class="lbl">Tiendas cubiertas</div><div class="val">${Object.keys(cuenta).length}<small> / ${TIENDAS.length}</small></div></div>
        <div class="card kpi"><div class="lbl">Días de descanso</div><div class="val">${desc.length}</div></div>
      </div>
      <div class="card panel">
        <div class="panel-head"><h3>Plan de la semana</h3><span class="muted">Haz clic en un día para asignar tienda y turno, o marcar descanso</span></div>
        ${P.length ? `<div class="table-wrap"><table class="rt-plan">
          <thead><tr><th scope="col" style="width:16%">Promotora</th>${D.map((d, i) => `<th scope="col" class="${d === hoy ? "hoy" : ""}" style="width:12%">${DOW[i]} ${fmt(d, { day: "numeric" })}${d === hoy ? " · hoy" : ""}</th>`).join("")}</tr></thead>
          <tbody>${P.map((p) => `<tr><th scope="row"><strong>${esc(p.nombre)}</strong><div class="small muted" style="font-weight:400">${esc(p.email)}</div></th>${D.map((d) => {
            const v = visita(p.user_id, d), sel = st.edit && st.edit.uid === p.user_id && st.edit.d === d, e = estado(v);
            const col = e ? { ok: "#1f8a4c", warn: "#d4a72c", bad: "#c93f3f", muted: "#c9c3cf" }[e.k] : "";
            if (!v) return `<td><button class="rt-cell empty${sel ? " sel" : ""}" data-u="${esc(p.user_id)}" data-d="${d}" aria-label="Asignar ${esc(p.nombre)} el ${esc(fmt(d, { weekday: "long", day: "numeric" }))}">+ Asignar</button></td>`;
            if (!v.tienda) return `<td><button class="rt-cell off${sel ? " sel" : ""}" data-u="${esc(p.user_id)}" data-d="${d}">Descanso</button></td>`;
            return `<td><button class="rt-cell${sel ? " sel" : ""}" data-u="${esc(p.user_id)}" data-d="${d}" title="${esc(v.tienda)}${v.nota ? " · Nota: " + esc(v.nota) : ""}"><b>${esc(corto(v.tienda))}</b><span><i class="rt-dot" style="background:${col}"></i>${hm(v.hora_inicio)}–${hm(v.hora_fin)}${v.nota ? " · nota" : ""}</span></button></td>`;
          }).join("")}</tr>`).join("")}</tbody></table></div>` : '<div class="empty">No hay promotoras activas de Sodimac. Créalas en la pestaña Usuarios.</div>'}
      </div>
      <div class="rt-two">
        <div class="card panel rt-ed" style="${ed ? "border:2px solid #74119e" : ""}">
          ${ed ? `<div class="small" style="font-weight:800;color:#74119e;text-transform:uppercase;letter-spacing:.05em">${ev ? "Editar visita" : "Nueva visita"}</div>
            <h3 style="margin:2px 0 12px">${esc(ed.nombre)} · ${esc(fmt(st.edit.d, { weekday: "long", day: "numeric", month: "short" }))}</h3>
            <div class="field"><label for="rtTienda">Tienda Sodimac</label><select id="rtTienda"><option value="__descanso"${ev && !ev.tienda ? " selected" : ""}>Descanso (día libre)</option>${[...(ed.tiendas || []), ...TIENDAS.filter((t) => !(ed.tiendas || []).includes(t))].map((t) => `<option${ev && ev.tienda === t ? " selected" : !ev && (ed.tiendas || [])[0] === t ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></div>
            <div class="g2"><div class="field"><label for="rtIni">Entrada</label><input id="rtIni" type="time" value="${hm(ev && ev.hora_inicio) || "10:00"}"></div><div class="field"><label for="rtFin">Salida</label><input id="rtFin" type="time" value="${hm(ev && ev.hora_fin) || "19:00"}"></div></div>
            <div class="field"><label for="rtNota">Nota para la promotora (opcional)</label><textarea id="rtNota" maxlength="300" placeholder="Ej. toma la foto con la cabecera de Afix">${esc((ev && ev.nota) || "")}</textarea></div>
            <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn btn-primary" id="rtSave">Guardar visita</button>${ev ? '<button class="btn btn-ghost" id="rtDel">Quitar</button>' : ""}<button class="btn btn-ghost" id="rtClose">Cerrar</button></div>
            ${ev && C[ev.id] ? '<div class="small muted" style="margin-top:8px">Esta visita ya tiene check-in: no se puede quitar.</div>' : ""}`
          : `<h3 style="margin:0 0 6px">Editar visita</h3><div class="muted">Elige un día en el plan para asignar tienda, turno y una nota.</div>`}
        </div>
        <div class="card panel">
          <h3 style="margin:0 0 10px">Cobertura de tiendas</h3>
          ${TIENDAS.filter((t) => !cuenta[t]).length ? `<div class="alert-item bad" style="margin-bottom:10px"><b>${TIENDAS.filter((t) => !cuenta[t]).length} tienda(s) sin visita esta semana</b></div>` : ""}
          <div class="rt-chips">${TIENDAS.map((t) => `<span class="pill ${cuenta[t] ? "ok" : "bad"}">${esc(corto(t))} · ${cuenta[t] || 0}</span>`).join("")}</div>
          <div class="small muted" style="margin-top:8px">Visitas programadas por tienda en la semana.</div>
        </div>
      </div>`;
  }

  function checkinsHtml() {
    const D = dias();
    if (!D.includes(st.dia)) st.dia = D.includes(limaHoy()) ? limaHoy() : D[0];
    const del = V.filter((v) => v.fecha === st.dia && v.tienda);
    const est = del.map((v) => ({ v, p: P.find((p) => p.user_id === v.user_id), c: C[v.id], e: estado(v) }));
    const n = (k) => est.filter((x) => x.e && x.e.k === k).length;
    const sinCk = est.filter((x) => x.e && x.e.t === "Sin check-in");
    const fsel = st.foto && Object.values(C).find((c) => c.id === st.foto);
    const fv = fsel && V.find((v) => v.id === fsel.visita_id), fp = fv && P.find((p) => p.user_id === fv.user_id);
    const hoy = limaHoy();
    const sem = P.map((p) => {
      const vs = V.filter((v) => v.user_id === p.user_id && v.tienda && v.fecha <= hoy);
      const cs = vs.map((v) => C[v.id]).filter((c) => c && c.validacion !== "rechazada");
      return { p, prog: vs.length, ck: cs.length, ok: cs.filter((c) => !c.tarde).length, tarde: cs.filter((c) => c.tarde).length, sin: vs.length - cs.length };
    }).filter((x) => x.prog);
    const tot = sem.reduce((a, x) => ({ prog: a.prog + x.prog, ck: a.ck + x.ck, ok: a.ok + x.ok, tarde: a.tarde + x.tarde, sin: a.sin + x.sin }), { prog: 0, ck: 0, ok: 0, tarde: 0, sin: 0 });
    const pct = (a, b) => (b ? Math.round((a / b) * 100) + "%" : "—");
    return `
      <div class="card panel ind-toolbar">
        <div class="field"><label for="rtSem">Semana</label><select id="rtSem">${semanas().map((l) => `<option value="${l}"${l === st.sem ? " selected" : ""}>${esc(semLbl(l))}</option>`).join("")}</select></div>
        <div class="field"><label for="rtDia">Día</label><select id="rtDia">${D.map((d) => `<option value="${d}"${d === st.dia ? " selected" : ""}>${esc(fmt(d, { weekday: "long", day: "numeric", month: "short" }))}${d === hoy ? " · hoy" : ""}</option>`).join("")}</select></div>
        <div class="spacer"></div>
        <button class="btn btn-ghost" id="rtReload">Actualizar</button>
        <button class="btn btn-primary" id="rtCsv"${V.length ? "" : " disabled"}>Exportar semana (CSV)</button>
      </div>
      <div class="kpis" style="margin-top:0">
        <div class="card kpi"><div class="lbl">Visitas del día</div><div class="val">${est.length}</div></div>
        <div class="card kpi accent"><div class="lbl">Check-in a tiempo</div><div class="val" style="color:#1f7a45">${n("ok")}</div></div>
        <div class="card kpi"><div class="lbl">Tarde</div><div class="val" style="color:#8a5d00">${n("warn")}</div></div>
        <div class="card kpi warn"><div class="lbl">Sin check-in</div><div class="val">${sinCk.length}</div></div>
      </div>
      ${sinCk.length ? `<div class="alerts"><div class="alert-item bad"><b>Sin check-in:</b><span>${sinCk.map((x) => `${esc(x.p ? x.p.nombre : "?")} en ${esc(corto(x.v.tienda))} (turno ${hm(x.v.hora_inicio)})`).join(" · ")}</span></div></div>` : ""}
      <div class="rt-two">
        <div class="card panel" style="flex:999 1 600px">
          <div class="panel-head"><h3>${esc(fmt(st.dia, { weekday: "long", day: "numeric", month: "long" }))}</h3></div>
          ${est.length ? `<div class="table-wrap"><table class="ind-table"><thead><tr><th>Promotora</th><th>Tienda</th><th>Turno</th><th>Check-in</th><th>Estado</th><th>Ubicación</th><th>Foto</th></tr></thead><tbody>
            ${est.map((x) => `<tr><td><strong>${esc(x.p ? x.p.nombre : "?")}</strong></td><td>${esc(corto(x.v.tienda))}</td><td class="muted nowrap">${hm(x.v.hora_inicio)}–${hm(x.v.hora_fin)}</td>
              <td class="nowrap"><b>${x.c ? hLima(x.c.fecha_hora) : "—"}</b></td><td><span class="pill ${x.e.k}">${esc(x.e.t)}</span>${x.c && x.c.validacion === "ok" ? ' <span class="pill ok">Foto validada</span>' : ""}</td>
              <td class="small">${x.c && x.c.lat != null ? `<a href="https://www.google.com/maps?q=${x.c.lat},${x.c.lng}" target="_blank" rel="noopener">Ver mapa</a> ±${Math.round(x.c.precision_m || 0)} m` : '<span class="muted">—</span>'}</td>
              <td>${x.c && URLS[x.c.foto_path] ? `<img class="rt-thumb${st.foto === x.c.id ? " sel" : ""}" src="${esc(URLS[x.c.foto_path])}" alt="Foto de ${esc(x.p ? x.p.nombre : "")}" data-f="${x.c.id}" tabindex="0">` : '<span class="muted small">Sin foto</span>'}</td></tr>`).join("")}
          </tbody></table></div>` : '<div class="empty">No hay visitas programadas este día.</div>'}
        </div>
        <div class="card panel" style="flex:1 1 300px">
          ${fsel ? `<h3 style="margin:0 0 10px">Foto de ${esc(fp ? fp.nombre : "")}</h3>
            <img class="rt-big" src="${esc(URLS[fsel.foto_path] || "")}" alt="Foto del check-in">
            <div class="small" style="margin:10px 0;display:grid;gap:3px"><span><b>Tienda:</b> ${esc(fv ? fv.tienda : "")}</span><span><b>Check-in:</b> ${esc(fDT(fsel.fecha_hora))} · turno ${hm(fv && fv.hora_inicio)}</span>${fsel.validacion ? `<span><b>${fsel.validacion === "ok" ? "Validada" : "Rechazada"}</b> por ${esc(fsel.validado_por || "")}</span>` : ""}</div>
            <div style="display:flex;gap:8px"><button class="btn btn-primary" style="flex:1;background:#1f7a45" data-val="ok">Validar foto</button><button class="btn btn-ghost" style="flex:1;color:#b42f2f" data-val="rechazada">No válida</button></div>
            <div class="small muted" style="margin-top:8px">Si la marcas como no válida, la promotora puede repetir el check-in.</div>`
          : `<h3 style="margin:0 0 6px">Foto del check-in</h3><div class="muted">Haz clic en una foto de la tabla para verla grande y validarla.</div>`}
        </div>
      </div>
      <div class="card panel">
        <div class="panel-head"><h3>Cumplimiento de la semana</h3><span class="muted">Hasta hoy · puntualidad ${pct(tot.ok, tot.ck)}</span></div>
        ${sem.length ? `<div class="table-wrap"><table class="ind-table"><thead><tr><th>Promotora</th><th class="num">Programadas</th><th class="num">Con check-in</th><th class="num">A tiempo</th><th class="num">Tarde</th><th class="num">Sin check-in</th><th class="num">Cumplimiento</th></tr></thead><tbody>
          ${sem.map((x) => `<tr><td><strong>${esc(x.p.nombre)}</strong></td><td class="num">${x.prog}</td><td class="num">${x.ck}</td><td class="num">${x.ok}</td><td class="num">${x.tarde}</td><td class="num"${x.sin ? ' style="color:#b42f2f;font-weight:800"' : ""}>${x.sin}</td><td class="num"><b style="color:${x.sin ? "#b42f2f" : "#1f7a45"}">${pct(x.ck, x.prog)}</b></td></tr>`).join("")}
          <tr><td><strong>Total</strong></td><td class="num"><b>${tot.prog}</b></td><td class="num"><b>${tot.ck}</b></td><td class="num"><b>${tot.ok}</b></td><td class="num"><b>${tot.tarde}</b></td><td class="num"><b>${tot.sin}</b></td><td class="num"><b>${pct(tot.ck, tot.prog)}</b></td></tr>
        </tbody></table></div>` : '<div class="empty">Aún no hay visitas vencidas esta semana.</div>'}
      </div>`;
  }

  function render() {
    if (!el) return;
    if (loading && !V.length && !P.length) { el.innerHTML = head() + '<div class="card panel"><div class="empty">Cargando ruta…</div></div>'; bindHead(); return; }
    el.innerHTML = head() + (err ? `<div class="alert alert-error">${esc(err)}</div>` : "") + (st.vista === "armar" ? armarHtml() : checkinsHtml());
    bindHead(); bind();
  }

  function bindHead() {
    el.querySelectorAll(".rt-sub button").forEach((b) => (b.onclick = () => { st.vista = b.dataset.v; msg = ""; render(); }));
  }

  function csv() {
    const lines = [["Fecha", "Promotora", "Tienda", "Entrada", "Salida", "Check-in", "Estado", "Minutos tarde", "Validación", "Nota"]];
    V.slice().sort((a, b) => a.fecha.localeCompare(b.fecha)).forEach((v) => {
      const p = P.find((x) => x.user_id === v.user_id), c = C[v.id], e = estado(v);
      lines.push([v.fecha, p ? p.nombre : "", v.tienda || "Descanso", hm(v.hora_inicio), hm(v.hora_fin), c ? hLima(c.fecha_hora) : "", e ? e.t : "Descanso", c ? c.minutos_tarde : "", c ? c.validacion || "" : "", v.nota || ""]);
    });
    const txt = "\ufeff" + lines.map((l) => l.map((x) => `"${String(x ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([txt], { type: "text/csv;charset=utf-8" }));
    a.download = `ruta-${st.sem}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function bind() {
    const q = (s) => el.querySelector(s);
    const sem = q("#rtSem"); if (sem) sem.onchange = () => { st.sem = sem.value; st.edit = null; st.foto = null; msg = ""; load(); };
    if (st.vista === "checkins") {
      q("#rtDia").onchange = (e) => { st.dia = e.target.value; st.foto = null; render(); };
      q("#rtReload").onclick = load;
      q("#rtCsv").onclick = csv;
      el.querySelectorAll("[data-f]").forEach((i) => { i.onclick = () => { st.foto = +i.dataset.f; render(); }; i.onkeydown = (e) => { if (e.key === "Enter") i.click(); }; });
      el.querySelectorAll("[data-val]").forEach((b) => (b.onclick = async () => {
        b.disabled = true;
        const { error } = await sb().from("ruta_checkins").update({ validacion: b.dataset.val }).eq("id", st.foto);
        if (error) { alert("No se pudo guardar: " + error.message); b.disabled = false; return; }
        await load();
      }));
      return;
    }
    el.querySelectorAll(".rt-cell").forEach((b) => (b.onclick = () => { st.edit = { uid: b.dataset.u, d: b.dataset.d }; msg = ""; render(); const ed = el.querySelector(".rt-ed"); if (ed) ed.scrollIntoView({ behavior: "smooth", block: "nearest" }); }));
    const close = q("#rtClose"); if (close) close.onclick = () => { st.edit = null; render(); };
    const save = q("#rtSave"); if (save) save.onclick = async () => {
      const t = q("#rtTienda").value, ini = q("#rtIni").value, fin = q("#rtFin").value, nota = q("#rtNota").value.trim();
      const desc = t === "__descanso";
      if (!desc && (!ini || !fin || fin <= ini)) { alert("Revisa el turno: la salida debe ser después de la entrada."); return; }
      save.disabled = true;
      const row = { user_id: st.edit.uid, fecha: st.edit.d, semana: st.sem, tienda: desc ? null : t, hora_inicio: desc ? null : ini, hora_fin: desc ? null : fin, nota: nota || null };
      const { error } = await sb().from("ruta_visitas").upsert(row, { onConflict: "user_id,fecha" });
      if (error) { save.disabled = false; alert("No se pudo guardar: " + error.message); return; }
      msg = "✓ Visita guardada." + (PUB ? " Recuerda publicar los cambios." : "");
      st.edit = null; await load();
    };
    const del = q("#rtDel"); if (del) del.onclick = async () => {
      const v = visita(st.edit.uid, st.edit.d);
      if (!v) return;
      if (C[v.id]) { alert("Esta visita ya tiene check-in; no se puede quitar. Puedes cambiar la tienda o el turno."); return; }
      if (!confirm("¿Quitar esta visita de la ruta?")) return;
      const { error } = await sb().from("ruta_visitas").delete().eq("id", v.id);
      if (error) { alert("No se pudo quitar: " + error.message); return; }
      msg = "✓ Visita quitada."; st.edit = null; await load();
    };
    q("#rtCopy").onclick = async () => {
      const prev = addDays(st.sem, -7);
      const r = await sb().from("ruta_visitas").select("user_id,fecha,tienda,hora_inicio,hora_fin,nota").eq("semana", prev);
      if (r.error) { alert(r.error.message); return; }
      const nuevos = (r.data || []).map((v) => ({ ...v, fecha: addDays(v.fecha, 7), semana: st.sem })).filter((v) => !visita(v.user_id, v.fecha) && P.some((p) => p.user_id === v.user_id));
      if (!nuevos.length) { alert("La semana anterior no tiene visitas para copiar (o esta semana ya las tiene)."); return; }
      if (!confirm(`Se copiarán ${nuevos.length} día(s) de la semana anterior. Los días que ya asignaste no se tocan. ¿Continuar?`)) return;
      const { error } = await sb().from("ruta_visitas").upsert(nuevos, { onConflict: "user_id,fecha", ignoreDuplicates: true });
      if (error) { alert("No se pudo copiar: " + error.message); return; }
      msg = `✓ ${nuevos.length} día(s) copiados. Revisa y publica.`; await load();
    };
    q("#rtPub").onclick = async (e) => {
      if (!confirm(PUB ? "¿Publicar los cambios de esta semana?" : "¿Publicar la ruta de esta semana? Las promotoras con acceso beta la verán en “Mi ruta”.")) return;
      e.target.disabled = true;
      const u = await sb().auth.getUser();
      const { error } = await sb().from("ruta_publicacion").upsert({ semana: st.sem, publicada_at: new Date().toISOString(), publicada_por: u.data && u.data.user ? u.data.user.email : null }, { onConflict: "semana" });
      if (error) { e.target.disabled = false; alert("No se pudo publicar: " + error.message); return; }
      msg = "✓ Ruta publicada."; await load();
    };
  }

  window.RutaAdmin = {
    mount(c) { el = c; },
    show() { if (!loading) load(); },
  };
})();
