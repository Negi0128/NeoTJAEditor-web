import * as T from "./tja.js";
import * as A from "./audio.js";

const $ = id => document.getElementById(id);
const cv = $("cv"), g = cv.getContext("2d");
const C = { bg: "#0f1117", bg2: "#161b27", line: "#2e3a50", dim: "#8490ab", fg: "#cdd6f4", lane: "#14171f", cream: "#fff6e4",
  d: "#ff5f5a", k: "#5cc4fb", r: "#f6c945", b: "#ff9a4d", gogo: "#e2a13c", now: "#ff4040" };
// 刻みの色は Neo の作譜ペインと同じ
const GCOL = { 4: "#ebebeb", 8: "#46a0ff", 12: "#af73ff", 16: "#ffcd3c", 24: "#ff6eb9", 32: "#5adc82", 40: "#b7a7ff", 48: "#ff9646", 64: "#6ee1e1" };
const GRIDS = [4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 96, 192];
const RATES = [1, .75, .5, .25];
const BRUSH = ["d", "k", "D", "K", "r", "R", "b", "del"];
const FONT = '"Hiragino Sans","Yu Gothic UI",Meiryo,system-ui,sans-serif';

const BLANK = "TITLE:新しい譜面\nSUBTITLE:--\nBPM:160\nWAVE:\nOFFSET:0\nDEMOSTART:0\n\nCOURSE:Oni\nLEVEL:10\nBALLOON:\n\n#START\n0,\n#END\n";
const SAMPLE = "TITLE:サンプル\nBPM:170\nWAVE:\nOFFSET:0\n\nCOURSE:Oni\nLEVEL:9\nBALLOON:8\n\n#START\n1011201010202010,\n1011201022102020,\n1011201010222010,\n3000300040004000,\n#GOGOSTART\n#SCROLL 1.25\n1012102010121020,\n1012102012121212,\n#SCROLL 1\n101010202020,\n1000200030004000,\n#GOGOEND\n5000000000000008,\n7000000000080000,\n1000200010002000,\n3000000000000000,\n#END\n";

let doc, c;                          // 譜面と、そこから出した時刻
let view = 0, aim = null;            // 赤い線の所(4/4 の1小節 = 1)と、そこへ寄っていく先
let grid = 16, rate = 1, zoom = 1, auto = true, brush = "d", playing = null;
let undo = [], redo = [], L = {};
const PPW = 544;                     // 1小節の幅。刻みを変えても変えない

/* ---- 位置 ---- */
const ppw = () => PPW * zoom;
const slots = bi => Math.max(1, Math.round(c.bars[bi].len * grid));
const wOf = p => c.bars[p.bi].w + p.a / p.b * c.bars[p.bi].len;
const at = w => { const bi = T.barAtW(c, Math.max(0, w)), b = c.bars[bi]; return { bi, p: Math.max(0, w - b.w) / b.len }; };
const secW = w => { if (w < 0) return w * 240 / c.bars[0].bpm; const q = at(w); return T.secAt(c, q.bi, Math.min(1, q.p)); };
const head = n => ({ bi: T.barAtW(c, n.w), a: n.i, b: n.N });
function room(bi) { if (bi + 8 > c.bars.length) c = T.compile(doc, bi + 40); }
function snapW(w, how = Math.round) {
  const { bi, p } = at(w), n = slots(bi), k = how(p * n + (how === Math.floor ? 1e-6 : 0));
  room(bi + 1);
  return k >= n ? { bi: bi + 1, a: 0, b: slots(bi + 1) } : { bi, a: Math.max(0, k), b: n };
}
function go(w, jump) { aim = wOf(snapW(w)); if (jump) view = aim; wake(); }

