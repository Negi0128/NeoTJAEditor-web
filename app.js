import * as T from "./tja.js";
import * as A from "./audio.js";
import * as K from "./keep.js";
import { take } from "./take.js";
import * as O from "./out.js";
import * as R from "./room.js";
import * as F from "./fire.js";
import * as N from "./tap.js";
import * as M from "./malody.js";
import * as S from "./share.js";
import * as Q from "./tools.js";
import { chart } from "./image.js";
import { colors } from "./color.js";
import { apply, transform, History } from "./ot.js";

const $ = id => document.getElementById(id);
const cv = $("cv"), g = cv.getContext("2d");
const C = { bg: "#0f1117", bg2: "#161b27", line: "#2e3a50", dim: "#8490ab", fg: "#cdd6f4", lane: "#14171f", cream: "#fff6e4",
  d: "#ff5f5a", k: "#5cc4fb", r: "#f6c945", b: "#ff9a4d", gogo: "#e2a13c", now: "#ff4040" };
// 刻みの色は Neo の作譜ペインと同じ
const GCOL = { 4: "#ebebeb", 8: "#46a0ff", 12: "#af73ff", 16: "#ffcd3c", 24: "#ff6eb9", 32: "#5adc82", 40: "#b7a7ff", 48: "#ff9646", 64: "#6ee1e1" };
const GRIDS = [4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 96, 192];
const RATES = [1, .75, .5, .25];
const BRUSH = ["d", "k", "D", "K", "r", "R", "b", "del"];
// 命令編集: パレットの札 [命令, 上の字, 下の字]。値のあるものは下に今の値
const CMDS = [["SCROLL", "SCROLL"], ["BPMCHANGE", "BPM<br>CHANGE"], ["MEASURE", "MEASURE"], ["GOGO", "GOGO", "START/<wbr>END"],
  ["BARLINE", "BARLINE", "ON/OFF"], ["LYRIC", "LYRIC"], ["del", ""]];
const ROWS = [["BPM", 27, "BPMCHANGE"], ["拍子", 27, "MEASURE"], ["", 55], ["SCROLL", 28, "SCROLL"], ["GOGO", 26, "GOGO"], ["小節線", 26, "BARLINE"], ["LYRIC", 28, "LYRIC"]];
const FONT = '"Hiragino Sans","Yu Gothic UI",Meiryo,system-ui,sans-serif';

const SAMPLE = "TITLE:サンプル\nBPM:170\nWAVE:\nOFFSET:0\n\nCOURSE:Oni\nLEVEL:9\nBALLOON:8\n\n#START\n1011201010202010,\n1011201022102020,\n1011201010222010,\n3000300040004000,\n#GOGOSTART\n#SCROLL 1.25\n1012102010121020,\n1012102012121212,\n#SCROLL 1\n101010202020,\n1000200030004000,\n#GOGOEND\n5000000000000008,\n7000000000080000,\n1000200010002000,\n3000000000000000,\n#END\n";

let doc, c;                          // 譜面と、そこから出した時刻
let view = 0, aim = null;            // 赤い線の所(4/4 の1小節 = 1)と、そこへ寄っていく先
let grid = 16, rate = 1, zoom = 1, auto = true, brush = "d", playing = null;
let selOn = false, sel = new Set(), clip = null;   // 選択中か、選んだもの(名前@位置)、写し
let mode = "note", pen = "", val = { SCROLL: "1", BPMCHANGE: "120", MEASURE: "4/4" }, chips = [];
let undo = [], redo = [], L = {};
const PPW = 544;                     // 1小節の幅。刻みを変えても変えない

/* ---- 位置 ---- */
const ppw = () => mode === "play" ? 960 * L.ps : PPW * zoom;
const slots = bi => Math.max(1, Math.round(c.bars[bi].len * grid));
const wOf = p => c.bars[p.bi].w + p.a / p.b * c.bars[p.bi].len;
const at = w => { const bi = T.barAtW(c, Math.max(0, w)), b = c.bars[bi]; return { bi, p: Math.max(0, w - b.w) / b.len }; };
const secW = w => { if (w < 0) return w * 240 / c.bars[0].bpm; const q = at(w); return T.secAt(c, q.bi, Math.min(1, q.p)); };
const head = n => ({ bi: T.barAtW(c, n.w), a: n.i, b: n.N });
function grow(bi) { if (bi + 8 > c.bars.length) c = T.compile(doc, bi + 40); }
function snapW(w, how = Math.round) {
  const { bi, p } = at(w), n = slots(bi), k = how(p * n + (how === Math.floor ? 1e-6 : 0));
  grow(bi + 1);
  return k >= n ? { bi: bi + 1, a: 0, b: slots(bi + 1) } : { bi, a: Math.max(0, k), b: n };
}
function go(w, jump) { coast = false; aim = wOf(snapW(w)); if (jump) view = aim; wake(); }

/* ---- 編集 ---- */
function commit(d) { if (room) return room.ot ? share(d) : use(doc); undo.push(doc); if (undo.length > 300) undo.shift(); redo = []; use(d); }
function use(d) { doc = d; if (!room) course = d.pre.filter(l => /^\s*#START\b/i.test(l)).length - 1; c = T.compile(doc, at(view).bi + 40); keep(); buttons(); wake(); }
let keepT = 0;
// 端末に残すのは、今の譜面と、その前に触っていた譜面で合わせて LAST 曲。cur は今の譜面の印で、音源も同じ印で残す
const LAST = 3; let cur = "now", raw = false;            // raw: 見本を開いただけで、まだ触っていない
const mint = () => Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), untouched = () => raw && !undo.length && !redo.length;
const snap = () => ({ id: cur, text: T.build(doc), course, name: fname, at: Date.now() });
function flush() { if (!keepT) return; clearTimeout(keepT); keepT = 0; if (untouched()) return; try { localStorage.setItem("neotja-web", JSON.stringify(snap())); } catch (_) { } }
const others = () => { try { const q = JSON.parse(localStorage.getItem("neotja-web-past")); return Array.isArray(q) ? q.filter(x => x && typeof x.text === "string" && x.id && x.id !== cur) : []; } catch (_) { return []; } };
// 今の譜面を「前の譜面」へ移す。あふれた古いものは音源ごと消す。to: これから開く、前の譜面
function shelve(to) {
  const was = others(), list = [...(untouched() ? [] : [snap()]), ...was].filter(x => !to || x.id !== to.id), all = [...list]; list.length = Math.min(list.length, LAST - 1);
  for (; ;) try { localStorage.setItem("neotja-web-past", JSON.stringify(list)); break; } catch (_) { if (!list.length) break; list.pop(); if (!list.length) toast("空きが足りず、前の譜面を端末に残せませんでした"); }
  for (const x of all) if (!list.includes(x)) K.del(x.id).catch(() => { });
}
function resume(x) {
  if (playing) stop(); flush(); if (!T.parse(x.text, x.course)) return toast("この譜面は開けませんでした"); shelve(x); cur = x.id; raw = false; songNo++; A.track.bytes = A.track.buf = A.track.peaks = null;
  open(x.text, x.course, x.name, true); flush(); restore();
}
// 続きを選ぶ窓
function recent() {
  const now = untouched() ? [] : [snap()], list = [...now, ...others()], d = t => { const q = new Date(t); return t ? `${q.getMonth() + 1}/${q.getDate()} ${q.getHours()}:${String(q.getMinutes()).padStart(2, "0")}` : ""; };
  let when = 0; try { when = JSON.parse(localStorage.getItem("neotja-web")).at; } catch (_) { }
  sheet(`<h2>最近の譜面</h2><div id="last">${list.map((x, i) => { const q = T.courses(x.text)[x.course] || {}; return `<button class="b" data-l="${i}"><span>${esc((x.text.match(/^TITLE:(.*)$/m) || [])[1]?.trim() || "無題")}</span><small>${esc(q.name || "")} ★${esc(q.level || "")}</small><small>${d(now[0] === x ? when : x.at)}</small></button>`; }).join("")}</div><button class="b" id="no">やめる</button>`);
  $("no").onclick = () => { $("sheet").hidden = true; };
  $("card").querySelectorAll("[data-l]").forEach(b => { b.onclick = () => { const x = list[+b.dataset.l]; $("sheet").hidden = true; if (x === now[0]) $("home").hidden = true; else resume(x); }; });
}
function keep() { if (room) return; clearTimeout(keepT); keepT = setTimeout(flush, 400); }
// 別のアプリへ移った後は続きが動かないことがあるので、離れる時に書く
addEventListener("pagehide", flush); document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
function back(from, to) { if (room) return roomBack(from === undo ? "undo" : "redo"); closeAsk(); if (playing) stop(); if (!from.length) return; sel.clear(); to.push(doc); use(from.pop()); }

const nextOf = w => c.notes.find(n => n.w > w + 1e-9);
const blocked = t => t === "b" && c.branched && (toast("分岐のある譜面の風船は、まだ直せません"), true);
// 終わりを置ける所: 頭の1つ先から、次の音符の手前まで
function endAt(n, w) {
  const step = 1 / grid, nx = nextOf(n.w), lim = nx ? nx.w : Infinity;
  let p = snapW(Math.max(w, n.w + step));
  if (wOf(p) >= lim - 1e-9) p = snapW(lim - step, Math.floor);
  return wOf(p) > n.w + 1e-9 && wOf(p) < lim - 1e-9 ? p : null;
}
function nearNote(w, px = 12) {
  let n = null, d = px / ppw();         // 音符の上を押したら、刻みより音符を優先する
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
  ask(n.count, v => { const m = c.notes.find(z => z.type === "b" && Math.abs(z.w - w) < 1e-9); if (m) commit(T.setCount(doc, c, m, v)); }, { step: 1 });
}

/* ---- 命令 ---- */
const num = v => String(+(+v).toFixed(6));
const shown = v => { const s = num(v); return s.includes(".") ? s : s + ".0"; };
function addCmd(p, name, v) { grow(p.bi + 1); commit(T.setCmd(doc, c, p, name, v)); }
function setMeter(bi, v) { const d = T.setMeasure(doc, c, bi, v); if (d) commit(d); else toast(c.branched ? "分岐のある譜面の拍子は、まだ変えられません" : "ここの拍子は変えられません"); return d; }
function dropCmd(x) { if (x.name === "MEASURE" && x.i === 0 && x.mi >= 0) setMeter(T.barAtW(c, x.w + 1e-9), null); else commit(T.eraseCmd(doc, x)); }
function editCmd(x) {
  const w = x.w, put = v => { const y = T.cmdAt(c, w, x.name); if (!y) return; if (x.name === "MEASURE" && y.i === 0 && y.mi >= 0) setMeter(T.barAtW(c, w + 1e-9), v); else commit(T.changeCmd(doc, y, v)); };
  askValue(x.name, x.value, put);
}
// 命令のボタン: 赤い線の所に入れる。値のあるものは、値を決めてから。消しゴムだけは押すたびに入り切り
function pickPen(name) {
  if (playing) stop(); const w = () => aim ?? view;
  if (name === "del") pen = pen ? "" : "del";
  else { pen = ""; if (name in val) { const old = T.cmdAt(c, w(), name); askValue(name, old ? old.value : val[name], v => { val[name] = v; buttons(); putCmd(name, w()); }, true); } else putCmd(name, w()); }
  buttons();
}
function tapCmd(x, y) {
  const w = view + (x - L.nx) / ppw(), row = L.rows.find(z => y >= z.y && y < z.y + z.h), S = 14 / ppw();
  const chip = chips.find(z => x >= z.x - 4 && x < (pen === "del" && z.end || z.x + (z.end ? z.w : Math.max(z.w, 24))) && y >= z.y && y < z.y + z.h);
  if (pen === "del") {
    if (chip) return dropCmd(chip.cmd);
    if (!row || row.kind !== "GOGO" && row.kind !== "BARLINE") return;
    let hit = null, d = S;
    for (const z of c.cmds) if (z.name.startsWith(row.kind) && Math.abs(z.w - w) < d) { d = Math.abs(z.w - w); hit = z; }
    if (hit) return commit(T.eraseCmd(doc, hit));
    const band = (row.kind === "GOGO" ? c.gogos : c.hides).find(z => w >= z.w0 && w <= z.w1); if (!band) return;   // 帯の中を押したら、始まりと終わりを両方
    let d2 = doc;
    for (const [at, on] of [[band.w1, 0], [band.w0, 1]]) { const name = row.kind === "GOGO" ? on ? "GOGOSTART" : "GOGOEND" : on ? "BARLINEOFF" : "BARLINEON", z = T.cmdAt(T.compile(d2, c.bars.length), at, name); if (z) d2 = T.eraseCmd(d2, z); }
    return d2 !== doc && commit(d2);
  }
  // 札は値を直す。何も無い所は、そこを赤い線へ持ってくるだけ
  if (chip) { aim = chip.cmd.w; wake(); return editCmd(chip.cmd); }
  const n = nearNote(w); aim = n ? n.w : wOf(snapW(Math.max(0, w))); wake();
}
function putCmd(pen, w) {
  if (pen === "MEASURE") { const bi = T.barAtW(c, Math.max(0, w) + 1e-9); grow(bi + 1); return setMeter(bi, val.MEASURE); }   // 拍子は、その小節の頭に入る
  const n = nearNote(w, .5), p = n ? head(n) : snapW(w), pw = n ? n.w : wOf(p), old = T.cmdAt(c, pw, pen);
  if (pen === "LYRIC") return old ? editCmd(old) : askValue("LYRIC", "", v => addCmd(p, "LYRIC", v));
  if (pen in val) { if (!old || old.value !== val[pen]) addCmd(p, pen, val[pen]); return; }
  // GOGO と BARLINE は1つのボタンで、その所の今の状態から決める(PC 版の G / S と同じ): 帯の外なら始まり、中なら終わり、そこにもうあれば消す
  const [ON, OFF] = pen === "GOGO" ? ["GOGOSTART", "GOGOEND"] : ["BARLINEOFF", "BARLINEON"], here = T.cmdAt(c, pw, ON) || T.cmdAt(c, pw, OFF);
  let on = false; for (const z of c.cmds) if (z.w < pw - 1e-9 && (z.name === ON || z.name === OFF)) on = z.name === ON;
  const name = here ? here.name : on ? OFF : ON;
  if (room) return closed(p, pw, name, !here);
  if (here) commit(T.eraseCmd(doc, here)); else addCmd(p, name);
}
function setMode(m) {
  if (m === mode) return; if (selOn) setSel(false); mode = m; closeAsk(); $("pal").hidden = m !== "note"; $("cmds").hidden = m !== "cmd"; $("app").classList.toggle("play", m === "play");
  if (m === "play") $("keys").append($("auto"), $("rate")); else $("snd").before($("auto"), $("rate"));     // 再生中も押せるように
  document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("on", b.dataset.m === m)); wake();
}

