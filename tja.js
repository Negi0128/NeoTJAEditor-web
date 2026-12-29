// TJA の読み書きと編集。画面には触らない。
//
// 小節は「書いてある字の並び」と「その間に挟まる行」のまま持つ。位置を整数の
// 刻みへ丸めないので、7連符もストロボの 1/1408 小節もずれず、触っていない
// 小節は元の字のまま書き出せる。編集は写しを作って差し替える(元は変えない)
// ので、履歴は古い doc を取っておくだけで済む。

const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
const lcm = (a, b) => a / gcd(a, b) * b;

export function decode(buf) {
  const b = new Uint8Array(buf);
  const tidy = s => s.replace(/^\uFEFF/, "").replace(/^([ \t]*)＃/gm, "$1#");
  if (b[0] === 0xFF && b[1] === 0xFE) return tidy(new TextDecoder("utf-16le").decode(buf));
  if (b[0] === 0xFE && b[1] === 0xFF) return tidy(new TextDecoder("utf-16be").decode(buf));
  try { return tidy(new TextDecoder("utf-8", { fatal: true }).decode(buf)); }
  catch (_) { return tidy(new TextDecoder("shift_jis").decode(buf)); }
}

const bare = l => l.replace(/\/\/.*$/, "").trim();

const COURSE = { 0: "かんたん", EASY: "かんたん", 1: "ふつう", NORMAL: "ふつう", 2: "むずかしい",
  HARD: "むずかしい", 3: "おに", ONI: "おに", 4: "裏", EDIT: "裏", URA: "裏" };