/* ---- 編集 ---- */
function commit(d) { undo.push(doc); if (undo.length > 300) undo.shift(); redo = []; use(d); }
function use(d) { doc = d; c = T.compile(doc, at(view).bi + 40); keep(); buttons(); wake(); }
let keepT = 0;
function keep() { clearTimeout(keepT); keepT = setTimeout(() => { try { localStorage.setItem("neotja-web", JSON.stringify({ text: T.build(doc), course })); } catch (_) { } }, 400); }
function back(from, to) { if (playing) stop(); if (!from.length) return; to.push(doc); use(from.pop()); }

const nextOf = w => c.notes.find(n => n.w > w + 1e-9);
const blocked = t => t === "b" && c.branched && (toast("分岐のある譜面の風船は、まだ直せません"), true);
// 終わりを置ける所: 頭の1つ先から、次の音符の手前まで
function endAt(n, w) {
  const step = 1 / grid, nx = nextOf(n.w), lim = nx ? nx.w : Infinity;
  let p = snapW(Math.max(w, n.w + step));
  if (wOf(p) >= lim - 1e-9) p = snapW(lim - step, Math.floor);
  return wOf(p) > n.w + 1e-9 && wOf(p) < lim - 1e-9 ? p : null;
}
function nearNote(w) {
  let n = null, d = 12 / ppw();         // 音符の上を押したら、刻みより音符を優先する
  for (const z of c.notes) { if (z.w > w + d) break; if (Math.abs(z.w - w) < d) { d = Math.abs(z.w - w); n = z; } }
  return n;
}
function tapAt(x) {
  const w = view + (x - L.nx) / ppw(); if (w < -.5 / grid) return;
  const n = nearNote(w), p = n ? head(n) : snapW(w), pw = n ? n.w : wOf(p), over = n || T.longOver(c, pw);
  if (over && blocked(over.type)) return;
  if (brush === "del" || over && over.type === brush) { if (over) commit(T.erase(doc, c, over)); return; }
  if (over && !n) return;                // 連打の途中には置けない
  if (blocked(brush)) return;
  const d = n ? T.erase(doc, c, n) : doc, c2 = n ? T.compile(d, c.bars.length) : c;
  if (!T.isLong(brush)) { A.hit(brush); return commit(T.place(d, c2, p, brush)); }
  const to = n && n.end && !n.broken ? { bi: T.barAtW(c, n.end.w), a: n.end.i, b: n.end.N } : endAt({ w: pw }, pw + .25);
  if (!to) return toast("次の音符が近くて置けません");
  commit(T.placeLong(d, c2, p, to, brush, 5));
}
function askCount(n) {
  if (blocked("b")) return;
  const w = n.w;
  ask(n.count, v => { const m = c.notes.find(z => z.type === "b" && Math.abs(z.w - w) < 1e-9); if (m) commit(T.setCount(doc, c, m, v)); });
}