/* ---- 選択。音符編集では音符、命令編集では命令(拍子は小節の形そのものなので選ばない) ---- */
const keyOf = z => (z.name || "") + "@" + z.w.toFixed(7);
const things = () => mode === "cmd" ? c.cmds.filter(x => x.name !== "MEASURE") : c.notes;
const chosen = () => sel.size ? things().filter(z => sel.has(keyOf(z))) : [];
const kindOf = x => x.name.startsWith("GOGO") ? "GOGO" : x.name.startsWith("BAR") ? "BARLINE" : x.name;
const split = list => mode === "cmd" ? [[], list] : [list, []];
function setSel(v) { selOn = v; sel.clear(); if (v) { closeAsk(); if (playing) stop(); } $("sel").classList.toggle("on", v); $("edit").hidden = !v; $("keys").classList.toggle("pick", v); buttons(); wake(); }
// 押した所にあるもの。帯の途中なら両端
function under(x, y) {
  const w = view + (x - L.nx) / ppw(), near = (list, d) => { let hit = null; d /= ppw(); for (const z of list) if (Math.abs(z.w - w) < d) { d = Math.abs(z.w - w); hit = z; } return hit ? [hit] : []; };
  if (mode === "note") { const n = near(c.notes, 24); return n.length ? n : c.notes.filter(z => z.end && w > z.w && w < z.end.w); }
  const chip = chips.find(z => x >= z.x - 4 && x < (z.end || z.x + Math.max(z.w, 24)) && y >= z.y && y < z.y + z.h); if (chip) return chip.cmd.name === "MEASURE" ? [] : [chip.cmd];
  const row = L.rows.find(z => y >= z.y && y < z.y + z.h); if (!row || row.kind !== "GOGO" && row.kind !== "BARLINE") return [];
  const all = c.cmds.filter(z => kindOf(z) === row.kind), one = near(all, 16); if (one.length) return one;
  const band = (row.kind === "GOGO" ? c.gogos : c.hides).find(z => w >= z.w0 && w <= z.w1);
  return band ? all.filter(z => Math.abs(z.w - band.w0) < 1e-9 || Math.abs(z.w - band.w1) < 1e-9) : [];
}
function toggle(list) { const on = list.every(z => sel.has(keyOf(z))); for (const z of list) on ? sel.delete(keyOf(z)) : sel.add(keyOf(z)); buttons(); wake(); }
const first = items => items.reduce((m, x) => T.less(x.p, m) ? x.p : m, items[0].p);
const mark = items => { sel = new Set(items.map(x => keyOf({ name: x.name, w: T.wide(x.p) }))); };
function copy() { const list = chosen(); if (list.length) { const it = T.pick(doc, c, ...split(list)); clip = { mode, items: T.shift(it, T.minus(T.zero, first(it))) }; } buttons(); return list.length; }
function drop2() { const list = chosen(); if (!list.length) return; const d = T.transplant(doc, c, ...split(list), []); if (typeof d === "string") return toast(d); sel.clear(); commit(d); }
function paste() {                        // 先頭が赤い線の所に来る
  if (!clip || clip.mode !== mode) return;
  const p = snapW(aim ?? view), items = T.shift(clip.items, T.place0(c, p)), d = T.transplant(doc, c, [], [], items);
  if (typeof d === "string") return toast(d); mark(items); commit(d);
}
// 指の動きに合わせて: 範囲で選ぶ / 選んだものを動かす
function reach(d) {
  const w = view + (d.lx - L.nx) / ppw();
  if (d.kind === "range") {
    const a = Math.min(d.w0, w), b = Math.max(d.w0, w), y0 = Math.min(d.y, d.ly), y1 = Math.max(d.y, d.ly), rows = L.rows.filter(q => q.kind && q.y + q.h > y0 && q.y <= y1);
    d.box = mode === "cmd" ? rows.length ? [a, b, rows[0].y, rows[rows.length - 1].y + rows[rows.length - 1].h] : null : [a, b, L.laneY, L.laneY + L.laneH];
    const ks = new Set(rows.map(q => q.kind)); sel = new Set(things().filter(z => z.w >= a - 1e-9 && z.w <= b + 1e-9 && (mode === "note" || ks.has(kindOf(z)))).map(keyOf)); buttons(); return;
  }
  grow(at(Math.max(0, w)).bi + 4);
  let by = T.minus(T.place0(c, snapW(Math.max(0, d.grab.w + w - d.w0))), d.from); const low = T.minus(T.zero, d.first); if (T.less(by, low)) by = low;
  const id = by.n + "/" + by.d; if (id === d.by) return; d.by = id;
  const items = T.shift(d.items, by), to = T.transplant(d.base, d.c0, ...d.gone, items);
  if (typeof to === "string") { if (d.said !== to) { d.said = to; toast(to); } return; }
  doc = by.n === 0n ? d.base : to; c = T.compile(doc, c.bars.length); mark(items);
}

/* ---- 再生 ---- */
function hits() {
  const q = [];
  for (const n of c.notes) {
    if (!n.end) { q.push([n.sec, n.type]); continue; }
    const s1 = n.end.sec, v = n.type === "b" ? N.POP : N.ROLL;
    let k = Math.floor((s1 - n.sec) * v + 1e-6); if (n.type === "b") k = Math.min(k, n.count);
    for (let i = 0; i < k; i++) q.push([n.sec + i * (n.type === "b" ? 1 / v : (s1 - n.sec) / k), "d"]);
  }
  return q.sort((a, b) => a[0] - b[0]);
}
const from = (q, s) => { let i = 0; while (i < q.length && q[i][0] < s - 1e-6) i++; return i; };
const endSec = () => Math.max(c.bars[c.written] ? c.bars[c.written].sec : 0, A.track.buf ? A.track.buf.duration + c.offset : 0) + .5;
let soon = 0;
function press() {
  const no = ++soon; if (playing) return stop();
  let s = secW(aim ?? view); if (s > endSec() - .8) { s = Math.min(0, c.offset); view = 0; }   // 終わりにいるときは頭から
  A.wake(); if (A.live()) return play(s); begin(s, no);
}
// 音の時計が進み出すのを待って始める
let pend = null;
function begin(s, no) {
  const t = pend = { s, no, at: Date.now() }, f = () => { if (pend !== t) return; if (no !== soon || playing) { pend = null; return; } if (A.live()) { pend = null; play(s); } else if (Date.now() - t.at > 2500) { pend = null; toast("音声を再接続してください"); } else setTimeout(f, 30); }; f();
}
// 作り直せるのは指を離した所(click)だけ。押した後も時計が止まっていたら、作り直して同じ所から
$("play").addEventListener("click", () => {
  const no = soon; if (pend) { if (A.worked()) { A.renew(); begin(pend.s, no); } return; }
  if (playing) setTimeout(() => { if (no !== soon || !playing || A.live()) return; const s = playing.pos; stop(); A.renew(); begin(s, no); }, 350);
});
function play(s = secW(aim ?? view)) {
  A.wake();
  if (A.track.bytes && !A.track.buf) return toast("音源を読み込んでいます");
  const run = A.start(s - c.offset, rate), q = c.hits || (c.hits = hits()); aim = null;
  playing = { at: s, run, q, i: from(q, s), pos: s, t0: performance.now(), end: endSec() };
  $("playIcon").setAttribute("d", "M7 5h4v14H7zM13 5h4v14h-4z"); wake();
}
function stop() {
  if (!playing) return;
  A.stop(); playing = null; calm(); aim = wOf(snapW(view, Math.floor));
  $("playIcon").setAttribute("d", "M8 5v14l11-7z"); wake();
}
// 音は絵と別に並べる(絵が止まっても打音が抜けないように)
function pump() {
  let p = playing; if (!p) return;
  // 音の時計が実際の時間より先へ飛んだら(iPhone で起きうる)、続きから並べ直す
  if (p.run.now() + c.offset - p.at > ((performance.now() - p.t0) / 1000 + .7) * rate) { A.stop(); playing = null; play(p.pos); p = playing; if (!p) return; }
  const until = p.run.now() + c.offset + .45 * rate;
  p.until = until; while (p.i < p.q.length && p.q[p.i][0] < until) { const [s, k] = p.q[p.i++]; if (auto) A.hit(k, p.run.when(s - c.offset)); }
}
setInterval(() => { A.pulse(); pump(); }, 100);
// オートを切っていた時間帯(譜面の秒)。その間の音符は叩かれず、判定枠を素通りする
let offs = []; const missed = t => offs.some(q => t >= q[0] && t < q[1]), calm = () => { offs = auto ? [] : [[-Infinity, Infinity]]; };
function setAuto(v) {
  if (playing && v !== auto) { if (v) offs[offs.length - 1][1] = playing.pos; else offs.push([playing.pos, Infinity]); }
  auto = v; if (!playing) { calm(); wake(); } $("auto").classList.toggle("on", v); store("auto", v ? "1" : "0");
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
  // el・er: 画面の端の余白。pl・pr: 左右の列まで入れた、レーンの左右
  const el = notchRight ? 8 : Math.max(sl, 8), er = notchRight ? sr : 8, pl = el + 66, pr = er + 52, sb = px("--sb"), low = H < 320;
  const topH = 4, keyH = low ? 46 : Math.max(56, Math.min(76, H * .175)), keyY = H - Math.max(sb - 3, low ? 4 : 10) - keyH;
  const ruler = low ? 16 : 22, songH = low ? 10 : 16, gogoH = Math.max(24, Math.min(34, H * .085)), laneY = topH + ruler, songY = keyY - (low ? 5 : 10) - songH, gogoY = songY - (low ? 4 : 8) - gogoH;
  L = { W, H, r, el, er, pl, pr, topH, ruler, laneY, laneH: gogoY - laneY, gogoY, gogoH, songY, songH, keyY, keyH };
  let y = laneY; const u = (songY - 5 - laneY) / ROWS.reduce((a, b) => a + b[1], 0);
  L.rows = ROWS.map(([label, h, kind]) => { const z = { label, kind, y, h: h * u }; y += z.h; return z; }); L.lab = pl + 60;
  // プレビュー: Neo のレーン(947×130、下の段 29)をそのまま縮める。左は太鼓の分だけ。止めても縮尺は変えず、左右の列が上に載る
  const px0 = el + 118, ps = (W - px0 - 4) / 947, ph = 130 * ps, pf = 29 * ps;
  Object.assign(L, { px0, ps, ph, pf, py: Math.round(topH + (keyY - topH - ph - pf) * .52) });
  $("app").classList.toggle("small", W - el - er < 740);
  L.nx = Math.round(pl + (W - pl - pr) * .38); L.nr = Math.min(23, L.laneH * .16);
  for (const [k, v] of Object.entries({ el, er, topH, keyY, keyH })) $("app").style.setProperty("--" + k, v + "px");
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
function long(k, x, x2, y, r, t, n, hot) {
  r = big(t, r); k.lineCap = "round";
  for (const [q, col] of [[2 * r, "#1a1a1a"], [2 * r - 2, C.cream], [1.6 * r, hot || colOf(t)]]) { k.beginPath(); k.moveTo(x, y); k.lineTo(x2, y); k.lineWidth = q; k.strokeStyle = col; k.stroke(); }
  k.lineCap = "butt";
  if (n) { k.font = `800 ${r * .95}px ${FONT}`; k.textAlign = "center"; k.textBaseline = "middle"; k.fillStyle = "#3a1c00"; k.fillText(String(n), x, y + .5); }
}
const lower = (a, v) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m].w < v) lo = m + 1; else hi = m; } return lo; };
const mmss = s => { const m = Math.floor(Math.max(0, s) / 60); return `${String(m).padStart(2, "0")}:${(Math.max(0, s) - m * 60).toFixed(3).padStart(6, "0")}`; };

