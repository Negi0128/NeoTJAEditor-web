// 譜面画像。PC 版(tja_image_export.py)と同じ寸法・色で、1行16拍に並べて描く。音符は自前の丸
const W = 48, LANE = 32, INFO = 18, GAP = INFO + 14, MX = 24, ROW = 16, EPS = 1e-6;
const bare = l => l.replace(/\/\/.*$/, "").trim(), ORDER = ["N", "E", "M"], NAME = { N: "普通", E: "玄人", M: "達人" }, TINT = { N: "#808080", E: "#609f9f", M: "#9f6060" };
const PIX = { 0: ".##.#..##..##..#.##.", 1: ".#..##...#...#..###.", 2: ".##.#..#..#..#..####", 3: "###....#.##....####.", 4: "#..##..#####...#...#", 5: "#####...###....####.", 6: ".##.#...###.#..#.##.", 7: "####...#..#..#...#..", 8: ".##.#..#.##.#..#.##.", 9: ".##.#..#.###...#.##.",
  B: "###.#..####.#..####.", H: "#..##..#####" + "#..##..#", M: "#..#########" + "#..##..#", N: "#..###.##.###..##..#", P: "###.#..####.#...#...", S: ".####....##....####.", "-": "........###.........", ".": ".................#.." };

// body: #START と #END の間の行
function read(body) {
  const slots = []; let cur = [], buf = null, side = null, seen = 0;
  const shut = () => { if (buf && side) (buf[side] = buf[side] || []).push(cur); else slots.push({ "": cur }); cur = []; };
  const flush = () => { if (buf) for (let k = 0, n = Math.max(0, ...Object.values(buf).map(l => l.length)); k < n; k++) { const v = {}; for (const b in buf) if (buf[b][k]) v[b] = buf[b][k]; slots.push(v); } buf = null; side = null; };
  for (const raw of body) {
    const l = bare(raw); if (!l) continue;
    if (l[0] === "#") {
      const h = l.split(/\s+/)[0].toUpperCase();
      if (h === "#BRANCHSTART") { if (cur.length) shut(); flush(); buf = {}; }
      else if (/^#[NEM]$/.test(h) && buf) { if (cur.length) { side = side || "N"; shut(); } side = h[1]; buf[side] = buf[side] || []; }
      else if (h === "#BRANCHEND") { if (cur.length && side) shut(); flush(); }
      else cur.push(l); continue;
    }
    l.split(",").forEach((p, i, a) => { p = p.replace(/\s/g, ""); if (p) { cur.base = cur.base ?? seen; seen += (p.match(/[79]/g) || []).length; cur.push([p]); } if (i < a.length - 1) shut(); });
  }
  if (cur.length) shut(); flush();
  while (slots.length && !Object.values(slots[slots.length - 1]).some(m => m.length)) slots.pop();
  return slots;
}
// info: { title, subtitle, name, level, bpm, balloons }。scale は倍率。大きすぎる端末では下げる
export function chart(body, info, scale = 2) {
  const slots = read(body), ms = [], cmds = [], notes = [], rolls = [], gogos = []; let num = 4, den = 4, beat = 0, gogo = null, bar = true; const open = {};
  if (info.bpm > 0) cmds.push({ b: 0, t: "BPM" + short(info.bpm) });
  for (const v of slots) {
    const rep = v[""] || v.M || v.E || v.N, total = rep.reduce((n, x) => n + (Array.isArray(x) ? x[0].length : 0), 0), m = { b: beat, bar, v, branch: !v[""] }, late = []; let i = 0;
    for (const x of rep) {
      if (Array.isArray(x)) { i += x[0].length; continue; }
      const f = total ? i / total : 0, h = x.split(/\s+/)[0].toUpperCase(), a = parseFloat(x.slice(h.length));
      if (h === "#MEASURE") { const q = x.match(/(\d+\.?\d*|\.\d+)\s*\/\s*(\d+\.?\d*|\.\d+)/); if (q && +q[1] > 0 && +q[2] > 0) { num = +q[1]; den = +q[2]; } }
      else if (h === "#GOGOSTART" || h === "#GOGOEND") late.push([f, h === "#GOGOSTART"]);
      else if (h === "#BARLINEOFF" || h === "#BARLINEON") { bar = h === "#BARLINEON"; if (f <= 1e-9) m.bar = bar; }
      else if (h === "#BPMCHANGE" && isFinite(a)) late.push([f, "BPM" + short(a)]); else if (h === "#SCROLL" && isFinite(a)) late.push([f, "HS" + short(a)]);
    }
    m.num = num; m.den = den; m.len = num * 4 / den;
    for (const [f, x] of late) { const b = beat + f * m.len; if (x === true) gogo = gogo ?? b; else if (x === false) { if (gogo !== null) gogos.push([gogo, b]); gogo = null; } else cmds.push({ b, t: x }); }
    for (const br in v) {
      const s = v[br].filter(Array.isArray).map(x => x[0]).join(""); let k = v[br].base || 0;
      [...s].forEach((ch, i) => { const b = beat + i / s.length * m.len; if (ch === "A") ch = "3"; if (ch === "B") ch = "4"; if (ch === "9") ch = "7";
        if ("567".includes(ch)) { const hits = ch === "7" ? info.balloons[k++] || 0 : 0; open[br] = { t: ch, b }; notes.push({ b, t: ch, br, hits }); } else if (ch === "8" && open[br]) { rolls.push({ ...open[br], e: b, br }); delete open[br]; } else if ("1234".includes(ch)) notes.push({ b, t: ch, br }); });
    }
    beat += m.len; ms.push(m);
  }
  if (gogo !== null) gogos.push([gogo, beat]); for (const br in open) rolls.push({ ...open[br], e: beat, br });
  // 小節は行の途中で割らず、入らなければ丸ごと次の行へ
  let row = 0, used = 0;
  for (const m of ms) { if (used >= ROW - EPS || used > EPS && used + m.len >= ROW + 1 / 48) { row++; used = 0; } m.u = row * ROW + used; m.row = row; used += m.len; while (used > ROW + EPS) { used -= ROW; row++; } }
  const last = ms[ms.length - 1], all = last ? last.u + last.len : 0, rows = Math.max(1, Math.floor((all - EPS) / ROW) + 1);
  let at = 0; const unit = b => { while (at + 1 < ms.length && ms[at + 1].b <= b) at++; while (at && ms[at].b > b) at--; return ms[at] ? ms[at].u + b - ms[at].b : b; };
  const tri = Array(rows).fill(false); for (const m of ms) if (m.branch) for (let r = m.row; r <= Math.min(rows - 1, Math.floor((m.u + m.len - EPS) / ROW)); r++) tri[r] = true;
  const top = [], width = MX * 2 + ROW * W; let y = 62 + INFO + (info.subtitle ? 21 : 0); for (let r = 0; r < rows; r++) { top.push(y); y += GAP + LANE * (tri[r] ? 3 : 1); } const height = y - GAP;
  const sc = Math.max(.5, Math.min(scale, Math.sqrt(16e6 / width / height), 16000 / height));   // iPhone の canvas は 1677 万画素まで
  const cv = document.createElement("canvas"); cv.width = Math.round(width * sc); cv.height = Math.round(height * sc); const g = cv.getContext("2d"); g.scale(cv.width / width, cv.height / height);
  const box = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); }, X = u => MX + (u - Math.floor(u / ROW) * ROW) * W, R = u => Math.min(rows - 1, Math.floor(u / ROW)), tall = r => LANE * (tri[r] ? 3 : 1);
  const lane = (r, br) => top[r] + (tri[r] && br ? ORDER.indexOf(br) * LANE : 0) + LANE / 2;
  const pix = (x, y, s, c) => { g.fillStyle = c; [...s].forEach((ch, i) => { const p = PIX[ch]; if (p) for (let k = 0; k < 20; k++) if (p[k] === "#") g.fillRect(x + i * 5 + 1 + k % 4, y + (k >> 2), 1, 1); }); };
  const band = (a, b, f) => { const s = Math.floor(a / ROW), e = Math.max(s, Math.min(rows - 1, Math.floor((b - EPS) / ROW))); for (let r = s; r <= e; r++) { const p = Math.max(a, r * ROW), q = Math.min(b, (r + 1) * ROW); f(r, MX + (p - r * ROW) * W, MX + (q - r * ROW) * W, p === a, q === b); } };
  const text = (s, x, y, px) => { g.fillStyle = "#000"; g.font = `bold ${px}px Arial,"MS UI Gothic","Hiragino Sans",sans-serif`; g.fillText(s, x, y + px * .905, width - x - 10); };
  box("#ccc", 0, 0, width, height);
  text(info.title || "No Title", 11, 10, 21); if (info.subtitle) text(info.subtitle, 11, 36, 17);
  const lv = Math.max(0, Math.min(10, parseInt(info.level, 10) || 0)); text(`${info.name} ${"★".repeat(lv)}${"☆".repeat(10 - lv)} Lv.${parseInt(info.level, 10) || 0}`, 10, info.subtitle ? 62 : 41, 17);
  for (let r = 0; r < rows; r++) for (let k = 0; k < (tri[r] ? 3 : 1); k++) {
    const y = top[r] + k * LANE; box(tri[r] ? TINT[ORDER[k]] : "#808080", 0, y, width, LANE);
    let a = 0; for (const [h, c] of [[2, "#000"], [2, "#fff"], [1, "#d4d4d4"], [1, "#aaa"]]) { box(c, 0, y + a, width, h); box(c, 0, y + LANE - a - h, width, h); a += h; }
    if (tri[r]) { g.fillStyle = "#fff"; g.font = '7px "Hiragino Sans",Meiryo,sans-serif'; g.fillText(NAME[ORDER[k]], 4, y + 13); }
  }
  for (const [a, b] of gogos) if (b > a) band(unit(a), unit(b), (r, x, z, f, e) => { if (!f && x <= MX + EPS) x = 0; if (!e && z >= width - MX - EPS) z = width; box("#ffc0c0", x, top[r] - INFO, z - x, INFO); });
  for (const m of ms) { const four = m.den % 4 === 0, div = Math.max(1, Math.floor(four ? m.num * 2 : m.den)); for (let i = 1; i < div; i++) { const u = m.u + i * m.len / div, r = R(u); box(four && i % 2 ? "#b4b4b4" : "#9a9a9a", Math.floor(X(u)), top[r], 1, tall(r)); } }
  const stack = {}; cmds.sort((a, b) => a.b - b.b);
  for (const z of cmds) { const u = unit(z.b), r = R(u), x = Math.round(X(u)), bpm = z.t[0] === "B", key = [r, x, bpm], up = stack[key] || 0; stack[key] = up + 1; const y = top[r] - (bpm ? 12 : 18) - up * 6; box("#444", x, y, 1, top[r] + tall(r) - y); pix(x, y, z.t, bpm ? "#00f" : "#f00"); }
  const line = (x, r) => box("#fff", Math.round(x) - 1, top[r], 2, tall(r));
  ms.forEach((m, i) => { const r = R(m.u), x = X(m.u), n = ms[i + 1]; if (m.bar) line(x, r); pix(Math.round(x), top[r] - 6, String(i + 1), "#000"); if (n && n.row !== m.row && n.bar) line(MX + Math.min(m.u - m.row * ROW + m.len, ROW) * W, m.row); });
  if (last && last.bar) { const r = Math.min(rows - 1, Math.floor((all - EPS) / ROW)); line(MX + (all - r * ROW) * W, r); }
  // 音符の縁は外が黒、内が灰
  const ring = (x, y, w, h, c) => { for (const [k, f] of [[0, "rgba(10,10,10,.7)"], [1, "#b0b0b0"], [2, c]]) { g.fillStyle = f; g.beginPath(); g.arc(x + h / 2, y + h / 2, h / 2 - k, Math.PI / 2, Math.PI * 1.5); g.arc(Math.max(x + h / 2, x + w - h / 2), y + h / 2, h / 2 - k, -Math.PI / 2, Math.PI / 2); g.fill(); } };
  for (const z of rolls) { const h = z.t === "6" ? 24 : 18; band(unit(z.b), unit(z.e), (r, x, e, f, l) => { const a = x - (f ? h / 2 : h), b = e + (l ? h / 2 : h); ring(a, lane(r, z.br) - h / 2, b - a, h, z.t === "7" ? "#ffbf43" : "#ffef43"); }); }
  for (const z of notes.sort((a, b) => b.b - a.b)) {   // 左の音符が上に重なる
    const u = unit(z.b), r = R(u), x = Math.round(X(u)), y = lane(r, z.br), d = "346".includes(z.t) ? 24 : 18; let c = { 1: "#ff4343", 2: "#43c8ff", 3: "#ff4343", 4: "#43c8ff", 5: "#ffef43", 6: "#ffef43" }[z.t];
    if (z.t === "7") { g.fillStyle = "#ff9c00"; g.beginPath(); g.moveTo(x - 17, y - 6); g.lineTo(x - 12.5, y - 2.5); g.lineTo(x - 7, y - 4); g.lineTo(x - 7, y + 4); g.lineTo(x - 12.5, y + 2.5); g.lineTo(x - 17, y + 6); g.lineTo(x - 15, y); g.closePath(); g.fill(); g.strokeStyle = "rgba(10,10,10,.7)"; g.lineWidth = 1; g.stroke(); c = g.createRadialGradient(x, y, 0, x, y, 7); c.addColorStop(0, "#ffce5a"); c.addColorStop(1, "#ff9c00"); }
    ring(x - d / 2, y - d / 2, d, d, c); if (z.hits) { const s = String(z.hits); pix(Math.round(x - s.length * 2.5), y - 3, s, "#000"); }
  }
  return cv;
}
const short = v => String(+v.toPrecision(6));
