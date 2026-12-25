import * as T from "./tja.js";
import * as A from "./audio.js";

const $ = id => document.getElementById(id);
const cv = $("cv"), g = cv.getContext("2d");
const C = { bg: "#0d1117", line: "#2e3a50", dim: "#8490ab", fg: "#d7def0", lane: "#1a1c22", cream: "#fff6e4",
  d: "#ff5f5a", k: "#5cc4fb", r: "#f6c945", b: "#ff9a4d", cur: "#f5b82e", gogo: "#e2a13c", edge: "#aab2c5" };
const GRIDS = [4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 96, 192];
const RATES = [1, .75, .5, .25];
const FONT = '"Hiragino Sans","Yu Gothic UI",Meiryo,system-ui,sans-serif';

const BLANK = "TITLE:新しい譜面\nSUBTITLE:--\nBPM:160\nWAVE:\nOFFSET:0\nDEMOSTART:0\n\nCOURSE:Oni\nLEVEL:10\nBALLOON:\n\n#START\n0,\n#END\n";
const SAMPLE = "TITLE:サンプル\nBPM:170\nWAVE:\nOFFSET:0\n\nCOURSE:Oni\nLEVEL:9\nBALLOON:8\n\n#START\n1011201010202010,\n1011201022102020,\n1011201010222010,\n3000300040004000,\n#GOGOSTART\n#SCROLL 1.25\n1012102010121020,\n1012102012121212,\n#SCROLL 1\n101010202020,\n1000200030004000,\n#GOGOEND\n5000000000000008,\n7000000000080000,\n1000200010002000,\n3000000000000000,\n#END\n";

let doc, c;                          // 譜面と、そこから出した時刻
let cur = { bi: 0, a: 0, b: 16 };    // 今の位置(小節 bi の a/b)
let grid = 16, rate = 1, big = false, pending = null, playing = null, step = false;
let tap = true, brush = "d";         // レーンを押した所へ brush を置く
let undo = [], redo = [];
let L = {}, view = 0, vx = 0, zoom = 1, ppw = 544, off = null;

/* ---- 位置 ---- */
const slots = bi => Math.max(1, Math.round(c.bars[bi].len * grid));
const wOf = p => c.bars[p.bi].w + p.a / p.b * c.bars[p.bi].len;
const secOf = p => T.secAt(c, p.bi, p.a / p.b);
function room(bi) { if (bi + 8 > c.bars.length) c = T.compile(doc, bi + 40); }
function snap(bi, p, how = Math.round) {
  const n = slots(bi), k = how(p * n + (how === Math.floor ? 1e-6 : 0));
  if (k >= n) { room(bi + 1); return { bi: bi + 1, a: 0, b: slots(bi + 1) }; }
  return { bi, a: Math.max(0, k), b: n };
}
function snapW(w) { w = Math.max(0, w); const bi = T.barAtW(c, w); return snap(bi, (w - c.bars[bi].w) / c.bars[bi].len); }
function move(d) {
  if (playing) stop();
  const n = slots(cur.bi), f = cur.a / cur.b * n;
  let k = d > 0 ? Math.floor(f + 1e-6) + 1 : Math.ceil(f - 1e-6) - 1, bi = cur.bi;
  if (k >= n) { bi++; k = 0; room(bi); } else if (k < 0) { if (!bi) return; bi--; k = slots(bi) - 1; }
  go({ bi, a: k, b: slots(bi) });
}
function go(p, jump) { cur = p; off = null; if (jump) view = wOf(cur); wake(); }

/* ---- 編集 ---- */
function commit(d) { undo.push(doc); if (undo.length > 300) undo.shift(); redo = []; use(d); }
function use(d) { doc = d; c = T.compile(doc, cur.bi + 40); keep(); wake(); }
let keepT = 0;
function keep() { clearTimeout(keepT); keepT = setTimeout(() => { try { localStorage.setItem("neotja-web", JSON.stringify({ text: T.build(doc), course })); } catch (_) { } }, 400); }
function back(from, to) { if (playing) stop(); if (!from.length) return; to.push(doc); pending = null; use(from.pop()); buttons(); }