function draw() {
  const { W, H, topH, ruler, laneY, laneH, gogoY, gogoH, nr, nx } = L, my = laneY + laneH / 2, z = ppw();
  const X = w => nx + (w - view) * z, wl = view - (nx + 40) / z, wr = view + (W - nx + 40) / z;
  g.setTransform(L.r, 0, 0, L.r, 0, 0); box(0, 0, W, H, C.bg); box(0, topH, W, ruler, C.bg2);
  if (mode === "cmd") return drawCmd(X, z, wl, wr);
  if (mode === "play") return drawPlay();
  box(0, laneY, W, laneH, C.lane); box(0, gogoY, W, gogoH, "#11141b");
  drawWave(X, my, laneH, z);
  for (const q of c.gogos) {
    const a = Math.max(-5, X(q.w0)), b = Math.min(W + 5, X(q.w1)); if (b <= a) continue;
    box(a, laneY, b - a, laneH, "#e2a13c1c"); box(a, gogoY + 4, b - a, gogoH - 8, "#e2a13c70");
    g.lineWidth = 1; g.strokeStyle = C.gogo; g.strokeRect(a, gogoY + 4, b - a, gogoH - 8);
  }
  drawLocks(X, laneY, laneH);
  drawGrid(X, z, wl, wr, laneY, laneH, .45);
  drawNotes(X, wl, wr, my, nr, !playing); drawBars(X, laneY, laneH);
  drawHere(X, laneY, gogoY + gogoH - laneY); drawBox(X);
  if (ring) { const a = X(ring.w); g.beginPath(); g.arc(a, my, nr * (1.25 + .5 * ring.k), 0, 7); g.lineWidth = 3; g.strokeStyle = "#fff"; g.stroke(); }
  box(nx - 1, topH, 2, gogoY + gogoH - topH, C.now);
  drawEnd();
}
function drawBars(X, y, h) {       // 小節の操作が効く所
  if (!$("pop").dataset.bar) return; const [a, b] = reachBars(); if (c.bars[a].mi < 0) return; const x = X(c.bars[a].w), w = X(c.bars[b].w + c.bars[b].len) - x;
  box(x, y, w, h, "#ffcd3c22"); g.lineWidth = 2; g.strokeStyle = "#ffcd3c"; g.strokeRect(x + 1, y + 1, w - 2, h - 2);
}
function drawBox(X) {
  if (!drag || !drag.box) return; const [a, b, y0, y1] = drag.box, x = X(a), w = X(b) - x;
  box(x, y0 + 3, w, y1 - y0 - 6, "#4f9cf926"); g.lineWidth = 2; g.strokeStyle = "#4f9cf9"; g.setLineDash([6, 4]); g.strokeRect(x, y0 + 3, w, y1 - y0 - 6); g.setLineDash([]);
}
const picked = z => sel.size > 0 && sel.has(keyOf(z));
function drawEnd() {
  const { W, pl, pr, el, er, topH, ruler, keyY, py, ph, pf } = L, s = playing ? playing.pos : secW(view), run = !!playing && mode === "play"; drawSong(); $("app").classList.toggle("run", run);
  if (!run) { if (mode !== "play") box(0, 0, pl - 4, keyY, C.bg); box(W - pr + 4, 0, pr - 4, keyY, C.bg); }     // 左右の列の下
  if (mode === "play") text(mmss(s), W - (run ? er : pr) - 4, py + ph + pf + 13, 12, C.dim, "right", 400); else { box(W - pr - 66, topH, 70, ruler, C.bg2); text(mmss(s), W - pr, topH + ruler / 2, 11.5, C.fg, "right"); }
}
// 刻みと小節線
function drawGrid(X, z, wl, wr, laneY, laneH, al) {
  const { topH, ruler } = L;
  const sub = GCOL[grid] || GCOL[64]; let lastX = -1e9;
  for (let bi = T.barAtW(c, Math.max(0, wl)); bi < c.bars.length && c.bars[bi].w < wr; bi++) {
    const b = c.bars[bi], n = slots(bi), x0 = X(b.w), wide = b.len * z;
    let m = 1; while (m < n && (n % m || wide / n * m < 5)) m++;     // 込み合うときは間引いて出す
    if (m < n) {
      g.globalAlpha = al;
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
}
function drawNotes(X, wl, wr, my, nr, grip) {
  const show = [];
  for (const n of c.notes) { if (n.w >= wl) break; if (n.end && n.end.w > wl) show.push(n); }
  for (let i = lower(c.notes, wl); i < c.notes.length && c.notes[i].w < wr; i++) show.push(c.notes[i]);
  for (const n of show.reverse()) {
    if (grip && picked(n)) { const q = big(n.type, nr) + 4, a = X(n.w), b = n.end ? X(n.end.w) : a; g.beginPath(); g.roundRect(a - q, my - q, b - a + 2 * q, 2 * q, q); g.fillStyle = "#4f9cf9"; g.fill(); }
    if (!n.end) { dot(g, X(n.w), my, nr, n.type); continue; }
    long(g, X(n.w), X(n.end.w), my, nr, n.type, n.count);
    if (!grip || selOn || n.broken) continue;
    const x = X(n.end.w), h = nr * .82; g.beginPath(); g.roundRect(x - 7, my - h, 14, h * 2, 7); g.fillStyle = "#fff"; g.fill();
    box(x - 2.5, my - h * .5, 1.5, h, "#888"); box(x + 1.5, my - h * .5, 1.5, h, "#888");
  }
}
// プレビュー: Neo と同じ流れ方(1拍 240、速さは BPM×SCROLL)。叩いた音符は消える
function drawPlay() {
  const { W, topH, ruler, px0, ps, ph, pf, py, pl, el } = L, s = playing ? playing.pos : secW(view), x0 = px0 + 4, jx = x0 + 81 * ps, my = py + ph / 2, fy = py + ph + pf / 2, r = 35.5 * ps;
  if (!c.caps) { c.caps = T.captions(c.notes); c.hits = c.hits || hits(); c.combo = c.notes.filter(n => !n.end).map(n => n.sec).sort((a, b) => a - b); }
  const live = playing ? 1e-9 : -1e-6, past = t => t <= s + live - 1e-9, at = (n, t = n.sec) => jx + (t - s) * n.bpm * 4 * n.scroll * ps;
  box(0, topH, W, ruler, C.bg); box(x0, py, W, ph, "#2c2a2c"); box(x0, py + ph, W, pf, "#8c8c8e");
  box(0, py - 3, W, 3, "#000"); box(0, py + ph + pf, W, 3, "#000");
  let go = null; for (const q of c.gogos) if (s >= q.s0 - 1e-6 && s < q.s1 + F.OUT) go = q;
  if (go) {                                  // レーンが染まり、判定枠が燃える。音符はその手前
    const out = Math.max(0, s - go.s1 + 1e-6); g.globalAlpha = 1 - out / F.OUT; box(x0, py, W - x0, ph, "#6b2f2b"); g.globalAlpha = 1;
    F.fire(g, jx, my, 53 * ps, playing ? s - go.s0 : Math.max(.5, s - go.s0), out);
  }
  g.save(); g.beginPath(); g.rect(x0, py, W - x0, ph + pf); g.clip();
  const calm = !go || s >= go.s1;            // ゴーゴーの間は、枠の輪の代わりにオレンジの丸
  if (calm) for (const [q, w, col] of [[53 * ps - 1.5, 2.4, "#656263"], [34 * ps, 2.6, "#888586"]]) { g.beginPath(); g.arc(jx, my, q, 0, 7); g.lineWidth = w; g.strokeStyle = col; g.stroke(); }
  if (calm) { g.beginPath(); g.arc(jx, my, 26 * ps, 0, 7); g.fillStyle = "#555252"; g.fill(); }
  for (let i = 0; i < c.written; i++) { const b = c.bars[i]; if (!b.show) continue; const x = at(b); if (x > x0 - 2 && x < W + 2) box(x - 1, py, 2, ph, "#ccc"); }
  const cap = (t, x) => { g.font = `800 ${Math.max(9, 17.5 * ps)}px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round"; g.lineWidth = 3; g.strokeStyle = "#000"; g.strokeText(t, x, fy); g.fillStyle = "#fff"; g.fillText(t, x, fy); };
  let air = null; const size = n => big(n.type, 1) > 1 ? 53 * ps / 1.4 : r;
  for (let i = c.notes.length - 1; i >= 0; i--) {
    const n = c.notes[i];
    const hit = past(n.sec) && !missed(n.sec);
    if (!n.end) { if (hit) continue; const x = at(n); if (x < x0 - 60 || x > W + 60) continue; dot(g, x, my, size(n), n.type); cap(c.caps[i], x); continue; }
    if (n.type === "b") {                    // 風船は判定枠に着いたら、ふくらむ絵に替わる(下で描く)
      if (hit) { if (auto && s < n.end.sec + N.BURST) air = n; continue; }
      const x = at(n); if (x < x0 - 4 * r || x > W + 60) continue;
      N.limp(g, x, my, r); dot(g, x, my, r, "b"); cap(c.caps[i], x); continue;
    }
    const x = at(n), e = n.end.bpm ? at(n.end) : at(n, n.end.sec); if (Math.max(x, e) < x0 - 60 || Math.min(x, e) > W + 60) continue;
    long(g, x, e, my, size(n), n.type, 0, auto && hit && N.heat(n, s)); cap(c.caps[i], x);
  }
  g.restore(); if (air) N.balloon(g, jx, my, ps, air, s);
  // 叩いた瞬間に「良」が判定枠の上へ出て、上へ流れて消える
  if (playing) {
    let a = 0, b = c.combo.length; while (a < b) { const m = (a + b) >> 1; if (c.combo[m] <= s) a = m + 1; else b = m; }
    const t = auto && a && !missed(c.combo[a - 1]) ? s - c.combo[a - 1] : 9; if (t < .4) { const u = t / .4, y = my - 62 * ps - 26 * ps * (1 - (1 - u) ** 2); g.globalAlpha = Math.min(1, (1 - u) / .4); g.font = `800 ${44 * ps}px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round"; g.lineWidth = 9 * ps; g.strokeStyle = "#14161b"; g.strokeText("良", jx, y); g.fillStyle = "#ffe95c"; g.fillText("良", jx, y); g.globalAlpha = 1; }
  }
  // 打数は「良」の右
  { const q = auto && N.now(offs.length ? c.notes.filter(n => !missed(n.sec)) : c.notes, s), room = py - topH - 4; if (q) { g.globalAlpha = q.a; if (q.balloon) N.bubble(g, jx + 112 * ps, py + 2 * ps, Math.min(room, 100 * ps), q.count, FONT); else N.fan(g, jx + 150 * ps, py + 4 * ps, Math.min(room, 128 * ps), q.count, FONT); g.globalAlpha = 1; } }
  // 太鼓。叩いた所が光る(大は左右とも)。右手から交互
  box(0, py - 3, px0, 3, "#000"); box(0, py, px0, ph + pf, "#1c1e24"); box(px0, py, 4, ph + pf, "#000");
  const cx = playing ? el + 60 : pl + 25, cy = py + (ph + pf) / 2, q = Math.min(playing ? 54 : 25, (ph + pf) / 2 - 6), lit = {}, H = c.hits;
  if (playing) { let lo = 0, hi = H.length; while (lo < hi) { const m = (lo + hi) >> 1; if (H[m][0] <= s) lo = m + 1; else hi = m; }
    for (let i = lo - 1; i >= 0 && s - H[i][0] < .12; i--) { const [t, k] = H[i]; if (missed(t)) continue; const f = k.toLowerCase(), a = 1 - (s - t) / .12; for (const side of k === f ? [i % 2] : [0, 1]) lit[f + side] = Math.max(lit[f + side] || 0, a); } }
  const half = (R, side, col, a = 1) => { g.globalAlpha = a; g.beginPath(); g.arc(cx, cy, R, side ? Math.PI / 2 : -Math.PI / 2, side ? Math.PI * 1.5 : Math.PI / 2); g.fillStyle = col; g.fill(); g.globalAlpha = 1; };
  for (const e of [0, 1]) { half(q, e, "#4a4e58"); if (lit["k" + e]) half(q, e, C.k, lit["k" + e]); half(q * .76, e, "#1c1e24"); half(q * .71, e, "#d9d4c8"); if (lit["d" + e]) half(q * .71, e, C.d, lit["d" + e]); }
  box(cx - 1.5, cy - q, 3, 2 * q, "#1c1e24");
  // レーンの上に曲名とコース、下に歌詞。入りきらない長さは縮める
  const line = (t, x, y, size, col, al, max) => { if (!t) return 0; g.font = `700 ${size}px ${FONT}`; const w = g.measureText(t).width, k = Math.min(1, max / w); text(t, x, y, size * k, col, al, 700); return w * k; };
  const gap = py - 3 - topH, R = W - L.pr - 4, room = W - pl - L.pr, ty = topH + gap * (c.subtitle ? .34 : .5);
  line(c.course + (c.level ? ` ★${c.level}` : ""), pl + 4, topH + gap * .5, 17, "#fff", "left", room * .26);
  const tw = Math.min(room * .68, R - jx - 272 * ps);     // 打数の右端まで
  line(c.title, R, ty, 19, "#fff", "right", tw); line(c.subtitle, R, topH + gap * .76, 12.5, C.dim, "right", tw);
  const ly = lyrics(); let now = null; for (const x of ly) if (x.sec <= s + 1e-6) now = x;
  if (now) line(now.value, W / 2, (py + ph + pf + 3 + L.keyY) / 2, 26, "#fff", "center", room);
  let lo = 0, hi = c.combo.length; while (lo < hi) { const m = (lo + hi) >> 1; if (past(c.combo[m])) lo = m + 1; else hi = m; }
  if (!auto) lo = 0; else if (offs.length) { const t = offs[offs.length - 1][1]; let k = 0; while (k < lo && c.combo[k] < t) k++; lo -= k; }   // 切ったらコンボも切れる
  if (lo) { g.font = `800 ${q * (lo > 999 ? .5 : .63)}px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round"; g.lineWidth = q * .14; g.strokeStyle = "#14161b"; g.strokeText(lo, cx, cy + 1); g.fillStyle = "#fff"; g.fillText(lo, cx, cy + 1); }
  drawEnd();
}
const lyrics = () => c.lyrics || (c.lyrics = c.cmds.filter(x => x.name === "LYRIC"));
// 命令編集: 段ごとに札と帯
function drawCmd(X, z, wl, wr) {
  const { W, rows, lab, nx, topH, laneY } = L, end = rows[6].y + rows[6].h, note = rows[2]; chips = [];
  for (const q of rows) { box(0, q.y, W, q.h, q.kind ? "#11141b" : C.lane); box(0, q.y + q.h - 1, W, 1, C.line); }
  drawLocks(X, laneY, end - laneY);
  drawGrid(X, z, wl, wr, laneY, end - laneY, .22);
  g.globalAlpha = .32; drawNotes(X, wl, wr, note.y + note.h / 2, Math.min(15, note.h * .27), false); g.globalAlpha = 1;
  const row = {}; for (const q of rows) if (q.kind) row[q.kind] = q;
  for (const [list, q, col] of [[c.gogos, row.GOGO, C.gogo], [c.hides, row.BARLINE, "#6f7fa0"]]) for (const v of list) {
    const a = Math.max(-5, X(v.w0)), b = Math.min(W + 5, X(v.w1)); if (b <= a) continue;
    box(a, q.y + 4, b - a, q.h - 9, col + "70"); g.lineWidth = 1; g.strokeStyle = col; g.strokeRect(a, q.y + 4, b - a, q.h - 9);
  }
  const next = {}, lo = lower(c.cmds, wl - 3), list = [];
  for (let i = lo; i < c.cmds.length && c.cmds[i].w < wr + 1; i++) list.push(c.cmds[i]);
  // 歌詞は次の歌詞まで帯を伸ばす。頭が画面の外なら、字は左端に残す
  const ly = lyrics(), lq = row.LYRIC;
  for (let i = ly.length - 1; i >= 0; i--) {
    const v = ly[i], x = X(v.w), e = Math.min(W + 5, i + 1 < ly.length ? X(ly[i + 1].w) : Infinity); if (e <= lab) break; if (x > W || e - x < 1) continue;
    if (v.value) {
      const a = Math.max(-5, x), tx = Math.max(x, lab); box(a, lq.y + 4, e - a, lq.h - 9, picked(v) ? "#4f9cf9c0" : "#5b82c450"); g.lineWidth = picked(v) ? 2 : 1; g.strokeStyle = picked(v) ? "#cfe4ff" : "#7fa3df"; g.strokeRect(a, lq.y + 4, e - a, lq.h - 9);
      g.save(); g.beginPath(); g.rect(tx, lq.y, Math.max(0, e - tx - 3), lq.h); g.clip(); text(v.value, tx + 8, lq.y + lq.h / 2 - .5, 13, "#fff", "left", 700); const tw = g.measureText(v.value).width + 16; g.restore();
      chips.push({ x: tx, w: Math.min(tw, e - tx), y: lq.y, h: lq.h, cmd: v, end: e });
    } else chips.push({ x, w: Math.min(24, e - x), y: lq.y, h: lq.h, cmd: v });
    if (picked(v) && !v.value) box(x - 1, lq.y + 4, Math.min(16, e - x), lq.h - 9, "#4f9cf9"); box(x - 1, lq.y + 2, 2, lq.h - 5, "#c8c8c8");
  }
  // 右から描く。次の札にぶつかる所で切る
  for (const v of list.reverse()) {
    const x = X(v.w), kind = v.name.startsWith("GOGO") ? "GOGO" : v.name.startsWith("BAR") ? "BARLINE" : v.name, q = row[kind];
    if (kind === "GOGO" || kind === "BARLINE") { const on = picked(v); box(x - (on ? 3 : 1), q.y + 2, on ? 6 : 2, q.h - 5, on ? "#4f9cf9" : "#c8c8c8"); continue; }
    if (kind === "LYRIC") continue;
    const gap = (next[kind] ?? 1e9) - x; if (gap < 1) continue; next[kind] = x;
    if (gap > 14 && x < W && x > -400) {
      g.font = `700 13px ${FONT}`; const t = v.value.replace(/\s*\/\s*/, "/"), w = Math.min(gap - 2, Math.max(24, g.measureText(t).width + 18));
      g.beginPath(); g.roundRect(x, q.y + 3, w, q.h - 7, 6); const on = picked(v); g.fillStyle = on ? "#2f62ad" : "#2a3348"; g.fill(); g.strokeStyle = on ? "#8fc0ff" : "#4a5876"; g.lineWidth = on ? 2 : 1; g.stroke();
      g.save(); g.beginPath(); g.rect(x, q.y, w - 2, q.h); g.clip(); text(t, x + 9, q.y + q.h / 2, 13, "#fff", "left", 700); g.restore();
      chips.push({ x, w, y: q.y, h: q.h, cmd: v });
    }
    box(x - 1, q.y + 1, 2, q.h - 3, "#c8c8c8");
  }
  if (X(0) > lab - 60 && !T.cmdAt(c, 0, "BPMCHANGE")) text(num(c.bpm0), X(0) + 9, row.BPMCHANGE.y + row.BPMCHANGE.h / 2, 13, C.dim, "left", 700);
  if (X(0) > lab - 60 && !T.cmdAt(c, 0, "MEASURE")) text("4/4", X(0) + 9, row.MEASURE.y + row.MEASURE.h / 2, 13, C.dim, "left", 700);
  box(0, laneY, lab, end - laneY, C.bg2); for (const q of rows) { box(0, q.y + q.h - 1, lab, 1, C.line); if (q.label) text(q.label, L.pl + 2, q.y + q.h / 2, 11, C.dim); }
  chips = chips.filter(q => q.x + q.w > lab);
  drawHere(X, laneY, end - laneY); drawBox(X); box(nx - 1, topH, 2, end - topH, C.now); drawEnd();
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
// プレビューでは再生ボタンの右、ほかの画面では下のキーの上
const songBox = () => mode === "play" ? { x: L.el + L.keyH + 16, w: L.W - L.el - L.er - L.keyH - 150, y: L.keyY + L.keyH / 2 - 16, h: 32 } : { x: L.pl, w: L.W - L.pl - L.pr, y: L.songY, h: L.songH };
const songW = () => Math.max(1, c.endW, view);
function drawSong() {
  const { x, w, y, h } = songBox(), n = Math.floor(w / 4), S = songW();
  if (!c.bins || c.bins.length !== n || c.binW !== S) {
    c.bins = new Float32Array(n); c.binW = S; let mx = 1;
    for (const z of c.notes) mx = Math.max(mx, ++c.bins[Math.min(n - 1, Math.floor(z.w / S * n))]);
    c.bins = c.bins.map(v => v / mx);
  }
  if (mode === "play") { g.beginPath(); g.roundRect(x - 6, y - 4, w + 12, h + 8, 10); g.fillStyle = C.bg2; g.fill(); } else box(0, y, L.W, h, C.bg2);
  c.bins.forEach((v, i) => { if (v) box(x + i * 4, y + h - 1 - v * (h - 3), 3, v * (h - 3), "#ef6b6b"); });
  box(x + view / S * w - 1, y, 2, h, "#fff");
}

/* ---- 動かす。何も動いていなければ描かない ---- */
let raf = 0, lastT = 0, ring = null, coast = false;     // coast: 弾いて流れている途中
function wake() { if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(tick); } }
function tick(t) {
  raf = 0; if (!L.W) return;
  const dt = Math.min(.05, Math.max(0, (t - lastT) / 1000)); lastT = t;
  let busy = false;
  if (playing) {
    pump(); const p = playing; busy = true;
    // 音の時計は飛び飛びに進むので、画面の時計でつないで少しずつ合わせる
    const now = Math.max(p.at, p.run.now() + c.offset), next = p.t ? p.pos + (t - p.t) / 1000 * rate : now;
    p.pos = now <= p.at ? p.at : Math.abs(now - next) > .05 ? now : Math.max(p.pos, next + (now - next) * .08); p.t = t;
    const q = T.posAt(c, p.pos); view = p.pos < 0 ? p.pos * c.bars[0].bpm / 240 : c.bars[q.bi].w + q.p * c.bars[q.bi].len;
    if (p.pos > p.end) stop();
  } else if (aim != null) {
    if (Math.abs(aim - view) * ppw() < (coast ? 1 : .3)) { view = aim; aim = null; } else { view += (aim - view) * (1 - Math.exp(-dt * (coast ? 6 : 18))); busy = true; }
  }
  if (ring && drag && drag.hold) { ring.k = Math.min(1, (t - drag.t0) / HOLD); busy = true; }
  if (drag && drag.moved && (drag.kind === "range" || drag.kind === "move")) {   // 端まで持っていくと先へ進む
    const l = (mode === "cmd" ? L.lab : L.pl) + 40, e = L.W - L.pr - 50, v = drag.lx < l ? drag.lx - l : drag.lx > e ? drag.lx - e : 0;
    if (v) { view = Math.max(0, view + Math.max(-60, Math.min(60, v)) * 14 * dt / ppw()); grow(at(view).bi + Math.ceil(L.W / ppw())); reach(drag); busy = true; }
  }
  if (late) { if (holding()) busy = true; else follow(); }
  if (walk(dt)) busy = true;
  draw(); if (busy) wake();
}

/* ---- 指 ---- */
const HOLD = 420;
document.querySelectorAll("#tabs button").forEach(b => b.addEventListener("pointerdown", e => { e.preventDefault(); if (!b.disabled) setMode(b.dataset.m); }));
// ブラウザは、指が少しずれたり別の指が触れていたりすると click を出さない。離した所がまだそのボタンの上なら、押したことにする
const held = new Map(); let forced = null;
addEventListener("pointerdown", e => { forced = null; const b = e.pointerType === "touch" && e.target.closest("button"); if (b) held.set(e.pointerId, b); }, true);
addEventListener("pointercancel", e => held.delete(e.pointerId), true);
addEventListener("pointerup", e => {
  const b = held.get(e.pointerId); if (!held.delete(e.pointerId)) return; const r = b.getBoundingClientRect(), M = 12;
  if (e.clientX < r.left - M || e.clientX > r.right + M || e.clientY < r.top - M || e.clientY > r.bottom + M) return;
  let came = false; const f = x => { if (x.target.closest("button") === b) came = true; }; addEventListener("click", f, true);
  setTimeout(() => { removeEventListener("click", f, true); if (!came && b.isConnected && !b.disabled && b.getClientRects().length) { b.click(); forced = b; } }, 80);
}, true);
addEventListener("click", e => { if (forced && e.isTrusted && e.target.closest("button") === forced) { e.stopPropagation(); e.preventDefault(); } forced = null; }, true);
const down = (id, f) => $(id).addEventListener("pointerdown", e => { e.preventDefault(); A.wake(); $("pop").hidden = true; f(e); });
down("play", press);
down("undo", () => back(undo, redo)); down("redo", () => back(redo, undo));
down("auto", () => setAuto(!auto)); down("sel", () => setSel(!selOn));
down("eCopy", copy); down("eCut", () => { if (copy()) drop2(); }); down("ePaste", paste); down("eDel", drop2);
down("eNone", () => { if (sel.size) sel.clear(); else for (const z of things()) sel.add(keyOf(z)); buttons(); wake(); });
down("eFlip", () => { const l = chosen(); if (l.length) commit(Q.flip(doc, l)); }); $("eSpeed").onclick = speed;
$("eBar").onclick = () => { const p = $("pop"), was = !p.hidden && p.dataset.bar; pop("up", [["dup", "小節を複製"], ["ins", "空の小節を挿入"], ["del", "小節を削除"]], "", barOp); if (was) p.hidden = true; else { p.hidden = false; p.dataset.bar = 1; } wake(); };
new MutationObserver(() => { if ($("pop").hidden && $("pop").dataset.bar) { delete $("pop").dataset.bar; wake(); } }).observe($("pop"), { attributes: true, attributeFilter: ["hidden"] });
// 小節の操作が効く範囲。選んだものがあれば、それがかかる小節ぜんぶ。無ければ赤い線のある小節
function reachBars() {
  const l = chosen(), of = w => T.barAtW(c, Math.max(0, w)); if (!l.length) { const b = of((aim ?? view) + 1e-6); return [b, b]; }
  return [of(l[0].w + 1e-9), l.reduce((m, z) => Math.max(m, of(z.w + 1e-9), z.end ? of(z.end.w - 1e-9) : 0), 0)];
}
function barOp(k) {
  const [x, y] = reachBars(), a = c.bars[x].mi, b = c.bars[y].mi;
  if (a < 0 || b < 0) return toast("ここはまだ何も書いていない小節です"); if (b - a !== y - x) return toast("分岐をまたぐ小節は、まとめて変えられません");
  const n = c.written; sel.clear(); commit(k === "dup" ? Q.dupBars(doc, c, a, b) : k === "ins" ? Q.insBar(doc, b) : Q.delBars(doc, c, a, b));
  if (c.written !== n) { grow(y + 2); go(c.bars[k === "del" ? x : y + 1].w); }        // 足した小節の頭へ。続けて押すと、続けて増える
}
function speed() {
  const l = chosen().filter(z => mode === "note" || z.name === "SCROLL"), q = c; if (!l.length) return;
  const s = num(Q.speedAt(q, l[0])), tog = { names: ["最後の音符まで", "範囲の次まで"], k: 0 };
  adjust("ハイスピ", `${s}/${s === "1" ? "1.5" : s}`, { meter: true, dec: true, sep: "→", tog, fix: v => { const [a, b] = v.split("/").map(x => real(x, x => x >= 0)); return a !== null && b !== null && a + "/" + b; } },
    (d, v) => { const [a, b] = v.split("/").map(Number); return Q.speed(d, q, l, a, b, { next: !!tog.k, only: mode === "cmd" }); }, true);
}
function buttons() {
  $("undo").disabled = !(room ? hist.undo : undo).length; $("redo").disabled = !(room ? hist.redo : redo).length;
  const n = sel.size; $("eCopy").disabled = $("eCut").disabled = $("eDel").disabled = $("eFlip").disabled = !n; $("eFlip").hidden = mode === "cmd"; $("eSpeed").disabled = !n || mode === "cmd" && !chosen().some(z => z.name === "SCROLL"); $("eNone").textContent = n ? "解除" : "全選択"; $("ePaste").disabled = !clip || clip.mode !== mode;
  [...$("pal").children].forEach((b, i) => b.classList.toggle("on", BRUSH[i] === brush));
  [...$("cmds").children].forEach((b, i) => { const n = CMDS[i][0]; b.classList.toggle("on", n === pen); if (n in val) b.querySelector("small").textContent = n === "BPMCHANGE" ? shown(val[n]) : val[n]; });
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

for (const [n, a, b] of CMDS) {
  const e = document.createElement("button"); e.className = "tile cmd"; e.dataset.c = n;
  e.innerHTML = n === "del" ? '<svg viewBox="0 0 24 24"><path d="M9 5h11v14H9l-6-7zM12 9l5 6M17 9l-5 6"/></svg>' : b || n in val ? `<span>${a}</span><small>${b || ""}</small>` : `<small>${a}</small>`;
  const L = n === "LYRIC"; if (L) e.addEventListener("pointerdown", v => v.preventDefault()); e.addEventListener(L ? "click" : "pointerdown", v => { v.preventDefault(); A.wake(); $("pop").hidden = true; closeAsk(); pickPen(n); });
  $("cmds").append(e);
}

// 画面を回して出しているときは、指の位置も同じだけ回す
let turn = false;
const pt = e => turn ? { x: e.clientY, y: document.body.clientWidth - e.clientX } : { x: e.clientX, y: e.clientY };
function orient() {
  const W = document.body.clientWidth, H = document.body.clientHeight, s = $("app").style;
  turn = H > W && (matchMedia("(pointer:coarse)").matches || W < 600);
  document.documentElement.classList.toggle("turn", turn); $("tilt").hidden = !turn;
  if (turn && document.activeElement && document.activeElement.matches("input,select")) document.activeElement.blur();   // 縦のままだとキーボードが合わない
  s.width = turn ? H + "px" : ""; s.height = turn ? W + "px" : ""; s.transform = turn ? `translateX(${W}px) rotate(90deg)` : "";
  for (const id of ["ask", "sheet"]) upright($(id), $(id).dataset.up); fit();
}
const live2 = () => !$("ask").hidden && $("ask").dataset.stay === "1";   // 直しながら譜面を動かせる窓
const fingers = new Map(); let drag = null, pinch = null;
const songTo = x => { const b = songBox(); go(Math.max(0, Math.min(1, (x - b.x) / b.w)) * songW(), true); };
const inBalloon = w => c.notes.find(n => n.type === "b" && w > n.w - 20 / ppw() && w < n.end.w + 20 / ppw());
// 終わりのつまみ。頭の方が近ければ頭
function tailAt(x) {
  const w = view + (x - L.nx) / ppw(), d = 24 / ppw();
  return c.notes.find(n => n.end && !n.broken && Math.abs(n.end.w - w) < d && Math.abs(n.end.w - w) < Math.abs(n.w - w) && !nearNote(w));
}
cv.addEventListener("pointerdown", e => {
  e.preventDefault(); A.wake(); $("pop").hidden = true; const asking = live2(); if (!asking) closeAsk();
  if (e.isPrimary) { fingers.clear(); pinch = null; }        // 離したことが届かなかった指が残っていると、何も効かなくなる
  const { x, y } = pt(e); try { cv.setPointerCapture(e.pointerId); } catch (_) { } fingers.set(e.pointerId, { x, y });
  if (fingers.size === 2 && drag && drag.kind !== "song" && drag.kind !== "tail" && !(drag.kind === "move" && drag.moved)) {
    const [a, b] = [...fingers.values()]; letGo(); drag = null; pinch = { d: Math.abs(a.x - b.x) || 1, z: zoom, w: view + ((a.x + b.x) / 2 - L.nx) / ppw() }; aim = null; return;
  }
  if (fingers.size > 1 || y < L.topH || mode !== "play" && y < L.keyY && (x >= 0 && x < L.pl - 4 || x > L.W - L.pr + 4 && x < L.W)) return;     // 左右の列の隙間
  const fly = coast && aim != null && Math.abs(aim - view) * ppw() > 6; coast = false; if (fly) aim = wOf(snapW(view));
  const live = !!playing || fly, song = y >= (mode === "play" ? L.keyY : L.songY - 4), lane = y >= L.laneY && y < (mode === "cmd" ? L.songY - 4 : L.gogoY) && mode !== "play", edit = lane && mode === "note" && !asking && !selOn;
  if (playing) stop();
  const w = view + (x - L.nx) / ppw(), tail = edit && !live && tailAt(x), bal = edit && !live && !tail && inBalloon(w);
  if (tail && blocked(tail.type)) return;
  drag = { id: e.pointerId, live, lane, asking, kind: song ? "song" : tail ? "tail" : "view", n: tail, base: doc, x, w: view, y, moved: false, v: 0, lx: x, t: e.timeStamp, t0: performance.now() };
  if (song) return songTo(x);
  if (selOn && lane && !live) {
    const hit = under(x, y), grab = hit.find(picked); Object.assign(drag, { kind: grab ? "move" : "range", hit, w0: w, ly: y });
    if (grab) { const list = chosen(), items = T.pick(doc, c, ...split(list)); Object.assign(drag, { grab, items, gone: split(list), c0: c, first: first(items), from: T.pick(doc, c, ...split([grab]))[0].p, by: "0/1", keys: sel }); }
    return;
  }
  if (bal && bal.end) { const d = drag; d.hold = setTimeout(() => { d.hold = 0; d.held = true; ring = null; askCount(bal); wake(); }, HOLD); ring = { w: bal.w, k: 0 }; wake(); }
});
function letGo() { if (drag && drag.hold) { clearTimeout(drag.hold); drag.hold = 0; } ring = null; }
cv.addEventListener("pointermove", e => {
  if (!fingers.has(e.pointerId)) return; const q = pt(e); fingers.set(e.pointerId, q);
  if (pinch) { const [a, b] = [...fingers.values()]; if (b && mode !== "play") { zoom = Math.max(.35, Math.min(8, pinch.z * Math.abs(a.x - b.x) / pinch.d)); view = Math.max(0, pinch.w - ((a.x + b.x) / 2 - L.nx) / ppw()); grow(at(view).bi + Math.ceil(L.W / ppw())); wake(); } return; }
  const d = drag; if (!d || e.pointerId !== d.id || d.held) return;
  if (d.kind === "song") return songTo(q.x);
  if (!d.moved && Math.hypot(q.x - d.x, q.y - d.y) < 7) return;
  if (!d.moved) { d.moved = true; letGo(); aim = null; }
  if (d.kind === "range" || d.kind === "move") { d.lx = q.x; d.ly = q.y; reach(d); return wake(); }
  if (d.kind === "tail") {
    const to = endAt(d.n, d.n.end.w + (q.x - d.x) / ppw()); if (!to) return;
    const w = wOf(to), n = c.notes.find(z => Math.abs(z.w - d.n.w) < 1e-9 && z.end);
    if (n && Math.abs(n.end.w - w) > 1e-9) { doc = T.moveEnd(doc, c, n, to); c = T.compile(doc, c.bars.length); wake(); }
    return;
  }
  const dt = Math.max(1, e.timeStamp - d.t) / 1000; d.v = d.v * .6 + (d.lx - q.x) / ppw() / dt * .4; d.lx = q.x; d.t = e.timeStamp;
  view = Math.max(0, d.w - (q.x - d.x) / ppw()); grow(at(view).bi + Math.ceil(L.W / ppw())); wake();
});
const lift = e => {
  if (!fingers.delete(e.pointerId)) return;
  if (pinch) { if (fingers.size < 2) { pinch = null; go(view); } return; }
  const d = drag; if (!d || d.id !== e.pointerId) return;
  letGo(); drag = null; wake();
  if (d.kind === "song" || d.held) return;
  if (d.kind === "range" || d.kind === "move") { aim = wOf(snapW(view)); if (!d.moved) { if (e.type === "pointerup") toggle(d.hit); } else if (d.kind === "move") { const now = doc; doc = d.base; if (e.type !== "pointerup") { sel = d.keys; use(doc); } else if (now !== doc) commit(now); } return; }
  if (d.kind === "tail" && d.moved) { const now = doc; doc = d.base; if (now !== doc) commit(now); return; }
  if (d.moved) { const f = e.timeStamp - d.t < 60 && Math.abs(d.v) > .4; go(view + (f ? d.v / 6 : 0)); coast = f; return; }
  if (d.live || e.type !== "pointerup") return;
  if (d.lane) { if (!d.asking) mode === "cmd" ? tapCmd(d.x, d.y) : tapAt(d.x); } else if (d.y < L.laneY && mode !== "play") { const w = view + (d.x - L.nx) / ppw(); if (w >= 0) { aim = c.bars[T.barAtW(c, w)].w; wake(); } }
};
cv.addEventListener("pointerup", lift); cv.addEventListener("pointercancel", lift);
for (const n of ["gesturestart", "contextmenu", "dblclick"]) document.addEventListener(n, e => e.preventDefault());
document.addEventListener("touchmove", e => { if (!e.target.closest("#card,#talk,#write,#help")) e.preventDefault(); }, { passive: false });
// 音の口は、指が離れた所でも起こす(iPhone は pointerdown だけだと起きない版がある)
for (const n of ["touchend", "click"]) document.addEventListener(n, () => A.wake(), { passive: true });

// 横向きのキーボードは画面のほとんどを隠すので、打っている欄だけを、見えている所の一番上へ出す
let typed = null; const eye = window.visualViewport;
const lay = () => { if (typed) typed.style.top = (eye ? eye.offsetTop : 0) + "px"; };
const untype = () => { if (typed) { typed.classList.remove("typing"); typed.style.top = ""; typed = null; } };
document.addEventListener("focusin", e => {
  if (!e.target.matches("input:not([type=file])") || !matchMedia("(pointer:coarse)").matches) return;
  const h = e.target.closest(".f,#tIn,#ask"); if (h !== typed) untype(); typed = h; if (h) { h.classList.add("typing"); lay(); }
});
// 隣のボタンを押した指が離れるまでは動かさない
document.addEventListener("focusout", () => setTimeout(() => { if (!document.activeElement || !document.activeElement.matches("input:not([type=file])")) { untype(); scrollTo(0, 0); } }, 250));
if (eye) for (const n of ["resize", "scroll"]) eye.addEventListener(n, lay);
$("card").addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing && e.target.matches("input")) e.target.blur(); });

/* ---- 札と窓 ---- */
function pop(side, list, now, f) {
  const el = $("pop"); if (!el.hidden && el.className === side) { el.hidden = true; return; }
  el.textContent = ""; el.className = side; delete el.dataset.bar;
  for (const [v, s] of list) { const b = document.createElement("button"); b.textContent = s; if (v === now) b.className = "on"; b.addEventListener("click", () => { el.hidden = true; f(v); }); el.append(b); }
  el.hidden = false;
}
const setGrid = v => { grid = v; $("grid").textContent = "1/" + v; wake(); };
$("grid").onclick = () => pop("up", GRIDS.map(v => [v, "1/" + v]), grid, setGrid);
// 音の出口は click の中でないと iPhone で鳴り出せない。流している間なら、同じ所から続ける
$("snd").onclick = async () => {
  $("pop").hidden = true; const s = playing ? playing.pos : null; if (playing) stop();
  const ok = await A.again(); toast(ok ? "音声を再接続しました" : "再接続できませんでした。もう一度押してください");
  if (ok && s !== null && !playing) play(s);
};
$("rate").onclick = () => pop(mode === "play" ? "up" : "down", RATES.map(v => [v, "×" + v.toFixed(2).replace(/0$/, "")]), rate, setRate);
let onCancel = null, onKey = null;
// 縦のまま持っているとき、iPhone のキーボードは縦に出る。文字を打つ窓はそれに合わせて縦に出す
function upright(el, on) { el.dataset.up = on ? "1" : ""; const v = !!(on && turn); el.classList.toggle("up", v); const to = v ? document.body : $("app"); if (el.parentNode !== to) to.append(el); }
function closeAsk() {
  const f = onCancel; onCancel = onKey = null; $("ask").hidden = true; $("pad").hidden = true; $("keys").classList.remove("num");
  const i = $("ask").querySelector("input:focus"); if (i) i.blur(); if (f) f();
}
// 値の窓。数字は下の段に出す自前のキーで打ち、文字だけ iPhone のキーボードを使う
// o: { label, step: ±で動く幅, sign: 符号の札, text: 文字, meter: 分子/分母, fix: 値を整える(だめなら null), live: 直すたびに呼ぶ, cancel }
function ask(v, f, o = {}) {
  closeAsk(); const el = $("ask"); el.dataset.stay = o.live ? "1" : "0"; upright(el, o.text);
  const vals = o.meter ? String(v).split("/") : [String(v)]; let cur = 0, fresh = true;
  const cell = k => `<button class="val" data-v="${k}"></button>`;
  el.innerHTML = (o.label ? `<b>${o.label}</b>` : "") + (o.sign ? "<button data-s>±</button>" : "") + (o.step ? "<button data-d=\"-1\">−</button>" : "") +
    (o.text ? `<input type="text" value="${esc(vals[0])}" autocomplete="off">` : vals.map((_, k) => cell(k)).join(`<b>${o.sep || "/"}</b>`)) + (o.step ? "<button data-d=\"1\">＋</button>" : "") + (o.tog ? `<button class="tog">${o.tog.names[o.tog.k]}</button>` : "") + `<button data-x>やめる</button><button class="pri">OK</button>`;
  el.hidden = false; onCancel = o.cancel || null;
  const box = el.querySelector("input"), cells = [...el.querySelectorAll(".val")], raw = () => box ? box.value.normalize("NFC") : vals.join("/");
  const show = () => cells.forEach((b, k) => { b.textContent = vals[k]; b.classList.toggle("on", k === cur); b.classList.toggle("fresh", k === cur && fresh); });
  const fix = o.fix || (s => { const n = parseInt(s, 10); return n >= 1 && n <= 9999 ? n : null; });
  const get = () => fix(raw()), bad = () => { const l = box ? [box] : cells; l.forEach(i => i.classList.add("bad")); setTimeout(() => l.forEach(i => i.classList.remove("bad")), 600); };
  const live = () => { show(); const x = get(); if (o.live && x != null) o.live(x); };
  const ok = () => { if (!o.live && !o.always && raw() === String(v)) return closeAsk(); const x = get(); if (x == null) return bad(); onCancel = null; closeAsk(); if (o.live || String(x) !== String(v) || o.always) f(x); };
  // ± は触れた瞬間に効く(click だと、指が少しずれただけで無視される)。押し続けると続けて変わる
  el.querySelectorAll("[data-d]").forEach(b => {
    let h = 0; const once = () => { const x = get(); if (x == null) return bad(); const n = fix(num(+x + b.dataset.d * o.step)); if (n != null) { vals[0] = String(n); fresh = true; live(); } };
    const more = () => { if (!b.isConnected || el.hidden) return; once(); h = setTimeout(more, 70); }, end = () => clearTimeout(h);
    b.onpointerdown = e => { e.preventDefault(); end(); once(); h = setTimeout(more, 400); }; b.onpointerup = b.onpointercancel = b.onpointerleave = end;
  });
  if (o.sign) el.querySelector("[data-s]").onclick = () => { vals[0] = vals[0][0] === "-" ? vals[0].slice(1) : "-" + vals[0]; live(); };
  if (o.tog) el.querySelector(".tog").onclick = e => { o.tog.k ^= 1; e.target.textContent = o.tog.names[o.tog.k]; live(); };
  el.querySelector("[data-x]").onclick = closeAsk; el.querySelector(".pri").onclick = ok;
  if (box) { box.onkeydown = e => { e.stopPropagation(); if (e.key === "Enter" && !e.isComposing) ok(); }; return box.focus(); }
  cells.forEach((b, k) => { b.onclick = () => { cur = k; fresh = true; show(); }; });
  const dec = !!o.dec || !o.meter && !!o.fix; $("pad").querySelector("[data-n='.']").disabled = !dec;
  onKey = k => {
    let x = vals[cur];
    if (k === "ok") return ok(); if (k === "x") return closeAsk();
    if (k === "back") x = x.slice(0, -1); else if (k === "." && (!dec || !fresh && x.includes("."))) return;
    else { const neg = fresh && o.sign && x[0] === "-" ? "-" : ""; if (fresh) x = neg; if (x.length > 11) return; x = k === "." && (x === "" || x === "-") ? x + "0." : x === "0" && k !== "." ? k : x + k; }
    vals[cur] = x; fresh = false; live();
  };
  $("pad").hidden = false; $("keys").classList.add("num"); show();
}
for (const n of ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", ".", "back"]) {
  const b = document.createElement("button"); b.className = "tile"; b.dataset.n = n;
  if (n === "back") b.innerHTML = '<svg viewBox="0 0 24 24"><path d="M9 5h11v14H9l-6-7zM12 9l5 6M17 9l-5 6"/></svg>'; else b.textContent = n;
  b.addEventListener("pointerdown", e => { e.preventDefault(); if (!b.disabled && onKey) onKey(n); }); $("pad").append(b);
}
const real = (s, ok = () => true) => { const t = String(s).trim(); return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(t) && ok(+t) ? num(t) : null; };
const KIND = {
  SCROLL: { step: .1, fix: s => real(s, x => x >= 0) }, BPMCHANGE: { step: 1, fix: s => real(s, x => x > 0) },
  MEASURE: { meter: true, fix: s => T.meter(s) && s.replace(/\s/g, "") }, LYRIC: { text: true, always: true, fix: s => s.replace(/[\r\n]/g, " ").split("//")[0].trim() } };
const askValue = (name, v, f, always) => ask(v, f, always ? { ...KIND[name], always } : KIND[name]);
// ☰ から曲ぜんたいの BPM・拍子・OFFSET。直すたびに譜面へ映し、やめたら戻す
function adjust(label, v, o, make, now) {
  const base = doc, set = x => { const d = make(base, x); if (!d || d === doc) return; const s = playing && playing.pos; if (playing) { A.stop(); playing = null; } use(d); if (s) play(s); };
  ask(v, x => { set(x); const d = doc; doc = base; c = T.compile(doc, c.bars.length); if (T.build(d) !== T.build(base)) commit(d); else use(base); }, { ...o, label, live: set, cancel: () => { if (doc !== base) { if (playing) stop(); use(base); } } });
  if (now) set(v);
}
let tt = 0;
function toast(s) { $("toast").textContent = s; $("toast").classList.add("on"); clearTimeout(tt); tt = setTimeout(() => $("toast").classList.remove("on"), 2600); }
const store = (k, v) => { try { localStorage.setItem("neotja-web-" + k, v); } catch (_) { } };

let course = 0, fname = "";         // fname: 開いた譜面のファイル名(拡張子なし)
// same: 今の譜面のまま(難易度の切り替えなど)。そうでなければ、今の譜面は「前の譜面」になる
function open(text, k = 0, name = "", same = false) {
  const d = T.parse(text, k); if (!d) { toast("#START が見つかりません"); return false; }
  closeAsk(); if (playing) stop(); if (!same && doc && (untouched() || T.build(doc) !== T.build(d))) { shelve(); cur = mint(); raw = false; } course = k; fname = name; undo = []; redo = []; sel.clear(); doc = d; c = T.compile(doc, 40); view = 0; aim = null; val.BPMCHANGE = num(c.bpm0); buttons(); keep(); wake(); $("home").hidden = true; return true;
}
const esc = s => s.replace(/[&<>"]/g, x => `&#${x.charCodeAt(0)};`);
function sheet(html, up) { upright($("sheet"), up); $("card").className = ""; $("card").dataset.hold = ""; $("card").innerHTML = html; $("sheet").hidden = false; roll(); }
// 送る必要の無い窓では、指のずれを「送ろうとした」と取られないようにする
const roll = () => requestAnimationFrame(() => { const k = $("card"); k.style.touchAction = k.scrollHeight > k.clientHeight + 1 ? "" : "none"; });
$("sheet").addEventListener("click", e => { if (e.target === $("sheet") && !$("card").dataset.hold) $("sheet").hidden = true; });
// 全画面。iPhone のブラウザには無いので、出せる端末だけ。ホーム画面から開いているときは要らない
const canFull = () => !!document.fullscreenEnabled && !matchMedia("(display-mode:standalone)").matches;
async function full() {
  if (document.fullscreenElement) return document.exitFullscreen().catch(() => { });
  try { await document.documentElement.requestFullscreen({ navigationUI: "hide" }); if (screen.orientation && screen.orientation.lock) await screen.orientation.lock("landscape").catch(() => { }); } catch (_) { toast("全画面にできませんでした"); }
}
$("menu").onclick = () => {
  if (playing) stop();
  const text = T.build(doc), list = T.courses(text);
  const row = (name, html) => `<section><h3>${name}</h3><div>${html}</div></section>`, b = (id, name) => `<button class="b" id="${id}">${name}</button>`;
  sheet(`<header><h2>${esc(c.title || "無題")}</h2>${room ? "" : `<button id="fHome">タイトルに戻る</button>`}<button id="fHelp">ヘルプ</button></header>`
    + `<div class="cols"><div>${(room ? "" : row("ファイル", `<label class="b">開く<input type="file" id="fOpen" multiple></label>` + b("fNew", "新しい譜面を作成") + (others().length ? b("fLast", "最近の譜面") : "")))
      + (room ? "" : row("TJA", b("fText", "直接編集") + b("fTidy", "TJA校正")))
      + row("保存", b("fZip", "zip") + b("fTwo", "tja と ogg") + b("fImg", "譜面画像"))
      + (canFull() ? row("画面", b("fFull", document.fullscreenElement ? "全画面をやめる" : "全画面")) : "")}</div><div>${(list.length > 1 || !room ? row("コース", list.map((x, i) => `<button class="b${i === course ? " on" : ""}" data-k="${i}">${esc(x.name)} ★${esc(x.level)}</button>`).join("") + (room || !spare(list).length ? "" : b("fAdd", "追加"))) : "")
      + (room ? "" : row("ヘッダ", b("fInfo", "曲の情報") + b("fBpm", "BPM") + b("fMeter", "拍子") + b("fOff", "OFFSET")) + row("合作", b("fRoom", "ルームに入室")))}</div></div>`);
  $("card").classList.add("menu"); if ($("fFull")) $("fFull").onclick = () => { $("sheet").hidden = true; full(); };
  const h = T.heads(doc), shut = f => () => { $("sheet").hidden = true; f(); };
  $("fZip").onclick = () => output(true); $("fTwo").onclick = () => output(false);
  $("card").querySelectorAll("[data-k]").forEach(b => { b.onclick = () => { if (room) seeCourse(+b.dataset.k); else open(text, +b.dataset.k, fname, true); $("sheet").hidden = true; }; });
  $("fImg").onclick = picture; $("fHelp").onclick = shut(guide); if ($("fHome")) $("fHome").onclick = shut(() => title());
  if (room) return;
  $("fText").onclick = shut(write); $("fTidy").onclick = shut(tidy); if ($("fAdd")) $("fAdd").onclick = () => another(text, list);
  $("fRoom").onclick = () => enter();
  $("fBpm").onclick = shut(() => adjust("BPM", num(c.bpm0), KIND.BPMCHANGE, (d, x) => T.setHead(d, "BPM", x)));
  $("fOff").onclick = shut(() => adjust("OFFSET", num(c.offset), { sign: true, step: .01, fix: s => real(s) }, (d, x) => T.setHead(d, "OFFSET", x)));
  $("fMeter").onclick = shut(() => { const m = T.cmdAt(c, 0, "MEASURE"); ask(m ? m.value : "4/4", v => setMeter(0, v), { ...KIND.MEASURE, label: "拍子" }); });
  $("fInfo").onclick = () => {
    const now = list[course] ? list[course].name : "おに";
    sheet(`<label class="f"><span>TITLE</span><input id="iT" value="${esc(h.TITLE || "")}"></label><label class="f"><span>SUBTITLE</span><input id="iS" value="${esc(h.SUBTITLE || "")}"></label>
      <label class="f"><span>COURSE</span><select id="iC">${COURSES.map(([v, n]) => `<option value="${v}"${n === now ? " selected" : ""}>${n}</option>`).join("")}</select></label>
      <label class="f"><span>LEVEL</span><input id="iL" inputmode="numeric" value="${esc(h.LEVEL || "")}"></label>
      <div class="two"><button class="b" id="no">やめる</button><button class="b pri" id="yes">OK</button></div>`, true);
    $("no").onclick = shut(() => { });
    $("yes").onclick = shut(() => { let d = doc; const one = s => s.replace(/[\r\n]/g, " ").trim();
      for (const [k, v, was] of [["COURSE", $("iC").value, COURSES.find(x => x[1] === now)?.[0]], ["LEVEL", one($("iL").value.normalize("NFKC")), h.LEVEL || ""], ["SUBTITLE", one($("iS").value), h.SUBTITLE || ""], ["TITLE", one($("iT").value), h.TITLE || ""]]) if (v !== was) d = T.setHead(d, k, v);
      if (d !== doc) commit(d); });
  };
  $("fOpen").onchange = e => files([...e.target.files]);
  $("fNew").onclick = fresh; if ($("fLast")) $("fLast").onclick = recent;
};
const spare = list => COURSES.filter(([, n]) => !list.some(x => x.name === n));
/* ---- ヘルプ。開いた所と、読んでいた所は、閉じるまで残す ---- */
let leaf = 0;
async function guide() {
  let H; try { H = (await import("./help.js")).HELP; } catch (_) { return toast("ヘルプを読み込めませんでした"); }
  const all = H.flatMap(x => x[1]), show = i => {
    leaf = i; const body = $("hBody"); $("hList").querySelectorAll("button").forEach((b, n) => { b.classList.toggle("on", n === i); if (n === i) b.scrollIntoView({ block: "nearest" }); });
    body.innerHTML = `<h2>${all[i][0]}</h2>${all[i][1]}<div class="two"><button class="b" data-g="${i - 1}"${i ? "" : " disabled"}>${i ? "← " + all[i - 1][0] : ""}</button><button class="b" data-g="${i + 1}"${i < all.length - 1 ? "" : " disabled"}>${i < all.length - 1 ? all[i + 1][0] + " →" : ""}</button></div>`;
    body.scrollTop = 0; body.querySelectorAll("[data-g]").forEach(b => { b.onclick = () => show(+b.dataset.g); });
  };
  let n = 0; $("hList").innerHTML = H.map(([t, l]) => `<h3>${t}</h3>` + l.map(x => `<button data-i="${n++}">${x[0]}</button>`).join("")).join("");
  $("hList").querySelectorAll("button").forEach(b => { b.onclick = () => show(+b.dataset.i); }); $("help").hidden = false; show(leaf);
}
$("hX").onclick = () => { $("help").hidden = true; };
/* ---- 難易度の追加 ---- */
function another(text, list) {
  const free = spare(list).reverse(), more = { scroll: false, gogo: false, bar: false };       // 難しい方から
  sheet(`<div class="two"><label class="f"><span>COURSE</span><select id="iC">${free.map(([v, n]) => `<option value="${v}">${n}</option>`).join("")}</select></label>
    <label class="f"><span>LEVEL</span><select id="iL">${Array.from({ length: 10 }, (_, i) => `<option${i === 0 ? " selected" : ""}>${10 - i}</option>`).join("")}</select></label></div>
    <label class="f from"><span>命令を写す元コース</span><select id="iF"><option value="-1">なし</option>${list.map((x, i) => `<option value="${i}">${esc(x.name)}</option>`).join("")}</select></label>
    <div class="tri" id="iM" hidden><button class="b" data-m="scroll">SCROLL</button><button class="b" data-m="gogo">GOGO</button><button class="b" data-m="bar">BARLINE</button></div>
    <div class="two"><button class="b" id="no">やめる</button><button class="b pri" id="yes">追加</button></div>`);
  $("card").classList.add("new"); $("iF").onchange = () => { $("iM").hidden = +$("iF").value < 0; };
  $("iM").querySelectorAll("[data-m]").forEach(b => { b.onclick = () => { b.classList.toggle("on", more[b.dataset.m] = !more[b.dataset.m]); }; });
  $("no").onclick = () => { $("sheet").hidden = true; };
  $("yes").onclick = () => { $("sheet").hidden = true; open(Q.addCourse(text, $("iC").value, $("iL").value, +$("iF").value, more), list.length, fname, true); };
}
/* ---- TJA校正・直接編集 ---- */
function tidy() {
  const a = T.build(doc), b = Q.tidy(a); if (b === null) return toast("鳴り方が変わってしまうので、整えませんでした"); if (b === a) return toast("整える所はありませんでした");
  sel.clear(); commit(T.parse(b, course)); const n = s => s.split("\n").length; toast(`整えました（${n(a)}行 → ${n(b)}行）`);
}
function write() {
  const t = $("wT"), text = T.build(doc), mi = c.bars[at((aim ?? view) + 1e-6).bi].mi, head = T.build({ ...doc, measures: mi < 0 ? doc.measures : doc.measures.slice(0, mi), tail: [], post: [] });
  t.value = text; $("wS").textContent = ""; $("write").hidden = false; fitWrite(); ink(); const p = Math.min(text.length, head.length + 1); t.setSelectionRange(p, p); $("wB").scrollTop = Math.max(0, (head.split("\n").length - 2) * 24); $("wB").scrollLeft = 0; brushUp();
}
/* 色は、透明にした入力欄の上に、見えている行だけを重ねて描く。送るのは外側の枠なので、字と色が離れない */
const LH = 24, PAD = 6; let inkOf = null, inkN = 0, inkL = [], shownAt = "", chW = 0, wideW = 0;
const spanOf = s => { let n = 0; for (let i = 0; i < s.length; i++) n += s[i] === "\t" ? chW * 8 : s.charCodeAt(i) > 255 ? wideW : chW; return n; };
function ink() {
  const t = $("wT"), x = document.createElement("canvas").getContext("2d");
  if (!chW) {
    x.font = "16px ui-monospace,Menlo,Consolas,monospace"; chW = x.measureText("0000000000").width / 10; wideW = Math.max(16, x.measureText("あ").width);
    // iPhone の入力欄は、内側に消せない余白を持つことがある。ちょうどの幅で折り返すかで見分ける
    const p = t.cloneNode(); p.removeAttribute("id"); p.wrap = "soft"; p.value = "0000000000"; p.style.cssText = `position:absolute;visibility:hidden;box-sizing:border-box;width:${Math.ceil(chW * 10) + 2}px;height:10px;padding:0;border:0;overflow:hidden;white-space:pre-wrap;word-break:break-all;font:16px/24px ui-monospace,Menlo,Consolas,monospace`;
    $("wP").append(p); $("wC").style.setProperty("--in", p.scrollHeight > 30 ? "3px" : "0px"); p.remove();
  }
  inkL = t.value.split("\n"); inkN = inkL.length; inkOf = colors(inkL); shownAt = ""; let w = 0; for (const s of inkL) if (s.length * wideW > w) w = Math.max(w, spanOf(s));
  $("wP").style.width = Math.ceil(w + 80) + "px"; $("wP").style.height = inkN * LH + PAD + 40 + "px"; t.scrollTop = t.scrollLeft = 0; brushUp();
}
function brushUp() {
  if (!inkOf || $("write").hidden) return; const b = $("wB"), n = Math.ceil(b.clientHeight / LH), top = Math.floor(b.scrollTop / LH), a = Math.max(0, Math.floor((top - n) / 10) * 10), z = Math.min(inkN, a + n * 3 + 20), k = a + "/" + z; if (k === shownAt) return; shownAt = k;
  let h = ""; for (let i = a; i < z; i++) h += inkOf(i) + "\n"; $("wC").innerHTML = h; $("wC").style.top = PAD + a * LH + "px";
}
// 打っている所が見えるように送る
function caret() {
  const t = $("wT"), b = $("wB"), s = t.value.slice(0, t.selectionEnd), i = s.lastIndexOf("\n") + 1, y = PAD + (s.split("\n").length - 1) * LH, x = spanOf(s.slice(i)) + 10;
  if (y < b.scrollTop) b.scrollTop = y - PAD; else if (y + LH + 8 > b.scrollTop + b.clientHeight) b.scrollTop = y + LH + 8 - b.clientHeight;
  if (x < b.scrollLeft + 20) b.scrollLeft = Math.max(0, x - 60); else if (x + 40 > b.scrollLeft + b.clientWidth) b.scrollLeft = x + 60 - b.clientWidth;
}
$("wB").addEventListener("scroll", brushUp, { passive: true }); $("wT").addEventListener("scroll", () => { $("wT").scrollTop = $("wT").scrollLeft = 0; });
const shutWrite = () => { $("wT").blur(); $("write").hidden = true; scrollTo(0, 0); };
// キーボードに隠れない分だけの高さにする
function fitWrite() { if ($("write").hidden) return; const s = $("write").style, was = s.height; s.top = (eye ? eye.offsetTop : 0) + "px"; s.height = eye ? eye.height + "px" : "100%"; brushUp(); if (was !== s.height && document.activeElement === $("wT")) caret(); }
if (eye) for (const n of ["resize", "scroll"]) eye.addEventListener(n, fitWrite);
$("wT").addEventListener("keydown", e => e.stopPropagation()); $("wX").onclick = shutWrite;
const typedText = () => $("wT").value.replace(/\r\n?/g, "\n").replace(/^([ \t]*)＃/gm, "$1#").replace(/^(SUBTITLE:)\s*[—–]/gim, "$1--");     // iPhone のキーボードは -- を1本の長い線に、# を全角に変えることがある
$("wTidy").onclick = () => {
  const t = $("wT"), a = typedText(); if (!T.courses(a).length) { $("wS").textContent = "#START がありません"; return; }
  const b = Q.tidy(a), n = s => s.split("\n").length, y = $("wB").scrollTop; $("wS").textContent = b === null ? "鳴り方が変わってしまうので、整えませんでした" : b === a ? "整える所はありませんでした" : `整えました（${n(a)}行 → ${n(b)}行）`;
  if (b !== null && b !== a) { t.value = b; t.setSelectionRange(0, 0); ink(); $("wB").scrollTop = y; brushUp(); }
};
$("wT").addEventListener("input", () => { $("wS").textContent = ""; ink(); caret(); });
$("wOk").onclick = () => {
  const s = typedText(), l = T.courses(s); if (!l.length) { $("wS").textContent = "#START がありません"; return; }
  const was = T.courses(T.build(doc))[course], same = l.findIndex(x => was && x.name === was.name), k = l[course] && was && l[course].name === was.name ? course : same >= 0 ? same : Math.min(course, l.length - 1);
  shutWrite(); if (s !== T.build(doc)) { sel.clear(); commit(T.parse(s, k)); }
};
/* ---- 譜面画像 ---- */
async function picture() {
  const text = T.build(doc), q = T.courses(text)[course], h = T.heads(doc), name = q.name === "裏" ? "おに(裏)" : q.name;
  const cv = chart(text.split(/\r?\n/).slice(q.start + 1, q.end), { title: c.title, subtitle: c.subtitle, name, level: h.LEVEL, bpm: c.bpm0, balloons: c.balloons });
  const blob = await new Promise(r => cv.toBlob(r, "image/png")); cv.width = cv.height = 0; if (!blob) return toast("画像を作れませんでした");
  const url = URL.createObjectURL(blob), file = new File([blob], `${O.safe(fname || c.title) || "譜面"}_${name}.png`, { type: "image/png" });
  sheet(`<div><img src="${url}"></div><div class="two"><button class="b" id="no">閉じる</button><button class="b pri" id="yes">保存</button></div>`); $("card").classList.add("pic");
  $("no").onclick = () => { $("sheet").hidden = true; }; $("yes").onclick = () => hand([file]); $("card").querySelector("img").onload = () => URL.revokeObjectURL(url);
}
/* ---- 新しい譜面 ---- */
const COURSES = [["Easy", "かんたん"], ["Normal", "ふつう"], ["Hard", "むずかしい"], ["Oni", "おに"], ["Edit", "裏"]];
let job = 0;                        // 最後に選んだファイルの番号。前の変換は途中でやめる
function fresh() {
  const f = (k, id, v = "", more = "") => `<label class="f"><span>${k}</span><input id="${id}" value="${v}" autocomplete="off"${more}></label>`; let song = null;
  sheet(`<label class="b pri" id="nPick"><span>動画か音源を選ぶ</span><input type="file" id="nFile" accept="video/*,audio/*,.ogg,.mp3,.wav,.m4a"></label>
    ${f("TITLE", "iT")}${f("SUBTITLE", "iS")}
    <div class="two"><label class="f"><span>COURSE</span><select id="iC">${COURSES.map(([v, n]) => `<option value="${v}"${v === "Oni" ? " selected" : ""}>${n}</option>`).join("")}</select></label>${f("LEVEL", "iL", 10, ' inputmode="numeric"')}
    ${f("BPM", "iB", 160, ' inputmode="decimal"')}${f("OFFSET", "iO", 0)}</div>
    <div class="two"><button class="b" id="no">やめる</button><button class="b" id="yes">作成</button></div>`, true);
  $("card").classList.add("new");
  const say = t => { $("nPick").firstElementChild.textContent = t; }, put = (id, v) => { const e = $(id); if (e.value === e.defaultValue) e.value = e.defaultValue = v; };   // 自分で打った欄は変えない
  $("no").onclick = () => { job++; $("sheet").hidden = true; };
  $("nFile").onchange = async e => {
    const file = e.target.files[0], no = ++job, live = () => no === job; if (!file) return;
    song = null; $("yes").disabled = true; say("音を取り出しています"); $("nPick").classList.remove("pri");
    try {
      const r = await take(file, p => live() && (say(`ogg に変換しています ${Math.floor(p * 100)}%`), true)); if (!live()) return;
      song = r; say(file.name); const name = file.name.replace(/\.[^.]*$/, "");
      if (!/^(IMG|VID|MOV|DSC|RPReplay|trim|image|video|[0-9a-f]{8}-)[\W_\d]*/i.test(name)) put("iT", name);
      if (r.guess.bpm) put("iB", r.guess.bpm); if (r.guess.offset !== null) put("iO", num(r.guess.offset));
    } catch (x) { if (!live()) return; console.warn(x); say("動画か音源を選ぶ"); $("nPick").classList.add("pri"); toast("このファイルからは音を取り出せませんでした"); }
    $("yes").disabled = false;
  };
  $("yes").onclick = async () => {
    const one = id => $(id).value.replace(/[\r\n]/g, " ").trim(), n = id => one(id).normalize("NFKC").replace(/[−ー]/g, "-"), bpm = real(n("iB"), x => x > 0), off = real(n("iO"));
    if (!bpm || off === null) return toast(bpm ? "OFFSET は数字で入れてください" : "BPM は 0 より大きい数字で入れてください");
    const title = one("iT") || "新しい譜面", name = O.safe(title) || "譜面", wave = song ? name + ".ogg" : "";
    $("sheet").hidden = true; job++;
    open(`TITLE:${title}\nSUBTITLE:${one("iS")}\nBPM:${bpm}\nWAVE:${wave}\nOFFSET:${off}\nDEMOSTART:0\n\nCOURSE:${$("iC").value}\nLEVEL:${n("iL")}\nBALLOON:\n\n#START\n0,\n#END\n`, 0, name);
    if (song) await sound(song.bytes, wave); else drop();
  };
}
/* ---- 書き出し ---- */
const extOf = s => (s.match(/\.[A-Za-z0-9]+$/) || [""])[0].toLowerCase();
// 出すファイル。音源の名前は譜面の WAVE に合わせ、種類が違うときは WAVE の方を直す
function pack() {
  const name = O.safe(fname || c.title) || "譜面", list = []; let d = doc;
  if (A.track.bytes) {
    const ext = extOf(A.track.name), keep = c.wave && extOf(c.wave) === ext && O.safe(c.wave) === c.wave, wave = keep ? c.wave : O.safe(A.track.name) || name + ext;
    if (wave !== c.wave) d = T.setHead(d, "WAVE", wave);
    list.push({ name: wave, bytes: new Uint8Array(A.track.bytes) });
  }
  const e = O.encode(T.build(d).replace(/\r?\n/g, "\r\n")); list.unshift({ name: name + ".tja", bytes: e.bytes });
  return { name, list, bad: e.bad };
}
function save(blob, name) { const a = document.createElement("a"), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
// 共有の窓が使えれば(https のとき)そこから「ファイルに保存」、だめならダウンロード
async function hand(files) {
  if (matchMedia("(pointer:coarse)").matches && navigator.canShare && navigator.canShare({ files })) try { await navigator.share({ files }); return; } catch (e) { if (e.name === "AbortError") return; }
  for (const f of files) save(f, f.name);
}
function output(asZip, back = () => { $("sheet").hidden = true; }) {
  const p = pack(), note = [p.list.length < 2 ? "音源を読み込んでいないので、譜面だけです" : "", p.bad.length ? `Shift_JIS に無い字（${p.bad.slice(0, 5).join(" ")}）があるので、譜面は UTF-8 で保存します` : ""].filter(Boolean);
  const files = asZip ? [new File([O.zip(p.list)], p.name + ".zip", { type: "application/zip" })] : p.list.map(f => new File([f.bytes], f.name, { type: "application/octet-stream" }));
  if (files.length === 1 && !note.length) { back(); return hand(files); }
  // 2つ続けて保存すると iPhone が片方を落とすことがあるので、1つずつ押してもらう
  sheet(note.map(t => `<p>${esc(t)}</p>`).join("") + files.map((f, i) => `<button class="b pri" data-f="${i}">${esc(f.name)}</button>`).join("") + `<button class="b" id="no">閉じる</button>`);
  $("card").querySelectorAll("[data-f]").forEach(b => { b.onclick = () => hand([files[b.dataset.f]]); }); $("no").onclick = back; if (room && room.state === "off") $("card").dataset.hold = "1";
}
const drop = () => { songNo++; A.track.bytes = A.track.buf = A.track.peaks = null; K.del(cur).catch(() => { }); };
let songNo = 0;
const isTja = f => /\.tja$/i.test(f.name), isMc = f => /\.mc$/i.test(f.name), isSnd = f => /^audio\//.test(f.type) || /\.(ogg|mp3|wav|m4a|aac|flac|opus)$/i.test(f.name), last = s => s.split(/[\\/]/).pop();
async function files(list) {
  $("sheet").hidden = true;
  const tja = list.find(isTja), snd = list.find(f => f !== tja && isSnd(f)), z = list.find(f => /\.(zip|mcz)$/i.test(f.name) || /zip/.test(f.type)), mc = !tja && list.find(isMc);
  if (mc) { const p = M.peek(await mc.text()); if (!p) return toast("太鼓の譜面ではありません"); const w = mcOpen(p, snd ? snd.name : p.sound); if (!w) return; if (snd) await sound(snd, w); else { drop(); want(); } return; }
  if (!tja && !snd && z) return unpack(z);
  if (!tja && !snd) return toast("譜面（.tja）か音源、zip、mcz を選んでください");
  if (tja && !open(T.decode(await tja.arrayBuffer()), 0, tja.name.replace(/\.tja$/i, ""))) return;
  if (snd) await sound(snd, snd.name); else { drop(); want(); }
}
// 譜面だけを開いたとき、続けて音源を選んでもらう(iPhone では、選ばれていないファイルを読めない)
function want() {
  sheet(`<h2>${esc(c.title || "無題")}</h2><label class="b pri" id="sPick"><span>${c.wave ? esc(last(c.wave)) + " を選ぶ" : "音源を選ぶ"}</span><input type="file" id="sFile"></label><button class="b" id="no">音源なしで進む</button>`);
  $("no").onclick = () => { $("sheet").hidden = true; };
  $("sFile").onchange = async e => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; if (!isSnd(f)) return toast("音源を選んでください"); $("sheet").hidden = true; if (await sound(f, f.name) === false) want(); };
}
// Malody の譜面を tja にして開く。音源は曲名に合わせて呼び直す。音源の名前を返す
function mcOpen(p, from) {
  const name = O.safe(p.title) || "譜面", wave = name + (from.match(/\.[a-z0-9]+$/i) || [".ogg"])[0].toLowerCase(); let text; try { text = M.convert(p, wave); } catch (x) { console.warn(x); toast("この譜面は変換できませんでした"); return ""; }
  return open(text, 0, name) ? wave : "";
}
// zip・mcz の中の譜面と、その WAVE の音源を開く。譜面がいくつもあれば選んでもらう
async function unpack(z) {
  const no = songNo, fail = () => toast("このファイルは開けませんでした"); let all; toast("読み込んでいます");
  try { all = await O.unzip(z); } catch (_) { return fail(); } if (no !== songNo) return;
  const list = all.filter(isTja), mcs = [], dirOf = f => f.name.slice(0, -last(f.name).length || undefined), low = s => last(s).normalize("NFC").toLowerCase();
  const pick = async t => {
    $("sheet").hidden = true;
    try {
      const text = T.decode((await t.read()).buffer); if (no !== songNo || !open(text, 0, last(t.name).replace(/\.tja$/i, ""))) return;
      const near = all.filter(f => isSnd(f) && dirOf(f) === dirOf(t)), s = c.wave ? near.find(f => low(f.name) === low(c.wave)) || (near.length === 1 && list.length === 1 && near[0]) : near.length === 1 && near[0];
      drop(); if (!s) return want(); const at = songNo, b = await s.read(); if (at === songNo && await sound(b.buffer, last(s.name)) === false) want();
    } catch (_) { fail(); }
  };
  const pickMc = async ({ f, p }) => {
    $("sheet").hidden = true;
    try {
      const near = all.filter(x => isSnd(x) && dirOf(x) === dirOf(f)), s = near.find(x => low(x.name) === low(p.sound)) || near.length === 1 && near[0], w = mcOpen(p, s ? s.name : p.sound); if (!w) return;
      drop(); if (!s) return want(); const at = songNo, b = await s.read(); if (at === songNo && await sound(b.buffer, w) === false) want();
    } catch (_) { fail(); }
  };
  const mc = all.filter(isMc); for (const f of mc.slice(0, 200)) try { const p = M.peek(new TextDecoder().decode(await f.read())); if (p) mcs.push({ f, p }); } catch (_) { } if (no !== songNo) return;
  const go = [...list.map(t => [last(t.name).replace(/\.tja$/i, ""), () => pick(t)]), ...mcs.map(m => [m.p.title + (m.p.version ? " / " + m.p.version : ""), () => pickMc(m)])];
  if (!go.length) return toast(mc.length ? "太鼓の譜面がありません" : "中に譜面がありません");
  if (go.length === 1) return go[0][1]();
  sheet(go.map((t, i) => `<button class="b" data-z="${i}"><span>${esc(t[0])}</span></button>`).join("")); $("card").querySelectorAll("[data-z]").forEach(b => { b.onclick = go[+b.dataset.z][1]; });
}
// 音源を読み、端末にも残す。src は ファイル か 中身
async function sound(src, name) {
  if (playing) stop(); drop(); const no = songNo; toast("音源を読み込んでいます");
  try { const b = src.arrayBuffer ? await src.arrayBuffer() : src; if (no !== songNo || !await A.load(b, name)) return; }
  catch (_) { if (no === songNo) { drop(); toast("この音源は読めませんでした"); return false; } return; }
  toast(name); wake();
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { }); await K.put(cur, A.track.bytes, name); } catch (_) { if (no === songNo) toast("空きが足りず、音源を端末に残せませんでした"); }
}
// 前に開いていた曲の音源を戻す
async function restore() {
  const no = songNo;
  try { const s = await K.get(cur); if (s && no === songNo) { await A.load(s.bytes, s.name); wake(); } }
  catch (_) { if (no === songNo) A.track.bytes = null; }
}

/* ---- 合作 ---- */
// room: 入っている部屋。その間 doc は部屋の譜面で、自分の譜面は mine に取っておき、端末の控えも書き換えない
let room = null, mine = null;
const ENDS = { kicked: "ホストによってルームから外されました", full: "ルームは満員です", old: "この招待リンクは終わったルームのものです", fail: "ルームに接続できませんでした", lost: "ホストとの接続が切れました", gone: "このルームはもう開いていません" };
const saved2 = (k, v) => { try { if (v !== undefined) localStorage.setItem(k, v); return localStorage.getItem(k) || ""; } catch (_) { return ""; } };
// 前に入ったルーム(新しい順に4つ)。もう入れないと分かったものは消す
const pasts = () => { try { const q = JSON.parse(saved2("neotja-web-rooms")); return Array.isArray(q) ? q.filter(x => x && typeof x.url === "string") : []; } catch (_) { return []; } };
const setPasts = q => saved2("neotja-web-rooms", JSON.stringify(q.slice(0, 4)));
function remember() { if (!room.url || !room.people.length || room.off) return; const e = { url: room.url, title: room.info.title || "", host: room.people[0] }, q = pasts(); if (q[0] && JSON.stringify(q[0]) === JSON.stringify(e)) return; setPasts([e, ...q.filter(x => x.url !== e.url)]); }
// only: 起動画面からは、招待リンクの欄("new")か過去のルーム("past")の片方だけを出す
function enter(only, code = "") {
  const old = only === "new" ? [] : pasts(), past = only === "past";
  sheet(`<h2>${past ? "過去に入室したルーム" : "ルームに入室"}</h2><label class="f"><span>名前</span><input id="rN" value="${esc(saved2("neotja-web-name"))}" autocomplete="off"></label><div class="f code"${past ? " hidden" : ""}><span>招待リンク</span><input id="rC" value="${esc(code)}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done"><button id="rP">貼り付け</button></div>${old.length ? `<div class="f past"><span>${past ? "ルーム" : "過去のルーム"}</span><div>${old.map((x, i) => `<button class="b" data-r="${i}"><span>${esc(x.title || "無題")}</span><small>${esc(x.host || "")}</small></button>`).join("")}</div></div>` : ""}
    ${past ? `<button class="b" id="no">やめる</button>` : `<div class="two"><button class="b" id="no">やめる</button><button class="b pri" id="yes">入室</button></div>`}`);
  $("card").classList.add("join"); $("no").onclick = () => { $("sheet").hidden = true; };
  $("rP").onclick = async () => { try { $("rC").value = (await navigator.clipboard.readText()).trim(); } catch (_) { toast("貼り付けできませんでした。欄を長押しして貼ってください"); } };
  $("card").querySelectorAll("[data-r]").forEach(b => { b.onclick = () => go(old[+b.dataset.r].url, true); }); if (!past) $("yes").onclick = () => go($("rC").value);
  const go = (code, past) => {
    const name = R.clip($("rN").value), a = R.address(code, location.protocol === "https:"); if (!name) return toast("名前を入れてください"); if (a.bad) return toast(a.bad);
    saved2("neotja-web-name", name); const id = saved2("neotja-web-id") || saved2("neotja-web-id", [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, "0")).join(""));
    closeAsk(); if (playing) stop(); flush(); $("tLog").textContent = "";
    const r = room = new R.Room({ change: () => room === r && people(), text: (ops, first) => room === r && roomText(ops, first), lock: () => { wake(); setTimeout(wake, 3050); }, song: (b, n) => room === r && roomSong(b, n), load: p => toast(`音源を受け取っています ${Math.floor(p * 100)}%`), chat: heard, wipe: () => { $("tLog").textContent = ""; }, end: w => room === r && ended(w), say: toast }, id);
    r.join(a, name, past);
  };
}
function lobby() {
  const t = room.info.title || "ルーム", w = room.state === "join" ? room.waited ? `ルームの準備を待っています… ${Math.floor(room.waited / 60)}:${String(room.waited % 60).padStart(2, "0")}` : "接続しています…" : "ホストの開始を待っています";
  sheet(`<h2>${esc(t)}</h2><div id="lList">${rows()}</div><p>${w}</p><div class="two"><button class="b" id="no">退室</button><button class="b" id="lTalk">チャット</button></div>`); $("card").dataset.hold = "1";
  $("no").onclick = () => room.close("out"); $("lTalk").onclick = talk; $("lTalk").disabled = room.state === "join";
}
const rows = () => room.people.map((n, i) => `<div class="p"><i style="background:${room.color(n)}"></i>${esc(n)}${i ? "" : "👑"}</div>`).join("");
function people() {
  if (room.state !== "join") remember(); if (room.state === "join" || room.state === "lobby") lobby();
  const on = room.state === "on"; if (room.off && !$("who").classList.contains("off")) toast("接続が切れました。入り直しています…"); $("who").classList.toggle("off", room.off); awake(); $("who").hidden = !on; $("app").classList.toggle("room", on); $("tList").innerHTML = rows();
  const p = room.people; const k = p.length > 3 ? 2 : 3; $("who").innerHTML = p.slice(0, k).map(n => `<i style="background:${room.color(n)}">${esc([...n][0] || "")}</i>`).join("") + (p.length > k ? `<b>+${p.length - k}</b>` : "");
}
function talk() { const t = $("talk"); t.hidden = !t.hidden; if (!t.hidden) { $("who").classList.remove("new"); $("tLog").scrollTop = 1e9; } else $("tText").blur(); }
function heard(who, s) {
  const e = document.createElement("div"), b = document.createElement("b"); b.textContent = who; b.style.color = room.color(who); e.append(b, " " + s); $("tLog").append(e); while ($("tLog").children.length > 200) $("tLog").firstChild.remove(); $("tLog").scrollTop = 1e9;
  if (who !== room.me && !room.off && $("talk").hidden) { $("who").classList.add("new"); toast(`${who}: ${s}`); }
}
$("who").onclick = $("tX").onclick = talk;
// 欄の外を押したら閉じる。押した所の譜面は変えない
addEventListener("pointerdown", e => { if ($("talk").hidden || !$("app").classList.contains("room") || e.target.closest("#talk,#who")) return; e.preventDefault(); e.stopPropagation(); talk(); addEventListener("click", x => { x.stopPropagation(); x.preventDefault(); }, { capture: true, once: true, signal: AbortSignal.timeout(500) }); }, true); $("tOut").onclick = () => room && room.close("out");
$("tSend").onclick = () => { if (room) room.say($("tText").value); $("tText").value = ""; };
$("tText").addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Enter" && !e.isComposing) $("tSend").onclick(); });
const kind = s => (T.courses(`COURSE:${s}\n#START\n#END`)[0] || {}).name;
// seen: doc の元になっている本文。指で動かしている間に届いた分は behind にためて、離してから合わせる
let seen = "", behind = [], late = false, hist = new History(), nos = { course: "", no: [] };
const holding = () => !!drag && drag.moved && (drag.kind === "tail" || drag.kind === "move") || !!onCancel;
const openEnds = q => ["GOGO", "BARLINE"].filter(k => { const l = q.cmds.filter(z => z.name.startsWith(k)); return l.length && /START|OFF/.test(l[l.length - 1].name); });
// 自分の書き換えを部屋へ出す。出せないときは部屋の譜面に戻す
function share(d) {
  const o = room.ot, no = s => { if (s) toast(s); follow(); };
  const list = d === doc ? [] : S.edits(seen, course, doc, d); if (!list) return no("この書き換えは合作では送れません"); if (!list.length) return no();
  let op = S.toOp(seen, list); const q = T.parse(apply(seen, op), course); if (!q || T.build(q) !== T.build(d)) return no("この書き換えは合作では送れません");
  const was = openEnds(T.compile(doc)); if (openEnds(T.compile(d)).some(k => !was.includes(k))) return no("合作では、終わりの無い帯は置けません");
  for (const b of behind) op = transform(op, b)[0];
  if (put(op)) hist.record(op, put.before); follow();
}
function put(op) {
  if (room.off) return toast("接続が切れています。入り直すまで書けません"), false;
  const o = room.ot, before = o.text, after = apply(before, op), [a, b] = S.touched(before, after, op), who = room.holder(a);
  if (who) return toast(`この小節は${who}が書いている最中です`), false;
  if (!room.allowed.has(room.me) && S.needs(before, after)) return toast("この操作には詳細編集の許可が必要です"), false;
  Object.assign(put, { before, after }); room.write(op); room.lock(b); return true;
}
// 戻す・やり直す。自分が書いた分だけ
function roomBack(k) {
  closeAsk(); if (playing) stop(); if (!room.ot || !hist[k].length) return; sel.clear();
  if (hist.stale(k)) { hist.drop(k, room.ot.text); toast("ほかの人が書き直した所なので、戻せません"); return buttons(); }
  const { op } = hist.top(k); if (!put(op)) return; hist[k].pop(); hist.record(op, put.before, k === "undo" ? "redo" : "undo"); follow();
}
// 合作の帯は、押した所から小節の終わりまで。隣も帯なら1本につながる(PC 版と同じ)
function closed(p, w0, name, put) {
  const G = name.startsWith("GOGO"), [ON, OFF] = G ? ["GOGOSTART", "GOGOEND"] : ["BARLINEOFF", "BARLINEON"], on = name === ON === put; grow(p.bi + 2);
  const w1 = c.bars[p.bi].w + c.bars[p.bi].len, E = 1e-9, l = G ? c.gogos : c.hides, was = l.some(z => z.w0 < w0 - E && z.w1 > w0 - E), then = l.some(z => z.w0 < w1 + E && z.w1 > w1 + E), n = c.bars.length;
  let d = doc; for (const z of c.cmds) if ((z.name === ON || z.name === OFF) && z.w > w0 - E && z.w < w1 + E) { const y = T.cmdAt(T.compile(d, n), z.w, z.name); if (y) d = T.eraseCmd(d, y); }
  if (was !== on) d = T.setCmd(d, T.compile(d, n), p, on ? ON : OFF);
  if (then !== on) { const q = T.compile(d, n), m = d.measures; d = q.bars[p.bi].mi === m.length - 1 && !m[m.length - 1].open ? { ...d, tail: [...d.tail, "#" + (then ? ON : OFF)] } : T.setCmd(d, q, { bi: p.bi + 1, a: 0, b: 1 }, then ? ON : OFF); }
  commit(d);
}
// ほかの人の居場所。PC 版と同じく縦の点線と名札で出し、画面の外の人は出さない
function drawHere(X, y, h) {
  if (!room || !room.here.size) return; const tags = [];
  for (const [who, q] of [...room.here].sort((a, b) => a[0] < b[0] ? -1 : 1)) {
    if (q.x == null || q.course != null && q.course !== nos.course) continue; const x = X(q.x); if (x < (mode === "cmd" ? L.lab : 0) || x > L.W) continue;
    g.strokeStyle = g.fillStyle = room.color(who); g.lineWidth = 2; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + h); g.stroke(); g.setLineDash([]);
    g.font = `700 11px ${FONT}`; const w = g.measureText(who).width + 10, l = x + 3 + w > L.W ? x - 3 - w : x + 3; let t = y + 2; while (tags.some(([a, b, z]) => a < l + w && a + z > l && b === t)) t += 18; tags.push([l, t, w]);
    g.beginPath(); g.roundRect(l, t, w, 17, 4); g.fill(); text(who, l + 5, t + 9, 11, "#10141d", "left", 700);
  }
}
// 届くのは1秒に数回なので、間はなめらかに寄せる。動いている間は true
function walk(dt) {
  let busy = false; if (!room) return busy;
  for (const q of room.here.values()) { const s = q.ct + c.offset, p = T.posAt(c, Math.max(0, s)), w = s < 0 ? s * c.bars[0].bpm / 240 : c.bars[p.bi].w + p.p * c.bars[p.bi].len; if (q.x == null || Math.abs(w - q.x) > 2 || Math.abs(w - q.x) < .002) q.x = w; else { q.x += (w - q.x) * (1 - Math.exp(-dt * 12)); busy = true; } }
  return busy;
}
let told = "";
setInterval(() => {
  if (!room || !room.ot) return; room.watch(); if (room.off) { told = ""; return; }
  const bi = at(view).bi, m = c.bars[bi].mi, ct = +((playing ? playing.pos : secW(view)) - c.offset).toFixed(4), pos = nos.from ? nos.from[m < 0 ? nos.from.length - 1 : m] ?? 0 : 0, k = [ct, nos.course, room.people].join("\n");
  if (k !== told) { told = k; room.send({ t: "here", who: room.me, pos, ct, course: nos.course }); }
}, 200);
// 合作の間は画面を消さない。消えた後に戻ったら、繋がっているかを確かめる
let lamp = null;
async function awake() {
  const want = !!room && !document.hidden; if (!want) { const l = lamp; lamp = null; if (l && l.release) l.release().catch(() => { }); return; }
  if (lamp || !navigator.wakeLock) return; lamp = {}; try { const l = await navigator.wakeLock.request("screen"); if (!room) return l.release(); lamp = l; l.addEventListener("release", () => { if (lamp === l) lamp = null; }); } catch (_) { lamp = null; }
}
let hid = 0; document.addEventListener("visibilitychange", () => { if (document.hidden) hid = Date.now(); else if (room && hid && Date.now() - hid > 3000) room.probe(); awake(); });
addEventListener("online", () => room && room.probe());
function drawLocks(X, y, h) {
  if (!room || !room.locks.size) return; const now = Date.now();
  for (const b of c.bars) { const l = b.mi >= 0 && room.locks.get(nos.course + "\n" + nos.no[b.mi]); if (l && l.until > now) box(X(b.w), y, X(b.w + b.len) - X(b.w), h, room.color(l.who) + "38"); }
}
function roomText(ops, first) {
  if (ops) { ops.forEach(o => hist.remote(o)); if (holding()) { behind.push(...ops); late = true; return wake(); } }
  else { hist = new History(); if (holding()) { drag = null; onCancel = null; closeAsk(); } }
  follow(first);
}
// 部屋の譜面が変わった。始めなら自分の譜面をしまって入れ替える
function follow(first) {
  late = false; behind = [];
  if (first) {
    mine = { doc, course, fname, undo, redo, view, song: A.track.bytes && { bytes: A.track.bytes, name: A.track.name } }; songNo++; A.track.bytes = A.track.buf = A.track.peaks = null;
    $("home").hidden = true; undo = []; redo = []; sel.clear(); view = 0; aim = null; course = Math.max(0, T.courses(room.ot.text).findIndex(x => x.name === kind(room.course))); fname = ""; $("sheet").hidden = true;
  }
  let d = T.parse(room.ot.text, course); if (!d && (d = T.parse(room.ot.text, 0))) course = 0; if (!d) return first && toast("#START が見つかりません");
  seen = room.ot.text; nos = S.numbers(seen, course);
  const off = c.offset, bpm = c.bars; use(d); if (first) { val.BPMCHANGE = num(c.bpm0); buttons(); } if (!playing) return;
  // 流している間: 時刻が変わっていなければ、まだ並べていない打音だけ差し替える
  const now = playing.pos, i = T.barAtW(c, view), same = c.offset === off && bpm[i] && Math.abs(bpm[i].sec - c.bars[i].sec) < 1e-6; if (!same) { A.stop(); playing = null; return play(now); }
  playing.q = c.hits = hits(); playing.i = from(playing.q, playing.until ?? now);
}
function seeCourse(k) { if (playing) stop(); course = k; sel.clear(); follow(); }
async function roomSong(bytes, name) {
  const no = ++songNo, at = playing && playing.pos; if (playing) stop(); try { if (!await A.load(bytes, last(c.wave || "") || name) || no !== songNo) return; toast(A.track.name); } catch (_) { if (no === songNo) { A.track.bytes = null; toast("この音源は読めませんでした"); } }
  wake(); if (at) play(at);
}
function ended(why) {
  const had = !!mine; if ((why === "gone" || why === "old") && room) setPasts(pasts().filter(x => x.url !== room.url)); $("talk").hidden = true; $("who").hidden = true; $("app").classList.remove("room"); if (playing) stop();
  if (!had) { room = null; awake(); $("sheet").hidden = true; $("hPast").disabled = !pasts().length; return ENDS[why] && toast(ENDS[why]); }
  // 部屋の譜面は端末に残らないので、しまう前に書き出せるようにする
  sheet(`<h2>${ENDS[why] || "退室しました"}</h2><button class="b" id="eZip">合作の譜面を zip で保存</button><button class="b pri" id="yes">自分の譜面に戻る</button>`); $("card").dataset.hold = "1";
  $("eZip").onclick = () => output(true, () => ended(why)); $("yes").onclick = home;
}
async function home() {
  const m = mine; mine = room = null; awake(); $("sheet").hidden = true; closeAsk(); songNo++; A.track.bytes = A.track.buf = A.track.peaks = null; sel.clear();
  ({ undo, redo, course, fname } = m); view = m.view; aim = null; doc = m.doc; use(doc); val.BPMCHANGE = num(c.bpm0); buttons();
  if (m.song) { const no = songNo; try { if (await A.load(m.song.bytes, m.song.name) && no === songNo) { wake(); await K.put(cur, m.song.bytes, m.song.name); } } catch (_) { } }
}

