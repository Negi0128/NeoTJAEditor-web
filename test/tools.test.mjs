// node test/tools.test.mjs  … 小節・あべこべ・ハイスピ・難易度の追加・校正
import assert from "assert"; import * as T from "../tja.js"; import * as Q from "../tools.js";
const H = "TITLE:a\nBPM:120\nCOURSE:Oni\nLEVEL:9\nBALLOON:7,12\n#START\n", mk = b => { const d = T.parse(H + b + "#END\n"); return [d, T.compile(d)]; }, out = d => T.build(d).split("#START\n")[1].replace("#END\n", ""), bal = d => T.heads(d).BALLOON;
{ const [d, c] = mk("1020,\n#SCROLL 2\n7008,\n5000,\n0008,\n70\n08,\n");
  let e = Q.dupBars(d, c, 1, 1); assert.equal(out(e), "1020,\n#SCROLL 2\n7008,\n#SCROLL 2\n7008,\n5000,\n0008,\n70\n08,\n"); assert.equal(bal(e), "7,7,12");
  e = Q.delBars(d, c, 1, 1); assert.equal(out(e), "1020,\n5000,\n0008,\n70\n08,\n"); assert.equal(bal(e), "12");
  assert.equal(out(Q.dupBars(d, c, 2, 2)), "1020,\n#SCROLL 2\n7008,\n5000,\n0000,\n0008,\n70\n08,\n");
  assert.equal(out(Q.delBars(d, c, 3, 3)), "1020,\n#SCROLL 2\n7008,\n0000,\n70\n08,\n");          // 片割れは残さない
  assert.equal(out(Q.insBar(d, 0)).slice(0, 12), "1020,\n0000,\n"); assert.equal(out(Q.flip(d, c.notes)).slice(0, 6), "2010,\n"); }
{ const [d, c] = mk("1,\n#SECTION\n#BRANCHSTART p,50,80\n#N\n1,\n1,\n#E\n2,\n2,\n#M\n3,\n3,\n#BRANCHEND\n1,\n"); assert.ok(c.branched);
  assert.equal(out(Q.delBars(d, c, 1, 1)), "1,\n#SECTION\n#BRANCHSTART p,50,80\n#N\n1,\n#E\n2,\n2,\n#M\n3,\n3,\n#BRANCHEND\n1,\n");
  assert.equal(out(Q.dupBars(d, c, 1, 1)), "1,\n#SECTION\n#BRANCHSTART p,50,80\n#N\n1,\n1,\n1,\n#E\n2,\n2,\n#M\n3,\n3,\n#BRANCHEND\n1,\n");
  assert.equal(out(d), out(T.parse(Q.tidy(T.build(d))))); }
{ const [d, c] = mk("1111,\n#SCROLL 3\n0101,\n1,\n"), s = c.notes.slice(0, 6), v = T.compile(Q.speed(d, c, s, 1, 2.75)).notes.map(n => n.scroll); assert.deepEqual(v, [1, 1.25, 1.5, 1.75, 2.25, 2.75, 2.75]);
  const e = Q.speed(d, c, c.notes.slice(0, 4), 1, 2, { next: true }); assert.equal(out(e), "1\n#SCROLL 1.25\n1\n#SCROLL 1.5\n1\n#SCROLL 1.75\n1,\n#SCROLL 3\n0101,\n1,\n"); }
{ const t = H + "#MEASURE 4/4\n#SCROLL 0.70\n10\n10\n10\n10,\n#SCROLL 0.7\n#GOGOSTART\n#GOGOSTART\n00000000,\n#MEASURE 3/4\n102010,\n100000100000100000200000200000100000100000200000,\n#END\n", x = Q.tidy(t);
  assert.equal(out(T.parse(x)), "#MEASURE 4/4\n#SCROLL 0.7\n1000100010001000,\n#GOGOSTART\n,\n#MEASURE 3/4\n100020001000,\n100000100000100000200000200000100000100000200000,\n"); assert.equal(Q.tidy(x), x);
  const a = Q.addCourse(t, "Edit", 10, 0, { scroll: true }), l = T.courses(a); assert.equal(l.length, 2); assert.equal(T.compile(T.parse(a, 1)).written, 4); assert.ok(a.includes("#MEASURE 4/4\n#SCROLL 0.70\n0,\n#SCROLL 0.7\n0,\n#MEASURE 3/4\n0,\n0,\n")); }
console.log("ok");