/* ---- 再生 ---- */
function hits() {
  const q = [];
  for (const n of c.notes) {
    if (!n.end) { q.push([n.sec, n.type]); continue; }
    const s1 = n.end.sec, v = n.type === "b" ? 45 : 18;
    let k = Math.floor((s1 - n.sec) * v + 1e-6); if (n.type === "b") k = Math.min(k, n.count);
    for (let i = 0; i < k; i++) q.push([n.sec + i * (n.type === "b" ? 1 / v : (s1 - n.sec) / k), "d"]);
  }
  return q.sort((a, b) => a[0] - b[0]);
}
const from = (q, s) => { let i = 0; while (i < q.length && q[i][0] < s - 1e-6) i++; return i; };
function play(s = secW(aim ?? view)) {
  A.wake();
  if (A.track.bytes && !A.track.buf) return toast("音源を読み込んでいます");
  const run = A.start(s - c.offset, rate), q = hits(); aim = null;
  playing = { at: s, run, q, i: from(q, s), pos: s,
    end: Math.max(c.bars[c.written] ? c.bars[c.written].sec : 0, A.track.buf ? A.track.buf.duration + c.offset : 0) + .5 };
  $("playIcon").setAttribute("d", "M7 5h4v14H7zM13 5h4v14h-4z"); wake();
}
function stop() {
  if (!playing) return;
  A.stop(); playing = null; aim = wOf(snapW(view, Math.floor));
  $("playIcon").setAttribute("d", "M8 5v14l11-7z"); wake();
}
// 音は絵と別に並べる(絵が止まっても打音が抜けないように)
function pump() {
  const p = playing; if (!p) return;
  const until = p.run.now() + c.offset + .45 * rate;
  while (p.i < p.q.length && p.q[p.i][0] < until) { const [s, k] = p.q[p.i++]; if (auto) A.hit(k, p.run.when(s - c.offset)); }
}
setInterval(pump, 100);
function setAuto(v) {
  auto = v; $("auto").classList.toggle("on", v); store("auto", v ? "1" : "0");
  if (!playing) return;
  if (!v) A.hush(); else { playing.i = from(playing.q, playing.run.now() + c.offset + .02); pump(); }
}
function setRate(v) {
  const s = playing ? playing.pos : null; if (playing) { A.stop(); playing = null; }
  rate = v; $("rate").textContent = "×" + v.toFixed(2).replace(/0$/, ""); if (s != null) play(s);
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
  const pl = notchRight ? 14 : Math.max(sl, 10), pr = notchRight ? sr : 10, sb = px("--sb");
  const topH = Math.max(40, Math.min(48, H * .118)), keyH = Math.max(56, Math.min(76, H * .175)), keyY = H - Math.max(sb - 3, 10) - keyH;
  const ruler = 22, songH = 16, gogoH = Math.max(24, Math.min(34, H * .085)), laneY = topH + ruler, songY = keyY - 10 - songH, gogoY = songY - 8 - gogoH;
  L = { W, H, r, pl, pr, topH, ruler, laneY, laneH: gogoY - laneY, gogoY, gogoH, songY, songH, keyY, keyH };
  L.nx = Math.round(pl + (W - pl - pr) * .38); L.nr = Math.min(23, L.laneH * .16);
  for (const [k, v] of Object.entries({ pl, pr, topH, keyY, keyH })) $("app").style.setProperty("--" + k, v + "px");
  wake();
}

/* ---- 描く ---- */
const text = (s, x, y, size, col, align = "left", w = 600) => { g.font = `${w} ${size}px ${FONT}`; g.fillStyle = col; g.textAlign = align; g.textBaseline = "middle"; g.fillText(s, x, y); };
const box = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
const colOf = t => t === "r" || t === "R" ? C.r : t === "b" ? C.b : t === "d" || t === "D" ? C.d : C.k;
const big = (t, r) => t === "D" || t === "K" || t === "R" ? r * 1.4 : r;
function dot(k, x, y, r, t) {
  r = big(t, r);
  for (const [q, col] of [[r, "#1a1a1a"], [r - 1, C.cream], [r * .8, colOf(t)]]) { k.beginPath(); k.arc(x, y, q, 0, 7); k.fillStyle = col; k.fill(); }
}
function long(k, x, x2, y, r, t, n) {
  r = big(t, r); k.lineCap = "round";
  for (const [q, col] of [[2 * r, "#1a1a1a"], [2 * r - 2, C.cream], [1.6 * r, colOf(t)]]) { k.beginPath(); k.moveTo(x, y); k.lineTo(x2, y); k.lineWidth = q; k.strokeStyle = col; k.stroke(); }
  k.lineCap = "butt";
  if (n) { k.font = `800 ${r * .95}px ${FONT}`; k.textAlign = "center"; k.textBaseline = "middle"; k.fillStyle = "#3a1c00"; k.fillText(String(n), x, y + .5); }
}
const lower = (a, v) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m].w < v) lo = m + 1; else hi = m; } return lo; };
const mmss = s => { const m = Math.floor(Math.max(0, s) / 60); return `${String(m).padStart(2, "0")}:${(Math.max(0, s) - m * 60).toFixed(3).padStart(6, "0")}`; };