/* PC で試すとき用 */
addEventListener("keydown", e => {
  if (onKey) { const k = { Backspace: "back", Enter: "ok", Escape: "x" }[e.key] || (/^[\d.]$/.test(e.key) ? e.key : ""); if (k) { e.preventDefault(); return onKey(k); } }
  if (!$("help").hidden || !$("home").hidden || !$("sheet").hidden || !$("ask").hidden && e.target.closest("#ask") || e.ctrlKey && !/^[zy]$/i.test(e.key)) return;
  const f = { arrowleft: () => go(Math.max(0, (aim ?? view) - 1 / grid)), arrowright: () => go((aim ?? view) + 1 / grid), " ": press,
    z: () => e.ctrlKey && back(undo, redo), y: () => e.ctrlKey && back(redo, undo) }[e.key.toLowerCase()];
  if (f) { e.preventDefault(); f(); }
});

let saved = null; try { auto = localStorage.getItem("neotja-web-auto") !== "0"; saved = JSON.parse(localStorage.getItem("neotja-web")); } catch (_) { }
setAuto(auto);
if (saved && saved.id) cur = saved.id; const last0 = !!saved && open(saved.text, saved.course, saved.name || "", true); if (last0) restore(); else { cur = mint(); open(SAMPLE, 0, "", true); raw = true; }
K.only([cur, ...others().map(x => x.id)]).catch(() => { });
/* ---- 起動画面。後ろには前回の譜面をもう開いてあるので、続きからはどけるだけ。曲名は出さない(画面を映していることがある) ---- */
function title(boot) { if (playing) stop(); closeAsk(); if (selOn) setSel(false); flush(); $("hNext").disabled = boot === true && untouched() && !others().length; $("hPast").disabled = !pasts().length; $("home").hidden = false; }
title(true);
$("hNext").onclick = () => { if (others().length) recent(); else $("home").hidden = true; }; $("hNew").onclick = fresh; $("hRoom").onclick = () => enter("new"); $("hPast").onclick = () => enter("past"); $("hHelp").onclick = guide;
$("hOpen").onchange = e => { files([...e.target.files]); e.target.value = ""; };
new ResizeObserver(orient).observe(document.body); addEventListener("orientationchange", () => setTimeout(orient, 200)); orient();
// 試験から中を見るための口
window.neo = { get room() { return room; }, get s() { return { doc, c, view, aim, ppw: ppw(), grid, playing, undo: undo.length, L, brush, auto, rate, turn, mode, pen, val, chips, song: songBox(), selOn, sel: [...sel], clip: clip && clip.items.length, se: A.loaded(), peaks: A.track.peaks && A.track.peaks.length, track: A.track.bytes && [A.track.name, A.track.bytes.byteLength] }; }, text: () => T.build(doc), open: (t, k, n) => open(t, k, n, true), setGrid, files, draw, pack };
// 電波が無くても開けるように(https のときだけ使える)
// 招待リンクから開かれた(#room=部屋の名前/鍵)。入室の窓を出すところまで
function invited() {
  const m = /^#room=([a-z0-9][a-z0-9-]*(?:\/[0-9a-f]{12})?)$/i.exec(location.hash); if (!location.hash.startsWith("#room=")) return;
  history.replaceState(null, "", location.pathname + location.search); if (!m) return toast("招待リンクが正しくありません");
  if (room) return toast("いまのルームを退室してから、もう一度開いてください"); enter("new", "https://negi0128.github.io/NeoTJAEditor/room/#" + m[1].toLowerCase());
}
addEventListener("hashchange", invited); invited();
if ("serviceWorker" in navigator && (location.protocol === "https:" || /[?&]sw\b/.test(location.search))) navigator.serviceWorker.register("sw.js").catch(() => { });
