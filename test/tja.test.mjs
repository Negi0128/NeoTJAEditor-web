// node test/tja.test.mjs [譜面のフォルダ]  … 譜面は読むだけ
import fs from "fs"; import path from "path"; import assert from "assert";
import * as T from "../tja.js";
const squash = s => s.replace(/\/\/.*$/gm, "").replace(/\s+/g, "");
const shape = c => c.notes.map(n => [n.type, +n.sec.toFixed(6), n.bpm, n.scroll, n.end ? +n.end.sec.toFixed(6) : 0, n.count || 0].join()).join("|");

// 基本: 置く・消すで元の字へ戻る、7連符、ストロボ級の小節、風船の数
{
  const src = "TITLE:a\nBPM:120\nCOURSE:Oni\nLEVEL:9\nBALLOON:7\n#START\n1000000,\n#MEASURE 1/1408\n0,\n#MEASURE 4/4\n10\n#SCROLL 2\n20,\n7008,\n#END\n";
  let d = T.parse(src), c = T.compile(d);
  assert.equal(T.build(d), src);
  assert.equal(c.bars[1].len, 1 / 1408);
  assert.equal(c.notes[3].count, 7);
  const e = T.place(d, c, { bi: 0, a: 3, b: 16 }, "k"), ce = T.compile(e);
  assert.ok(Math.abs(T.noteAt(ce, 3 / 16).w - 3 / 16) < 1e-12);
  assert.equal(T.build(T.erase(e, ce, T.noteAt(ce, 3 / 16))), src);
  const b = T.placeLong(d, c, { bi: 2, a: 1, b: 4 }, { bi: 2, a: 3, b: 4 }, "b", 12), cb = T.compile(b);
  assert.deepEqual(cb.balloons, [12, 7]);
  const f = T.place(d, c, { bi: 6, a: 1, b: 3 }, "D");
  assert.equal(T.compile(f).written, 7);
  assert.ok(T.build(f).includes("030,\n#END"));
}
const dir = process.argv[2];
if (dir) {
  const files = [];
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.tja$/i.test(p)) files.push(p); } })(dir);
  let n = 0, edits = 0, bad = [], slow = 0; const t0 = Date.now(); let seed = 1; const rnd = k => (seed = seed * 48271 % 2147483647) % k;
  for (const f of files) {
    if (Date.now() - t0 > 45000) break;
    const b = fs.readFileSync(f), text = T.decode(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), list = T.courses(text);
    for (let k = 0; k < list.length; k++) {
      n++;
      try {
        const d = T.parse(text, k), out = T.build(d), t = performance.now(), c = T.compile(d); slow = Math.max(slow, performance.now() - t);
        if (squash(out) !== squash(text)) { bad.push(["字", f, k]); continue; }
        for (let j = 0; j < 3; j++) {                // 置いて消したら、音符がすべて元どおり
          const g = [16, 24, 20, 28][rnd(4)], bi = rnd(c.written + 2), at = { bi, a: rnd(g), b: g }, w = c.bars[bi].w + at.a / g * c.bars[bi].len;
          if (T.noteAt(c, w) || T.longOver(c, w)) continue;
          if (c.notes.some(x => x.end && Math.abs(x.end.w - w) < 1e-9)) continue;
          const e = T.place(d, c, at, "d"), ce = T.compile(e), hit = T.noteAt(ce, w); edits++;
          if (!hit || ce.notes.length !== c.notes.length + 1) { bad.push(["置く", f, k, JSON.stringify(at)]); break; }
          if (shape(T.compile(T.erase(e, ce, hit))) !== shape(c)) { bad.push(["消す", f, k, JSON.stringify(at)]); break; }
        }
      } catch (e) { bad.push([e.message, f, k]); }
    }
  }
  console.log(`譜面 ${files.length} 個 コース ${n} 編集 ${edits} 最長の計算 ${slow.toFixed(1)}ms 不一致 ${bad.length}`); bad.slice(0, 12).forEach(x => console.log(x.join(" ")));
}
console.log("ok");