function draw() {
  const { W, H, topH, ruler, laneY, laneH, gogoY, gogoH, nr, nx } = L, my = laneY + laneH / 2, z = ppw();
  const X = w => nx + (w - view) * z, wl = view - (nx + 40) / z, wr = view + (W - nx + 40) / z;
  g.setTransform(L.r, 0, 0, L.r, 0, 0); box(0, 0, W, H, C.bg);
  box(0, topH, W, ruler, C.bg2); box(0, laneY, W, laneH, C.lane); box(0, gogoY, W, gogoH, "#11141b");
  drawWave(X, my, laneH, z);
  for (const q of c.gogos) {
    const a = Math.max(-5, X(q.w0)), b = Math.min(W + 5, X(q.w1)); if (b <= a) continue;
    box(a, laneY, b - a, laneH, "#e2a13c1c"); box(a, gogoY + 4, b - a, gogoH - 8, "#e2a13c70");
    g.lineWidth = 1; g.strokeStyle = C.gogo; g.strokeRect(a, gogoY + 4, b - a, gogoH - 8);
  }
  // 刻みと小節線
  const sub = GCOL[grid] || GCOL[64]; let lastX = -1e9;
  for (let bi = T.barAtW(c, Math.max(0, wl)); bi < c.bars.length && c.bars[bi].w < wr; bi++) {
    const b = c.bars[bi], n = slots(bi), x0 = X(b.w), wide = b.len * z;
    let m = 1; while (m < n && (n % m || wide / n * m < 5)) m++;     // 込み合うときは間引いて出す
    if (m < n) {
      g.globalAlpha = .45;
      for (let k = m; k < n; k += m) {
        const f = k / n * b.len * 4, q = Math.abs(f - Math.round(f)) < 1e-6, h = q ? laneH : laneH * .34;
        box(X(b.w + k / n * b.len) - .5, laneY + laneH - h, 1, h, q ? "#ebebeb" : sub);
      }
    }
    g.globalAlpha = b.show ? bi < c.written ? 1 : .55 : .35; box(x0 - 1, laneY, 2, laneH, "#fff"); g.globalAlpha = 1;
    if (x0 - lastX < 34) continue;
    lastX = x0; box(x0, topH, 1, ruler, C.line);
    text(String(bi + 1), x0 + 5, topH + 11, 11.5, C.fg);
    if (wide > 110) text(mmss(b.sec), x0 + 34, topH + 11.5, 9.5, C.dim, "left", 400);
  }
  // 音符
  const show = [];
  for (const n of c.notes) { if (n.w >= wl) break; if (n.end && n.end.w > wl) show.push(n); }
  for (let i = lower(c.notes, wl); i < c.notes.length && c.notes[i].w < wr; i++) show.push(c.notes[i]);
  for (const n of show.reverse()) {
    if (!n.end) { dot(g, X(n.w), my, nr, n.type); continue; }
    long(g, X(n.w), X(n.end.w), my, nr, n.type, n.count);
    if (playing || n.broken) continue;
    const x = X(n.end.w), h = nr * .82; g.beginPath(); g.roundRect(x - 7, my - h, 14, h * 2, 7); g.fillStyle = "#fff"; g.fill();
    box(x - 2.5, my - h * .5, 1.5, h, "#888"); box(x + 1.5, my - h * .5, 1.5, h, "#888");
  }
  if (ring) { const a = X(ring.w); g.beginPath(); g.arc(a, my, nr * (1.25 + .5 * ring.k), 0, 7); g.lineWidth = 3; g.strokeStyle = "#fff"; g.stroke(); }
  box(nx - 1, topH, 2, gogoY + gogoH - topH, C.now);
  drawSong();
  const s = playing ? playing.pos : secW(view);
  $("mNo").textContent = `${at(view).bi + 1} 小節`; $("time").textContent = mmss(s);
}
function drawWave(X, my, h, z) {
  const pk = A.track.peaks; if (!pk) return;
  g.fillStyle = "#4f7fb8"; g.globalAlpha = .45;
  const st = 1.5; let s0 = secW(view - L.nx / z) - c.offset;
  for (let x = 0; x < L.W; x += st) {
    const s1 = secW(view + (x + st - L.nx) / z) - c.offset; let m = 0;
    for (let i = Math.max(0, Math.floor(s0 / A.PEAK)), e = Math.min(pk.length - 1, Math.floor(s1 / A.PEAK)); i <= e; i++) if (pk[i] > m) m = pk[i];
    if (m) g.fillRect(x, my - m * h * .47, 1, m * h * .94);
    s0 = s1;
  }
  g.globalAlpha = 1;
}
// 下の棒: 曲全体の音符の多さ
const songW = () => Math.max(1, c.endW, view);
function drawSong() {
  const { W, pl, pr, songY, songH } = L, w = W - pl - pr, n = Math.floor(w / 4), S = songW();
  if (!c.bins || c.bins.length !== n || c.binW !== S) {
    c.bins = new Float32Array(n); c.binW = S; let mx = 1;
    for (const z of c.notes) mx = Math.max(mx, ++c.bins[Math.min(n - 1, Math.floor(z.w / S * n))]);
    c.bins = c.bins.map(v => v / mx);
  }
  box(0, songY, W, songH, C.bg2);
  c.bins.forEach((v, i) => { if (v) box(pl + i * 4, songY + songH - 1 - v * (songH - 3), 3, v * (songH - 3), "#ef6b6b"); });
  box(pl + view / S * w - 1, songY, 2, songH, "#fff");
}