function hitKey(k) {
  A.hit(k);
  if (playing) stop();
  if (pending) { pending = null; buttons(); }
  const type = big ? k.toUpperCase() : k, w = wOf(cur), n = T.noteAt(c, w);
  if (!n && T.longOver(c, w)) return;
  let d = n ? T.erase(doc, c, n) : doc;
  if (!n || (!T.isLong(n.type) && n.type !== type)) d = T.place(d, n ? T.compile(d, cur.bi + 40) : c, cur, type);
  commit(d);
  if (step && !tap) move(1);
}
function hitErase() {
  if (playing) stop();
  if (pending) { pending = null; buttons(); return wake(); }
  const w = wOf(cur), n = T.noteAt(c, w) || T.longOver(c, w);
  if (n) commit(T.erase(doc, c, n));
}
// 1回目で頭、位置を送って2回目で終わり
function hitLong(kind) {
  if (playing) stop();
  const type = kind === "r" && big ? "R" : kind, w = wOf(cur);
  if (!pending || pending.type.toLowerCase() !== kind) {
    const n = T.noteAt(c, w);
    if (n && T.isLong(n.type)) { commit(T.erase(doc, c, n)); return; }
    if (T.longOver(c, w)) return;
    if (kind === "b" && c.branched) return toast("分岐のある譜面には、まだ風船を置けません");
    pending = { ...cur, type }; buttons(); return wake();
  }
  const from = pending; pending = null; buttons();
  if (w <= wOf(from) + 1e-9) return wake();
  const count = Math.max(1, Math.round((w - wOf(from)) * grid));
  commit(T.placeLong(doc, c, from, cur, from.type, count));
}

// レーンの x を押したとき。画面は動かさない(続けて隣を押せるように)
function tapAt(x) {
  const w = view + (x - vx) / ppw;
  let n = null, d = 12 / ppw;            // 音符の上を押したら、刻みより音符を優先する
  for (const z of c.notes) { if (z.w > w + d) break; if (Math.abs(z.w - w) < d) { d = Math.abs(z.w - w); n = z; } }
  cur = n ? { bi: T.barAtW(c, n.w), a: n.i, b: n.N } : snapW(w); off = view;
  if (brush === "del") hitErase(); else if (brush === "r" || brush === "b") hitLong(brush); else hitKey(brush);
}
function key(k, f) { if (!tap) return f(); if (brush !== k) pending = null; brush = k; A.wake(); buttons(); wake(); }

/* ---- 再生 ---- */
function hits(from) {
  const q = [];
  for (const n of c.notes) {
    if (!n.end) { q.push([n.sec, n.type]); continue; }
    const s1 = n.end.sec, v = n.type === "b" ? 45 : 18;
    let k = Math.floor((s1 - n.sec) * v + 1e-6); if (n.type === "b") k = Math.min(k, n.count);
    for (let i = 0; i < k; i++) q.push([n.sec + i * (n.type === "b" ? 1 / v : (s1 - n.sec) / k), "d"]);
  }
  return q.filter(x => x[0] >= from - 1e-6).sort((a, b) => a[0] - b[0]);
}
function play() {
  A.wake();
  if (A.track.bytes && !A.track.buf) return toast("音源を読み込んでいます");
  pending = null; buttons();
  const at = secOf(cur), run = A.start(at - c.offset, rate);
  playing = { at, run, q: hits(at), i: 0, pos: at, t: performance.now(),
    end: Math.max(c.bars[c.written] ? c.bars[c.written].sec : 0, A.track.buf ? A.track.buf.duration + c.offset : 0) + .5 };
  $("playIcon").setAttribute("d", "M7 5h4v14H7zM13 5h4v14h-4z"); wake();
}
function stop() {
  if (!playing) return;
  A.stop();
  const p = T.posAt(c, Math.max(0, playing.pos)); playing = null;
  cur = snap(p.bi, p.p, Math.floor); view = c.bars[p.bi].w + p.p * c.bars[p.bi].len; off = null;
  $("playIcon").setAttribute("d", "M8 5v14l11-7z"); wake();
}

