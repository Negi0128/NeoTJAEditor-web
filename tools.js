// 小節の複製・挿入・削除、あべこべ反転、ハイスピ変換、難易度の追加、TJA校正。PC 版と同じ決まり。画面には触らない
import * as T from "./tja.js";

const bare = l => l.replace(/\/\/.*$/, "").trim();
const cmdOf = l => { const m = l.trim().match(/^#\s*([A-Za-z]+)\s*(.*)$/); return m && [m[1].toUpperCase(), m[2].trim()]; };
const EPS = 1e-9;

/* ---- 小節 a〜b(measures の番号) ---- */
// 片側だけが範囲に入る連打・風船
const halves = (c, a, b) => c.notes.filter(n => n.end && !n.broken && (n.mi >= a && n.mi <= b) !== (n.end.mi >= a && n.end.mi <= b));
// 風船の数は音符に付いて動く。had は元の並び、list は新しい並び
const refill = (doc, c, list) => c.branched || !c.notes.some(n => n.type === "b") ? doc : T.setBalloons(doc, [...list, ...c.balloons.slice(c.notes.filter(n => n.type === "b").length)]);
const counts = (c, f) => c.notes.filter(n => n.type === "b" && f(n)).map(n => n.count);
// 分岐の行は譜面の骨組みなので、小節と一緒に写したり消したりしない
const isBr = k => /^#(BRANCHSTART|BRANCHEND|SECTION|LEVELHOLD|N|E|M)\b/i.test(bare(k.raw));
const shutLast = ms => { const m = ms[ms.length - 1]; if (m && m.open) ms[ms.length - 1] = { ...m, open: false }; return ms; };
export function dupBars(doc, c, a, b) {
  const ms = shutLast(doc.measures.slice()), copy = ms.slice(a, b + 1).map(m => ({ ...m, marks: m.marks.filter(k => !isBr(k)) }));
  const zero = (mi, i) => { const m = copy[mi - a]; m.notes = m.notes.slice(0, i) + "0" + m.notes.slice(i + 1); };
  const cut = halves(c, a, b), lost = new Set(cut);
  for (const n of cut) if (n.mi >= a && n.mi <= b) { zero(n.mi, n.i); for (const z of n.inner || []) if (z.mi <= b) zero(z.mi, z.i); } else zero(n.end.mi, n.end.i);
  ms.splice(b + 1, 0, ...copy);
  return refill({ ...doc, measures: ms }, c, [...counts(c, n => n.mi <= b), ...counts(c, n => n.mi >= a && n.mi <= b && !lost.has(n)), ...counts(c, n => n.mi > b)]);
}
export function delBars(doc, c, a, b) {
  for (;;) { const n = halves(c, a, b)[0]; if (!n) break; doc = T.erase(doc, c, n); c = T.compile(doc); }   // 残る側だけの連打は、後ろの譜面を巻き込むので消す
  const ms = doc.measures.slice(), kept = ms.splice(a, b - a + 1).flatMap(m => m.marks.filter(isBr)).map(k => ({ ...k, i: 0 })); let tail = doc.tail;
  if (kept.length) if (ms[a]) ms[a] = { ...ms[a], marks: [...kept, ...ms[a].marks] }; else tail = [...kept.map(k => k.raw), ...tail];
  return refill({ ...doc, measures: ms, tail }, c, counts(c, n => n.mi < a || n.mi > b));
}
export function insBar(doc, b) {
  const ms = shutLast(doc.measures.slice()), n = (ms[b].notes.match(/\w/g) || []).length || 4;
  ms.splice(b + 1, 0, { notes: "0".repeat(n), marks: [], n0: n, open: false }); return { ...doc, measures: ms };
}

/* ---- あべこべ反転 ---- */
const FLIP = { 1: "2", 2: "1", 3: "4", 4: "3" };
export function flip(doc, notes) {
  const ms = doc.measures.slice(), s = new Map();
  for (const n of notes) { if (!s.has(n.mi)) s.set(n.mi, [...ms[n.mi].notes]); const l = s.get(n.mi); l[n.i] = FLIP[l[n.i]] || l[n.i]; }
  for (const [mi, l] of s) ms[mi] = { ...ms[mi], notes: l.join("") };
  return { ...doc, measures: ms };
}

/* ---- ハイスピ変換。spots(音符か #SCROLL)の所へ、from から to まで時間に沿って直線で変わる #SCROLL を置く ---- */
const isS = raw => (cmdOf(bare(raw)) || [])[0] === "SCROLL";
export const speedAt = (c, z) => c.cmds.reduce((v, x) => x.name === "SCROLL" && x.w <= z.w + EPS && isFinite(parseFloat(x.value)) ? parseFloat(x.value) : v, 1);
// next: 終わりの値を、最後の音符ではなくその次から効かせる。only: 選んだ所のほかの #SCROLL は残す
export function speed(doc, c, spots, from, to, { next = false, only = false } = {}) {
  const at = spots.map(z => z.sec), n = at.length, z0 = spots[0], z1 = spots[n - 1], t0 = at[0], b1 = c.bars.find(b => b.mi === z1.mi);
  const goal = !next ? at[n - 1] : n > 1 ? at[n - 1] * 2 - at[n - 2] : t0 + b1.len * 240 / z1.bpm / z1.N, wide = goal - t0;
  const val = k => (from + (to - from) * (wide <= EPS ? 0 : Math.max(0, Math.min(1, (at[k] - t0) / wide)))).toFixed(3), line = v => "#SCROLL " + parseFloat(v), of = raw => parseFloat(cmdOf(bare(raw))[1]).toFixed(3);
  let cur = c.cmds.reduce((v, x) => x.name === "SCROLL" && x.w < z0.w - EPS && isFinite(parseFloat(x.value)) ? parseFloat(x.value) : v, 1).toFixed(3);
  const less = (a, b) => a.mi - b.mi || a.i - b.i, ms = doc.measures.slice(), lists = new Map(), get = mi => { if (!lists.has(mi)) lists.set(mi, ms[mi].marks.slice()); return lists.get(mi); };
  // 範囲の途中に残っている #SCROLL は変化を断ち切るので外す
  if (!only) for (let mi = z0.mi; mi <= z1.mi; mi++) { const l = get(mi).filter(k => !isS(k.raw) || less({ mi, i: k.i }, z0) <= 0 || less({ mi, i: k.i }, z1) > 0); lists.set(mi, l); }
  spots.forEach((z, k) => {
    const v = val(k); let l = get(z.mi); const old = l.filter(x => x.i === z.i && isS(x.raw)).pop();
    if (old && of(old.raw) === v) { cur = v; return; }
    l = l.filter(x => x.i !== z.i || !isS(x.raw)); let p = l.findIndex(x => x.i > z.i); if (p < 0) p = l.length;
    if (v !== cur) l.splice(p, 0, { i: z.i, raw: line(v) }); cur = v; lists.set(z.mi, l);
  });
  if (next) {                                 // 後ろに譜面があるときだけ、すぐ次から終わりの値にする
    const inside = z1.i + 1 < z1.N, mi = inside ? z1.mi : z1.mi + 1, i = inside ? z1.i + 1 : 0;
    if (mi < ms.length && (inside || ms.slice(mi).some(m => m.notes)) && !get(mi).some(x => x.i === i && isS(x.raw)) && to.toFixed(3) !== cur) { const l = get(mi); let p = l.findIndex(x => x.i >= i); if (p < 0) p = l.length; l.splice(p, 0, { i, raw: line(to) }); }
  }
  for (const [mi, l] of lists) ms[mi] = { ...ms[mi], marks: l };
  return { ...doc, measures: ms };
}

/* ---- 難易度の追加。元のコースから BPM・拍子(と、選んだもの)だけを写し、音符は 0 にする ---- */
export function skeleton(body, more = {}) {
  const keep = new Set(["#BPMCHANGE", "#MEASURE", "#DELAY", ...more.scroll ? ["#SCROLL"] : [], ...more.gogo ? ["#GOGOSTART", "#GOGOEND"] : [], ...more.bar ? ["#BARLINEOFF", "#BARLINEON"] : []]);
  const out = []; let cur = [], inside = false, side = null;
  const flush = () => {
    const any = cur.some(x => typeof x === "number"); while (cur.length && typeof cur[0] === "string") out.push(cur.shift());
    if (!cur.some(x => typeof x === "string")) out.push(any ? "0," : ",");
    else { let n = 0; for (const x of cur) if (typeof x === "number") n += x; else { out.push("0".repeat(n)); n = 0; out.push(x); } out.push("0".repeat(n) + ","); }
    cur = [];
  };
  for (const raw of body) {
    const s = bare(raw); if (!s) continue;
    if (s[0] === "#") {
      const n = s.split(/\s+/)[0].toUpperCase();
      if (n === "#BRANCHSTART") { inside = true; side = null; } else if (n === "#BRANCHEND") { inside = false; side = null; } else if (n === "#N" || n === "#E" || n === "#M") side = n[1];
      else if ((!inside || side === "M") && keep.has(n)) cur.push(s);
      continue;
    }
    if (inside && side !== "M") continue;
    for (const ch of s) if (ch === ",") flush(); else if (/\S/.test(ch)) { if (typeof cur[cur.length - 1] === "number") cur[cur.length - 1]++; else cur.push(1); }
  }
  out.push(...cur.filter(x => typeof x === "string")); return out;
}
// from: 元にするコースの番号(-1 なら空の譜面)
export function addCourse(text, name, level, from, more) {
  let body = ["0,"];
  if (from >= 0) { const q = T.courses(text)[from], l = skeleton(text.split(/\r?\n/).slice(q.start + 1, q.end), more); if (l.length) body = l; }
  const t = text.replace(/\n+$/, "");
  return (t && t + "\n\n") + [`COURSE:${name}`, `LEVEL:${level}`, "BALLOON:", "SCOREINIT:", "SCOREDIFF:", "", "#START", ...body, "#END", ""].join("\n");
}

/* ---- TJA校正。鳴る譜面は変えずに、効かない命令を外して、行と字数をそろえる ---- */
const VAL = new Set(["BPMCHANGE", "SCROLL", "MEASURE"]), SW = { GOGOSTART: ["G", true], GOGOEND: ["G", false], BARLINEOFF: ["B", true], BARLINEON: ["B", false] };
const ORDER = { MEASURE: 0, BPMCHANGE: 1, DELAY: 2, SCROLL: 3, BARLINEOFF: 4, BARLINEON: 4, GOGOSTART: 5, GOGOEND: 5 };
const GRID = { 2: 16, 4: 16, 8: 16, 16: 16, 3: 12, 6: 12, 12: 12, 24: 48, 48: 48, 32: 32 }, WRAP = { 16: 16, 12: 12, 48: 24, 32: 16 };
const isNum = v => /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(v), tidyNum = v => { if (!isNum(v)) return v; const s = (+v).toFixed(6).replace(/0+$/, "").replace(/\.$/, ""); return s === "" || s === "-0" ? "0" : s; };
const norm = (n, v) => { if (n === "MEASURE") { const p = v.replace(/ /g, "").split("/"); return p.length === 2 ? p.map(tidyNum).join("/") : v; } return n === "BPMCHANGE" || n === "SCROLL" || n === "DELAY" ? tidyNum(v) : v; };
const same = (n, a, b) => a != null && b != null && (n === "MEASURE" ? norm(n, a) === norm(n, b) : isNum(a) && isNum(b) ? Math.abs(a - b) < EPS : a.trim() === b.trim());
const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
function cut(body) {                          // 本文 → 小節。分岐の中は行の並びのまま通す
  const out = []; let m = { notes: "", cmds: [], tail: "" }, hold = null;
  for (const line of body) {
    const s = line.trim(), c = cmdOf(line);
    if (c && c[0] === "BRANCHSTART" && !hold) { if (m.notes || m.cmds.length) { out.push({ ...m, open: true }); m = { notes: "", cmds: [], tail: "" }; } hold = []; }
    if (hold) { hold.push(line); if (c && c[0] === "BRANCHEND") { out.push(hold); hold = null; } continue; }
    if (!s) continue;
    if (c || s.startsWith("//")) { m.cmds.push([m.notes.length, s]); continue; }
    const k = s.indexOf("//"), parts = (k < 0 ? s : s.slice(0, k)).replace(/[^0-9A-Za-z,]/g, "").split(","), note = k < 0 ? "" : s.slice(k);
    parts.forEach((p, i) => { m.notes += p; if (i < parts.length - 1) { if (i === parts.length - 2 && !parts[i + 1]) m.tail = note; out.push(m); m = { notes: "", cmds: [], tail: "" }; } });
    if (note && (parts.length < 2 || parts[parts.length - 1])) m.cmds.push([m.notes.length, note]);
  }
  if (hold) out.push(hold); if (m.notes || m.cmds.length) out.push({ ...m, open: true }); return out;
}
function dropDead(list) {
  let st = {}, sw = { G: false, B: false };
  for (const m of list) {
    if (Array.isArray(m)) { st = {}; sw = {}; continue; }
    const last = {}, one = (n, v) => n === "SCROLL" && same(n, v, "1"); m.cmds.forEach(([p, l], i) => { const c = cmdOf(l); if (c && VAL.has(c[0])) last[p + c[0]] = i; });
    const keep = [];
    m.cmds.forEach(([p, l], i) => {
      const c = cmdOf(l); if (!c) return keep.push([p, l]);
      const [n, v] = c;
      if (VAL.has(n)) { if (last[p + n] !== i && !one(n, v)) return; if (same(n, st[n], v) && !one(n, v)) return; st[n] = v; }
      else if (SW[n]) {
        const [kind, want] = SW[n]; if (sw[kind] === want) return; sw[kind] = want;
        if (n !== "GOGOSTART") for (let j = keep.length - 1; j >= 0 && keep[j][0] === p; j--) { const d = cmdOf(keep[j][1]); if (d && SW[d[0]] && SW[d[0]][0] === kind) { keep.splice(j, 1); return; } }
      }
      keep.push([p, l]);
    });
    m.cmds = keep;
  }
}
function regrid(m, met) {
  const L = m.notes.length, blank = !/[^0]/.test(m.notes), inner = m.cmds.some(([p]) => p > 0); m.wrap = 0;
  if (L && blank && !inner) { m.notes = ""; m.cmds = m.cmds.map(([, l]) => [0, l]); return; }
  if (L <= 1 || blank || !met) return;
  let need = L; for (let i = 0; i < L; i++) if (m.notes[i] !== "0") need = gcd(need, i); need = L / need;
  const n = Number(met.n), d = Number(met.d); if (need * d % n) return;
  const g = GRID[need * d / n]; if (!g || g * n % d) return;
  const plain = g * n / d; let want = plain; if (want <= 0) return;
  for (const [p] of m.cmds) if (p > 0 && p < L) { const x = L / gcd(L, p); want = want / gcd(want, x) * x; }
  if (want % need || want > 4096 || want > L && want !== plain) return;
  m.wrap = WRAP[g]; if (want === L) return;
  const s = Array(want).fill("0"); for (let i = 0; i < L; i++) if (m.notes[i] !== "0") s[i * want / L] = m.notes[i];
  m.cmds = m.cmds.map(([p, l]) => [Math.round(p * want / L), l]); m.notes = s.join("");
}
function render(list) {
  const out = [];
  for (const m of list) {
    if (Array.isArray(m)) { out.push(...m); continue; }
    const N = m.notes.length, by = new Map(); for (const [p, l] of m.cmds) { if (!by.has(p)) by.set(p, []); by.get(p).push(l); }
    const rows = (a, b) => { const r = []; while (a < b) { const e = m.wrap ? Math.min(b, a + m.wrap - a % m.wrap) : b; r.push(m.notes.slice(a, e)); a = e; } return r; };
    let at = 0;
    for (const p of [...by.keys()].sort((a, b) => a - b)) {
      if (p > at) { out.push(...rows(at, p)); at = p; }
      out.push(...by.get(p).map((l, i) => { const c = cmdOf(l); return c ? [ORDER[c[0]] ?? 90, i, `#${c[0]} ${norm(...c)}`.trimEnd()] : [99, i, l]; }).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]));
    }
    const r = rows(at, N); if (!m.open) { if (!r.length) r.push(""); r[r.length - 1] += "," + (m.tail && " " + m.tail); } out.push(...r);
  }
  return out;
}
// 鳴り方・見え方を比べられる形で
const shape = d => { const c = T.compile(d), r = x => x, v = z => [z.bpm, z.scroll]; return [c.notes.map(n => [n.type, r(n.sec), ...v(n), n.end && r(n.end.sec), n.count]), c.bars.slice(0, c.written).map(b => [r(b.sec), ...v(b), b.show]), c.gogos.filter(g => g.s1 > g.s0 + EPS).map(g => [r(g.s0), r(Math.min(g.s1, c.bars[c.written] ? c.bars[c.written].sec : g.s1))]), c.cmds.filter(x => x.name === "LYRIC").map(x => [r(x.sec), x.value])]; };
// 足し算の順が変わるぶんの、ごく小さな差だけは同じとみなす
const alike = (a, b) => Array.isArray(a) ? Array.isArray(b) && a.length === b.length && a.every((x, i) => alike(x, b[i])) : typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 1e-4 : a === b;
// 整えた全文。変えるところが無ければ同じ字、鳴り方が変わってしまうなら null
export function tidy(text) {
  const lines = text.split("\n"), out = []; let at = 0;
  for (const q of T.courses(text)) {
    out.push(...lines.slice(at, q.start + 1)); at = q.end;
    const list = cut(lines.slice(q.start + 1, q.end)); dropDead(list);
    let met = T.meter("4/4");
    for (const m of list) {
      if (Array.isArray(m)) continue;
      const ms = m.cmds.map(([p, l]) => { const c = cmdOf(l); return c && c[0] === "MEASURE" && [p, T.meter(c[1])]; }).filter(x => x && x[1]);
      for (const [p, v] of ms) if (!p) met = v; const L = m.notes.length; regrid(m, met); if (L) for (const [p, v] of ms) if (p) met = v;
    }
    out.push(...render(list));
  }
  out.push(...lines.slice(at)); const now = out.join("\n"); if (now === text) return text;
  const n = T.courses(text).length; if (T.courses(now).length !== n) return null;
  for (let k = 0; k < n; k++) if (!alike(shape(T.parse(text, k)), shape(T.parse(now, k)))) return null;
  return now;
}