/* ---- 動かす。何も動いていなければ描かない ---- */
let raf = 0, lastT = 0, ring = null;
function wake() { if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(tick); } }
function tick(t) {
  raf = 0; if (!L.W) return;
  const dt = Math.min(.05, Math.max(0, (t - lastT) / 1000)); lastT = t;
  let busy = false;
  if (playing) {
    const p = playing; p.pos = Math.max(p.at, p.run.now() + c.offset); busy = true; pump();
    const q = T.posAt(c, p.pos); view = p.pos < 0 ? p.pos * c.bars[0].bpm / 240 : c.bars[q.bi].w + q.p * c.bars[q.bi].len;
    if (p.pos > p.end) stop();
  } else if (aim != null) {
    if (Math.abs(aim - view) * ppw() < .3) { view = aim; aim = null; } else { view += (aim - view) * (1 - Math.exp(-dt * 18)); busy = true; }
  }
  if (ring && drag && drag.hold) { ring.k = Math.min(1, (t - drag.t0) / HOLD); busy = true; }
  draw(); if (busy) wake();
}

/* ---- 指 ---- */
const HOLD = 420;
const down = (id, f) => $(id).addEventListener("pointerdown", e => { e.preventDefault(); A.wake(); $("pop").hidden = true; f(e); });
down("play", () => playing ? stop() : play());
down("undo", () => back(undo, redo)); down("redo", () => back(redo, undo));
down("auto", () => setAuto(!auto));
function buttons() {
  $("undo").disabled = !undo.length; $("redo").disabled = !redo.length;
  [...$("pal").children].forEach((b, i) => b.classList.toggle("on", BRUSH[i] === brush));
}
for (const t of BRUSH) {
  const b = document.createElement("button"); b.className = "tile"; b.dataset.t = t;
  if (t === "del") b.innerHTML = '<svg viewBox="0 0 24 24"><path d="M9 5h11v14H9l-6-7zM12 9l5 6M17 9l-5 6"/></svg>';
  else {
    const e = document.createElement("canvas"), k = e.getContext("2d"); e.width = 174; e.height = 126; k.scale(3, 3);
    if (T.isLong(t)) long(k, t === "b" ? 23 : 20, 38, 21, 12, t, t === "b" ? 5 : 0); else dot(k, 29, 21, 13.5, t);
    b.append(e);
  }
  b.addEventListener("pointerdown", e => { e.preventDefault(); A.wake(); $("pop").hidden = true; brush = t; if (playing) stop(); buttons(); });
  $("pal").append(b);
}