/* ---- 寸法 ---- */
function px(name) { const e = document.createElement("div"); e.style.cssText = "position:absolute;width:var(" + name + ")"; $("app").append(e); const v = e.offsetWidth; e.remove(); return v; }
function fit() {
  const W = $("app").clientWidth, H = $("app").clientHeight, r = Math.min(3, devicePixelRatio || 1);
  if (!W || !H) return;
  if (cv.width !== Math.round(W * r) || cv.height !== Math.round(H * r)) { cv.width = Math.round(W * r); cv.height = Math.round(H * r); }
  // 切り欠きのある側だけ空ける。iPhone は左右どちらにも同じ余白を申告する。
  const turned = window.orientation ?? (screen.orientation ? screen.orientation.angle : 0);
  const sl = px("--sl"), sr = px("--sr"), notchRight = sl > 20 && (turned === -90 || turned === 270);
  const padL = notchRight ? 14 : Math.max(sl - 4, 6), padR = notchRight ? sr - 4 : 6, sb = px("--sb");
  const railW = 72, x1 = W - padR - railW, colW = 62, x0 = padL + colW;
  const keyH = Math.max(76, Math.min(108, H * .275)), keyY = H - Math.max(sb, 10) - keyH - 2;
  const topH = Math.max(30, Math.min(42, H * .1)), tagH = 20, stripH = 20, hsH = 24, gogoH = 14;
  const laneY = topH + tagH + stripH, laneH = Math.max(60, Math.min(118, keyY - 10 - laneY - hsH - gogoH));
  L = { W, H, r, x0, x1, padL, colW, topH, tagY: topH, tagH, stripY: topH + tagH, stripH, laneY, laneH, hsY: laneY + laneH, hsH, gogoY: laneY + laneH + hsH, gogoH, keyY, playW: 58, colH: keyY - 10 };
  L.lx = x0 + L.playW; L.cx = Math.round((L.lx + x1) / 2); L.jx = L.lx + 62; L.nr = Math.min(22, laneH * .2);
  const s = $("app").style;
  for (const [k, v] of Object.entries({ x0, x1, padL, railW, playW: L.playW, laneY, laneH, topH, keyY, keyH })) s.setProperty("--" + k, v + "px");
  if (!vx) vx = L.cx;
  wake();
}

/* ---- 描く ---- */
const text = (s, x, y, size, col, align = "left", w = 600) => { g.font = `${w} ${size}px ${FONT}`; g.fillStyle = col; g.textAlign = align; g.textBaseline = "middle"; g.fillText(s, x, y); };
const box = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
const rbox = (x, y, w, h, r, col) => { g.fillStyle = col; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
const colOf = t => t === "r" || t === "R" ? C.r : t === "b" ? C.b : t === "d" || t === "D" ? C.d : C.k;
const isBig = t => t === "D" || t === "K" || t === "R";
function dot(x, y, r, t) { g.beginPath(); g.arc(x, y, isBig(t) ? r * 1.38 : r, 0, 7); g.fillStyle = colOf(t); g.fill(); g.lineWidth = Math.max(1, r * .14); g.strokeStyle = C.cream; g.stroke(); }
function long(x, x2, y, r, t, n) {
  if (isBig(t)) r *= 1.38;
  g.lineCap = "round"; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y);
  g.lineWidth = r * 2; g.strokeStyle = C.cream; g.stroke(); g.lineWidth = r * 1.72; g.strokeStyle = colOf(t); g.stroke(); g.lineCap = "butt";
  if (n) text(String(n), x, y + .5, r * .95, "#3a1c00", "center", 800);
}
function clip(x, y, w, h, f) { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); f(); g.restore(); }
const lower = (a, v) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m].w < v) lo = m + 1; else hi = m; } return lo; };

