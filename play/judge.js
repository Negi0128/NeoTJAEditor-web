// 叩いた記録。判定の幅・音符の選び方・連打と風船の扱いは PC の Player(play_state.py)と同じ。時刻はすべて譜面の秒
export const GOOD = .025, OK = .075, BAD = .1083, EPS = 1e-9;
const BOTH = .05;                       // 大音符を2本指で叩いたとき、あとの指を空打ちにする秒
// 魂ゲージ: 音符の数ごとの、良1つの点(10000 で満タン)。PC の gauge.py と同じ表
const RANK = [[8,1582,1608],[9,1396,1487],[10,1257,1365],[11,1141,1244],[12,1052,1138],[13,973,1048],[14,905,970],[15,847,904],[16,796,846],[17,750,794],[18,709,749],[19,673,708],[20,641,672],[21,610,639],[22,583,609],[23,559,582],[24,536,558],[25,516,535],[26,497,512],[27,477,491],[28,465,476],[29,448,454],[30,437,437],[32,408,416],[33,393,407],[34,381,390],[35,375,378],[36,364,364],[37,356,356],[38,341,348],[39,334,337],[40,326,329],[42,316,316],[43,311,311],[44,298,303],[45,290,290],[47,280,280],[48,272,274],[53,246,246]];
export function rank(n) {
  if (n <= 0) return 1;
  if (n < 246 || n > 1608) return Math.max(1, Math.round(RANK.reduce((a, [r, lo, hi]) => a + r * (lo + hi) / 2, 0) / RANK.length / n));
  let best = 1, far = Infinity; for (const [r, lo, hi] of RANK) { const d = n < lo ? lo - n : n > hi ? n - hi : 0; if (d < far) { best = r; far = d; } } return best;
}
// 連打と風船を秒速18打で叩いたときの打数
const rolls = notes => notes.filter(x => x.end).reduce((a, x) => { const k = Math.floor(Math.max(0, x.end.sec - x.sec) * 18); return a + (x.type === "b" ? Math.min(x.count, k) : k); }, 0);
// 満点に対する割合で付く印(粋・雅・極)の番号。半分に届かなければ -1
export const rankOf = (J, notes) => { const full = J.per * J.notes.length + rolls(notes) * 100; return full ? [50, 60, 70, 80, 90, 95, 100].filter(p => J.score * 100 / full >= p).length - 1 : -1; };
export const crownOf = J => J.gauge < J.cap * .8 ? "" : J.bad || !J.notes.length ? "silver" : J.ok ? "gold" : "rainbow";
// 順位表に1つ足す。点の高い順、同じ点なら先に出したほうが上。戻り値は [新しい表, 何番目か]
export function enter(table, row, keep = 10) { const i = table.filter(q => q.score >= row.score).length; return [[...table.slice(0, i), row, ...table.slice(i)].slice(0, keep), i]; }
// 1打の点。譜面に書いてあればそれ、無ければ全良で100万点に届く、いちばん小さい10点刻み(PC の score.py)
export function perNote(notes, init = "", mode = "") {
  const q = init.split(",").map(x => x.trim()).filter(x => /^-?\d+$/.test(x)).map(Number), v = q.length > 1 ? q[1] : q.length && +mode === 2 ? q[0] : 0; if (v > 0) return v;
  const n = notes.filter(x => !x.end).length;
  return n ? Math.ceil(Math.max(0, (1e6 - rolls(notes) * 100) / n) / 10) * 10 : 0;
}
const face = t => t === "d" || t === "D";