// 画面を回して出しているときは、指の位置も同じだけ回す
let turn = false;
const pt = e => turn ? { x: e.clientY, y: document.body.clientWidth - e.clientX } : { x: e.clientX, y: e.clientY };
function orient() {
  const W = document.body.clientWidth, H = document.body.clientHeight, s = $("app").style;
  turn = H > W && (matchMedia("(pointer:coarse)").matches || W < 600);
  document.documentElement.classList.toggle("turn", turn);
  s.width = turn ? H + "px" : ""; s.height = turn ? W + "px" : ""; s.transform = turn ? `translateX(${W}px) rotate(90deg)` : "";
  fit();
}
const fingers = new Map(); let drag = null, pinch = null;
const songTo = x => go((x - L.pl) / (L.W - L.pl - L.pr) * songW(), true);
const inBalloon = w => c.notes.find(n => n.type === "b" && w > n.w - 20 / ppw() && w < n.end.w + 20 / ppw());
// 終わりのつまみ。頭の方が近ければ頭
function tailAt(x) {
  const w = view + (x - L.nx) / ppw(), d = 24 / ppw();
  return c.notes.find(n => n.end && !n.broken && Math.abs(n.end.w - w) < d && Math.abs(n.end.w - w) < Math.abs(n.w - w) && !nearNote(w));
}
cv.addEventListener("pointerdown", e => {
  e.preventDefault(); A.wake(); $("pop").hidden = true; closeAsk();
  const { x, y } = pt(e); try { cv.setPointerCapture(e.pointerId); } catch (_) { } fingers.set(e.pointerId, { x, y });
  if (fingers.size === 2 && drag && drag.kind !== "song" && drag.kind !== "tail") {
    const [a, b] = [...fingers.values()]; letGo(); drag = null; pinch = { d: Math.abs(a.x - b.x) || 1, z: zoom }; aim = null; return;
  }
  if (fingers.size > 1 || y < L.topH) return;
  const live = !!playing, song = y >= L.songY - 4, lane = y >= L.laneY && y < L.gogoY;
  if (live) stop();
  const w = view + (x - L.nx) / ppw(), tail = lane && !live && tailAt(x), bal = lane && !live && !tail && inBalloon(w);
  if (tail && blocked(tail.type)) return;
  drag = { id: e.pointerId, live, lane, kind: song ? "song" : tail ? "tail" : "view", n: tail, base: doc, x, w: view, y, moved: false, v: 0, lx: x, t: e.timeStamp, t0: performance.now() };
  if (song) return songTo(x);
  if (bal && bal.end) { const d = drag; d.hold = setTimeout(() => { d.hold = 0; d.held = true; ring = null; askCount(bal); wake(); }, HOLD); ring = { w: bal.w, k: 0 }; wake(); }
});
function letGo() { if (drag && drag.hold) { clearTimeout(drag.hold); drag.hold = 0; } ring = null; }
cv.addEventListener("pointermove", e => {
  if (!fingers.has(e.pointerId)) return; const q = pt(e); fingers.set(e.pointerId, q);
  if (pinch) { const [a, b] = [...fingers.values()]; if (b) { zoom = Math.max(.35, Math.min(8, pinch.z * Math.abs(a.x - b.x) / pinch.d)); wake(); } return; }
  const d = drag; if (!d || e.pointerId !== d.id || d.held) return;
  if (d.kind === "song") return songTo(q.x);
  if (!d.moved && Math.hypot(q.x - d.x, q.y - d.y) < 7) return;
  if (!d.moved) { d.moved = true; letGo(); aim = null; }
  if (d.kind === "tail") {
    const to = endAt(d.n, d.n.end.w + (q.x - d.x) / ppw()); if (!to) return;
    const w = wOf(to), n = c.notes.find(z => Math.abs(z.w - d.n.w) < 1e-9 && z.end);
    if (n && Math.abs(n.end.w - w) > 1e-9) { doc = T.moveEnd(doc, c, n, to); c = T.compile(doc, c.bars.length); wake(); }
    return;
  }
  const dt = Math.max(1, e.timeStamp - d.t) / 1000; d.v = d.v * .6 + (d.lx - q.x) / ppw() / dt * .4; d.lx = q.x; d.t = e.timeStamp;
  view = Math.max(0, d.w - (q.x - d.x) / ppw()); room(at(view).bi + Math.ceil(L.W / ppw())); wake();
});
const lift = e => {
  if (!fingers.delete(e.pointerId)) return;
  if (pinch) { if (fingers.size < 2) { pinch = null; go(view); } return; }
  const d = drag; if (!d || d.id !== e.pointerId) return;
  letGo(); drag = null; wake();
  if (d.kind === "song" || d.held) return;
  if (d.kind === "tail" && d.moved) { const now = doc; doc = d.base; if (now !== doc) commit(now); return; }
  if (d.moved) return go(view + (e.timeStamp - d.t < 60 && Math.abs(d.v) > .4 ? d.v * .22 : 0));   // 弾いたら少し先まで
  if (d.live || e.type !== "pointerup") return;
  if (d.lane) tapAt(d.x); else if (d.y < L.laneY) { const w = view + (d.x - L.nx) / ppw(); if (w >= 0) { aim = c.bars[T.barAtW(c, w)].w; wake(); } }
};
cv.addEventListener("pointerup", lift); cv.addEventListener("pointercancel", lift);
for (const n of ["gesturestart", "contextmenu", "dblclick"]) document.addEventListener(n, e => e.preventDefault());
document.addEventListener("touchmove", e => { if (!e.target.closest("#card")) e.preventDefault(); }, { passive: false });
// 音の口は、指が離れた所でも起こす(iPhone は pointerdown だけだと起きない版がある)
for (const n of ["touchend", "click"]) document.addEventListener(n, () => A.wake(), { passive: true });