function draw() {
  const { x0, x1, lx, cx, laneY, laneH, nr } = L, my = laneY + laneH / 2;
  g.setTransform(L.r, 0, 0, L.r, 0, 0); box(0, 0, L.W, L.H, C.bg);
  const now = playing ? playing.pos : 0;
  const X = w => vx + (w - view) * ppw, wl = view - (vx - lx) / ppw - .3, wr = view + (L.W - vx) / ppw + .1;

  clip(x0, 0, L.W - x0, L.H, () => {
    box(x0, L.stripY, L.W, L.stripH, "#141821"); box(x0, laneY, L.W, laneH, C.lane);
    for (const y of [L.stripY, laneY, laneY + laneH]) box(x0, y - .5, L.W, 1, C.edge);
    // 前後の見渡し
    const sp = ppw * .25, sx = w => cx + (w - view) * sp, sl = view - (cx - x0) / sp - .1, sr = view + (L.W - cx) / sp + .1;
    for (let i = T.barAtW(c, Math.max(0, sl)); i < c.bars.length && c.bars[i].w < sr; i++) if (c.bars[i].show) box(sx(c.bars[i].w), L.stripY, 1, L.stripH, "#8b94aa");
    for (let i = lower(c.notes, sl); i < c.notes.length && c.notes[i].w < sr; i++) {
      const n = c.notes[i], y = L.stripY + L.stripH / 2;
      if (n.end) long(sx(n.w), sx(n.end.w), y, 3.4, n.type); else { g.beginPath(); g.arc(sx(n.w), y, isBig(n.type) ? 5 : 3.6, 0, 7); g.fillStyle = colOf(n.type); g.fill(); }
    }
    box(cx - 1.5, L.stripY, 3, L.stripH, "#f2e05b");
  });

  clip(lx, 0, L.W - lx, L.H, () => {
    if (playing) drawLive(now, my); else drawEdit(X, wl, wr, my);
    // 命令の札とゴーゴーの帯
    for (const [a, b] of c.gogos.map(z => [X(z.w0), X(z.w1)])) if (b > lx && a < L.W) box(a, L.gogoY + 2, b - a, L.gogoH - 4, C.gogo);
    const end = {};
    for (let i = lower(c.tags, wl - .3); i < c.tags.length && c.tags[i].w < wr; i++) {
      const t = c.tags[i], x = X(t.w), hs = t.kind === "scroll";
      if (x < (end[t.kind] ?? -1e9)) continue;          // 重なる札は出さない
      g.font = `700 11px ${FONT}`; const w = g.measureText(t.text).width + 14;
      rbox(x, hs ? L.hsY + 4 : L.tagY + 1, w, 16, 5, hs ? "#e7e9ef" : "#33415f");
      text(t.text, x + w / 2, hs ? L.hsY + 12.5 : L.tagY + 9.5, 11, hs ? "#1a2030" : C.fg, "center", 700); end[t.kind] = x + w + 3;
    }
  });
  box(lx - .5, laneY, 1, laneH, C.line);
  box(x1, 0, L.W - x1, L.H, "#0b0e15ee"); box(x1, 0, 1, L.H, C.line);
  drawSide();
  const p = playing ? T.posAt(c, Math.max(0, now)) : cur, s = playing ? now : secOf(cur), m = Math.floor(s / 60);
  $("mNo").textContent = `${p.bi + 1} 小節`;
  $("time").textContent = `${String(m).padStart(2, "0")}:${(s - m * 60).toFixed(3).padStart(6, "0")}`;
}