export class Judge {
  constructor(notes, per = 0) {
    this.notes = notes.filter(n => !n.end).sort((a, b) => a.sec - b.sec);
    this.spans = notes.filter(n => n.end).sort((a, b) => a.sec - b.sec)
      .map(n => ({ n, need: n.type === "b" ? n.count : 0, hits: 0, pop: null, last: -9, heat: 0 }));
    this.res = this.notes.map(() => null); this.at = this.notes.map(() => null);
    this.good = this.ok = this.bad = this.rolls = this.combo = this.best = 0;
    this.per = per; this.score = this.gauge = this.done = 0; this.cap = Math.ceil(1e4 / rank(this.notes.length)); this.offs = []; this.next = 0; this.last = null; this.two = null;
  }
  // 通り過ぎた音符を不可にする。見送りでは文字を出さない
  advance(s) {
    for (; this.next < this.notes.length; this.next++) {
      const i = this.next; if (this.res[i]) continue;
      if (s - this.notes[i].sec <= BAD + EPS) break;
      this.res[i] = "bad"; this.bad++;
    }
    // コンボとゲージは譜面の順に足す(先の音符を見逃して次を叩いたとき、あとから切れないように)
    for (; this.done < this.notes.length && this.res[this.done]; this.done++) {
      const r = this.res[this.done]; this.combo = r === "bad" ? 0 : this.combo + 1; this.best = Math.max(this.best, this.combo);
      this.gauge = Math.max(0, Math.min(this.cap, this.gauge + (r === "good" ? 1 : r === "ok" ? .5 : -2)));
    }
  }
  span(s) { let q = null; for (const p of this.spans) { if (p.n.sec > s) break; if (s <= p.n.end.sec) q = p; } return q; }
  press(s, kind, side = 0) {
    this.advance(s);
    const q = this.span(s); let popped = false;
    if (q) {
      popped = q.need > 0 && q.hits >= q.need;
      if (!popped) {
        if (q.need && kind !== "d") return null;
        q.heat = Math.min(1.5, Math.max(0, q.heat - (s - q.last)) + .25); q.last = s; q.hits++; this.rolls++; this.score += 100;
        if (q.need && q.hits >= q.need) q.pop = s;
        return { roll: q };
      }
    }
    const t = this.two; this.two = null;
    if (t && t.kind === kind && t.side !== side && s - t.s <= BOTH) return null;
    const i = this.near(s, kind === "d"); if (i == null) return null;
    const off = s - this.notes[i].sec, d = Math.abs(off); if (popped && d > OK + EPS) return null;
    const res = d <= GOOD + EPS ? "good" : d <= OK + EPS ? "ok" : "bad";
    this.offs.push(off); this.res[i] = res; this.at[i] = s; this[res]++;
    this.score += res === "good" ? this.per : res === "ok" ? Math.floor(this.per / 20) * 10 : 0; this.advance(s);
    if (/[DK]/.test(this.notes[i].type)) this.two = { kind, side, s };
    this.last = { s, res, i }; return { i, res };
  }
  near(s, want) {
    let best = null, due = null, dt = Infinity; const half = OK / 2 + EPS;
    for (let i = this.next; i < this.notes.length; i++) {
      const off = s - this.notes[i].sec; if (off < -BAD - EPS) break;
      if (this.res[i] || off > BAD + EPS || face(this.notes[i].type) !== want) continue;
      if (due == null && off > 0 && off <= OK + EPS) { if (off <= half) due = i; else if (this.pace(i, off)) return i; }
      if (Math.abs(off) < dt) { best = i; dt = Math.abs(off); }
      if (off <= EPS) break;
    }
    if (due == null || due === best) return best;
    const late = s - this.notes[due].sec; if (late <= GOOD + EPS) return due;
    return late <= half && this.notes[best].sec - this.notes[due].sec <= OK + EPS ? due : best;
  }
  // 1つ前から同じくらいの遅れで叩き続けているか
  pace(i, off) {
    const gap = i && this.notes[i].sec - this.notes[i - 1].sec;
    return i > 0 && !!this.last && this.last.i === i - 1 && this.last.res !== "bad" && gap > 0 && gap <= OK + EPS
      && Math.abs(off - this.offs[this.offs.length - 1]) <= GOOD / 2 + EPS;
  }
  average() { const a = this.offs; return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0; }
}
