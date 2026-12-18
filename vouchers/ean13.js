// =====================================================================
//  EAN-13: valida el dígito verificador y dibuja el código de barras en SVG
//  (barras negras sobre blanco, con márgenes de silencio para la pistola).
// =====================================================================
(function () {
  const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
  const G = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"];
  const R = L.map((p) => p.replace(/./g, (b) => (b === "1" ? "0" : "1")));
  const PAR = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

  function valido(code) {
    if (!/^\d{13}$/.test(code || "")) return false;
    const d = code.split("").map(Number);
    const s = d.slice(0, 12).reduce((a, x, i) => a + x * (i % 2 ? 3 : 1), 0);
    return (10 - (s % 10)) % 10 === d[12];
  }
  function bits(code) {
    const d = code.split("").map(Number), par = PAR[d[0]];
    let b = "101";
    for (let i = 1; i <= 6; i++) b += (par[i - 1] === "L" ? L : G)[d[i]];
    b += "01010";
    for (let i = 7; i <= 12; i++) b += R[d[i]];
    return b + "101";
  }
  // SVG: 95 módulos + 9 de margen a cada lado; las barras de guarda bajan más
  function svg(code, opts) {
    if (!valido(code)) return "";
    const o = opts || {}, b = bits(code), Q = 9, W = 95 + 2 * Q, H = 60;
    const guard = (i) => i < 3 || (i >= 45 && i < 50) || i >= 92;
    let rects = "";
    for (let i = 0; i < b.length; ) {
      if (b[i] !== "1") { i++; continue; }
      let j = i; while (j < b.length && b[j] === "1" && guard(j) === guard(i)) j++;
      rects += `<rect x="${Q + i}" y="0" width="${j - i}" height="${guard(i) ? H : H - 6}"/>`;
      i = j;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Código de barras ${code}" style="display:block;width:100%;height:${o.height || 120}px;background:#fff" shape-rendering="crispEdges"><g fill="#000">${rects}</g></svg>`;
  }
  const digitos = (c) => (c && c.length === 13 ? `${c[0]} ${c.slice(1, 7)} ${c.slice(7)}` : c || "");
  window.EAN13 = { valido, svg, digitos };
})();