/* ---- 札と窓 ---- */
function pop(side, list, now, f) {
  const el = $("pop"); if (!el.hidden && el.className === side) { el.hidden = true; return; }
  el.textContent = ""; el.className = side;
  for (const [v, s] of list) { const b = document.createElement("button"); b.textContent = s; if (v === now) b.className = "on"; b.addEventListener("click", () => { el.hidden = true; f(v); }); el.append(b); }
  el.hidden = false;
}
const setGrid = v => { grid = v; $("grid").textContent = "1/" + v; wake(); };
$("grid").onclick = () => pop("up", GRIDS.map(v => [v, "1/" + v]), grid, setGrid);
$("rate").onclick = () => pop("down", RATES.map(v => [v, "×" + v.toFixed(2).replace(/0$/, "")]), rate, setRate);
function closeAsk() { $("ask").hidden = true; }
function ask(v, f) {
  $("ask").innerHTML = `<button data-d="-1">−</button><input type="text" inputmode="numeric" maxlength="4"><button data-d="1">＋</button><button data-x>やめる</button><button class="pri">OK</button>`;
  const i = $("ask").querySelector("input"); i.value = v; $("ask").hidden = false;
  const num = () => Math.max(1, Math.min(9999, parseInt(i.value.normalize("NFKC"), 10) || v));
  const ok = () => { i.blur(); closeAsk(); if (num() !== v) f(num()); };
  $("ask").querySelectorAll("[data-d]").forEach(b => { b.onclick = () => { i.value = Math.max(1, num() + +b.dataset.d); }; });
  $("ask").querySelector("[data-x]").onclick = () => { i.blur(); closeAsk(); }; $("ask").querySelector(".pri").onclick = ok;
  i.onkeydown = e => { e.stopPropagation(); if (e.key === "Enter") ok(); };
}
let tt = 0;
function toast(s) { $("toast").textContent = s; $("toast").classList.add("on"); clearTimeout(tt); tt = setTimeout(() => $("toast").classList.remove("on"), 2600); }
const store = (k, v) => { try { localStorage.setItem("neotja-web-" + k, v); } catch (_) { } };

