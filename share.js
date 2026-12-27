// 合作で、書き換えを「本文のどこをどう変えたか」にする。ほかの小節の書き方(改行や字下げ)には触らない
import * as T from "./tja.js";
import { size } from "./ot.js";
const low = c => c >= 0xDC00 && c < 0xE000;
// a → b の、違う所だけ。絵文字の途中では切らない
function trim(pos, a, b) {
  let i = 0, j = 0; const n = Math.min(a.length, b.length); while (i < n && a[i] === b[i]) i++; while (j < n - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  if (i && (low(a.charCodeAt(i)) || low(b.charCodeAt(i)))) i--; if (j && (low(a.charCodeAt(a.length - j)) || low(b.charCodeAt(b.length - j)))) j--;
  return { pos: pos + i, rm: a.length - i - j, ins: b.slice(i, b.length - j) };
}
const one = m => T.build({ pre: [], measures: [m], tail: [], post: [] });
// 小節ごとの、本文での [始まり, 終わり]。最後の1つは、最後の小節から #END まで
function spans(text, k) {
  const lines = text.split("\n"), q = T.courses(text)[k], out = []; let at = 0, from = 0, open = false, head = 0;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i], next = Math.min(text.length, at + raw.length + 1); if (i === q.start + 1) from = head = at; if (i >= q.end) break;
    const l = raw.trim();
    if (i > q.start && l && l[0] !== "#" && !l.startsWith("//")) {
      const cut = raw.indexOf("//"), n = cut < 0 ? raw.length : cut;
      for (let x = 0; x < n; x++) if (raw[x] === ",") { const end = raw.slice(x + 1).trim() ? at + x + 1 : next; out.push([from, end]); from = end; open = false; } else if (/\S/.test(raw[x])) open = true;
    }
    at = next;
  }
  if (q.start + 1 >= lines.length) from = head = at;
  if (open) { out.push([from, at]); from = at; } out.push([from, at]); return { out, head, end: at };
}
// 譜面 old(= text を読んだもの)を now にする書き換え [{ pos, rm, ins }]
export function edits(text, k, old, now) {
  const { out, head, end } = spans(text, k), r = []; if (out.length !== old.measures.length + 1) return null;
  const lines = (at, a, b, stop) => { let p = 0, s = 0; const n = Math.min(a.length, b.length); while (p < n && a[p] === b[p]) p++; while (s < n - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++; if (p + s === a.length && a.length === b.length) return;
    const raw = text.slice(at, stop).split("\n"); let x = at; for (let i = 0; i < p; i++) x += raw[i].length + 1; let y = x; for (let i = p; i < a.length - s; i++) y += raw[i].length + 1; y = Math.min(y, stop);
    const add = b.slice(p, b.length - s); r.push(trim(x, text.slice(x, y), add.length ? add.join("\n") + (y < text.length || text.endsWith("\n") ? "\n" : "") : "")); };
  if (old.pre !== now.pre) lines(0, old.pre, now.pre, head);
  const a = old.measures, b = now.measures, same = (x, y) => x === y || one(x) === one(y); let p = 0, s = 0; const n = Math.min(a.length, b.length);
  while (p < n && same(a[p], b[p])) p++; while (s < n - p && same(a[a.length - 1 - s], b[b.length - 1 - s])) s++;
  const put = (x, y, list) => { if (!list.length) return x < y && r.push({ pos: x, rm: y - x, ins: "" }); const t = (x && text[x - 1] !== "\n" ? "\n" : "") + list.join("\n") + (y === text.length && !text.endsWith("\n") ? "" : "\n"), h = trim(x, text.slice(x, y), t); if (h.rm || h.ins) r.push(h); };
  const ea = a.length - s, eb = b.length - s, m = Math.min(ea, eb);
  for (let i = p; i < m; i++) if (!same(a[i], b[i])) put(out[i][0], out[i][1], i === m - 1 && eb > m ? b.slice(i, eb).map(one) : [one(b[i])]);
  if (eb > m && (m === p || same(a[m - 1], b[m - 1]))) put(out[m][0], out[m][0], b.slice(m, eb).map(one)); if (ea > m) put(out[m][0], out[ea - 1][1], []);
  if (old.tail.length !== now.tail.length || old.tail.join("\n") !== now.tail.join("\n")) { const [x, y] = out[out.length - 1]; put(x, y, now.tail.length ? [now.tail.join("\n")] : []); }
  if (old.post !== now.post) lines(end, old.post, now.post, text.length);
  return r.sort((x, y) => x.pos - y.pos);
}
export function toOp(text, list) { const op = []; let at = 0; for (const { pos, rm, ins } of list) { const keep = size(text.slice(at, pos)); if (keep) op.push(keep); if (rm) op.push(-size(text.slice(pos, pos + rm))); if (ins) op.push(ins); at = pos + rm; } const rest = size(text.slice(at)); if (rest) op.push(rest); return op; }

/* ---- 小節の住所と許可。collab_ot.py と同じ答えになること ---- */
export function index(text) {
  const out = []; let course = "", inside = false, n = 0, base = 0, top = 0, br = false;
  for (const line of text.split("\n")) {
    const body = line.split("//")[0], head = body.trim(), up = head.toUpperCase(), m = body.match(/^\s*COURSE\s*:\s*(.*?)\s*$/i);
    if (m && !inside) { course = m[1]; out.push(null); continue; }
    if (up.startsWith("#START")) { inside = true; n = 0; out.push(null); continue; }
    if (up.startsWith("#END")) { inside = false; out.push(null); continue; }
    if (!inside) { out.push(null); continue; }
    if (up.startsWith("#BRANCHSTART")) { br = true; base = top = n; } else if (up.startsWith("#BRANCHEND")) { br = false; n = Math.max(n, top); } else if (br && (up === "#N" || up === "#E" || up === "#M")) { top = Math.max(top, n); n = base; }
    out.push([course, n + 1]); if (head[0] !== "#") n += body.split(",").length - 1;
  }
  return out;
}
// 操作が触る小節の住所。[書く前の本文での, 書いた後の本文での]
export function touched(before, after, op) {
  const A = Array.from(before), B = Array.from(after), ia = index(before), ib = index(after), ka = new Map(), kb = new Map(); let i = 0, j = 0, la = 0, lb = 0;
  const add = (map, idx, l) => { const k = idx[l]; if (k) map.set(k.join("\n"), k); }, go = (S, x, n, l, f) => { for (let e = x + n; x < e; x++) if (S[x] === "\n") { l++; if (f) f(l); } return l; };
  for (const c of op) {
    if (typeof c === "number" && c > 0) { la = go(A, i, c, la); lb = go(B, j, c, lb); i += c; j += c; continue; }
    add(ka, ia, la); add(kb, ib, lb);
    if (typeof c === "string") { const n = size(c); lb = go(B, j, n, lb, l => add(kb, ib, l)); j += n; } else { la = go(A, i, -c, la, l => add(ka, ia, l)); i -= c; }
  }
  return [[...ka.values()], [...kb.values()]];
}
const FREE = new Set(["#SCROLL", "#GOGOSTART", "#GOGOEND", "#BARLINEOFF", "#BARLINEON"]);
function held(lines) {
  const out = [];
  for (const line of lines) {
    const at = line.indexOf("//"), head = (at < 0 ? line : line.slice(0, at)).trim(), up = head.toUpperCase();
    if (head[0] === "#") { if (!FREE.has(up.split(/\s+/)[0])) out.push(head); } else if (head.includes(":")) { if (!up.startsWith("BALLOON")) out.push(head); } else for (const ch of head) if (!/[0-9A-Za-z\s]/.test(ch)) out.push(ch);
    if (at >= 0) out.push("//" + line.slice(at + 2).trim());
  }
  return out.join("\u0001");
}
// 「詳細編集」の許可が要る書き換えか
export function needs(before, after) {
  const a = before.split("\n"), b = after.split("\n"), n = Math.min(a.length, b.length); let i = 0, j = 0;
  while (i < n && a[i] === b[i]) i++; while (j < n - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return held(a.slice(i, a.length - j)) !== held(b.slice(i, b.length - j));
}
// 譜面の小節(並び順)→ 鍵に使う番号。分岐は3つとも同じ番号になる
export function numbers(text, k) { const idx = index(text), { out } = spans(text, k); let at = 0, line = 0, course = ""; const no = out.map(([a]) => { while (at < a) if (text[at++] === "\n") line++; const q = idx[line]; if (q) course = q[0]; return q ? q[1] : 0; }); return { course, no, from: out.map(q => q[0]) }; }
