// node test/tja.test.mjs [譜面のフォルダ] [何番目/いくつに分けるか 例 0/4]  … 譜面は読むだけ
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
// 命令
const cs = c => c.cmds.filter(x => x.name !== "MEASURE").map(x => x.name + x.value + x.w.toFixed(6)).join("|");
{
  const src = "TITLE:a\nBPM:120\nCOURSE:Oni\nLEVEL:9\n#START\n1020,\n1111,\n2000,\n#MEASURE 2/4\n10,\n#END\n";
  const d = T.parse(src), c = T.compile(d);
  let e = T.setCmd(d, c, { bi: 0, a: 3, b: 16 }, "SCROLL", "1.5"), ce = T.compile(e);
  assert.ok(T.build(e).includes("100\n#SCROLL 1.5\n0000020000000,"), T.build(e));
  assert.equal(ce.notes[1].scroll, 1.5);
  assert.equal(T.build(T.eraseCmd(e, ce.cmds[0])), src);
  assert.equal(T.compile(T.setCmd(e, ce, { bi: 0, a: 3, b: 16 }, "SCROLL", "2")).cmds.length, 2);
  e = T.setCmd(d, c, { bi: 1, a: 0, b: 1 }, "LYRIC", ""); assert.ok(T.build(e).includes("\n#LYRIC\n1111,"));
  e = T.setCmd(d, c, { bi: 0, a: 0, b: 1 }, "GOGOSTART"); e = T.setCmd(e, T.compile(e), { bi: 2, a: 0, b: 1 }, "GOGOSTART"); e = T.setCmd(e, T.compile(e), { bi: 2, a: 0, b: 1 }, "GOGOEND");
  assert.equal(T.compile(e).gogos.length, 2);
  e = T.setMeasure(d, c, 0, "3/4"); assert.ok(T.build(e).includes("#START\n#MEASURE 3/4\n102,\n011,\n112,\n0,\n#MEASURE 2/4\n10,"), T.build(e));
  assert.equal(shape(T.compile(e)), shape(c));
  assert.equal(shape(T.compile(T.setMeasure(e, T.compile(e), 0, null))), shape(c));
  assert.equal(T.heads(T.setHead(d, "OFFSET", "-1.2")).OFFSET, "-1.2"); assert.equal(T.heads(T.setHead(d, "LEVEL", "7")).LEVEL, "7");
}
// まとめて動かす
{
  const d = T.parse("TITLE:a\nBPM:120\nCOURSE:Oni\nLEVEL:9\nBALLOON:7,9\n#START\n1020,\n#MEASURE 3/4\n700800,\n#SCROLL 2 // 速く\n700080,\n#END\n"), c = T.compile(d), go = (n, x, by) => T.transplant(d, c, n, x, T.shift(T.pick(d, c, n, x), T.minus(by, T.zero)));
  const q = (n, k) => ({ n: BigInt(n), d: BigInt(k) });
  assert.ok(T.build(go(c.notes.slice(0, 2), [], q(1, 12))).includes("#START\n010000020000,"), T.build(go(c.notes.slice(0, 2), [], q(1, 12))));
  let e = go([c.notes[2]], [], q(3, 2)); assert.ok(T.build(e).includes("BALLOON:9,7"), T.build(e));
  assert.ok(T.build(go([], c.cmds.filter(x => x.name === "SCROLL"), q(1, 8))).includes("7\n#SCROLL 2 // 速く\n00080,"));
  assert.equal(typeof go([c.notes[0]], [], q(9, 8)), "string"); assert.equal(typeof go([c.notes[1]], [], q(-1, 1)), "string");
}
{ // 風船の途中の 9 は、風船を消しても動かしても生き返らない
  const d = T.parse("BPM:120\nCOURSE:Oni\nBALLOON:5\n#START\n70090080,\n#END\n"), c = T.compile(d), n = c.notes[0];
  assert.equal(T.compile(T.erase(d, c, n)).notes.length, 0);
  assert.equal(T.compile(T.transplant(d, c, [n], [], T.shift(T.pick(d, c, [n], []), { n: 1n, d: 1n }))).notes.length, 1);
  assert.equal(T.compile(T.moveEnd(d, c, n, { bi: 0, a: 1, b: 8 })).notes.length, 1);
}
const dir = process.argv[2];
if (dir) {
  const files = [];
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.tja$/i.test(p)) files.push(p); } })(dir);
  const near = (a, b) => {
    if (a.notes.length !== b.notes.length) return "数"; if (a.cmds.filter(x => x.name !== "MEASURE").length !== b.cmds.filter(x => x.name !== "MEASURE").length) return "命令の数";
    for (let i = 0; i < a.notes.length; i++) { const p = a.notes[i], q = b.notes[i]; if (p.type !== q.type || Math.abs(p.sec - q.sec) > 1e-6 || p.bpm !== q.bpm || p.scroll !== q.scroll || p.end && Math.abs(p.end.sec - q.end.sec) > 1e-6) return `${i}番目 ${p.sec} ${q.sec}`; }
    const f = c => c.cmds.filter(x => x.name !== "MEASURE"), A = f(a), B = f(b); for (let i = 0; i < A.length; i++) if (A[i].name !== B[i].name || A[i].value !== B[i].value || Math.abs(A[i].w - B[i].w) > 1e-6) return `命令${i}`;
    return ""; };
  const places = c => c.notes.map(n => n.type + n.w.toFixed(6) + (n.count || "") + (n.end ? n.end.w.toFixed(6) : "")).join() + c.cmds.map(x => x.name + x.value + x.w.toFixed(6)).sort().join();
  let moves = 0, kept = 0, slowV = 0, cmds = 0, meters = 0, refused = 0, slowM = 0, n = 0, edits = 0, bad = [], slow = 0; const t0 = Date.now(); let seed = 1; const rnd = k => (seed = seed * 48271 % 2147483647) % k;
  const [part, parts] = (process.argv[3] || "0/1").split("/").map(Number); files.splice(0, files.length, ...files.filter((_, i) => i % parts === part));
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
          const x = T.setCmd(d, c, at, "SCROLL", "1.23"), cx = T.compile(x), sc = T.cmdAt(cx, w, "SCROLL"), was = T.cmdAt(c, w, "SCROLL"); cmds++;
          if (!sc || !was && cs(cx).split("|").length !== (cs(c) ? cs(c).split("|").length : 0) + 1) { bad.push(["命令", f, k, JSON.stringify(at)]); break; }
          if (!was && shape(T.compile(T.eraseCmd(x, sc))) !== shape(c)) { bad.push(["命令を消す", f, k, JSON.stringify(at)]); break; }
          if (!j) {                       // まとめて動かして、戻す
            const i0 = rnd(Math.max(1, c.notes.length)), ns = c.notes.slice(i0, i0 + 1 + rnd(40)).filter(x => !x.broken && !(c.branched && x.type === "b")), w0 = ns.length ? ns[0].w : 0, w1 = ns.length ? ns[ns.length - 1].w : 1;
            const xs = c.cmds.filter(x => x.name !== "MEASURE" && x.w >= w0 - 1e-9 && x.w <= w1 + 1e-9), it = T.pick(d, c, ns, xs), by = { n: BigInt(1 + rnd(30)), d: [16n, 12n, 7n, 48n][rnd(4)] };
            const t0 = performance.now(), y = T.transplant(d, c, ns, xs, T.shift(it, by)); slowV = Math.max(slowV, performance.now() - t0);
            if (typeof y === "string") kept++; else {
              const cy = T.compile(y, c.bars.length), add = Number(by.n) / Number(by.d), mine = ns.map(x => cy.notes.find(z => Math.abs(z.w - x.w - add) < 1e-7 && z.type === x.type)), mc = xs.map(x => cy.cmds.find(z => Math.abs(z.w - x.w - add) < 1e-7 && z.name === x.name && z.value === x.value));
              moves++;
              if (mine.some((z, i) => !z || z.count !== ns[i].count) || mc.some(z => !z)) { bad.push(["動かす", f, k, w0, add]); break; }
              if (cy.notes.length === c.notes.length && cy.cmds.length === c.cmds.length) {
                const z = T.transplant(y, cy, mine, mc, T.shift(T.pick(y, cy, mine, mc), T.minus(T.zero, by)));
                if (typeof z === "string" || places(T.compile(z)) !== places(c)) { bad.push(["戻す", f, k, w0, add, typeof z === "string" ? z : ""]); break; }
              }
            }
          }
          if (!j && !c.branched && bi < c.written) {   // 拍子を変えても、音符も命令も動かない
            const t = performance.now(), v = ["3/4", "7/8", "2/4", "5/4"][rnd(4)], y = T.setMeasure(d, c, bi, v); slowM = Math.max(slowM, performance.now() - t);
            if (!y) refused++; else { const cy = T.compile(y); meters++;
              if (near(cy, c)) { bad.push(["拍子", f, k, bi, v, near(cy, c)]); break; } }
          }
          if (shape(T.compile(T.erase(e, ce, hit))) !== shape(c)) { bad.push(["消す", f, k, JSON.stringify(at)]); break; }
        }
      } catch (e) { bad.push([e.message, f, k]); }
    }
  }
  console.log(`譜面 ${files.length} 個 コース ${n} 編集 ${edits} 命令 ${cmds} 移動 ${moves}(断り ${kept}, 最長 ${slowV.toFixed(0)}ms) 拍子 ${meters}(断り ${refused}, 最長 ${slowM.toFixed(0)}ms) 最長の計算 ${slow.toFixed(1)}ms 不一致 ${bad.length}`); bad.slice(0, 12).forEach(x => console.log(x.join(" ")));
}
console.log("ok");