let course = 0;
function open(text, k = 0) {
  const d = T.parse(text, k); if (!d) { toast("#START が見つかりません"); return false; }
  if (playing) stop(); course = k; undo = []; redo = []; doc = d; c = T.compile(doc, 40); view = 0; aim = null; buttons(); keep(); wake(); return true;
}
const esc = s => s.replace(/[&<>"]/g, x => `&#${x.charCodeAt(0)};`);
function sheet(html) { $("card").innerHTML = html; $("sheet").hidden = false; }
$("sheet").addEventListener("click", e => { if (e.target === $("sheet")) $("sheet").hidden = true; });
$("menu").onclick = () => {
  if (playing) stop();
  const text = T.build(doc), list = T.courses(text);
  sheet(`<h2>${esc(c.title || "無題")}</h2>
    <label class="b pri">開く<input type="file" id="fOpen" multiple></label>
    ${list.length > 1 ? list.map((x, i) => `<button class="b${i === course ? " on" : ""}" data-k="${i}">${esc(x.name)} ★${esc(x.level)}</button>`).join("") : ""}
    <button class="b" id="fNew">新しい譜面</button>`);
  $("fOpen").onchange = e => files([...e.target.files]);
  $("card").querySelectorAll("[data-k]").forEach(b => { b.onclick = () => { open(text, +b.dataset.k); $("sheet").hidden = true; }; });
  $("fNew").onclick = () => { sheet(`<h2>今の譜面を消して、新しく作りますか？</h2><button class="b pri" id="yes">新しく作る</button><button class="b" id="no">やめる</button>`);
    $("yes").onclick = () => { open(BLANK); $("sheet").hidden = true; }; $("no").onclick = () => { $("sheet").hidden = true; }; };
};
const drop = () => { A.track.bytes = A.track.buf = A.track.peaks = null; };
async function files(list) {
  $("sheet").hidden = true;
  const tja = list.find(f => /\.tja$/i.test(f.name)), snd = list.find(f => f !== tja && (/^audio\//.test(f.type) || /\.(ogg|mp3|wav|m4a|aac|flac|opus)$/i.test(f.name)));
  if (!tja && !snd) return toast("譜面（.tja）か音源を選んでください");
  if (tja && open(T.decode(await tja.arrayBuffer())) && !snd) { drop(); toast(c.wave ? `音源は「${c.wave}」です` : "譜面を開きました"); }
  if (snd) { toast("音源を読み込んでいます"); try { await A.load(await snd.arrayBuffer(), snd.name); toast(snd.name); } catch (_) { drop(); toast("この音源は読めませんでした"); } wake(); }
}

/* PC で試すとき用 */
addEventListener("keydown", e => {
  if (!$("sheet").hidden || !$("ask").hidden || e.ctrlKey && !/^[zy]$/i.test(e.key)) return;
  const f = { arrowleft: () => go(Math.max(0, (aim ?? view) - 1 / grid)), arrowright: () => go((aim ?? view) + 1 / grid), " ": () => playing ? stop() : play(),
    z: () => e.ctrlKey && back(undo, redo), y: () => e.ctrlKey && back(redo, undo) }[e.key.toLowerCase()];
  if (f) { e.preventDefault(); f(); }
});

let saved = null; try { auto = localStorage.getItem("neotja-web-auto") !== "0"; saved = JSON.parse(localStorage.getItem("neotja-web")); } catch (_) { }
setAuto(auto);
if (!saved || !open(saved.text, saved.course)) open(SAMPLE);
new ResizeObserver(orient).observe(document.body); addEventListener("orientationchange", () => setTimeout(orient, 200)); orient();
// 試験から中を見るための口
window.neo = { get s() { return { doc, c, view, aim, ppw: ppw(), grid, playing, undo: undo.length, L, brush, auto, rate, turn, se: A.loaded(), peaks: A.track.peaks && A.track.peaks.length }; }, text: () => T.build(doc), open, setGrid, files, draw };