// 本文のあるコースの一覧 [{name, level, start, end}](start/end は #START と #END の行)
export function courses(text) {
  const lines = text.split(/\r?\n/), out = [];
  let name = "ONI", level = "", start = -1;
  lines.forEach((raw, i) => {
    const l = bare(raw), u = l.toUpperCase();
    if (start < 0) {
      if (u.startsWith("COURSE:")) name = u.slice(7).trim();
      else if (u.startsWith("LEVEL:")) level = l.slice(6).trim();
      else if (/^#START\b/.test(u)) start = i;
    } else if (/^#END\b/.test(u)) {
      out.push({ name: COURSE[name] || name, level, start, end: i }); start = -1;
    }
  });
  if (start >= 0) out.push({ name: COURSE[name] || name, level, start, end: lines.length });
  return out;
}

export function parse(text, index = 0) {
  const c = courses(text)[index];
  if (!c) return null;
  const lines = text.split(/\r?\n/);
  const measures = [];
  let notes = "", marks = [], br = [];
  // br: 何文字目で行を変えて書いてあったか。字数が変わらない限り、書き出すときも同じ所で折る
  const close = open => {
    const m = { notes, marks, n0: Math.max(1, notes.length), open }; if (br.length) m.br = [notes.length, br];
    measures.push(m); notes = ""; marks = []; br = [];
  };
  for (const raw of lines.slice(c.start + 1, c.end)) {
    const l = raw.trim();
    if (l === "" || l[0] === "#" || l.startsWith("//")) { marks.push({ i: notes.length, raw: l }); continue; }
    const cut = l.indexOf("//");
    if (notes && !(marks.length && marks[marks.length - 1].i === notes.length)) br.push(notes.length);
    for (const ch of cut < 0 ? l : l.slice(0, cut)) {
      if (ch === ",") close(false);
      else if (/\S/.test(ch)) notes += ch;
    }
    if (cut >= 0) marks.push({ i: notes.length, raw: l.slice(cut) });
  }
  let tail = [];
  if (notes) close(true); else tail = marks.map(m => m.raw);
  return { pre: lines.slice(0, c.start + 1), measures, tail, post: lines.slice(c.end) };
}

export function build(doc) {
  const out = doc.pre.slice();
  for (const m of doc.measures) {
    let at = 0;
    const br = m.br && m.br[0] === m.notes.length ? m.br[1] : [], fold = to => { for (const b of br) if (b > at && b < to) { out.push(m.notes.slice(at, b)); at = b; } };
    for (const k of m.marks) {
      if (k.i > at) { fold(k.i); out.push(m.notes.slice(at, k.i)); at = k.i; }
      out.push(k.raw);
    }
    fold(m.notes.length);
    out.push(m.notes.slice(at) + (m.open ? "" : ","));
  }
  return out.concat(doc.tail, doc.post).join("\n");
}

// 今のコースに効く見出し
export function heads(doc) {
  const h = {};
  let body = false;
  for (const raw of doc.pre) {
    const l = bare(raw);
    if (/^#START\b/i.test(l)) { body = true; continue; }
    if (/^#END\b/i.test(l)) { body = false; continue; }
    const m = !body && l.match(/^([A-Za-z0-9]+):(.*)$/);
    if (!m) continue;
    const k = m[1].toUpperCase();
    if (k === "COURSE") for (const x of ["BALLOON", "BALLOONNOR", "LEVEL"]) delete h[x];
    h[k] = m[2].trim();
  }
  return h;
}

const CMDS = new Set(["SCROLL", "BPMCHANGE", "MEASURE", "GOGOSTART", "GOGOEND", "BARLINEON", "BARLINEOFF", "LYRIC"]);
const ints = s => String(s || "").split(/[,\s]+/).map(Number).filter(x => x > 0);
const TYPE = { 1: "d", 2: "k", 3: "D", 4: "K", A: "D", B: "K", 5: "r", 6: "R", 7: "b", 9: "b" };
export const isLong = t => t === "r" || t === "R" || t === "b";

// 時刻と並びを出す。分岐は「普通」だけを通す(ほかの系統は字のまま残る)。
//   bars  … 映る小節 {mi, len, w, sec, segs, bpm, scroll, show}
//   w     … 曲頭からの長さ(4/4 の1小節 = 1)。止めている間の並びはこれで決まる
export function compile(doc, until = 0) {
  const h = heads(doc);
  let bpm = parseFloat(h.BPM) || 120, scroll = 1, len = 1, next = null, sec = 0, w = 0, met = "4/4", nmet = "";
  let show = true, active = true, gogo = null, hide = null, open = null, balloon = 0;
  const counts = ints(h.BALLOONNOR || h.BALLOON);
  const bars = [], notes = [], cmds = [], gogos = [], hides = [];
  let branched = false;

  const run = (m, mi) => {
    const N = Math.max(1, m.notes.length), bar = { mi, w, sec, segs: null, len, bpm, scroll, show };
    const segs = [];
    if (next != null) { len = next; met = nmet; next = null; }
    let at = 0, k = 0, opened = false;
    const go = i => { sec += (i - at) / N * len * 240 / bpm; at = i; };
    const start = () => {
      if (opened) return;
      opened = true;
      Object.assign(bar, { len, met, sec, bpm, scroll, show });
      segs.push({ p: 0, sec, bpm });
    };
    const mark = (raw, i, k) => {
      const c = bare(raw).match(/^#([A-Za-z]+)\s*(.*)$/);
      if (!c) return;
      const name = c[1].toUpperCase(), v = parseFloat(c[2]);
      if (name === "BRANCHSTART") { branched = active = true; return; }
      if (name === "BRANCHEND") { active = true; return; }
      if (name === "N" || name === "E" || name === "M") { active = name === "N"; return; }
      if (!active) return;
      if (CMDS.has(name)) cmds.push({ name, value: c[2].trim(), w: w + i / N * len, sec, mi, i, N, k });
      if (name === "MEASURE") {
        const [a, b] = c[2].split("/").map(Number);
        if (a > 0 && b > 0) { if (i === 0) { len = a / b; met = c[2]; } else { next = a / b; nmet = c[2]; } }
      } else if (name === "BPMCHANGE" && v > 0) { bpm = v; if (opened) segs.push({ p: i / N, sec, bpm }); }
      else if (name === "SCROLL" && isFinite(v)) { scroll = v; }
      else if (name === "DELAY" && isFinite(v)) { sec += v; if (opened) segs.push({ p: i / N, sec, bpm }); }
      else if (name === "GOGOSTART") { if (!gogo) gogo = { w0: w + i / N * len, s0: sec }; }
      else if (name === "GOGOEND") { if (gogo) { gogos.push({ ...gogo, w1: w + i / N * len, s1: sec }); gogo = null; } }
      else if (name === "BARLINEOFF") { show = false; if (hide == null) hide = w + i / N * len; }
      else if (name === "BARLINEON") { show = true; if (hide != null) { hides.push({ w0: hide, w1: w + i / N * len }); hide = null; } }
    };
    while (k < m.marks.length && m.marks[k].i === 0) mark(m.marks[k].raw, 0, k++);
    if (!active) return;
    start();
    for (let i = 0; i <= m.notes.length; i++) {
      while (k < m.marks.length && m.marks[k].i === i) { go(i); mark(m.marks[k].raw, i, k++); }
      const ch = m.notes[i];
      if (ch === undefined || ch === "0") continue;
      go(i);
      const pos = { mi, i, N, w: w + i / N * len, sec, bpm, scroll };
      if (ch === "8") { if (open) { open.end = pos; open = null; } continue; }
      const type = TYPE[ch];
      if (!type) continue;
      if (open && isLong(type)) { (open.inner = open.inner || []).push(pos); continue; }   // 連打の途中の 5・7・9 は効かない
      const n = { ...pos, type, end: null };
      if (type === "b") { n.count = counts[balloon] || 5; n.bi = balloon++; }
      if (isLong(type)) open = n;
      notes.push(n);
    }
    go(N);
    bar.segs = segs;
    bars.push(bar);
    w += len;
  };

  doc.measures.forEach(run);
  if (open) { open.end = { w: open.w, sec: open.sec }; open.broken = true; }
  const written = bars.length, end = w;
  // 書いてある所の後ろも、空の小節として続ける(置いたときに本物になる)
  if (next != null) { len = next; met = nmet; next = null; }
  const pad = [];                             // 本物にするとき、頭に足す行
  if (len < 1 / 4) { len = 1; met = "4/4"; pad.push("#MEASURE 4/4"); }
  // #END の手前に溜まっている行も効かせる(mi は -1、k は tail の番号)
  if (doc.tail.length) run({ notes: "", marks: doc.tail.map(raw => ({ i: 0, raw })) }, -1);
  if (!active) { active = true; pad.push("#BRANCHEND"); }
  while (bars.length < Math.max(until, written + 8) || sec < 10) run({ notes: "", marks: [] }, -1);
  if (gogo) gogos.push({ ...gogo, w1: w, s1: sec });
  if (hide != null) hides.push({ w0: hide, w1: w });
  return { bars, notes, cmds, gogos, hides, pad, bpm0: parseFloat(h.BPM) || 120, written, endW: end, branched, balloons: counts,
    offset: parseFloat(h.OFFSET) || 0, title: h.TITLE || "", subtitle: (h.SUBTITLE || "").replace(/^(--|\+\+)/, "").trim(), level: h.LEVEL || "", course: COURSE[(h.COURSE || "ONI").toUpperCase()] || h.COURSE, wave: h.WAVE || "" };
}

const last = (a, v, key) => { let lo = 0, hi = a.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m][key] <= v) lo = m; else hi = m - 1; } return lo; };
export const barAtSec = (c, s) => last(c.bars, s, "sec");
export const barAtW = (c, w) => last(c.bars, w, "w");
export function secAt(c, bi, p) {
  const b = c.bars[bi];
  let s = b.segs[0];
  for (const x of b.segs) if (x.p <= p + 1e-12) s = x;
  return s.sec + (p - s.p) * b.len * 240 / s.bpm;
}
export function posAt(c, sec) {
  const bi = barAtSec(c, sec), b = c.bars[bi];
  let s = b.segs[0];
  for (const x of b.segs) if (x.sec <= sec + 1e-12) s = x;
  return { bi, p: Math.max(0, Math.min(1, s.p + (sec - s.sec) * s.bpm / 240 / b.len)) };
}

/* ---- 編集。位置は (小節 mi, 分数 a/b)。新しい doc を返す ---- */

function widen(m, b) {
  const src = m.notes || "0", N = src.length, L = lcm(N, b), f = L / N;
  if (f === 1) return { ...m, notes: src };
  return { ...m, notes: [...src].map(ch => ch + "0".repeat(f - 1)).join(""),
    marks: m.marks.map(k => ({ ...k, i: k.i * f })) };
}
// 要らなくなった細かさを畳む。元から書いてあった分割より粗くはしない。
function narrow(m) {
  const L = m.notes.length;
  let g = L;
  for (let i = 1; i < L; i++) if (m.notes[i] !== "0") g = gcd(g, i);
  for (const k of m.marks) g = gcd(g, k.i);
  g = gcd(g, L / m.n0);
  if (g <= 1) return m;
  let s = "";
  for (let i = 0; i < L; i += g) s += m.notes[i];
  return { ...m, notes: s, marks: m.marks.map(k => ({ ...k, i: k.i / g })) };
}
function put(doc, mi, a, b, ch) {
  const g = gcd(a, b) || 1, m = widen(doc.measures[mi], b / g), i = m.notes.length * a / b;
  const ms = doc.measures.slice();
  ms[mi] = narrow({ ...m, notes: m.notes.slice(0, i) + ch + m.notes.slice(i + 1) });
  return { ...doc, measures: ms };
}
// 映っている小節 bi を本物にして、その mi を返す
function solid(doc, c, bi) {
  if (c.bars[bi].mi >= 0) return { doc, mi: c.bars[bi].mi };
  const ms = doc.measures.slice();
  if (ms.length && ms[ms.length - 1].open) ms[ms.length - 1] = { ...ms[ms.length - 1], open: false };
  // #END の手前に溜まっていた行は、足した小節の頭へ付く(元と同じ並び)
  let marks = [...doc.tail, ...c.pad].map(raw => ({ i: 0, raw }));
  for (let k = c.written; k <= bi; k++) { ms.push({ notes: "0", marks, n0: 1, open: false }); marks = []; }
  return { doc: { ...doc, measures: ms, tail: [] }, mi: ms.length - 1 };
}
export function setBalloons(doc, list) {
  const pre = doc.pre.slice(), key = heads(doc).BALLOONNOR ? "BALLOONNOR" : "BALLOON", at = new RegExp(`^${key}:`, "i");
  let from = pre.length - 1;
  for (let i = pre.length - 2; i >= 0 && !/^#END\b/i.test(bare(pre[i])); i--) {
    from = i;
    if (at.test(bare(pre[i]))) { pre[i] = key + ":" + list.join(","); return { ...doc, pre }; }
    if (/^COURSE:/i.test(bare(pre[i]))) break;
  }
  pre.splice(/^COURSE:/i.test(bare(pre[from])) ? from + 1 : pre.length - 1, 0, "BALLOON:" + list.join(","));
  return { ...doc, pre };
}

const EPS = 1e-9;
export const noteAt = (c, w) => c.notes.find(n => Math.abs(n.w - w) < EPS);
export const longOver = (c, w) => c.notes.find(n => n.end && w > n.w + EPS && w <= n.end.w + EPS);

// 途中に書いてある、効いていない頭。残すと、連打を消したり縮めたりしたときに生き返る
const clean = (doc, n) => (n.inner || []).reduce((d, z) => put(d, z.mi, z.i, z.N, "0"), doc);
export function erase(doc, c, n) {
  doc = put(clean(doc, n), n.mi, n.i, n.N, "0");
  if (n.end && !n.broken) {
    // 頭を消して分割が畳まれても、分数で指すのでずれない
    doc = put(doc, n.end.mi, n.end.i, n.end.N, "0");
  }
  if (n.bi != null && !c.branched) doc = setBalloons(doc, c.balloons.filter((_, i) => i !== n.bi));
  return doc;
}

// 連打・風船の終わりだけを to へ動かす
export function moveEnd(doc, c, n, to) {
  const s = solid(put(clean(doc, n), n.end.mi, n.end.i, n.end.N, "0"), c, to.bi);
  return put(s.doc, s.mi, to.a, to.b, "8");
}
export function setCount(doc, c, n, count) {
  const list = c.balloons.slice();
  while (list.length <= n.bi) list.push(5);
  list[n.bi] = count;
  return setBalloons(doc, list);
}

const CH = { d: "1", k: "2", D: "3", K: "4", r: "5", R: "6", b: "7" };
// at = {bi, a, b}(小節 bi の a/b)
export function place(doc, c, at, type) {
  const s = solid(doc, c, at.bi);
  return put(s.doc, s.mi, at.a, at.b, CH[type]);
}
export function placeLong(doc, c, from, to, type, count) {
  const w = x => c.bars[x.bi].w + x.a / x.b * c.bars[x.bi].len, w0 = w(from), w1 = w(to);
  for (;;) {                                  // 間にある音符は連打に置き換わる
    const hit = c.notes.find(n => n.w >= w0 - EPS && n.w <= w1 + EPS);
    if (!hit) break;
    doc = erase(doc, c, hit); c = compile(doc, c.bars.length);
  }
  const bi = c.notes.filter(n => n.type === "b" && n.w < w0).length;
  const e = solid(doc, c, to.bi);
  doc = put(e.doc, e.mi, to.a, to.b, "8");
  c = compile(doc, c.bars.length);
  doc = put(doc, c.bars[from.bi].mi, from.a, from.b, CH[type]);
  if (type === "b") {
    const list = c.balloons.slice();
    while (list.length < bi) list.push(5);
    list.splice(bi, 0, count);
    doc = setBalloons(doc, list);
  }
  return doc;
}

/* ---- 命令。cmd は compile の cmds の1つ ---- */
const line = (name, value, old = "") => {
  const s = value === "" || value == null ? "#" + name : `#${name} ${value}`, k = old.indexOf("//");
  return k < 0 ? s : s + " " + old.slice(k);
};
const nameOf = raw => (bare(raw).match(/^#([A-Za-z]+)/) || [])[1]?.toUpperCase();
function setMarks(doc, mi, f) {
  if (mi < 0) return { ...doc, tail: f(doc.tail.map(raw => ({ i: 0, raw }))).map(x => x.raw) };
  const ms = doc.measures.slice(); ms[mi] = narrow({ ...ms[mi], marks: f(ms[mi].marks) }); return { ...doc, measures: ms }; }
export const cmdAt = (c, w, name) => c.cmds.find(x => x.name === name && Math.abs(x.w - w) < EPS);
// 同じ所に同じ命令があれば値だけ替える
export function setCmd(doc, c, at, name, value) {
  const w = c.bars[at.bi].w + at.a / at.b * c.bars[at.bi].len, old = cmdAt(c, w, name);
  if (old) return changeCmd(doc, old, value);
  const s = solid(doc, c, at.bi), ms = s.doc.measures.slice();
  ms[s.mi] = mark(ms[s.mi], at, name, line(name, value));
  return { ...s.doc, measures: ms };
}
// 小節 m の a/b に命令の行を挟む
function mark(m, { a, b }, name, raw) {
  m = widen(m, b / (gcd(a, b) || 1)); const i = m.notes.length * a / b, list = m.marks;
  // 終わりの印は同じ所のほかの命令より先に(終わって、また始まる)。分岐の行よりは後ろ
  let k = list.findIndex(x => x.i > i); if (k < 0) k = list.length;
  if (name === "GOGOEND" || name === "BARLINEON") while (k > 0 && list[k - 1].i === i && CMDS.has(nameOf(list[k - 1].raw))) k--;
  return narrow({ ...m, marks: [...list.slice(0, k), { i, raw }, ...list.slice(k)] });
}
export const changeCmd = (doc, cmd, value) => setMarks(doc, cmd.mi, l => l.map((x, k) => k === cmd.k ? { ...x, raw: line(cmd.name, value, x.raw) } : x));
export const eraseCmd = (doc, cmd) => setMarks(doc, cmd.mi, l => l.filter((_, k) => k !== cmd.k));

/* ---- 拍子。音符と命令の位置は1つも動かさず、小節線だけを引き直す(Neo と同じ) ---- */
const abs = x => x < 0n ? -x : x;
const G = (a, b) => { a = abs(a); while (b) [a, b] = [b, a % b]; return a || 1n; };
const F = (n, d) => { const g = G(n, d); return { n: n / g, d: d / g }; };
const add = (x, y) => F(x.n * y.d + y.n * x.d, x.d * y.d), sub = (x, y) => F(x.n * y.d - y.n * x.d, x.d * y.d);
const mul = (x, y) => F(x.n * y.n, x.d * y.d), div = (x, y) => F(x.n * y.d, x.d * y.n), lt = (x, y) => x.n * y.d < y.n * x.d;
export function meter(s) {
  const m = String(s).replace(/\s/g, "").match(/^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const big = x => { const [a, b = ""] = x.split("."); return F(BigInt(a + b), 10n ** BigInt(b.length)); }, a = big(m[1]), b = big(m[2]);
  return a.n > 0n && b.n > 0n ? div(a, b) : null;
}
// 小節ごとの長さ(4/4 = 1)
function lengths(doc) {
  let len = F(1n, 1n), next = null; const out = [];
  for (const m of doc.measures) {
    if (next) { len = next; next = null; }
    for (const k of m.marks) if (nameOf(k.raw) === "MEASURE") { const v = meter(bare(k.raw).slice(8)); if (v) { if (k.i === 0) len = v; else next = v; } }
    out.push(len);
  }
  return { out, next };
}
// 小節 bi から value(null なら、そこにある拍子を消す)。次に拍子が書いてある小節の手前まで組み直す
export function setMeasure(doc, c, bi, value) {
  if (c.branched) return null;
  const s = solid(doc, c, bi), mi = s.mi; doc = s.doc;
  const old = lengths(doc).out, isM = k => nameOf(k.raw) === "MEASURE", head = k => isM(k) && k.i === 0;
  const len = value == null ? mi ? old[mi - 1] : F(1n, 1n) : meter(value);
  if (!len) return null;
  let e = mi, cut = false;                    // e: 手を付けない最初の小節
  for (; e < doc.measures.length; e++) {
    const mk = doc.measures[e].marks;
    if (e > mi && mk.some(head)) { cut = true; break; }
    if (mk.some(k => isM(k) && k.i > 0)) { if (e === mi) return null; cut = true; break; }
  }
  const items = [], dens = []; let at = F(0n, 1n);
  for (let k = mi; k < e; k++) {
    const m = doc.measures[k], N = BigInt(Math.max(1, m.notes.length)), pos = i => add(at, mul(old[k], F(BigInt(i), N)));
    let j = 0;
    for (let i = 0; i <= m.notes.length; i++) {
      for (; j < m.marks.length && m.marks[j].i === i; j++) if (!(k === mi && head(m.marks[j]))) items.push({ p: pos(i), raw: m.marks[j].raw });
      if (i < m.notes.length && m.notes[i] !== "0") items.push({ p: pos(i), ch: m.notes[i] });
    }
    const end = add(at, old[k]); dens.push({ a: at, b: end, v: div(F(N, 1n), old[k]) }); at = end;
  }
  if (!cut) for (const raw of doc.tail) items.push({ p: at, raw });
  const total = at, out = []; let p = F(0n, 1n), q = 0, dq = 0;
  while (lt(p, total)) {
    let span = len, end = add(p, len), marks = [];
    if (cut && lt(total, end)) { end = total; span = sub(total, p); marks.push({ i: 0, raw: line("MEASURE", `${span.n}/${span.d}`) }); }
    else if (!out.length && value != null) marks.push({ i: 0, raw: line("MEASURE", value) });
    const take = []; while (q < items.length && lt(items[q].p, end)) { const x = items[q++]; take.push({ ...x, f: div(sub(x.p, p), span) }); }
    let N = 1n; for (const x of take) { N = N / G(N, x.f.d) * x.f.d; if (N > 262144n) return null; }
    while (dq < dens.length && !lt(p, dens[dq].b)) dq++;
    let v = F(0n, 1n); for (let k = dq; k < dens.length && lt(dens[k].a, end); k++) if (lt(v, dens[k].v)) v = dens[k].v;
    v = mul(v, span); if (take.some(x => x.ch) && v.d === 1n && v.n > 0n) { const M = N / G(N, v.n) * v.n; if (M <= 262144n) N = M; }
    const chars = Array(Number(N)).fill("0");
    for (const x of take) { const i = Number(x.f.n * (N / x.f.d)); if (x.ch) chars[i] = x.ch; else marks.push({ i, raw: x.raw }); }
    out.push({ notes: chars.join(""), marks, n0: Number(N), open: false }); p = end;
  }
  const rest = items.slice(q).map(x => x.raw), ms = [...doc.measures.slice(0, mi), ...out, ...doc.measures.slice(e)];
  let tail = doc.tail;
  if (e < doc.measures.length) {              // 手を付けない側は、元の長さのまま始まる
    const m = ms[mi + out.length], keep = m.marks.some(head) ? [] : [{ i: 0, raw: line("MEASURE", `${old[e].n}/${old[e].d}`) }];
    ms[mi + out.length] = { ...m, marks: [...rest.map(raw => ({ i: 0, raw })), ...keep, ...m.marks] };
  } else tail = rest;
  return { ...doc, measures: ms, tail };
}

/* ---- 見出し ---- */
export function setHead(doc, key, value) {
  const pre = doc.pre.slice(), own = /^(COURSE|LEVEL)$/.test(key), at = new RegExp(`^\\s*${key}:`, "i");
  let body = false, hit = -1, course = -1;
  pre.forEach((raw, i) => {
    const l = bare(raw);
    if (/^#START\b/i.test(l)) body = true; else if (/^#END\b/i.test(l)) { body = false; if (own) hit = -1; }
    else if (!body) { if (/^COURSE:/i.test(l)) { course = i; if (key === "LEVEL") hit = -1; } if (at.test(raw)) hit = i; }
  });
  if (hit >= 0) pre[hit] = `${key}:${value}`; else pre.splice(own ? key === "LEVEL" && course >= 0 ? course + 1 : pre.length - 1 : 0, 0, `${key}:${value}`);
  return { ...doc, pre };
}

/* ---- 音符の下の字(ド・ドン・カ・カッ・コ)。Neo の se_text.py と同じ決まり ---- */
export function captions(notes) {
  const N = notes.length, out = [], E = 1e-6, B = 4 / 192, INF = Infinity;
  let chain = [], alt = true, step = 0, from = 0;
  const gap = (o, td, cap) => o ? Math.min(cap, Math.abs(o.scroll)) * o.bpm / 60 * td : INF;
  for (let i = 0; i < N; i++) {
    const p = notes[i - 1], n = notes[i], x = notes[i + 1], y = notes[i + 2];
    const tp = p ? n.sec - p.sec : INF, tx = x ? x.sec - n.sec : INF, ty = y ? y.sec - x.sec : INF, vx = gap(x, tx, 1);
    const sparse = tx >= tp + E, dense = ty <= tx - E, tight = gap(p, tp, INF) <= 1 / 4 - B || vx <= 1 / 3 - B;
    const wide = !tight && (sparse || dense || vx >= 1 / 2 + B);
    if (alt) {
      if (n.type === "d" && !chain.length) { step = tx; from = n.sec; chain.push(i); }
      else if (n.type === "d" && Math.abs(tp - step) < E && Math.abs(from - n.sec) < .5 + E) chain.push(i);
      else { alt = false; chain = []; }
    }
    if (sparse || dense) {
      if (sparse && alt && !tight && chain.length % 2 && Math.abs(from - n.sec) < .5 + E) chain.forEach((k, j) => { if (j % 2) out[k] = "コ"; });
      chain = []; alt = dense;
    }
    out[i] = n.type === "d" ? wide ? "ドン" : "ド" : n.type === "k" ? wide ? "カッ" : "カ" : n.type === "D" ? "ドン" : n.type === "K" ? "カッ" : n.type === "b" ? "ふうせん" : "れんだ";
  }
  return out;
}

/* ---- まとめて動かす・写す。位置は曲頭からの分数で持つので、何度動かしてもずれない ---- */
function ruler(c) {
  if (!c.exact) { const S = [], len = [], mi = new Map(); let p = F(0n, 1n), was = "", l = null;
    c.bars.forEach((b, i) => { if (b.met !== was || !l) { l = meter(b.met) || F(1n, 1n); was = b.met; } S.push(p); len.push(l); if (b.mi >= 0) mi.set(b.mi, i); p = add(p, l); });
    c.exact = { S, len, mi }; }
  return c.exact;
}
export const place0 = (c, p) => { const x = ruler(c); return add(x.S[p.bi], mul(x.len[p.bi], F(BigInt(p.a), BigInt(p.b)))); };
const spot = (c, z) => place0(c, { bi: z.mi < 0 ? c.written : ruler(c).mi.get(z.mi), a: z.i, b: z.N });
const real = p => Number(p.n) / Number(p.d);
export const minus = (a, b) => sub(a, b), less = (a, b) => lt(a, b), zero = F(0n, 1n), wide = real;
// 選んだものを、位置(p, 連打は終わりの e も)付きの写しにする
export function pick(doc, c, notes, cmds) {
  return [...notes.map(n => ({ type: n.type, count: n.count, p: spot(c, n), e: n.end && !n.broken ? spot(c, n.end) : null })),
    ...cmds.map(x => ({ name: x.name, raw: x.mi < 0 ? doc.tail[x.k] : doc.measures[x.mi].marks[x.k].raw, p: spot(c, x) }))];
}
export const shift = (items, d) => items.map(x => ({ ...x, p: add(x.p, d), e: x.e && add(x.e, d) }));
// notes と cmds を消して items を置く。だめなら、わけを字で返す
export function transplant(doc, c, notes, cmds, items) {
  const far = items.reduce((m, x) => Math.max(m, real(x.e || x.p)), 0);
  while (c.bars[c.bars.length - 1].w <= far + EPS) c = compile(doc, c.bars.length * 2);
  if (items.some(x => x.p.n < 0n)) return "曲の頭より前には置けません";
  const goneN = new Set(notes), goneC = new Set(cmds), key = w => w.toFixed(8);
  const rest = c.notes.filter(n => !goneN.has(n)), longs = rest.filter(n => n.end && !n.broken), inN = items.filter(x => x.type), inC = items.filter(x => x.name);
  const from = (a, w) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m].w < w) lo = m + 1; else hi = m; } return lo; };
  for (const x of inN) {
    const w = real(x.p), e = x.e ? real(x.e) : w, l = longs[from(longs, w - EPS) - 1], k = from(rest, w - EPS);
    if (l && l.end.w >= w - EPS) return "連打や風船と重なるので置けません";
    const same = rest[k] && rest[k].w <= w + EPS ? rest[k] : null; if (same) goneN.add(same);     // 同じ所の音符とは入れ替わる
    const nx = rest[k + (same ? 1 : 0)]; if (x.e && nx && nx.w <= e + EPS) return "ほかの音符と重なるので置けません";
  }
  const names = new Set(inC.map(x => x.name + key(real(x.p)))); for (const x of c.cmds) if (names.has(x.name + key(x.w))) goneC.add(x);
  const balls = [...goneN].some(n => n.type === "b") || inN.some(x => x.type === "b");
  if (balls && c.branched) return "分岐のある譜面の風船は、まだ直せません";
  const counts = new Map([...rest.filter(n => n.type === "b" && !goneN.has(n)).map(n => [key(n.w), n.count]), ...inN.filter(x => x.type === "b").map(x => [key(real(x.p)), x.count])]);

  let ms = doc.measures.slice(), tail = doc.tail;
  const set = (mi, a, b, ch) => { const g = gcd(a, b) || 1, m = widen(ms[mi], b / g), i = m.notes.length * a / b; ms[mi] = narrow({ ...m, notes: m.notes.slice(0, i) + ch + m.notes.slice(i + 1) }); };
  for (const n of goneN) { set(n.mi, n.i, n.N, "0"); for (const z of n.inner || []) set(z.mi, z.i, z.N, "0"); if (n.end && !n.broken) set(n.end.mi, n.end.i, n.end.N, "0"); }
  const cut = new Map(); for (const x of goneC) { if (!cut.has(x.mi)) cut.set(x.mi, new Set()); cut.get(x.mi).add(x.k); }
  for (const [mi, ks] of cut) if (mi < 0) tail = tail.filter((_, k) => !ks.has(k)); else ms[mi] = narrow({ ...ms[mi], marks: ms[mi].marks.filter((_, k) => !ks.has(k)) });
  doc = { ...doc, measures: ms, tail };

  const R = ruler(c), find = p => {
    let bi = barAtW(c, real(p) + EPS); while (bi > 0 && lt(p, R.S[bi])) bi--; while (bi + 1 < R.S.length && !lt(p, R.S[bi + 1])) bi++;
    const f = div(sub(p, R.S[bi]), R.len[bi]); return { bi, a: Number(f.n), b: Number(f.d) };
  };
  const at = items.map(x => ({ x, p: find(x.p), e: x.e && find(x.e) })), top = at.reduce((m, z) => Math.max(m, z.p.bi, z.e ? z.e.bi : 0), 0);
  const s = items.length ? solid(doc, c, top) : { doc, mi: 0 }; doc = s.doc; ms = doc.measures.slice();
  const home = bi => c.bars[bi].mi >= 0 ? c.bars[bi].mi : s.mi - (top - bi);
  for (const z of at) for (const p of [z.p, z.e]) if (p && (p.b > 262144 || lcm(ms[home(p.bi)].notes.length || 1, p.b) > 262144)) return "ここへは細かすぎて置けません";
  for (const { x, p, e } of at) {
    const mi = home(p.bi);
    if (x.type) { set(mi, p.a, p.b, CH[x.type]); if (e) set(home(e.bi), e.a, e.b, "8"); } else ms[mi] = mark(ms[mi], p, x.name, x.raw);
  }
  doc = { ...doc, measures: ms };
  if (balls) { const d = compile(doc, 0), had = c.notes.filter(n => n.type === "b").length; doc = setBalloons(doc, [...d.notes.filter(n => n.type === "b").map(n => counts.get(key(n.w)) ?? n.count), ...c.balloons.slice(had)]); }
  return doc;
}