// 止めている間: 等間隔
function drawEdit(X, wl, wr, my) {
  const { laneY, laneH, nr } = L;
  for (let bi = T.barAtW(c, Math.max(0, wl)); bi < c.bars.length && c.bars[bi].w < wr; bi++) {
    const b = c.bars[bi], n = slots(bi);
    if (b.len * ppw > 3 || b.show) { g.globalAlpha = b.show ? 1 : .3; box(X(b.w) - .75, laneY + 5, 1.5, laneH - 10, "#cfd6e6"); g.globalAlpha = 1; }
    let m = 1; while (m < n && (n % m || b.len * ppw / n * m < 5)) m++;   // 込み合うときは間引いて出す
    if (m === n && n > 1) continue;
    for (let k = 0; k < n; k += m) {
      const f = k / n * b.len, x = X(b.w + f), q = f * 4 % 1 < 1e-9, e = f * 8 % 1 < 1e-9;
      g.fillStyle = q ? "#d5dae6" : e ? "#4aa3bd" : "#b14fb5"; g.beginPath();
      const r = q ? 5.5 : 3.8; for (let z = 0; z < 6; z++) g.lineTo(x + Math.sin(z * Math.PI / 3) * r, my - Math.cos(z * Math.PI / 3) * r); g.fill();
    }
  }
  const from = lower(c.notes, wl), show = [];
  for (const n of c.notes) if (n.end && n.w < wl && n.end.w > wl) show.push(n);
  for (let i = from; i < c.notes.length && c.notes[i].w < wr; i++) show.push(c.notes[i]);
  for (const n of show.reverse()) if (n.end) long(X(n.w), X(n.end.w), my, nr, n.type, n.count); else dot(X(n.w), my, nr, n.type);
  if (pending) { const a = X(wOf(pending)); g.globalAlpha = .6; long(a, Math.max(a, X(off ?? wOf(cur))), my, nr, pending.type); g.globalAlpha = 1; }
  g.beginPath(); g.arc(off != null && !drag ? X(wOf(cur)) : vx, my, nr * 1.62, 0, 7); g.lineWidth = 2.5; g.strokeStyle = C.cur; g.stroke();
}
// 再生中: BPM と SCROLL どおり
function drawLive(now, my) {
  const { laneY, laneH, nr, lx } = L, R = L.W + 60, k = 544 / 240;
  const at = (s, o) => vx + (s - now) * o.bpm * o.scroll * k;
  g.beginPath(); g.arc(vx, my, nr * 1.3, 0, 7); g.lineWidth = 2.5; g.strokeStyle = "#8d8a86"; g.stroke();
  for (const b of c.bars) if (b.show) { const x = at(b.sec, b); if (x > lx && x < R) box(x - .75, laneY, 1.5, laneH, "#cfcac2"); }
  let hit = null;
  for (let i = c.notes.length - 1; i >= 0; i--) {
    const n = c.notes[i];
    if ((n.end ? n.end.sec : n.sec) <= now) { hit = hit || n; continue; }
    if (n.end) { const a = at(n.sec, n), z = at(n.end.sec, n); if (n.type === "b" && n.sec <= now) long(vx, vx, my, nr, "b", n.count); else if (Math.min(a, z) < R && Math.max(a, z) > lx - 60) long(a, z, my, nr, n.type, n.count); }
    else { const x = at(n.sec, n); if (x > lx - 60 && x < R) dot(x, my, nr, n.type); }
  }
  const age = hit && !hit.end ? now - hit.sec : 1;
  if (age < .18) { g.globalAlpha = 1 - age / .18; g.beginPath(); g.arc(vx, my, nr * (1.3 + age * 5), 0, 7); g.lineWidth = 4; g.strokeStyle = colOf(hit.type); g.stroke(); g.globalAlpha = 1; }
}
// 左の縦: 小節の目盛りと、曲全体の音符の多さ
const BAR = 46;
function songW() { return Math.max(1, c.endW, c.bars[Math.min(cur.bi, c.bars.length - 1)].w); }
function drawSide() {
  const { padL, colW, colH, laneY, laneH } = L, my = laneY + laneH / 2, dx = padL + colW - 20, n = Math.floor((colH - 8) / 3);
  clip(padL, 0, colW, colH, () => {
    box(padL, 0, colW, colH, "#10141d");
    let ly = 1e9;
    for (let i = T.barAtW(c, Math.max(0, view - (colH - my) / BAR - 1)); i < c.bars.length; i++) {
      const b = c.bars[i], y = my - (b.w - view) * BAR; if (y < -30) break;
      if (ly - y < 16) continue; ly = y;
      box(padL, y - .75, dx - padL - 2, 1.5, i < c.written ? "#cfd6e6" : "#4a546d");
      const h = b.len * BAR; for (let q = 1; q < 4 && h > 30; q++) box(padL, y - q * h / 4, 8, 1, q === 2 ? "#4aa3bd" : "#b14fb5");
      if (h > 16 || i % 4 === 0) text(String(i + 1), padL + (dx - padL) / 2 + 3, y - Math.min(h, BAR) / 4, 12, C.dim, "center", 400);
    }
    const bins = new Float32Array(n), W = songW(); let mx = 1;
    for (const z of c.notes) { const i = Math.min(n - 1, Math.floor(z.w / W * n)); mx = Math.max(mx, ++bins[i]); }
    box(dx, 0, 20, colH, "#0d1117");
    for (let i = 0; i < n; i++) if (bins[i]) { const w = 2 + bins[i] / mx * 16; box(dx + 20 - w, colH - 4 - (i + 1) * 3, w, 2, "#ef6b6b"); }
    box(dx, colH - 5 - view / W * (colH - 8), 20, 2, "#fff"); box(padL, my - 1, colW, 2, C.cur);
  });
  box(padL + colW - .5, 0, 1, colH, C.line);
}

