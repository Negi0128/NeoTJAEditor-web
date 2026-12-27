// Malody の太鼓譜面(.mc)を tja にする。.mc は JSON で、時刻はすべて [拍, 分子, 分母]。
// 読み方と、Lv. から ★ への表は mc2tja(MIT License, Copyright (c) Luicat, https://github.com/Luicat/mc2tja)を参考にした
const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
const fr = (n, d = 1) => { if (d < 0) { n = -n; d = -d; } const g = gcd(n, d); return [n / g, d / g]; };
const add = (a, b) => fr(a[0] * b[1] + b[0] * a[1], a[1] * b[1]), sub = (a, b) => add(a, [-b[0], b[1]]), cmp = (a, b) => a[0] * b[1] - b[0] * a[1], real = a => a[0] / a[1];
const beat = q => { if (typeof q === "number") return Number.isInteger(q) ? [q, 1] : fr(Math.round(q * 960), 960); if (!Array.isArray(q) || !q.every(Number.isFinite)) return null; const d = q[2] > 0 ? q[2] : 1; return fr(q[0] * d + (q[1] || 0), d); };
const num = x => String(+(+x).toFixed(6));
const TYPE = { 0: "1", 1: "3", 2: "2", 3: "4", 4: "5", 5: "6", 6: "7" };
const NAMES = [["Edit", /\bura\b|\binner\b|裏|里/i], ["Oni", /oni|mania|extreme|extra|おに|鬼|魔王/i], ["Hard", /muzu|hard|むずかしい|困难/i], ["Normal", /futsu|normal|ふつう|普通/i], ["Easy", /kantan|easy|かんたん|简单/i]];
const STARS = { Easy: [0, 2, 3, 4, 5], Normal: [0, 0, 1, 2, 3, 4, 5, 6, 6, 7], Hard: [0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 5, 5, 6, 6, 7, 7, 8], Oni: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 3, 4, 4, 5, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10] };
function course(v) {
  const m = v.match(/l(?:v|evel)\s*\.?\s*(\d+)/i), lv = m ? +m[1] : -1; let k = (NAMES.find(x => x[1].test(v)) || [])[0];
  if (!k) k = lv >= 0 && ["Easy", "Normal", "Hard"].find(x => STARS[x][lv]) || "Oni";
  const t = STARS[k === "Edit" ? "Oni" : k]; return [k, lv < 0 ? (k === "Oni" || k === "Edit" ? 10 : t[t.length - 1]) : Math.max(1, t[Math.min(lv, t.length - 1)])];
}
const line = s => String(s ?? "").replace(/[\r\n]+/g, " ").trim();
// 中身の見出し { title, version, sound }。太鼓の譜面でなければ null
export function peek(text) {
  let j; try { j = JSON.parse(text.replace(/^\uFEFF/, "")); } catch (_) { return null; } if (!j || !j.meta || j.meta.mode !== 5 || !Array.isArray(j.note) || !Array.isArray(j.time)) return null;
  const s = j.meta.song || {}, main = j.note.find(n => n && n.type === 1 && n.sound); return { j, title: line(s.titleorg || s.title) || "無題", artist: line(s.artistorg || s.artist), version: line(j.meta.version), main, sound: main ? line(main.sound) : "" };
}
// wave: 書き込む音源の名前
export function convert({ j, title, artist, version, main }, wave) {
  const at = (list, f) => (Array.isArray(list) ? list : []).map(x => x && { ...x, b: beat(x.beat) }).filter(x => x && x.b && f(x)).sort((a, b) => cmp(a.b, b.b));
  const bpms = at(j.time, x => x.bpm > 0), notes = at(j.note, x => x.type !== 1 && TYPE[x.style] !== undefined), fx = at(j.effect, () => true); if (!bpms.length) throw Error("BPM がない");
  const signs = fx.map(x => ({ b: x.b, s: x.sign == null ? null : beat(x.sign) })).filter(x => x.s && x.s[0] > 0), signAt = b => { let s = [4, 1]; for (const x of signs) if (cmp(x.b, b) <= 0) s = x.s; return s; };
  const sec = b => { let t = 0, was = [0, 1], v = bpms[0].bpm; for (const x of bpms) { if (cmp(x.b, b) >= 0) break; t += real(sub(x.b, was)) * 60 / v; was = x.b; v = x.bpm; } return t + real(sub(b, was)) * 60 / v; };
  let bar = beat((j.meta.mode_ext || {}).bar_begin ?? 0) || [0, 1]; for (let i = 0; notes.length && cmp(bar, notes[0].b) > 0 && i < 9999; i++) bar = sub(bar, signAt(sub(bar, [1, 960])));   // 頭の小節より前に音符があれば、その分さかのぼる
  // 音符と終点。長い音符の間の音符は置けないので除き、終わりと同時の音符があれば少し手前で終える
  const put = [], hits = []; let end = null;
  for (const n of notes) {
    if (put.length && !cmp(put[put.length - 1].b, n.b)) continue; if (end) { const k = cmp(n.b, end.b); if (k < 0) continue; if (!k) { const len = sub(end.b, end.from); end.b = sub(end.b, real(len) > .25 ? [1, 4] : fr(len[0], len[1] * 2)); } put.push({ b: end.b, t: "8" }); end = null; }
    const e = n.endbeat && beat(n.endbeat), long = n.style >= 4; if (long && !(e && cmp(e, n.b) > 0)) continue; put.push({ b: n.b, t: TYPE[n.style] }); if (long) end = { b: e, from: n.b }; if (n.style === 6) hits.push(n.hits > 0 ? Math.round(n.hits) : 5);
  }
  if (end) put.push({ b: end.b, t: "8" });
  // 命令。最初の小節より前のものは、最後に効いている値だけを頭に置く
  const first = {}, cmds = [], say = (b, k, v) => { if (cmp(b, bar) <= 0) first[k] = v; else cmds.push({ b, k, v }); };
  for (const x of bpms) say(x.b, "BPMCHANGE", num(x.bpm)); const head = first.BPMCHANGE || num(bpms[0].bpm); delete first.BPMCHANGE;
  for (const x of fx) { const hs = x.hs ?? x.scroll; if (Number.isFinite(hs)) say(x.b, "SCROLL", num(hs)); if (x.ggt != null) say(x.b, "GOGO", x.ggt ? "START" : "END"); if (x.showbar != null) say(x.b, "BARLINE", x.showbar ? "ON" : "OFF"); }
  if (first.SCROLL === "1") delete first.SCROLL; if (first.GOGO === "END") delete first.GOGO; if (first.BARLINE === "ON") delete first.BARLINE; cmds.sort((a, b) => cmp(a.b, b.b)); const all = [...Object.entries(first).map(([k, v]) => ({ b: bar, k, v })), ...cmds], off = cmds.filter(x => x.k === "GOGO" && x.v === "END").pop();
  let last = put.length ? put[put.length - 1].b : bar; if (off && cmp(off.b, last) > 0) last = off.b;
  const out = [], begin = bar; let was = "4/4", pi = 0, ci = 0;
  for (let i = 0; cmp(bar, last) <= 0; i++) {
    if (i > 9999) throw Error("長すぎる"); const len = signAt(bar), next = add(bar, len), here = [], mark = []; while (pi < put.length && cmp(put[pi].b, next) < 0) here.push(put[pi++]); while (ci < all.length && cmp(all[ci].b, next) < 0) mark.push(all[ci++]);
    const pos = x => { const p = sub(x.b, bar); return fr(p[0] * len[1], p[1] * len[0]); }, size = [...here, ...mark].reduce((d, x) => { const q = pos(x)[1]; return d * q / gcd(d, q); }, 1), N = size > 9600 ? 9600 : size, slot = x => Math.min(N - 1, Math.round(real(pos(x)) * N));
    const row = Array(N).fill("0"), m = fr(len[0], len[1]), me = `${m[0]}/${4 * m[1]}`; for (const x of here) row[slot(x)] = x.t; if (me !== was) { out.push(`#MEASURE ${me}`); was = me; }
    let from = 0; for (const x of mark) { const s = slot(x); if (s > from) { out.push(row.slice(from, s).join("")); from = s; } out.push(x.k === "GOGO" || x.k === "BARLINE" ? `#${x.k}${x.v}` : `#${x.k} ${x.v}`); }
    out.push((here.length || from ? row.slice(from).join("") : "0") + ","); bar = next;
  }
  const o = main ? main.offset / 1000 || 0 : 0, start = main ? sec(begin) - sec(beat(main.beat) || [0, 1]) - o : 0, [k, star] = course(version), demo = j.meta.preview > 0 ? j.meta.preview / 1000 : 0;
  return `TITLE:${title}\nSUBTITLE:${artist ? "--" + artist : ""}\nBPM:${head}\nWAVE:${wave}\nOFFSET:${num((-start).toFixed(3))}\nDEMOSTART:${num(demo)}\n\nCOURSE:${k}\nLEVEL:${star}\nBALLOON:${hits.join(",")}\n\n#START\n${out.join("\n")}\n#END\n`;
}
