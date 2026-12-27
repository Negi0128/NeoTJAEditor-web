// 合作の書き換え: 画面の編集 → 本文の差し替え → 読み直して同じになるか。引数は譜面のフォルダ、i/n
import fs from "fs"; import path from "path"; import * as T from "../tja.js"; import * as S from "../share.js"; import { apply, transform, History } from "../ot.js";
const dir = process.argv[2], [pi, pn] = (process.argv[3] || "0/1").split("/").map(Number); let seed = 7 + pi; const R = n => (seed = seed * 1103515245 + 12345 & 0x7fffffff) >> 8 & 0x7fffff, r = n => R() % n;
const files = fs.readdirSync(dir, { recursive: true }).filter(f => /\.tja$/i.test(f)).sort().filter((_, i) => i % pn === pi); let n = 0, bad = 0, wide = 0; const vec = [];
function edit(d, c) {
  const bi = r(Math.max(1, c.written)), b = [16, 12, 24][r(3)], p = { bi, a: r(b), b };
  switch (r(6)) { case 0: case 1: return T.place(d, c, p, "dkDK"[r(4)]); case 2: return c.notes.length ? T.erase(d, c, c.notes[r(c.notes.length)]) : d; case 3: return T.setCmd(d, c, p, ["SCROLL", "GOGOSTART", "GOGOEND", "BPMCHANGE"][r(4)], "1.5"); case 4: return c.cmds.length ? T.eraseCmd(d, c.cmds[r(c.cmds.length)]) : d; default: return T.place(d, c, { ...p, bi: c.written + r(3) }, "d"); }
}
for (const f of files) {
  const text0 = T.decode(fs.readFileSync(path.join(dir, f))).replace(/\r\n?/g, "\n"), cs = T.courses(text0); if (!cs.length) continue; const k = r(cs.length); let text = text0; const H = new History(), states = [text];
  for (let i = 0; i < 10; i++) {
    const d = T.parse(text, k), c = T.compile(d); let e; try { e = edit(d, c); } catch (_) { continue; } if (!e || typeof e === "string" || e === d) continue; n++;
    const list = S.edits(text, k, d, e); if (!list) { bad++; console.log("NULL", f); break; }
    const op = S.toOp(text, list), a = apply(text, op), q = T.parse(a, k); if (!q || T.build(q) !== T.build(e)) { bad++; if (bad < 6) console.log("DIFF", f, JSON.stringify(list)); break; }
    if (list.reduce((s, x) => s + x.rm, 0) > 1500) wide++;
    if (list.length) { H.record(op, text); text = a; states.push(text); if (vec.length < 60 && text.length < 20000) vec.push([states.at(-2), text, op, S.needs(states.at(-2), text), S.touched(states.at(-2), text, op), S.index(text)]); }
  }
  for (let i = states.length - 2; i >= 0; i--) { const { op } = H.top("undo"), b = text; H.undo.pop(); text = apply(b, op); H.record(op, b, "redo"); if (text !== states[i]) { bad++; console.log("UNDO", f); break; } }
  for (let i = 1; i < states.length && H.redo.length; i++) { const { op } = H.top("redo"), b = text; H.redo.pop(); text = apply(b, op); H.record(op, b, "undo"); if (text !== states[i]) { bad++; console.log("REDO", f); break; } }
}
// ほかの人の書き換えが挟まっても、自分の分だけ戻る
let u = 0; for (let t = 0; t < 3000; t++) {
  const L = Array.from({ length: 12 }, () => "0".repeat(16)), J = () => L.map(x => x + ",").join("\n"), H = new History(), mine = []; let text = J();
  for (let i = 0; i < 8; i++) { const me = r(2), m = r(6) * 2 + me, x = r(16), at = m * 18 + x, ch = "" + (1 + r(4)), op = S.toOp(text, [{ pos: at, rm: 1, ins: ch }]), b = text; text = apply(b, op); if (me) { H.record(op, b); mine.push([at, b[at]]); } else H.remote(op); }
  let want = text.split(""); while (H.undo.length) { if (H.stale("undo")) { bad++; break; } const { op } = H.top("undo"), b = text, [at, ch] = mine.pop(); H.undo.pop(); text = apply(b, op); H.record(op, b, "redo"); want[at] = ch; if (text !== want.join("")) { bad++; break; } } u++;
}
// ほかの人が小節を足し引きしても、小節の途中で切れない。自分が書いた小節は元の字に戻る
for (let t = 0; t < 3000; t++) {
  const ms = Array.from({ length: 6 }, (_, i) => [i, ["0", "1020", "0000000000000000"][r(3)]]), H = new History(), first = new Map(ms.map(([i, s]) => [i, s])); let text = "#START\n" + ms.map(m => m[1] + ",\n").join("") + "#END", id = 100;
  for (let i = 0; i < 8; i++) {
    if (r(2)) { const k = r(ms.length), d = T.parse(text, 0), c = T.compile(d), e = r(2) ? T.place(d, c, { bi: k, a: r(16), b: 16 }, "dkDK"[r(4)]) : c.notes.length ? T.erase(d, c, c.notes[r(c.notes.length)]) : d; if (e === d) continue; const l = S.edits(text, 0, d, e); if (!l.length) continue; const op = S.toOp(text, l); H.record(op, text); text = apply(text, op); }
    else { const k = r(ms.length + 1), L = text.split("\n"), at = L.slice(0, k + 1).join("\n").length + 1, op = S.toOp(text, [{ pos: at, rm: 0, ins: "0000,\n" }]); text = apply(text, op); H.remote(op); ms.splice(k, 0, [id++, "0000"]); first.set(id - 1, "0000"); }
  }
  while (H.undo.length) { if (H.stale("undo")) { bad++; break; } const { op } = H.top("undo"), b = text; H.undo.pop(); text = apply(b, op); H.record(op, b, "redo"); }
  if (text !== "#START\n" + ms.map(m => first.get(m[0]) + ",\n").join("") + "#END") { if (bad++ < 3) console.log("足し引き", JSON.stringify(text), JSON.stringify(ms)); }
}
console.log(`${files.length}譜面 編集${n} 戻す試験${u} だめ${bad} 大きな差し替え${wide}`); if (process.argv[4]) fs.writeFileSync(process.argv[4], JSON.stringify(vec)); process.exit(bad ? 1 : 0);