/* ---- 動かす。何も動いていなければ描かない ---- */
let raf = 0, lastT = 0;
function wake() { if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(tick); } }
function tick(t) {
  raf = 0; if (!L.W) return;
  const dt = Math.min(.05, Math.max(0, (t - lastT) / 1000)); lastT = t;
  let busy = false;
  const ease = (a, b, eps, k = 18) => { if (Math.abs(b - a) < eps) return b; busy = true; return a + (b - a) * (1 - Math.exp(-dt * k)); };
  if (playing) {
    const p = playing; p.pos = Math.max(p.at, p.run.now() + c.offset); busy = true;
    pump();
    const q = T.posAt(c, p.pos); view = c.bars[q.bi].w + q.p * c.bars[q.bi].len;
    if (p.pos > p.end) stop();
  } else if (off != null) view = off; else view = ease(view, wOf(cur), .0004);
  vx = ease(vx, playing ? L.jx : L.cx, .5, 14);
  ppw = ease(ppw, 544 * zoom, .5);
  draw(); if (busy) wake();
}
// 音は絵と別に並べる(絵が止まっても打音が抜けないように)
function pump() { const p = playing; if (!p) return; const until = p.run.now() + c.offset + .45 * rate; while (p.i < p.q.length && p.q[p.i][0] < until) { const [s, k] = p.q[p.i++]; A.hit(k, p.run.when(s - c.offset)); } }
setInterval(pump, 100);

/* ---- 指 ---- */
const down = (id, f) => $(id).addEventListener("pointerdown", e => { e.preventDefault(); f(e); });
const held = (id, f) => { let a, b; const el = $(id), end = () => { clearTimeout(a); clearInterval(b); };
  down(id, e => { end(); f(); a = setTimeout(() => { b = setInterval(f, 65); }, 320); });
  for (const n of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(n, end); };
held("prev", () => move(-1)); held("next", () => move(1));
down("don", () => key("d", () => hitKey("d"))); down("ka", () => key("k", () => hitKey("k")));
down("roll", () => key("r", () => hitLong("r"))); down("balloon", () => key("b", () => hitLong("b"))); down("del", () => key("del", hitErase));
let bigUsed = false;
down("big", () => { big = !big; bigUsed = false; buttons(); });
for (const id of ["don", "ka"]) $(id).addEventListener("pointerdown", () => { bigUsed = true; });
for (const n of ["pointerup", "pointercancel"]) $("big").addEventListener(n, () => { if (!tap && big && bigUsed) { big = false; buttons(); } });
down("play", () => playing ? stop() : play());
down("undo", () => back(undo, redo)); down("redo", () => back(redo, undo));
function buttons() { $("big").classList.toggle("on", big); $("app").classList.toggle("tap", tap);
  for (const [id, k] of [["don", "d"], ["ka", "k"]]) $(id).classList.toggle("sel", brush === k);
  for (const [id, k] of [["roll", "r"], ["balloon", "b"], ["del", "del"]]) $(id).classList.toggle("on", tap ? brush === k : !!pending && pending.type.toLowerCase() === k); }

// 画面を回して出しているときは、指の位置も同じだけ回す
let turn = false;
const pt = e => turn ? { clientX: e.clientY, clientY: document.body.clientWidth - e.clientX } : { clientX: e.clientX, clientY: e.clientY };
function orient() {
  const W = document.body.clientWidth, H = document.body.clientHeight, s = $("app").style;
  turn = H > W && (matchMedia("(pointer:coarse)").matches || W < 600);
  document.documentElement.classList.toggle("turn", turn);
  s.width = turn ? H + "px" : ""; s.height = turn ? W + "px" : ""; s.transform = turn ? `translateX(${W}px) rotate(90deg)` : "";
  fit();
}
const fingers = new Map(); let drag = null, pinch = null;
cv.addEventListener("pointerdown", e => {
  e.preventDefault(); $("pop").hidden = true; cv.setPointerCapture(e.pointerId); const { clientX: x, clientY: y } = pt(e); fingers.set(e.pointerId, pt(e));
  const side = x < L.x0 && x >= L.padL - 20 && y < L.colH;
  if (fingers.size === 2 && drag && drag.kind === "lane") { const [a, b] = [...fingers.values()]; pinch = { d: Math.abs(a.clientX - b.clientX) || 1, z: zoom }; return; }
  if (fingers.size > 1) return;
  if (!side && !(y > L.stripY && y < L.gogoY + L.gogoH && x > L.lx && x < L.x1)) return;
  const live = !!playing; if (live) stop();
  const kind = side ? (x >= L.x0 - 24 ? "song" : "ruler") : y < L.laneY ? "strip" : "lane";
  drag = { id: e.pointerId, live, kind, x, y, w: view, moved: false, v: 0, lx: x, ly: y, t: e.timeStamp };
  if (kind === "song") songTo(y);
});
const songTo = y => { const w = (L.colH - 4 - y) / (L.colH - 8) * songW(); go(snap(T.barAtW(c, Math.max(0, w)), 0), true); };
cv.addEventListener("pointermove", e => {
  if (!fingers.has(e.pointerId)) return; const q = pt(e); fingers.set(e.pointerId, q);
  if (pinch) { const [a, b] = [...fingers.values()]; if (b) { zoom = Math.max(.35, Math.min(8, pinch.z * Math.abs(a.clientX - b.clientX) / pinch.d)); wake(); } return; }
  if (!drag || e.pointerId !== drag.id) return;
  if (drag.kind === "song") return songTo(q.clientY);
  const dx = q.clientX - drag.x, dy = q.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 7) return; drag.moved = true;
  const s = drag.kind === "ruler" ? 1 / BAR : -1 / (drag.kind === "strip" ? ppw * .25 : ppw), ruler = drag.kind === "ruler";
  const dt = Math.max(1, e.timeStamp - drag.t) / 1000, step1 = (ruler ? q.clientY - drag.ly : q.clientX - drag.lx) * s;
  drag.v = drag.v * .6 + step1 / dt * .4; drag.lx = q.clientX; drag.ly = q.clientY; drag.t = e.timeStamp;
  off = Math.max(0, drag.w + (ruler ? dy : dx) * s); const p = snapW(off); cur = p; wake();
});
const lift = e => {
  if (!fingers.delete(e.pointerId)) return;
  if (pinch) { if (fingers.size < 2) { pinch = null; drag = null; } return; }
  if (!drag || drag.id !== e.pointerId) return;
  const d = drag; drag = null;
  if (d.kind === "song") return;
  if (!d.moved && tap && d.kind === "lane" && d.y < L.laneY + L.laneH) { if (!d.live && e.type === "pointerup") tapAt(d.x); return; }
  if (!d.moved) { if (d.kind === "ruler") go(snap(T.barAtW(c, Math.max(0, view + (L.laneY + L.laneH / 2 - d.y) / BAR)), 0)); else go(snapW(view + (d.x - (d.kind === "strip" ? L.cx : vx)) / (d.kind === "strip" ? ppw * .25 : ppw))); return; }
  const fling = e.timeStamp - d.t < 60 && Math.abs(d.v) > .4 ? d.v * .22 : 0;   // 弾いたら少し先まで
  const p = snapW(off + fling); off = null; go(p);
};
cv.addEventListener("pointerup", lift); cv.addEventListener("pointercancel", lift);
for (const n of ["gesturestart", "contextmenu", "dblclick"]) document.addEventListener(n, e => e.preventDefault());
document.addEventListener("touchmove", e => { if (!e.target.closest("#card")) e.preventDefault(); }, { passive: false });
// 音の口は、指が離れた所でも起こす(iPhone は pointerdown だけだと起きない版がある)
for (const n of ["touchend", "click"]) document.addEventListener(n, () => A.wake(), { passive: true });

