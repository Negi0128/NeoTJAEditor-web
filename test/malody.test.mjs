// node test/malody.test.mjs a.mc b.mc … 変換した tja の時刻が、元の .mc の拍から出した時刻と合うか
import fs from "fs"; import os from "os"; import path from "path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-")); for (const f of ["tja", "malody"]) fs.copyFileSync(new URL(`../${f}.js`, import.meta.url), path.join(dir, f + ".mjs"));
const load = f => import("file:///" + path.join(dir, f + ".mjs").replace(/\\/g, "/")), T = await load("tja"), M = await load("malody");
const val = q => q[0] + (q[1] || 0) / (q[2] || 1), KIND = ["d", "D", "k", "K", "r", "R", "b"]; let bad = 0;
export function check(name, text) {
  const p = M.peek(text); if (!p) { console.log(name, "太鼓ではない"); return bad++; } const tja = M.convert(p, "x.ogg"), j = p.j, c = T.compile(T.parse(tja, 0));
  const bp = j.time.map(x => [val(x.beat), x.bpm]).sort((a, b) => a[0] - b[0]), sec = b => { let t = 0, w = 0, v = bp[0][1]; for (const [x, y] of bp) { if (x >= b) break; t += (x - w) * 60 / v; w = x; v = y; } return t + (b - w) * 60 / v; };
  const base = p.main ? sec(val(p.main.beat)) + (p.main.offset || 0) / 1000 : null, want = j.note.filter(n => n.type !== 1).map(n => [sec(val(n.beat)), KIND[n.style], n.endbeat ? sec(val(n.endbeat)) : 0, n.hits]).sort((a, b) => a[0] - b[0]);
  // 音源の時刻 = 譜面の時刻 - OFFSET
  const off = base === null ? sec(val(j.note.filter(n => n.type !== 1).sort((a, b) => val(a.beat) - val(b.beat))[0].beat)) - c.notes[0].sec : base, z = x => base === null ? x + off : x - c.offset + base; let worst = 0, err = [];
  if (want.length !== c.notes.length) err.push(`音符の数 ${want.length} → ${c.notes.length}`);
  want.forEach((w, i) => { const n = c.notes[i]; if (!n) return; worst = Math.max(worst, Math.abs(z(n.sec) - w[0])); if (n.type !== w[1]) err.push(`${i} 種類 ${w[1]} ${n.type}`); if (w[3] && n.count !== w[3]) err.push(`${i} 打数`); if (w[2] && Math.abs(z(n.end.sec) - w[2]) > .002) err.push(`${i} 終点 ${(z(n.end.sec) - w[2]).toFixed(3)}`); });
  if (worst > .002) err.push("時刻のずれ " + worst); if (err.length) bad++; console.log(name, "音符", c.notes.length, "最大のずれ(秒)", worst.toFixed(5), err.slice(0, 5)); return tja;
}
for (const f of process.argv.slice(2)) { const t = check(path.basename(f), fs.readFileSync(f, "utf8")); if (process.env.OUT) fs.writeFileSync(path.join(process.env.OUT, path.basename(f) + ".tja"), t); }
// 作った譜面: 頭より前の音符、小節の途中の命令、端数、連打の終わりと同時の音符
const own = { meta: { mode: 5, version: "おに Lv.27", song: { title: "t", titleorg: "曲<名>", artist: "a" }, mode_ext: { bar_begin: 4 } }, time: [{ beat: [0, 0, 1], bpm: 120 }, { beat: [6, 1, 2], bpm: 180.5 }], effect: [{ beat: [0, 0, 1], hs: 1.5 }, { beat: [5, 1, 3], ggt: 1 }, { beat: [7, 0, 1], ggt: 0 }, { beat: [8, 0, 1], sign: [3, 1, 2] }],
  note: [{ beat: [1, 1, 3], style: 0 }, { beat: [2, 0, 1], style: 2 }, { beat: [5, 5, 7], style: 3 }, { beat: [8, 0, 1], endbeat: [9, 3, 4], style: 4 }, { beat: [10, 0, 1], endbeat: [11, 0, 1], style: 6, hits: 9 }, { beat: [12, 1, 5], style: 1 }, { beat: [0, 0, 1], type: 1, sound: "123.ogg", offset: 50 }] };
console.log(check("作った譜面", JSON.stringify(own)));
own.note.push({ beat: [9, 3, 4], style: 0 }); const tj = M.convert(M.peek(JSON.stringify(own)), "x.ogg"), c = T.compile(T.parse(tj, 0)); if (c.notes.length !== 7) { bad++; console.log("連打の終わりと同時の音符", c.notes.length); }
// 小節の途中で GOGO のあとに BPM が変わる。命令は時刻の順に並ぶ
own.time = [{ beat: [0, 0, 1], bpm: 120 }, { beat: [6, 1, 2], bpm: 180.5 }]; own.effect = [{ beat: [5, 0, 1], ggt: 1 }]; own.note = [{ beat: [4, 0, 1], style: 0 }];
if (!M.convert(M.peek(JSON.stringify(own)), "x").includes("#START\n10\n#GOGOSTART\n000\n#BPMCHANGE 180.5\n000,\n")) { bad++; console.log("命令の順番", M.convert(M.peek(JSON.stringify(own)), "x")); }
console.log("失敗", bad); process.exit(bad ? 1 : 0);
