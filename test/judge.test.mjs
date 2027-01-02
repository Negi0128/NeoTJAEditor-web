import test from "node:test"; import eq from "node:assert/strict"; import { Judge, perNote, rank, rankOf, crownOf, enter } from "../play/judge.js";
const n = (sec, type = "d", end, count) => ({ sec, type, end: end == null ? null : { sec: end }, count });
test("判定の幅は PC と同じ", () => { const J = new Judge([1, 2, 3, 4].map(s => n(s))); eq.equal(J.press(1.025, "d").res, "good"); eq.equal(J.press(2.075, "d").res, "ok"); eq.equal(J.press(3.1, "d").res, "bad"); eq.equal(J.press(3.85, "d"), null); J.advance(4.2); eq.deepEqual([J.good, J.ok, J.bad, J.combo, J.best], [1, 1, 2, 0, 2]); });
test("面と縁を間違えても音符は残る", () => { const J = new Judge([n(1)]); eq.equal(J.press(1, "k"), null); eq.equal(J.press(1.01, "d").res, "good"); });
test("大音符は2本指で叩いても次の音符を食わない", () => { const J = new Judge([n(1, "D"), n(1.1)]); J.press(1, "d", 0); eq.equal(J.press(1.01, "d", 1), null); eq.equal(J.press(1.1, "d", 0).res, "good"); });
test("連打と風船", () => { const J = new Judge([n(1, "r", 2), n(3, "b", 4, 2), n(4)]); J.press(1.1, "d"); J.press(1.2, "k"); J.press(3.1, "k"); J.press(3.2, "d"); eq.equal(J.spans[1].pop, null); J.press(3.3, "d"); eq.equal(J.spans[1].pop, 3.3); eq.equal(J.rolls, 4); eq.equal(J.press(3.91, "d"), null); eq.equal(J.press(4, "d").res, "good"); });
test("細かい配置を一定に遅れて叩いてもずれない", () => { const J = new Judge([...Array(8)].map((_, i) => n(1 + i * .06))); for (let i = 0; i < 8; i++) J.press(1.035 + i * .06, "d"); eq.deepEqual([J.good + J.ok, J.bad], [8, 0]); });
test("点とゲージ", () => {
  const q = [...Array(300)].map((_, i) => n(i)), J = new Judge(q, perNote(q)); eq.equal(J.per, 3340); eq.equal(perNote(q, "500,1230"), 1230); eq.deepEqual([rank(300), rank(425), rank(100), rank(3000)], [44, 32, 131, 4]);
  q.forEach(x => J.press(x.sec, "d")); eq.equal(J.score, 1002000); eq.equal(J.gauge, J.cap);
  const K = new Judge([n(1), n(1.1), n(2)], 1010); K.press(1.1, "k"); K.press(1.17, "d"); eq.equal(K.score, 500); K.advance(1.5); eq.deepEqual([K.combo, K.bad], [1, 1]);
});
test("順位表・王冠・印", () => {
  const a = [{ score: 9 }, { score: 5 }]; eq.deepEqual(enter(a, { score: 7 })[1], 1); eq.deepEqual(enter(a, { score: 5 }), [[{ score: 9 }, { score: 5 }, { score: 5 }], 2]); eq.equal(enter(Array(10).fill({ score: 9 }), { score: 1 })[1], 10); eq.equal(enter(Array(10).fill({ score: 9 }), { score: 1 })[0].length, 10);
  const q = [...Array(100)].map((_, i) => n(i)), J = new Judge(q, perNote(q)); eq.deepEqual([rankOf(J, q), crownOf(J)], [-1, ""]); q.forEach((x, i) => J.press(x.sec + (i ? 0 : .05), "d")); J.advance(200); eq.deepEqual([rankOf(J, q), crownOf(J)], [5, "gold"]);
});
