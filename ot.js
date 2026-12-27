// 同時に書くための計算。PC 版の collab_ot.py と同じ答えになること(test/ot.test.mjs)。
// 操作 = 正の数: そのまま / 負の数: 消す / 文字列: 入れる。長さは「文字の数」(絵文字も1つ)で数える。
const wide = /[\uD800-\uDFFF]/;
export const size = s => wide.test(s) ? Array.from(s).length : s.length;
function push(out, c) {
  if (c === 0 || c === "") return;
  const k = out.length - 1, l = out[k];
  if (k >= 0 && typeof l === typeof c && (typeof c === "string" || l > 0 === c > 0)) out[k] = l + c; else out.push(c);
}
export function apply(text, op) {
  const a = wide.test(text) ? Array.from(text) : null, all = a ? a.length : text.length; let i = 0, out = "";
  for (const c of op) {
    if (typeof c === "string") { out += c; continue; }
    if (!Number.isInteger(c)) throw Error("操作の形が違う");
    if (c > 0) out += a ? a.slice(i, i + c).join("") : text.slice(i, i + c); i += Math.abs(c);
  }
  if (i !== all) throw Error("操作の長さが本文と合わない"); return out;
}
// 同じ本文への a と b から [a', b']。同じ所へ入れるときは a が前
export function transform(a, b) {
  const a1 = [], b1 = []; let i = 0, j = 0, x = a[i++], y = b[j++];
  while (x !== undefined || y !== undefined) {
    if (typeof x === "string") { push(a1, x); push(b1, size(x)); x = a[i++]; continue; }
    if (typeof y === "string") { push(a1, size(y)); push(b1, y); y = b[j++]; continue; }
    if (x === undefined || y === undefined) throw Error("長さの合わない操作");
    const n = Math.min(Math.abs(x), Math.abs(y));
    if (x > 0 && y > 0) { push(a1, n); push(b1, n); } else if (x < 0 && y > 0) push(a1, -n); else if (x > 0) push(b1, -n);
    x -= Math.sign(x) * n; y -= Math.sign(y) * n; if (!x) x = a[i++]; if (!y) y = b[j++];
  }
  return [a1, b1];
}
// 先に番号の付いた other と、まだ届いていない自分の並び mine を互いにずらす
function past(mine, other) { const out = []; for (const op of mine) { const [o2, m2] = transform(other, op); out.push(m2); other = o2; } return [other, out]; }
export class Client {
  constructor(text = "", rev = 0) { this.text = text; this.rev = rev; this.sent = null; this.wait = []; }
  // 自分が書いた。送るものがあれば { ops, base }
  local(op) { this.text = apply(this.text, op); if (!this.sent) { this.sent = [op]; return { ops: this.sent, base: this.rev }; } this.wait.push(op); return null; }
  ack(rev) { this.rev = rev; this.sent = null; if (!this.wait.length) return null; this.sent = this.wait; this.wait = []; return { ops: this.sent, base: this.rev }; }
  // ほかの人のぶん。手元に当てた操作を返す
  remote(ops, rev) {
    let { text, sent, wait } = this; const out = [];
    for (let op of ops) { if (sent) [op, sent] = past(sent, op); if (wait.length) [op, wait] = past(wait, op); text = apply(text, op); out.push(op); }
    Object.assign(this, { text, sent, wait, rev }); return out;
  }
}
// a を b にする操作(違う所を1つにまとめる)
export function between(a, b) { const x = Array.from(a), y = Array.from(b), n = Math.min(x.length, y.length), out = []; let i = 0, j = 0; while (i < n && x[i] === y[i]) i++; while (j < n - i && x[x.length - 1 - j] === y[y.length - 1 - j]) j++; push(out, i); push(out, i + j - x.length); push(out, y.slice(i, y.length - j).join("")); push(out, j); return out; }
// op を打ち消す操作。1か所では必ず「消してから入れる」順にする。逆だと、同じ所へほかの人が足した小節の手前に入って、小節の途中で切れる
export function invert(op, text) {
  const a = Array.from(text), out = []; let i = 0, cut = 0, put = ""; const flush = () => { push(out, -cut); push(out, put); cut = 0; put = ""; };
  for (const c of op) { if (typeof c === "string") cut += size(c); else if (c > 0) { flush(); push(out, c); i += c; } else { put += a.slice(i, i - c).join(""); i -= c; } }
  flush(); return out;
}
const gone = op => op.reduce((n, c) => c < 0 ? n - c : n, 0);
// 自分が書いた分だけの履歴。上の1つは今の本文に、その下は上を戻した後の本文に当てる形で持つ
export class History {
  constructor() { this.undo = []; this.redo = []; }
  static slide(list, op) { for (let i = list.length - 1; i >= 0; i--) { const e = list[i], [a, b] = transform(e.op, op); list[i] = { op: a, n: e.n }; op = b; } }
  // ほかの人の書き換えが当たった
  remote(op) { History.slide(this.undo, op); History.slide(this.redo, op); }
  // 自分が op を当てた(before はその前の本文)。to は積む山
  record(op, before, to) { if (!to) { this.redo = []; to = "undo"; } const inv = invert(op, before); this[to].push({ op: inv, n: gone(inv) }); if (this[to].length > 300) this[to].shift(); }
  top(k) { return this[k][this[k].length - 1]; }
  // 戻す所をほかの人が書き直していたら true。そのまま戻すと字が余って小節がずれる
  stale(k) { const e = this.top(k); return gone(e.op) < e.n; }
  drop(k, text) { const e = this[k].pop(); History.slide(this[k], invert(e.op, text)); }
}
