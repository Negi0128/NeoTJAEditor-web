// node test/ot.test.mjs 問題.json … PC 版の collab_ot.py が出した答えと同じになるか
import fs from "fs"; import * as O from "../ot.js";
const { pairs, runs } = JSON.parse(fs.readFileSync(process.argv[2], "utf8")), eq = (a, b) => JSON.stringify(a) === JSON.stringify(b); let bad = 0, n = 0;
for (const [t, a, b, a1, b1, end] of pairs) { const r = O.transform(a, b); n++; if (!eq(r, [a1, b1]) || O.apply(O.apply(t, a), b1) !== end || O.apply(O.apply(t, b), a1) !== end) bad++; }
for (const [t, log] of runs) { const c = new O.Client(t, 0); for (const l of log) { n++;
  const r = l[0] === "remote" ? c.remote(l[1], l[2]) : c[l[0]](l[1]), want = l[0] === "remote" ? l[3] : l[2], got = l[0] === "remote" ? r : r && [r.ops, r.base]; if (!eq(got, want) || c.text !== l.at(-1)) { bad++; break; } } }
console.log(`${n} 件 違い ${bad}`); process.exit(bad ? 1 : 0);
