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
  let notes = "", marks = [];
  const close = open => {
    measures.push({ notes, marks, n0: Math.max(1, notes.length), open });
    notes = ""; marks = [];
  };
  for (const raw of lines.slice(c.start + 1, c.end)) {
    const l = raw.trim();
    if (l === "" || l[0] === "#" || l.startsWith("//")) { marks.push({ i: notes.length, raw: l }); continue; }
    const cut = l.indexOf("//");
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
    for (const k of m.marks) {
      if (k.i > at) { out.push(m.notes.slice(at, k.i)); at = k.i; }
      out.push(k.raw);
    }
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

const ints = s => String(s || "").split(/[,\s]+/).map(Number).filter(x => x > 0);
const TYPE = { 1: "d", 2: "k", 3: "D", 4: "K", A: "D", B: "K", 5: "r", 6: "R", 7: "b", 9: "b" };
export const isLong = t => t === "r" || t === "R" || t === "b";

// 時刻と並びを出す。分岐は「普通」だけを通す(ほかの系統は字のまま残る)。
//   bars  … 映る小節 {mi, len, w, sec, segs, bpm, scroll, show}
//   w     … 曲頭からの長さ(4/4 の1小節 = 1)。止めている間の並びはこれで決まる
export function compile(doc, until = 0) {
  const h = heads(doc);
  let bpm = parseFloat(h.BPM) || 120, scroll = 1, len = 1, next = null, sec = 0, w = 0;
  let show = true, active = true, gogo = null, open = null, balloon = 0;
  const counts = ints(h.BALLOONNOR || h.BALLOON);
  const bars = [], notes = [], tags = [], gogos = [];
  let branched = false;

  const run = (m, mi) => {
    const N = Math.max(1, m.notes.length), bar = { mi, w, sec, segs: null, len, bpm, scroll, show };
    const segs = [];
    if (next != null) { len = next; next = null; }
    let at = 0, k = 0, opened = false;
    const go = i => { sec += (i - at) / N * len * 240 / bpm; at = i; };
    const start = () => {
      if (opened) return;
      opened = true;
      Object.assign(bar, { len, sec, bpm, scroll, show });
      segs.push({ p: 0, sec, bpm });
    };
    const mark = (raw, i) => {
      const c = bare(raw).match(/^#([A-Za-z]+)\s*(.*)$/);
      if (!c) return;
      const name = c[1].toUpperCase(), v = parseFloat(c[2]);
      if (name === "BRANCHSTART") { branched = active = true; return; }
      if (name === "BRANCHEND") { active = true; return; }
      if (name === "N" || name === "E" || name === "M") { active = name === "N"; return; }
      if (!active) return;
      const tag = (kind, text) => tags.push({ kind, text, w: w + i / N * len });
      if (name === "MEASURE") {
        const [a, b] = c[2].split("/").map(Number);
        if (a > 0 && b > 0) { if (i === 0) len = a / b; else next = a / b; tag("bpm", c[2].trim()); }
      } else if (name === "BPMCHANGE" && v > 0) { bpm = v; if (opened) segs.push({ p: i / N, sec, bpm }); tag("bpm", "BPM " + v); }
      else if (name === "SCROLL" && isFinite(v)) { scroll = v; tag("scroll", String(v)); }
      else if (name === "DELAY" && isFinite(v)) { sec += v; if (opened) segs.push({ p: i / N, sec, bpm }); }
      else if (name === "GOGOSTART") { if (!gogo) gogo = { w0: w + i / N * len, s0: sec }; }
      else if (name === "GOGOEND") { if (gogo) { gogos.push({ ...gogo, w1: w + i / N * len, s1: sec }); gogo = null; } }
      else if (name === "BARLINEOFF") show = false;
      else if (name === "BARLINEON") show = true;
    };
    while (k < m.marks.length && m.marks[k].i === 0) mark(m.marks[k++].raw, 0);
    if (!active) return;
    start();
    for (let i = 0; i <= m.notes.length; i++) {
      while (k < m.marks.length && m.marks[k].i === i) { go(i); mark(m.marks[k++].raw, i); }
      const ch = m.notes[i];
      if (ch === undefined || ch === "0") continue;
      go(i);
      const pos = { mi, i, N, w: w + i / N * len, sec };
      if (ch === "8") { if (open) { open.end = pos; open = null; } continue; }
      const type = TYPE[ch];
      if (!type || (open && isLong(type))) continue;
      const n = { ...pos, type, bpm, scroll, end: null };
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
  active = true;
  const written = bars.length, end = w;
  // 書いてある所の後ろも、空の小節として続ける(置いたときに本物になる)
  if (next != null) { len = next; next = null; }
  len = Math.max(len, 1 / 4);
  while (bars.length < Math.max(until, written + 8) || sec < 10) run({ notes: "", marks: [] }, -1);
  if (gogo) gogos.push({ ...gogo, w1: w, s1: sec });
  if (!tags.some(t => t.w === 0 && t.text.startsWith("BPM"))) tags.unshift({ kind: "bpm", text: "BPM " + bars[0].bpm, w: 0 });
  return { bars, notes, tags, gogos, written, endW: end, branched, balloons: counts,
    offset: parseFloat(h.OFFSET) || 0, title: h.TITLE || "", wave: h.WAVE || "" };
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
  let marks = doc.tail.map(raw => ({ i: 0, raw }));
  for (let k = c.written; k <= bi; k++) { ms.push({ notes: "0", marks, n0: 1, open: false }); marks = []; }
  return { doc: { ...doc, measures: ms, tail: [] }, mi: ms.length - 1 };
}
function setBalloons(doc, list) {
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

export function erase(doc, c, n) {
  doc = put(doc, n.mi, n.i, n.N, "0");
  if (n.end && !n.broken) {
    // 頭を消して分割が畳まれても、分数で指すのでずれない
    doc = put(doc, n.end.mi, n.end.i, n.end.N, "0");
  }
  if (n.bi != null && !c.branched) doc = setBalloons(doc, c.balloons.filter((_, i) => i !== n.bi));
  return doc;
}

// 連打・風船の終わりだけを to へ動かす
export function moveEnd(doc, c, n, to) {
  const s = solid(put(doc, n.end.mi, n.end.i, n.end.N, "0"), c, to.bi);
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