/* ---- 札と窓 ---- */
function pop(list, now, f) {
  const el = $("pop"); if (!el.hidden) { el.hidden = true; return; }
  el.textContent = "";
  for (const [v, s] of list) { const b = document.createElement("button"); b.textContent = s; if (v === now) b.className = "on"; b.addEventListener("click", () => { el.hidden = true; f(v); }); el.append(b); }
  el.hidden = false;
}
const setGrid = v => { grid = v; $("grid").textContent = "1/" + v; wake(); };
$("grid").onclick = () => pop(GRIDS.map(v => [v, "1/" + v]), grid, setGrid);
$("rate").onclick = () => pop(RATES.map(v => [v, "×" + v.toFixed(2).replace(/0$/, "")]), rate, v => { if (playing) stop(); rate = v; $("rate").textContent = "×" + v.toFixed(2).replace(/0$/, ""); });
let tt = 0;
function toast(s) { $("toast").textContent = s; $("toast").classList.add("on"); clearTimeout(tt); tt = setTimeout(() => $("toast").classList.remove("on"), 2600); }

let course = 0;
function open(text, k = 0) {
  const d = T.parse(text, k); if (!d) { toast("#START が見つかりません"); return false; }
  if (playing) stop(); course = k; undo = []; redo = []; pending = null; doc = d; c = T.compile(doc, 40); cur = { bi: 0, a: 0, b: slots(0) }; view = 0; off = null; buttons(); keep(); wake(); return true;
}
const esc = s => s.replace(/[&<>"]/g, x => `&#${x.charCodeAt(0)};`);
function sheet(html) { $("card").innerHTML = html; $("sheet").hidden = false; }
$("sheet").addEventListener("click", e => { if (e.target === $("sheet")) $("sheet").hidden = true; });
$("menu").onclick = () => {
  if (playing) stop();
  const text = T.build(doc), list = T.courses(text);
  sheet(`<h2>${esc(c.title || "無題")}</h2>
    <label class="b pri">譜面・音源を開く<input type="file" id="fOpen" multiple></label>
    ${list.length > 1 ? list.map((x, i) => `<button class="b${i === course ? " on" : ""}" data-k="${i}">${esc(x.name)} ★${esc(x.level)}</button>`).join("") : ""}
    <button class="b${tap ? " on" : ""}" id="fTap">タップで音符を置く</button>
    <button class="b${step ? " on" : ""}" id="fStep"${tap ? " hidden" : ""}>置いたら次へ進む</button>
    <button class="b" id="fNew">新しい譜面</button>`);
  $("fOpen").onchange = e => files([...e.target.files]);
  $("card").querySelectorAll("[data-k]").forEach(b => { b.onclick = () => { open(text, +b.dataset.k); $("sheet").hidden = true; }; });
  $("fStep").onclick = () => { step = !step; $("fStep").classList.toggle("on", step); };
  $("fTap").onclick = () => { tap = !tap; pending = null; off = null; $("fTap").classList.toggle("on", tap); $("fStep").hidden = tap; buttons(); wake(); try { localStorage.setItem("neotja-web-tap", tap ? "1" : "0"); } catch (_) { } };
  $("fNew").onclick = () => { sheet(`<h2>今の譜面を消して、新しく作りますか？</h2><button class="b pri" id="yes">新しく作る</button><button class="b" id="no">やめる</button>`);
    $("yes").onclick = () => { open(BLANK); $("sheet").hidden = true; }; $("no").onclick = () => { $("sheet").hidden = true; }; };
};
async function files(list) {
  $("sheet").hidden = true;
  const tja = list.find(f => /\.tja$/i.test(f.name)), snd = list.find(f => f !== tja && (/^audio\//.test(f.type) || /\.(ogg|mp3|wav|m4a|aac|flac|opus)$/i.test(f.name)));
  if (!tja && !snd) return toast("譜面（.tja）か音源を選んでください");
  if (tja && open(T.decode(await tja.arrayBuffer())) && !snd) { A.track.bytes = A.track.buf = null; toast(c.wave ? `音源は「${c.wave}」です` : "譜面を開きました"); }
  if (snd) { toast("音源を読み込んでいます"); try { await A.load(await snd.arrayBuffer(), snd.name); toast(snd.name); } catch (_) { A.track.bytes = A.track.buf = null; toast("この音源は読めませんでした"); } }
}

/* PC で試すとき用 */
addEventListener("keydown", e => {
  if (!$("sheet").hidden || e.ctrlKey && !/^[zy]$/i.test(e.key)) return;
  const k = e.key.toLowerCase();
  const f = { f: () => hitKey("d"), j: () => hitKey("d"), d: () => hitKey("k"), k: () => hitKey("k"), arrowleft: () => move(-1), arrowright: () => move(1), " ": () => playing ? stop() : play(), delete: hitErase,
    z: () => e.ctrlKey && back(undo, redo), y: () => e.ctrlKey && back(redo, undo) }[k];
  if (f && !(e.repeat && !k.startsWith("arrow"))) { e.preventDefault(); f(); }
});

try { tap = localStorage.getItem("neotja-web-tap") !== "0"; } catch (_) { }
let saved = null; try { saved = JSON.parse(localStorage.getItem("neotja-web")); } catch (_) { }
if (!saved || !open(saved.text, saved.course)) open(SAMPLE);
new ResizeObserver(orient).observe(document.body); addEventListener("orientationchange", () => setTimeout(orient, 200)); orient();
// 試験から中を見るための口
window.neo = { get s() { return { doc, c, cur, view, vx, ppw, grid, playing, undo: undo.length, L, big, pending, tap, brush, off, turn, se: A.loaded() }; }, text: () => T.build(doc), open, setGrid, files };
