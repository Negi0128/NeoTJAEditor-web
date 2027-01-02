// 演奏画面を描く。絵の素材は使わず、全部ここで描く
import * as N from "../tap.js"; import * as F from "../fire.js";
const C = { d: "#f84828", k: "#68c0c0", r: "#f8b800", b: "#f86000", cream: "#fff6e4" }, INK = "#1a1a1a";
export const FONT = '"Hiragino Sans","Yu Gothic UI",Meiryo,system-ui,sans-serif';
const colOf = t => t === "r" || t === "R" ? C.r : t === "b" ? C.b : t === "d" || t === "D" ? C.d : C.k, big = t => /[DKR]/.test(t);
const disc = (g, x, y, r, col) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = col; g.fill(); };
const bake = (w, h, r, f) => { const c = document.createElement("canvas"); c.width = Math.ceil(w * r); c.height = Math.ceil(h * r); const g = c.getContext("2d"); g.scale(r, r); f(g); c.w = w; c.h = h; return c; };
const words = (g, t, x, y, size, col, line, al = "center") => { g.font = `800 ${size}px ${FONT}`; g.textAlign = al; g.textBaseline = "middle"; g.lineJoin = "round"; if (line) { g.lineWidth = line; g.strokeStyle = "#000"; g.strokeText(t, x, y); } g.fillStyle = col; g.fillText(t, x, y); };

// 置き場所。太鼓は下の真ん中で、面の外はどこを叩いてもカッ。レーンは Editor Mobile のプレビューと同じ寸法
export function layout(W, H, r, el, er, o) {
  const top = Math.max(60, H * .18), px0 = el + 118, x0 = px0 + 4, ps = (W - x0) / 947, ph = 130 * ps, pf = 29 * ps;
  const L = { W, H, r, el, er, top, px0, x0, ps, ph, pf, my: top + ph / 2, jx: x0 + 81 * ps, low: top + ph + pf + 3 };
  L.rx = W * .268 * o.size; L.ry = H * .43 * o.size; L.cx = W / 2; L.cy = L.low + 12 + L.ry + H * o.down;
  L.gx = W * .42; L.sx = W - er - 24; L.gy = top - 12;     // 魂ゲージの左の端・魂の丸・下の端
  L.spr = {}; for (const t of "dkDKb") L.spr[t] = note(t, (big(t) ? 53 : 35.5) * ps, r);
  L.caps = {}; L.drum = drum(L); return L;
}
function note(t, q, r) {
  const m = q + 2; return bake(2 * m, 2 * m, r, g => { disc(g, m, m, q, INK); disc(g, m, m, q - 1, C.cream); disc(g, m, m, q * .8, colOf(t)); });
}
function drum(L) {
  const { W, H, r, cx, cy, rx, ry, low } = L, oval = (g, d, col, a = 0, b = 7) => { g.beginPath(); g.ellipse(cx, cy - low, rx + d, ry + d, 0, a, b); g.fillStyle = col; g.fill(); };
  const h = H - low, out = { base: bake(W, h, r, g => {
    oval(g, 4, "#000"); oval(g, 0, "#e9e2d2");
    g.fillStyle = "#0002"; g.fillRect(cx - 1, 0, 2, h);
  }) };
  // 光り。叩ける所がそのまま光る
  for (const side of [0, 1]) {
    out["d" + side] = bake(W, h, r, g => oval(g, 0, C.d, side ? -Math.PI / 2 : Math.PI / 2, side ? Math.PI / 2 : Math.PI * 1.5));
    out["k" + side] = bake(W, h, r, g => { const e = g.createRadialGradient(cx, cy - low, rx * .8, cx, cy - low, W / 2); e.addColorStop(0, "#68c0c0cc"); e.addColorStop(1, "#68c0c055"); g.fillStyle = e; g.fillRect(side ? cx : 0, 0, cx, h); g.globalCompositeOperation = "destination-out"; oval(g, 4, "#000"); });
  }
  return out;
}
export const kindAt = (L, x, y) => Math.hypot((x - L.cx) / L.rx, (y - L.cy) / L.ry) <= 1 ? "d" : "k";

function cap(L, g, t, x) {
  if (!t) return; const h = L.pf, w = h * 4.2;
  const c = L.caps[t] || (L.caps[t] = bake(w, h, L.r, k => words(k, t, w / 2, h / 2, Math.max(9, 17.5 * L.ps), "#fff", 3)));
  g.drawImage(c, x - w / 2, L.top + L.ph, w, h);
}
function roll(g, x, x2, y, r, col) { g.lineCap = "round"; for (const [q, k] of [[2 * r, INK], [2 * r - 2, C.cream], [1.6 * r, col]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y); g.lineWidth = q; g.strokeStyle = k; g.stroke(); } g.lineCap = "butt"; }
const RES = { good: ["良", "#ffe95c"], ok: ["可", "#fff"], bad: ["不可", "#a58bff"] };

