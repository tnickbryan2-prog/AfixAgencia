// =====================================================================
//  Panel · Ruta: armar la ruta semanal de las promotoras y ver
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
  const tol = (t) => { const [h, m] = String(t).split(":").map(Number), x = h * 60 + m + 15; return String(Math.floor(x / 60)).padStart(2, "0") + ":" + String(x % 60).padStart(2, "0"); };
  const ALERTAS = {
    foto_otro_dia: ["Foto de otro día", "bad"], foto_repetida: ["Foto repetida", "bad"], posible_replica: ["Posible réplica", "warn"],
    sin_fecha_foto: ["Foto sin fecha", "bad"], foto_de_hace_horas: ["Foto tomada +1 h antes", "warn"], foto_fuera_de_hora: ["Foto no tomada en el momento", "bad"],
    hora_celular_distinta: ["Hora del celular distinta a Perú", "bad"], zona_horaria_distinta: ["Celular sin zona horaria de Perú", "bad"],
  };
  const chipsAlerta = (c) => (c && c.alertas && c.alertas.length ? c.alertas.map((a) => `<span class="pill ${(ALERTAS[a] || ["", "muted"])[1]}" title="${esc(c.motivo || "")}">⚠ ${esc((ALERTAS[a] || [a])[0])}</span>`).join(" ") : "");

  let el = null, loading = false, err = "", msg = "";
  let P = [], V = [], C = {}, PUB = null, URLS = {}, RF = {};
  const st = { vista: "armar", sem: lunesDe(limaHoy()), edit: null, dia: limaHoy(), foto: null, hProm: "", hDesde: "", hHasta: "", hMax: 60, lMax: 40 };
  let H = null;
  const sb = () => API.client();

  async function load() {
    loading = true; err = ""; render();
    try {
      if (!P.length) {
        const r = await sb().rpc("ruta_promotoras");
        if (r.error) throw r.error;
        P = (r.data || []).filter((u) => u.activo && (u.campanas || ["sodimac"]).includes("sodimac"));
      }
      try { await sb().rpc("ruta_cerrar_refrigerios"); } catch {}
      const [v, p, rf] = await Promise.all([
        sb().from("ruta_visitas").select("*").eq("semana", st.sem).order("fecha").order("orden"),
        sb().from("ruta_publicacion").select("*").eq("semana", st.sem).maybeSingle(),
        sb().from("ruta_refrigerios").select("*").gte("fecha", st.sem).lte("fecha", addDays(st.sem, 6)),
      ]);
      if (v.error) throw v.error;
      V = v.data || []; PUB = p.data || null; C = {};
      RF = {}; (rf.data || []).forEach((r) => (RF[r.user_id + "|" + r.fecha] = r));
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
  const visita = (uid, d, o = 1) => V.find((v) => v.user_id === uid && v.fecha === d && (v.orden || 1) === o);
  const visitasDia = (uid, d) => V.filter((v) => v.user_id === uid && v.fecha === d).sort((a, b) => (a.orden || 1) - (b.orden || 1));
  // Refrigerio: 60 min; pasado eso termina solo y corre la demora de reingreso hasta que la promotora marque su vuelta
  const refDemoraVivo = (r) => Math.max(0, Math.floor((Date.now() - new Date(r.inicio).getTime()) / 60000) - (r.permitido_min || 60));
  const refEstado = (r) => {
    if (!r) return null;
    if (r.reingreso) return r.demora_min > 0 ? { k: "bad", t: `Demora de reingreso ${r.demora_min} min` } : { k: "ok", t: "✓ Volvió a tiempo" };
    if (r.sin_reingreso) return { k: "bad", t: `Sin reingreso · ${r.demora_min || 0} min` };
    const d = refDemoraVivo(r);
    return d > 0 ? { k: "bad", t: `Demora de reingreso ${d} min (en curso)` } : { k: "muted", t: "En refrigerio" };
  };
  function estado(v) {
    const hoy = limaHoy();
    if (!v || !v.tienda) return null;
    const c = C[v.id];
    if (c && c.validacion === "rechazada") return { k: "bad", t: c.validado_por === "sistema" ? "Rechazado (foto)" : "Foto rechazada" };
    if (c) return c.tarde ? { k: "warn", t: `Tardanza · ${c.minutos_tarde} min` } : { k: "ok", t: "✓ Puntual" };
    if (v.fecha < hoy) return { k: "bad", t: "Sin check-in" };
    if (v.fecha === hoy) {
      const now = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Lima", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
      return now > tol(v.hora_inicio) ? { k: "bad", t: "Sin check-in" } : { k: "muted", t: "Pendiente" };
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
        .rt-stack{display:flex;flex-direction:column;gap:4px}
        .rt-add{border:1px dashed #d9cfe0;background:#fff;color:#74119e;border-radius:8px;font:inherit;font-size:11.5px;font-weight:700;padding:4px 6px;cursor:pointer;min-height:28px}
        .rt-ref{font-size:11.5px;color:var(--muted);padding-left:2px}
        .rt-dup{border-top:1px solid var(--line);margin-top:14px;padding-top:12px}
        .rt-dias{display:flex;flex-wrap:wrap;gap:6px}
        .rt-dias label{display:flex;align-items:center;gap:6px;border:1.5px solid var(--line);border-radius:10px;padding:0 10px;min-height:40px;font-size:13.5px;font-weight:600;cursor:pointer;margin:0}
        .rt-dias label:has(input:checked){border-color:#74119e;background:#f3e8f8}
        .rt-dias input{width:16px!important;height:16px!important;min-height:0!important;margin:0;accent-color:#74119e}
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
        <div><h3 style="margin:0">Ruta semanal</h3><div class="small muted">Cada promotora ve solo su ruta publicada en “Mi ruta”. <a href="ruta.html" target="_blank" rel="noopener">Ver como la promotora →</a></div></div>
        <div class="rt-sub" role="tablist"><button role="tab" data-v="armar" class="${st.vista === "armar" ? "on" : ""}" aria-selected="${st.vista === "armar"}">Armar ruta</button><button role="tab" data-v="checkins" class="${st.vista === "checkins" ? "on" : ""}" aria-selected="${st.vista === "checkins"}">Check-ins</button><button role="tab" data-v="historial" class="${st.vista === "historial" ? "on" : ""}" aria-selected="${st.vista === "historial"}">Historial</button></div>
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
    const ev = st.edit && visita(st.edit.uid, st.edit.d, st.edit.o);
    const otra = st.edit && visita(st.edit.uid, st.edit.d, st.edit.o === 1 ? 2 : 1);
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
        <div class="panel-head"><h3>Plan de la semana</h3><span class="muted">Haz clic en un día para asignar tienda y turno, o marcar descanso · hasta 2 tiendas por día</span></div>
        ${P.length ? `<div class="table-wrap"><table class="rt-plan">
          <thead><tr><th scope="col" style="width:16%">Promotora</th>${D.map((d, i) => `<th scope="col" class="${d === hoy ? "hoy" : ""}" style="width:12%">${DOW[i]} ${fmt(d, { day: "numeric" })}${d === hoy ? " · hoy" : ""}</th>`).join("")}</tr></thead>
          <tbody>${P.map((p) => `<tr><th scope="row"><strong>${esc(p.nombre)}</strong><div class="small muted" style="font-weight:400">${esc(p.email)}</div></th>${D.map((d) => {
            const vs = visitasDia(p.user_id, d), isSel = (o) => st.edit && st.edit.uid === p.user_id && st.edit.d === d && st.edit.o === o;
            if (!vs.length) return `<td><button class="rt-cell empty${isSel(1) ? " sel" : ""}" data-u="${esc(p.user_id)}" data-d="${d}" data-o="1" aria-label="Asignar ${esc(p.nombre)} el ${esc(fmt(d, { weekday: "long", day: "numeric" }))}">+ Asignar</button></td>`;
            if (!vs[0].tienda) return `<td><button class="rt-cell off${isSel(1) ? " sel" : ""}" data-u="${esc(p.user_id)}" data-d="${d}" data-o="1">Descanso</button></td>`;
            const rf = RF[p.user_id + "|" + d];
            return `<td><div class="rt-stack">${vs.map((v) => { const e = estado(v), col = e ? { ok: "#1f8a4c", warn: "#d4a72c", bad: "#c93f3f", muted: "#c9c3cf" }[e.k] : "", o = v.orden || 1;
              return `<button class="rt-cell${isSel(o) ? " sel" : ""}" data-u="${esc(p.user_id)}" data-d="${d}" data-o="${o}" title="${esc(v.tienda)}${v.nota ? " · Nota: " + esc(v.nota) : ""}"><b>${vs.length > 1 ? o + ". " : ""}${esc(corto(v.tienda))}</b><span><i class="rt-dot" style="background:${col}"></i>${hm(v.hora_inicio)}–${hm(v.hora_fin)}${v.nota ? " · nota" : ""}</span></button>`; }).join("")}
              ${vs.length === 1 ? `<button class="rt-add" data-u="${esc(p.user_id)}" data-d="${d}" data-o="2" aria-label="Agregar segunda tienda">+ 2ª tienda</button>` : ""}${rf ? `<span class="rt-ref" title="Refrigerio">🍽 ${rf.minutos != null ? rf.minutos + " min" : "en curso"}</span>` : ""}</div></td>`;
          }).join("")}</tr>`).join("")}</tbody></table></div>` : '<div class="empty">No hay promotoras activas de Sodimac. Créalas en la pestaña Usuarios.</div>'}
      </div>
      <div class="rt-two">
        <div class="card panel rt-ed" style="${ed ? "border:2px solid #74119e" : ""}">
          ${ed ? `<div class="small" style="font-weight:800;color:#74119e;text-transform:uppercase;letter-spacing:.05em">${ev ? "Editar visita" : "Nueva visita"}</div>
            <h3 style="margin:2px 0 12px">${esc(ed.nombre)} · ${esc(fmt(st.edit.d, { weekday: "long", day: "numeric", month: "short" }))}${st.edit.o === 2 || otra ? ` · tienda ${st.edit.o}` : ""}</h3>
            <div class="field"><label for="rtTienda">Tienda Sodimac</label><select id="rtTienda">${st.edit.o === 1 && !otra ? `<option value="__descanso"${ev && !ev.tienda ? " selected" : ""}>Descanso (día libre)</option>` : ""}${[...(ed.tiendas || []), ...TIENDAS.filter((t) => !(ed.tiendas || []).includes(t))].map((t) => `<option${ev && ev.tienda === t ? " selected" : !ev && (ed.tiendas || [])[0] === t ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></div>
            <div class="g2"><div class="field"><label for="rtIni">Ingreso (puntual hasta +15 min)</label><input id="rtIni" type="time" value="${hm(ev && ev.hora_inicio) || (st.edit.o === 2 && otra && otra.hora_fin ? hm(otra.hora_fin) : "08:30")}"></div><div class="field"><label for="rtFin">Salida</label><input id="rtFin" type="time" value="${hm(ev && ev.hora_fin) || (st.edit.o === 2 && otra && otra.hora_fin && hm(otra.hora_fin) >= "17:00" ? "" : "17:00")}"></div></div>
            <div class="field"><label for="rtNota">Nota para la promotora (opcional)</label><textarea id="rtNota" maxlength="300" placeholder="Ej. toma la foto con la cabecera de Afix">${esc((ev && ev.nota) || "")}</textarea></div>
            <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn btn-primary" id="rtSave">Guardar visita</button>${ev ? '<button class="btn btn-ghost" id="rtDel">Quitar</button>' : ""}<button class="btn btn-ghost" id="rtClose">Cerrar</button></div>
            ${ev && C[ev.id] ? '<div class="small muted" style="margin-top:8px">Esta visita ya tiene check-in: no se puede quitar.</div>' : ""}
            ${visitasDia(st.edit.uid, st.edit.d).length ? `<div class="rt-dup">
              <div class="small" style="font-weight:800;color:#74119e;text-transform:uppercase;letter-spacing:.05em">Duplicar este día</div>
              <div class="small muted" style="margin:2px 0 8px">Copia ${esc(visitasDia(st.edit.uid, st.edit.d).map((v) => v.tienda ? `${corto(v.tienda)} ${hm(v.hora_inicio)}–${hm(v.hora_fin)}` : "Descanso").join(" + "))} a los días que marques. Luego puedes editar cada día.</div>
              <div class="rt-dias">${dias().filter((d) => d !== st.edit.d).map((d) => { const ya = visitasDia(st.edit.uid, d); return `<label title="${esc(ya.map((v) => v.tienda ? corto(v.tienda) : "Descanso").join(" + "))}"><input type="checkbox" value="${d}"> ${DOW[(new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7]} ${fmt(d, { day: "numeric" })}${ya.length ? ' <span class="muted">· ocupado</span>' : ""}</label>`; }).join("")}</div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn btn-ghost" id="rtDupSem" type="button">Marcar Lun a Sáb</button><button class="btn btn-primary" id="rtDup" type="button">Duplicar</button></div>
            </div>` : ""}`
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
    const refDia = Object.values(RF).filter((r) => r.fecha === st.dia);
    const hT = (ts) => (ts ? hLima(ts) : "—");
    return `
      <div class="card panel ind-toolbar">
        <div class="field"><label for="rtSem">Semana</label><select id="rtSem">${semanas().map((l) => `<option value="${l}"${l === st.sem ? " selected" : ""}>${esc(semLbl(l))}</option>`).join("")}</select></div>
        <div class="field"><label for="rtDia">Día</label><select id="rtDia">${D.map((d) => `<option value="${d}"${d === st.dia ? " selected" : ""}>${esc(fmt(d, { weekday: "long", day: "numeric", month: "short" }))}${d === hoy ? " · hoy" : ""}</option>`).join("")}</select></div>
        <div class="spacer"></div>
        <button class="btn btn-ghost" id="rtReload">Actualizar</button>
        <button class="btn btn-primary" id="rtCsv"${V.length ? "" : " disabled"}>Exportar semana (CSV)</button>
      </div>
      <div class="kpis" style="margin-top:0;grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">
        <div class="card kpi" style="grid-column:auto"><div class="lbl">Visitas del día</div><div class="val">${est.length}</div></div>
        <div class="card kpi accent"><div class="lbl">Puntuales (≤ 15 min)</div><div class="val" style="color:#1f7a45">${n("ok")}</div></div>
        <div class="card kpi"><div class="lbl">Tardanzas</div><div class="val" style="color:#8a5d00">${n("warn")}</div></div>
        <div class="card kpi warn"><div class="lbl">Sin check-in</div><div class="val">${sinCk.length}</div></div>
        <div class="card kpi"><div class="lbl">En refrigerio ahora</div><div class="val">${refDia.filter((r) => !r.fin).length}</div><div class="sub">${refDia.length} refrigerio(s) hoy</div></div>
      </div>
      ${sinCk.length ? `<div class="alerts"><div class="alert-item bad"><b>Sin check-in:</b><span>${sinCk.map((x) => `${esc(x.p ? x.p.nombre : "?")} en ${esc(corto(x.v.tienda))} (turno ${hm(x.v.hora_inicio)})`).join(" · ")}</span></div></div>` : ""}
      <div class="rt-two">
        <div class="card panel" style="flex:999 1 600px">
          <div class="panel-head"><h3>${esc(fmt(st.dia, { weekday: "long", day: "numeric", month: "long" }))}</h3></div>
          ${est.length ? `<div class="table-wrap"><table class="ind-table"><thead><tr><th>Promotora</th><th>Tienda</th><th>Turno</th><th>Check-in</th><th>Estado</th><th>Ubicación</th><th>Foto</th></tr></thead><tbody>
            ${est.map((x) => `<tr><td><strong>${esc(x.p ? x.p.nombre : "?")}</strong></td><td>${esc(corto(x.v.tienda))}${visitasDia(x.v.user_id, x.v.fecha).length > 1 ? `<div class="small muted">tienda ${x.v.orden || 1} de 2</div>` : ""}</td><td class="muted nowrap">${hm(x.v.hora_inicio)}–${hm(x.v.hora_fin)}<div class="small">puntual hasta ${tol(x.v.hora_inicio)}</div></td>
              <td class="nowrap"><b>${x.c ? hLima(x.c.fecha_hora) : "—"}</b></td><td><span class="pill ${x.e.k}">${esc(x.e.t)}</span>${x.c && x.c.validacion === "ok" ? ' <span class="pill ok">Foto validada</span>' : ""} ${chipsAlerta(x.c)}</td>
              <td class="small">${x.c && x.c.lat != null ? `<a href="https://www.google.com/maps?q=${x.c.lat},${x.c.lng}" target="_blank" rel="noopener">Ver mapa</a> ±${Math.round(x.c.precision_m || 0)} m` : '<span class="muted">—</span>'}</td>
              <td>${x.c && URLS[x.c.foto_path] ? `<img class="rt-thumb${st.foto === x.c.id ? " sel" : ""}" src="${esc(URLS[x.c.foto_path])}" alt="Foto de ${esc(x.p ? x.p.nombre : "")}" data-f="${x.c.id}" tabindex="0">` : '<span class="muted small">Sin foto</span>'}</td></tr>`).join("")}
          </tbody></table></div>` : '<div class="empty">No hay visitas programadas este día.</div>'}
        </div>
        <div class="card panel" style="flex:1 1 300px">
          ${fsel ? `<h3 style="margin:0 0 10px">Foto de ${esc(fp ? fp.nombre : "")}</h3>
            <img class="rt-big" src="${esc(URLS[fsel.foto_path] || "")}" alt="Foto del check-in">
            <div class="small" style="margin:10px 0;display:grid;gap:3px"><span><b>Tienda:</b> ${esc(fv ? fv.tienda : "")}</span><span><b>Check-in:</b> ${esc(fDT(fsel.fecha_hora))} · turno ${hm(fv && fv.hora_inicio)}</span><span><b>Hora del celular:</b> ${fsel.hora_celular ? esc(hLima(fsel.hora_celular)) : "—"}${fsel.desfase_seg != null ? ` · diferencia con Perú ${Math.abs(fsel.desfase_seg) < 60 ? fsel.desfase_seg + " s" : Math.round(fsel.desfase_seg / 60) + " min"}` : ""}${fsel.zona_celular ? " · " + esc(fsel.zona_celular) : ""}</span><span><b>Foto tomada:</b> ${fsel.foto_fecha ? esc(fDT(fsel.foto_fecha)) + (fsel.foto_fuente === "exif" ? " (cámara)" : " (archivo)") : "sin fecha"}</span>${fsel.validacion ? `<span><b>${fsel.validacion === "ok" ? "Validada" : "Rechazada"}</b> por ${esc(fsel.validado_por || "")}${fsel.motivo ? " · " + esc(fsel.motivo) : ""}</span>` : ""}${fsel.replica_de ? `<span><b>Parecida a:</b> check-in #${fsel.replica_de}</span>` : ""}<span>${chipsAlerta(fsel)}</span></div>
            <div style="display:flex;gap:8px"><button class="btn btn-primary" style="flex:1;background:#1f7a45" data-val="ok">Validar foto</button><button class="btn btn-ghost" style="flex:1;color:#b42f2f" data-val="rechazada">No válida</button></div>
            <div class="small muted" style="margin-top:8px">Si la marcas como no válida, la promotora puede repetir el check-in.</div>`
          : `<h3 style="margin:0 0 6px">Foto del check-in</h3><div class="muted">Haz clic en una foto de la tabla para verla grande y validarla.</div>`}
        </div>
      </div>
      <div class="card panel">
        <div class="panel-head"><h3>Refrigerios del día</h3><span class="muted">60 min · una vez al día · a los 60 min termina solo y empieza a contar la demora de reingreso</span></div>
        ${refDia.length ? `<div class="table-wrap"><table class="ind-table"><thead><tr><th>Promotora</th><th>Tienda</th><th>Inicio</th><th>Fin (máx. 60)</th><th>Reingreso</th><th class="num">Demora</th><th>Estado</th></tr></thead><tbody>
          ${refDia.map((r) => { const p = P.find((x) => x.user_id === r.user_id), v = V.find((x) => x.id === r.visita_id), e = refEstado(r); return `<tr><td><strong>${esc(p ? p.nombre : "?")}</strong></td><td>${esc(v ? corto(v.tienda) : "—")}</td><td class="nowrap">${hT(r.inicio)}</td><td class="nowrap">${hT(r.fin)}</td><td class="nowrap">${r.reingreso ? hT(r.reingreso) : r.sin_reingreso ? "No marcó" : "—"}</td><td class="num"${(r.demora_min || refDemoraVivo(r)) > 0 ? ' style="color:#b42f2f;font-weight:800"' : ""}>${r.reingreso || r.sin_reingreso ? (r.demora_min || 0) + " min" : refDemoraVivo(r) > 0 ? refDemoraVivo(r) + " min…" : "—"}</td><td><span class="pill ${e.k}">${esc(e.t)}</span></td></tr>`; }).join("")}
        </tbody></table></div>` : '<div class="empty">Nadie ha marcado refrigerio este día.</div>'}
      </div>
      <div class="card panel">
        <div class="panel-head"><h3>Cumplimiento de la semana</h3><span class="muted">Hasta hoy · puntualidad ${pct(tot.ok, tot.ck)} · tolerancia 15 min</span></div>
        ${sem.length ? `<div class="table-wrap"><table class="ind-table"><thead><tr><th>Promotora</th><th class="num">Programadas</th><th class="num">Con check-in</th><th class="num">Puntuales</th><th class="num">Tardanzas</th><th class="num">Sin check-in</th><th class="num">Cumplimiento</th></tr></thead><tbody>
          ${sem.map((x) => `<tr><td><strong>${esc(x.p.nombre)}</strong></td><td class="num">${x.prog}</td><td class="num">${x.ck}</td><td class="num">${x.ok}</td><td class="num">${x.tarde}</td><td class="num"${x.sin ? ' style="color:#b42f2f;font-weight:800"' : ""}>${x.sin}</td><td class="num"><b style="color:${x.sin ? "#b42f2f" : "#1f7a45"}">${pct(x.ck, x.prog)}</b></td></tr>`).join("")}
          <tr><td><strong>Total</strong></td><td class="num"><b>${tot.prog}</b></td><td class="num"><b>${tot.ck}</b></td><td class="num"><b>${tot.ok}</b></td><td class="num"><b>${tot.tarde}</b></td><td class="num"><b>${tot.sin}</b></td><td class="num"><b>${pct(tot.ck, tot.prog)}</b></td></tr>
        </tbody></table></div>` : '<div class="empty">Aún no hay visitas vencidas esta semana.</div>'}
      </div>`;
  }

  function render() {
    if (!el) return;
    if (loading && !V.length && !P.length) { el.innerHTML = head() + '<div class="card panel"><div class="empty">Cargando ruta…</div></div>'; bindHead(); return; }
    el.innerHTML = head() + (err ? `<div class="alert alert-error">${esc(err)}</div>` : "") + (st.vista === "armar" ? armarHtml() : st.vista === "checkins" ? checkinsHtml() : histHtml());
    bindHead(); bind();
  }

  function bindHead() {
    el.querySelectorAll(".rt-sub button").forEach((b) => (b.onclick = () => { st.vista = b.dataset.v; msg = ""; if (st.vista === "historial") loadHist(); else render(); }));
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
    if (st.vista === "historial") { bindHist(); return; }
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
    el.querySelectorAll(".rt-cell, .rt-add").forEach((b) => (b.onclick = () => { st.edit = { uid: b.dataset.u, d: b.dataset.d, o: +(b.dataset.o || 1) }; msg = ""; render(); const ed = el.querySelector(".rt-ed"); if (ed) ed.scrollIntoView({ behavior: "smooth", block: "nearest" }); }));
    const close = q("#rtClose"); if (close) close.onclick = () => { st.edit = null; render(); };
    const dupSem = q("#rtDupSem"); if (dupSem) dupSem.onclick = () => el.querySelectorAll(".rt-dias input").forEach((i) => { const dow = new Date(i.value + "T12:00:00Z").getUTCDay(); i.checked = dow !== 0; });
    const dup = q("#rtDup"); if (dup) dup.onclick = async () => {
      const uid = st.edit.uid, src = visitasDia(uid, st.edit.d);
      const dest = [...el.querySelectorAll(".rt-dias input:checked")].map((i) => i.value);
      if (!dest.length) { alert("Marca al menos un día."); return; }
      const ocupados = dest.filter((d) => visitasDia(uid, d).length);
      const conCk = dest.filter((d) => visitasDia(uid, d).some((v) => C[v.id]));
      if (ocupados.length && !confirm(`${ocupados.length} día(s) ya tienen visita y se reemplazarán${conCk.length ? ` (menos ${conCk.length} con check-in, que no se tocan)` : ""}. ¿Continuar?`)) return;
      dup.disabled = true;
      const destOk = dest.filter((d) => !conCk.includes(d));
      const rows = destOk.flatMap((d) => src.map((v) => ({ user_id: uid, fecha: d, orden: v.orden || 1, semana: st.sem, tienda: v.tienda, hora_inicio: v.hora_inicio, hora_fin: v.hora_fin, nota: v.nota })));
      // Si el día origen tiene 1 sola visita, se quita la 2ª tienda que tuviera el día destino
      const sobran = src.length === 1 ? destOk.map((d) => visita(uid, d, 2)).filter(Boolean) : [];
      try {
        if (sobran.length) { const r = await sb().from("ruta_visitas").delete().in("id", sobran.map((v) => v.id)); if (r.error) throw r.error; }
        const { error } = await sb().from("ruta_visitas").upsert(rows, { onConflict: "user_id,fecha,orden" });
        if (error) throw error;
        msg = `✓ Día duplicado en ${destOk.length} fecha(s).` + (conCk.length ? ` ${conCk.length} se omitieron por tener check-in.` : "") + (PUB ? " Recuerda publicar los cambios." : "");
        await load();
      } catch (er) { dup.disabled = false; alert("No se pudo duplicar: " + (er.message || er)); }
    };
    const save = q("#rtSave"); if (save) save.onclick = async () => {
      const t = q("#rtTienda").value, ini = q("#rtIni").value, fin = q("#rtFin").value, nota = q("#rtNota").value.trim();
      const desc = t === "__descanso";
      if (!desc && (!ini || !fin || fin <= ini)) { alert("Revisa el turno: la salida debe ser después de la entrada."); return; }
      save.disabled = true;
      const otra = visita(st.edit.uid, st.edit.d, st.edit.o === 1 ? 2 : 1);
      if (!desc && otra && otra.tienda && ini < hm(otra.hora_fin) && fin > hm(otra.hora_inicio)) { save.disabled = false; alert(`Este horario se cruza con la otra tienda del día (${corto(otra.tienda)} ${hm(otra.hora_inicio)}–${hm(otra.hora_fin)}).`); return; }
      const row = { user_id: st.edit.uid, fecha: st.edit.d, orden: st.edit.o, semana: st.sem, tienda: desc ? null : t, hora_inicio: desc ? null : ini, hora_fin: desc ? null : fin, nota: nota || null };
      const { error } = await sb().from("ruta_visitas").upsert(row, { onConflict: "user_id,fecha,orden" });
      if (error) { save.disabled = false; alert("No se pudo guardar: " + error.message); return; }
      msg = "✓ Visita guardada." + (PUB ? " Recuerda publicar los cambios." : "");
      st.edit = null; await load();
    };
    const del = q("#rtDel"); if (del) del.onclick = async () => {
      const v = visita(st.edit.uid, st.edit.d, st.edit.o);
      if (!v) return;
      if (C[v.id]) { alert("Esta visita ya tiene check-in; no se puede quitar. Puedes cambiar la tienda o el turno."); return; }
      if (!confirm("¿Quitar esta visita de la ruta?")) return;
      const { error } = await sb().from("ruta_visitas").delete().eq("id", v.id);
      if (error) { alert("No se pudo quitar: " + error.message); return; }
      const seg = (v.orden || 1) === 1 && visita(st.edit.uid, st.edit.d, 2);
      if (seg) await sb().from("ruta_visitas").update({ orden: 1 }).eq("id", seg.id);
      msg = "✓ Visita quitada."; st.edit = null; await load();
    };
    q("#rtCopy").onclick = async () => {
      const prev = addDays(st.sem, -7);
      const r = await sb().from("ruta_visitas").select("user_id,fecha,orden,tienda,hora_inicio,hora_fin,nota").eq("semana", prev);
      if (r.error) { alert(r.error.message); return; }
      const nuevos = (r.data || []).map((v) => ({ ...v, fecha: addDays(v.fecha, 7), semana: st.sem })).filter((v) => !visita(v.user_id, v.fecha, v.orden || 1) && P.some((p) => p.user_id === v.user_id));
      if (!nuevos.length) { alert("La semana anterior no tiene visitas para copiar (o esta semana ya las tiene)."); return; }
      if (!confirm(`Se copiarán ${nuevos.length} visita(s) de la semana anterior. Los días que ya asignaste no se tocan. ¿Continuar?`)) return;
      const { error } = await sb().from("ruta_visitas").upsert(nuevos, { onConflict: "user_id,fecha,orden", ignoreDuplicates: true });
      if (error) { alert("No se pudo copiar: " + error.message); return; }
      msg = `✓ ${nuevos.length} visita(s) copiadas. Revisa y publica.`; await load();
    };
    q("#rtPub").onclick = async (e) => {
      if (!confirm(PUB ? "¿Publicar los cambios de esta semana?" : "¿Publicar la ruta de esta semana? Cada promotora la verá en “Mi ruta”.")) return;
      e.target.disabled = true;
      const u = await sb().auth.getUser();
      const { error } = await sb().from("ruta_publicacion").upsert({ semana: st.sem, publicada_at: new Date().toISOString(), publicada_por: u.data && u.data.user ? u.data.user.email : null }, { onConflict: "semana" });
      if (error) { e.target.disabled = false; alert("No se pudo publicar: " + error.message); return; }
      msg = "✓ Ruta publicada."; await load();
    };
  }

  // ---------------- Historial desde el primer día ----------------
  async function loadHist() {
    H = null; render();
    try {
      if (!P.length) { const r = await sb().rpc("ruta_promotoras"); if (r.error) throw r.error; P = (r.data || []).filter((u) => (u.campanas || ["sodimac"]).includes("sodimac")); }
      try { await sb().rpc("ruta_cerrar_refrigerios"); } catch {}
      const [v, c, l, rf] = await Promise.all([
        sb().from("ruta_visitas").select("id,fecha,orden,user_id,tienda,hora_inicio,hora_fin").order("fecha"),
        sb().from("ruta_checkins").select("*").order("fecha_hora"),
        sb().from("ruta_historial").select("*").order("fecha", { ascending: false }).limit(500),
        sb().from("ruta_refrigerios").select("*").order("fecha"),
      ]);
      for (const q of [v, c, l, rf]) if (q.error) throw q.error;
      H = { V: v.data || [], C: c.data || [], L: l.data || [], RF: rf.data || [] };
      const primero = H.V.length ? H.V[0].fecha : limaHoy();
      if (!st.hDesde) st.hDesde = primero;
      if (!st.hHasta) st.hHasta = limaHoy();
    } catch (e) { H = { err: "No se pudo cargar el historial: " + (e.message || e), V: [], C: [], L: [] }; }
    render();
  }

  function histData() {
    const hoy = limaHoy();
    const nom = (id) => (P.find((p) => p.user_id === id) || {}).nombre || "—";
    const vis = H.V.filter((v) => v.tienda && v.fecha >= st.hDesde && v.fecha <= st.hHasta && v.fecha <= hoy && (!st.hProm || v.user_id === st.hProm));
    const vIds = new Set(vis.map((v) => v.id)), vById = Object.fromEntries(H.V.map((v) => [v.id, v]));
    const intentos = H.C.filter((c) => vIds.has(c.visita_id));
    const vigente = {}; intentos.forEach((c) => { if (c.validacion !== "rechazada") vigente[c.visita_id] = c; });
    const resumen = {};
    vis.forEach((v) => {
      const r = resumen[v.user_id] = resumen[v.user_id] || { uid: v.user_id, nombre: nom(v.user_id), prog: 0, ck: 0, punt: 0, tard: 0, min: 0, sin: 0, rech: 0, alert: 0, ref: 0, refMin: 0, refExc: 0, refAuto: 0 };
      const c = vigente[v.id]; r.prog++;
      if (c) { r.ck++; c.tarde ? (r.tard++, (r.min += c.minutos_tarde || 0)) : r.punt++; } else if (v.fecha < hoy) r.sin++;
    });
    intentos.forEach((c) => { const v = vById[c.visita_id], r = v && resumen[v.user_id]; if (!r) return; if (c.validacion === "rechazada") r.rech++; if ((c.alertas || []).length) r.alert++; });
    (H.RF || []).filter((x) => x.fecha >= st.hDesde && x.fecha <= st.hHasta && (!st.hProm || x.user_id === st.hProm)).forEach((x) => {
      const r = resumen[x.user_id]; if (!r) return;
      r.ref++; r.refMin += x.demora_min || 0; if (x.demora_min > 0) r.refExc++; if (x.sin_reingreso) r.refAuto++;
    });
    const R = Object.values(resumen).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
    const T = R.reduce((a, r) => { Object.keys(a).forEach((k) => (a[k] += r[k])); return a; }, { prog: 0, ck: 0, punt: 0, tard: 0, min: 0, sin: 0, rech: 0, alert: 0, ref: 0, refMin: 0, refExc: 0, refAuto: 0 });
    const filas = [];
    vis.forEach((v) => {
      const cs = intentos.filter((c) => c.visita_id === v.id);
      if (!cs.length && v.fecha < hoy) filas.push({ v, c: null });
      cs.forEach((c) => filas.push({ v, c }));
    });
    filas.sort((a, b) => (b.c ? b.c.fecha_hora : b.v.fecha + "T23").localeCompare(a.c ? a.c.fecha_hora : a.v.fecha + "T23"));
    return { R, T, filas, nom };
  }

  const TIPO = { ruta_asignada: "Ruta asignada", ruta_cambiada: "Ruta cambiada", ruta_quitada: "Visita quitada", ruta_publicada: "Ruta publicada", checkin: "Check-in", checkin_rechazado: "Check-in rechazado", foto_ok: "Foto validada", foto_rechazada: "Foto rechazada", foto_sin_validar: "Validación quitada", refrigerio_inicio: "Inicio de refrigerio", refrigerio_fin: "Reingreso a labores", refrigerio_fin_auto: "Refrigerio terminó solo (60 min)" };

  function histHtml() {
    if (!H) return '<div class="card panel"><div class="empty">Cargando historial…</div></div>';
    if (H.err) return `<div class="alert alert-error">${esc(H.err)}</div>`;
    const { R, T, filas, nom } = histData();
    const pct = (a, b) => (b ? Math.round((a / b) * 100) + "%" : "—");
    const shown = filas.slice(0, st.hMax);
    const L = H.L.filter((x) => !st.hProm || x.user_id === st.hProm).slice(0, st.lMax);
    const det = (x) => {
      const d = x.detalle || {};
      if (x.tipo === "ruta_cambiada") return `${esc(d.fecha || "")}: ${esc(corto(d.antes && d.antes.tienda) || "Descanso")} ${hm(d.antes && d.antes.inicio)} → ${esc(corto(d.ahora && d.ahora.tienda) || "Descanso")} ${hm(d.ahora && d.ahora.inicio)}`;
      if (x.tipo === "ruta_publicada") return "Semana del " + esc(d.semana || "");
      if (x.tipo.startsWith("refrigerio")) return `${esc(d.fecha || "")} · ${esc(d.hora || "")}${d.tienda ? " · " + esc(corto(d.tienda)) : ""}${d.minutos != null ? " · " + d.minutos + " min" : ""}${d.exceso ? " · demora de reingreso " + d.exceso + " min" : ""}`;
      if (x.tipo.startsWith("checkin")) return `${esc(d.fecha || "")} · ${esc(corto(d.tienda))} · ${esc(d.hora || "")} · ${d.tarde ? "tardanza " + d.minutos_tarde + " min" : "puntual"}${d.motivo ? " · " + esc(d.motivo) : ""}`;
      return `${esc(d.fecha || "")} · ${esc(corto(d.tienda) || (d.tienda === null ? "Descanso" : ""))}${d.inicio ? " " + hm(d.inicio) + "–" + hm(d.fin) : ""}${d.motivo ? " · " + esc(d.motivo) : ""}`;
    };
    return `
      <div class="card panel ind-toolbar">
        <div class="field"><label for="hProm">Promotora</label><select id="hProm"><option value="">Todas</option>${P.map((p) => `<option value="${esc(p.user_id)}"${st.hProm === p.user_id ? " selected" : ""}>${esc(p.nombre)}</option>`).join("")}</select></div>
        <div class="field"><label for="hDesde">Desde</label><input id="hDesde" type="date" value="${esc(st.hDesde)}"></div>
        <div class="field"><label for="hHasta">Hasta</label><input id="hHasta" type="date" value="${esc(st.hHasta)}"></div>
        <div class="spacer"></div>
        <button class="btn btn-ghost" id="hReload">Actualizar</button>
        <button class="btn btn-primary" id="hCsv"${filas.length ? "" : " disabled"}>Exportar historial (CSV)</button>
      </div>
      <div class="kpis" style="margin-top:0">
        <div class="card kpi"><div class="lbl">Visitas hasta hoy</div><div class="val">${T.prog}</div><div class="sub">desde ${esc(st.hDesde ? fmt(st.hDesde, { day: "numeric", month: "short", year: "numeric" }) : "—")}</div></div>
        <div class="card kpi accent"><div class="lbl">Puntualidad</div><div class="val">${pct(T.punt, T.ck)}</div><div class="sub">${T.punt} puntuales de ${T.ck} check-ins</div></div>
        <div class="card kpi"><div class="lbl">Tardanzas</div><div class="val" style="color:#8a5d00">${T.tard}</div><div class="sub">${T.min} min acumulados</div></div>
        <div class="card kpi warn"><div class="lbl">Sin check-in · fotos rechazadas</div><div class="val">${T.sin} · ${T.rech}</div><div class="sub">${T.alert} check-in(s) con alerta de foto</div></div>
      </div>
      <div class="card panel">
        <div class="panel-head"><h3>Acumulado por promotora</h3><span class="muted">Puntual = hasta 15 min después del ingreso</span></div>
        ${R.length ? `<div class="table-wrap"><table class="ind-table"><thead><tr><th>Promotora</th><th class="num">Visitas</th><th class="num">Check-ins</th><th class="num">Puntuales</th><th class="num">Tardanzas</th><th class="num">Min. tarde</th><th class="num">Sin check-in</th><th class="num">Fotos rechazadas</th><th class="num">Puntualidad</th><th class="num">Asistencia</th><th class="num">Refrigerios</th><th class="num">Con demora</th><th class="num">Min. demora</th><th class="num">Sin reingreso</th></tr></thead><tbody>
          ${R.map((r) => `<tr><td><strong>${esc(r.nombre)}</strong></td><td class="num">${r.prog}</td><td class="num">${r.ck}</td><td class="num">${r.punt}</td><td class="num">${r.tard}</td><td class="num">${r.min}</td><td class="num"${r.sin ? ' style="color:#b42f2f;font-weight:800"' : ""}>${r.sin}</td><td class="num"${r.rech ? ' style="color:#b42f2f;font-weight:800"' : ""}>${r.rech}</td><td class="num"><b>${pct(r.punt, r.ck)}</b></td><td class="num"><b>${pct(r.ck, r.prog)}</b></td><td class="num">${r.ref}</td><td class="num"${r.refExc ? ' style="color:#b42f2f;font-weight:800"' : ""}>${r.refExc}</td><td class="num"${r.refMin ? ' style="color:#b42f2f;font-weight:800"' : ""}>${r.refMin}</td><td class="num"${r.refAuto ? ' style="color:#8a5d00;font-weight:800"' : ""}>${r.refAuto}</td></tr>`).join("")}
        </tbody></table></div>` : '<div class="empty">Aún no hay visitas vencidas en este rango.</div>'}
      </div>
      <div class="card panel">
        <div class="panel-head"><h3>Todos los check-ins</h3><span class="muted">Incluye intentos rechazados y visitas sin check-in · más recientes primero</span></div>
        ${shown.length ? `<div class="table-wrap"><table class="ind-table"><thead><tr><th>Fecha</th><th>Promotora</th><th>Tienda</th><th>Ingreso</th><th>Check-in</th><th>Resultado</th><th>Foto</th></tr></thead><tbody>
          ${shown.map(({ v, c }) => {
            const res = !c ? '<span class="pill bad">Sin check-in</span>' : c.validacion === "rechazada" ? `<span class="pill bad">${c.validado_por === "sistema" ? "Rechazado automático" : "Foto rechazada"}</span>` : c.tarde ? `<span class="pill warn">Tardanza · ${c.minutos_tarde} min</span>` : '<span class="pill ok">✓ Puntual</span>';
            return `<tr><td class="nowrap">${esc(fmt(v.fecha, { weekday: "short", day: "numeric", month: "short" }))}</td><td><strong>${esc(nom(v.user_id))}</strong></td><td>${esc(corto(v.tienda))}</td><td class="nowrap muted">${hm(v.hora_inicio)}</td><td class="nowrap"><b>${c ? hLima(c.fecha_hora) : "—"}</b></td>
              <td>${res}${c && c.validacion === "ok" ? ' <span class="pill ok">Validada</span>' : ""} ${chipsAlerta(c)}${c && c.motivo ? `<div class="small muted">${esc(c.motivo)}</div>` : ""}</td>
              <td>${c ? `<button class="btn btn-ghost" style="min-height:34px;padding:4px 10px;font-size:13px" data-hf="${esc(c.foto_path)}">Ver foto</button>` : ""}</td></tr>`;
          }).join("")}
        </tbody></table></div>${filas.length > shown.length ? `<div style="text-align:center;margin-top:12px"><button class="btn btn-ghost" id="hMore">Ver ${Math.min(60, filas.length - shown.length)} más (quedan ${filas.length - shown.length})</button></div>` : ""}` : '<div class="empty">Sin registros en este rango.</div>'}
      </div>
      <div class="card panel">
        <div class="panel-head"><h3>Bitácora</h3><span class="muted">Cada cambio de ruta, publicación, check-in y validación · no se puede editar ni borrar</span></div>
        ${L.length ? `<div class="table-wrap"><table class="ind-table"><thead><tr><th>Cuándo</th><th>Evento</th><th>Promotora</th><th>Detalle</th><th>Por</th></tr></thead><tbody>
          ${L.map((x) => `<tr><td class="nowrap small">${esc(fDT(x.fecha))}</td><td><strong>${esc(TIPO[x.tipo] || x.tipo)}</strong></td><td>${x.user_id ? esc(nom(x.user_id)) : "—"}</td><td class="small">${det(x)}</td><td class="small muted">${esc(x.actor || "")}</td></tr>`).join("")}
        </tbody></table></div>${H.L.length > L.length ? `<div style="text-align:center;margin-top:12px"><button class="btn btn-ghost" id="lMore">Ver más</button></div>` : ""}` : '<div class="empty">La bitácora empieza con el primer cambio de ruta.</div>'}
      </div>`;
  }

  function bindHist() {
    const q = (s) => el.querySelector(s);
    if (!H || H.err) return;
    q("#hProm").onchange = (e) => { st.hProm = e.target.value; render(); };
    q("#hDesde").onchange = (e) => { st.hDesde = e.target.value; render(); };
    q("#hHasta").onchange = (e) => { st.hHasta = e.target.value; render(); };
    q("#hReload").onclick = loadHist;
    const m = q("#hMore"); if (m) m.onclick = () => { st.hMax += 60; render(); };
    const lm = q("#lMore"); if (lm) lm.onclick = () => { st.lMax += 60; render(); };
    el.querySelectorAll("[data-hf]").forEach((b) => (b.onclick = async () => {
      const w = window.open("", "_blank");
      const { data } = await sb().storage.from("ruta").createSignedUrl(b.dataset.hf, 600);
      if (data && w) w.location = data.signedUrl; else if (w) w.close();
    }));
    q("#hCsv").onclick = () => {
      const { filas, nom } = histData();
      const lines = [["Fecha", "Promotora", "Tienda", "Ingreso", "Puntual hasta", "Check-in", "Resultado", "Minutos tarde", "Alertas de foto", "Motivo", "Foto tomada", "Validación"]];
      filas.forEach(({ v, c }) => lines.push([v.fecha, nom(v.user_id), v.tienda, hm(v.hora_inicio), tol(v.hora_inicio), c ? hLima(c.fecha_hora) : "", !c ? "Sin check-in" : c.validacion === "rechazada" ? "Rechazado" : c.tarde ? "Tardanza" : "Puntual", c ? c.minutos_tarde : "", c ? (c.alertas || []).map((a) => (ALERTAS[a] || [a])[0]).join(", ") : "", c ? c.motivo || "" : "", c && c.foto_fecha ? fDT(c.foto_fecha) : "", c ? c.validacion || "" : ""]));
      const txt = "\ufeff" + lines.map((l) => l.map((x) => `"${String(x ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([txt], { type: "text/csv;charset=utf-8" }));
      a.download = `ruta-historial-${st.hDesde}-a-${st.hHasta}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
  }

  window.RutaAdmin = {
    mount(c) { el = c; },
    show() { if (st.vista === "historial") loadHist(); else if (!loading) load(); },
  };
})();