// s: 譜面の秒、J: 記録、lit: 光り [{k, side, s}]、fly: ゲージへ飛ぶ音符 [{s, t}]、hs: 音符の速さ
export function draw(g, L, c, J, s, lit, fly, hs) {
  const { W, H, r, top, px0, x0, ps, ph, pf, my, jx, low } = L, at = (n, t = n.sec) => jx + (t - s) * n.bpm * 4 * n.scroll * hs * ps, box = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  g.setTransform(r, 0, 0, r, 0, 0); box(0, 0, W, H, "#1c1c1c");
  box(x0, top, W, ph, "#2c2a2c"); box(x0, top + ph, W, pf, "#8c8c8e");
  let go = null; for (const q of c.gogos) if (s >= q.s0 && s < q.s1 + F.OUT) go = q;
  if (go) { const out = Math.max(0, s - go.s1); g.globalAlpha = 1 - out / F.OUT; box(x0, top, W, ph, "#6b2f2b"); g.globalAlpha = 1; }
  g.save(); g.beginPath(); g.rect(x0, top - 30 * ps, W, ph + pf + 30 * ps); g.clip();
  if (go) F.fire(g, jx, my, 53 * ps, s - go.s0, Math.max(0, s - go.s1));
  if (!go || s >= go.s1) { for (const [q, w, col] of [[53 * ps - 1.5, 2.4, "#656263"], [34 * ps, 2.6, "#888586"]]) { g.beginPath(); g.arc(jx, my, q, 0, 7); g.lineWidth = w; g.strokeStyle = col; g.stroke(); } disc(g, jx, my, 26 * ps, "#555252"); }
  for (let i = 0; i < c.written; i++) { const b = c.bars[i]; if (!b.show) continue; const x = at(b); if (x > x0 - 2 && x < W + 2) box(x - 1, top, 2, ph, "#ccc"); }
  let air = null, count = null;
  for (let i = c.all.length - 1; i >= 0; i--) {
    const { n, j, q } = c.all[i], x = at(n), rr = (big(n.type) ? 53 : 35.5) * ps;
    if (!q) { if (x < x0 - 60 || x > W + 60 || J.at[j] != null) continue; const e = L.spr[n.type]; g.drawImage(e, x - e.w / 2, my - e.h / 2, e.w, e.h); cap(L, g, n.cap, x); continue; }
    if (n.type === "b") {
      if (q.pop != null ? s < q.pop + N.BURST : q.hits && s >= n.sec && s <= n.end.sec) { air = q; continue; }
      if (q.pop != null || s > n.end.sec) continue;
      const bx = Math.max(x, n.scroll >= 0 ? jx : x); if (bx > W + 120) continue; N.limp(g, bx, my, rr); const e = L.spr.b; g.drawImage(e, bx - e.w / 2, my - e.h / 2, e.w, e.h); if (x >= jx) cap(L, g, n.cap, bx); continue;
    }
    const e = n.end.bpm ? at(n.end) : at(n, n.end.sec); if (Math.max(x, e) < x0 - 60 || Math.min(x, e) > W + 60) continue;
    const h = Math.min(1, Math.max(0, q.heat - Math.max(0, s - q.last))), m = (a, b) => Math.round(a + (b - a) * h);
    roll(g, x, e, my, rr, `rgb(${m(248, 245)},${m(184, 72)},${m(0, 40)})`); N.rollWord(g, x, e, top + ph + pf / 2, Math.max(9, 17.5 * ps), FONT, n.type === "R");
  }
  g.restore();
  for (const q of J.spans) if (s >= q.n.sec) count = q.hits && !q.need && s < q.n.end.sec + N.HOLD ? q : null;
  // 叩いた音符の弾けと判定の文字
  if (J.last) {
    const t = s - J.last.s, [w, col] = RES[J.last.res];
    if (t >= 0 && t < .18 && J.last.res !== "bad") { const u = t / .18; g.globalAlpha = 1 - u; g.beginPath(); g.arc(jx, my, (40 + 30 * u) * ps, 0, 7); g.lineWidth = 9 * ps * (1 - u) + 1; g.strokeStyle = J.last.res === "good" ? "#ffd23c" : "#fff"; g.stroke(); g.globalAlpha = 1; }
    if (t >= 0 && t < .4) { const u = t / .4; g.globalAlpha = Math.min(1, (1 - u) / .4); words(g, w, jx, top - 2 - 10 * (1 - (1 - u) ** 2) * ps, 42 * ps, col, 8 * ps); g.globalAlpha = 1; }
  }
  // 太鼓
  const D = L.drum, h = H - low; g.drawImage(D.base, 0, low, W, h);
  for (const q of lit) { const a = 1 - (s - q.s) / .12; if (a > 0 && a <= 1.2) { g.globalAlpha = Math.min(1, a); g.drawImage(D[q.k + q.side], 0, low, W, h); g.globalAlpha = 1; } }
  // 連打と風船の数。太鼓の手前に出す
  const tall = Math.min(H * .22, 130 * ps);
  if (air) { if (air.pop == null) { balloon(g, jx, my, ps, air); N.bubble(g, jx + 130 * ps, low + tall + 4, tall * .8, air.need - air.hits, FONT); } else burst(g, jx + 67 * ps, my, ps, (s - air.pop) / N.BURST); }
  if (count) { g.globalAlpha = Math.min(1, (count.n.end.sec + N.HOLD - s) / N.FADE); N.fan(g, jx + 70 * ps, low + tall + 6, tall, count.hits, FONT); g.globalAlpha = 1; }
  // レーンの左の小さな太鼓とコンボ(プレビューと同じ)
  box(0, top - 3, W, 3, "#000"); box(0, low - 3, W, 3, "#000"); box(0, top, px0, ph + pf, "#1c1e24"); box(px0, top, 4, ph + pf, "#000");
  const cx = L.el + 60, cy = top + (ph + pf) / 2, q = Math.min(54, (ph + pf) / 2 - 6), on = {};
  for (const z of lit) { const a = 1 - (s - z.s) / .12; if (a > 0) on[z.k + z.side] = Math.min(1, Math.max(on[z.k + z.side] || 0, a)); }
  const half = (R, side, col, a = 1) => { g.globalAlpha = a; g.beginPath(); g.arc(cx, cy, R, side ? -Math.PI / 2 : Math.PI / 2, side ? Math.PI / 2 : Math.PI * 1.5); g.fillStyle = col; g.fill(); g.globalAlpha = 1; };
  for (const e of [0, 1]) { half(q, e, "#4a4e58"); if (on["k" + e]) half(q, e, C.k, on["k" + e]); half(q * .76, e, "#1c1e24"); half(q * .71, e, "#d9d4c8"); if (on["d" + e]) half(q * .71, e, C.d, on["d" + e]); }
  box(cx - 1.5, cy - q, 3, 2 * q, "#1c1e24");
  if (J.combo) words(g, J.combo, cx, cy + 1, q * (J.combo > 999 ? .5 : .63), "#fff", q * .14);
  // 点・魂ゲージ・飛ぶ音符・曲名
  words(g, J.score, L.el + 54, 30, 23, "#fff", 5, "left");
  gauge(g, L, J.gauge / J.cap);
  for (const f of fly) { const u = (s - f.s) / .42; if (u < 0 || u >= 1) continue; const px = (jx + L.sx) / 2, a = (1 - u) ** 2, b = 2 * u * (1 - u), e = L.spr[f.t]; g.drawImage(e, a * jx + b * px + u * u * L.sx - e.w / 2, a * my + b * (-.5 * top) + u * u * (L.gy - 9) - e.h / 2, e.w, e.h); }
  const fitted = (t, y, size, col) => { g.font = `800 ${size}px ${FONT}`; words(g, t, W - L.er, y, size * Math.min(1, W * .3 / Math.max(1, g.measureText(t).width)), col, 5, "right"); };
  fitted(c.title, low + 17, 19, "#fff"); fitted(c.course + (c.level ? ` ★${c.level}` : ""), low + 39, 14, "#ccc");
}
// 8割から先がクリア。そこは背が高い
function gauge(g, L, v) {
  const { gx, sx, gy } = L, w = sx - gx, cx = gx + w * .8, box = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); }, full = gx + w * v;
  box(gx - 2, gy - 13, cx - gx + 2, 15, "#000"); box(cx - 2, gy - 21, sx - cx + 2, 23, "#000"); box(gx, gy - 11, cx - gx, 11, "#4a1410"); box(cx, gy - 19, sx - cx, 19, "#4b3a08");
  box(gx, gy - 11, Math.min(full, cx) - gx, 11, v >= .8 ? "#ffd21c" : "#f84828"); if (full > cx) box(cx, gy - 19, full - cx, 19, "#ffd21c");
  disc(g, sx, gy - 9, 20, "#000"); disc(g, sx, gy - 9, 18, v >= 1 ? "#ffd21c" : v >= .8 ? "#f86000" : "#3a3a3a"); words(g, "魂", sx, gy - 8, 21, v >= .8 ? "#fff" : "#999", v >= .8 ? 4 : 0);
}
const STEP = [[34, 19, "#f2642a"], [43, 26, "#f98a1d"], [52, 32, "#fcb41f"], [61, 46, "#ffe21c"], [61, 53, "#fff0a0"]];
function balloon(g, x, y, k, q) { const [d, r, col] = STEP[Math.min(4, Math.floor(q.hits / q.need * 5))]; disc(g, x + d * k, y, r * k + 2, INK); disc(g, x + d * k, y, r * k, col); disc(g, x, y, 9 * k, "#e8402c"); }
function burst(g, x, y, k, t) { if (t < 0 || t > 1) return; g.globalAlpha = 1 - t; g.lineWidth = 7 * k; g.strokeStyle = "#fff"; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, c = Math.cos(a), d = Math.sin(a); g.beginPath(); g.moveTo(x + c * (30 + 30 * t) * k, y + d * (30 + 30 * t) * k); g.lineTo(x + c * (46 + 40 * t) * k, y + d * (46 + 40 * t) * k); g.stroke(); } g.globalAlpha = 1; }
