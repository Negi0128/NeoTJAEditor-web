// 画面の試験。ブラウザで開いてから: (await import("/test/ui.js")).notes() など。音は出さない。
{ const d = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, "destination"), m = new WeakMap();
  Object.defineProperty(BaseAudioContext.prototype, "destination", { get() { if (this instanceof OfflineAudioContext) return d.get.call(this); if (!m.has(this)) { const g = this.createGain(); g.gain.value = 0; m.set(this, g); g.connect(d.get.call(this)); } return m.get(this); } }); }
let starts = 0; { const o = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { starts++; return o.apply(this, a); }; }
const cv = document.getElementById("cv"), $ = id => document.getElementById(id);
export const wait = t => new Promise(r => setTimeout(r, t));
export const ev = (t, el, x, y, id = 1) => { const W = document.body.clientWidth; el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: id, clientX: neo.s.turn ? W - y : x, clientY: neo.s.turn ? x : y })); };
export const X = w => neo.s.L.nx + (w - neo.s.view) * neo.s.ppw, my = () => neo.s.L.laneY + neo.s.L.laneH / 2;
export const tap = async (w, y = my()) => { const x = X(w); ev("pointerdown", cv, x, y); ev("pointerup", cv, x, y); await wait(30); };
export const drag = async (a, b, y = my()) => { const x = X(a), z = X(b); ev("pointerdown", cv, x, y); for (let i = 1; i <= 10; i++) { ev("pointermove", cv, x + (z - x) * i / 10, y); await wait(12); } ev("pointerup", cv, z, y); await wait(30); };
const press = el => el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true }));
export const br = t => press(document.querySelector(`[data-t=${t}]`)), btn = id => press($(id));
export const body = () => neo.text().split("#START\n")[1].split("#END")[0].replace(/\n/g, "");
export const bal = () => neo.text().match(/BALLOON:.*/)?.[0];

export async function notes() {
  const o = {}; await wait(300);
  neo.open("TITLE:t\nBPM:120\nOFFSET:0\nCOURSE:Oni\nLEVEL:1\nBALLOON:\n#START\n0000000000000000,\n0,\n0,\n#END\n"); await wait(300);
  br("d"); await tap(0); br("K"); await tap(.125); o.place = body(); await tap(.125); o.erase = body(); br("k"); await tap(0); o.replace = body();
  br("r"); await tap(.25); o.roll = body(); await drag(.5, .75); o.tail = body(); await drag(.75, 1.25); o.tailNextBar = body();
  btn("undo"); o.undo = body(); btn("redo"); o.redo = body();
  br("b"); await tap(1.5); o.balloon = [body(), bal()]; br("d"); await tap(1.4375); o.before = body();
  ev("pointerdown", cv, X(1.5), my()); await wait(520); ev("pointerup", cv, X(1.5), my()); o.ask = !$("ask").hidden;
  $("ask").querySelector("input").value = "１２"; $("ask").querySelector("[data-d='1']").click(); $("ask").querySelector(".pri").click(); await wait(30); o.count = bal();
  br("d"); await tap(2.125); br("r"); await tap(2); o.shortRoll = body(); br("d"); await tap(2.3125); br("R"); await tap(2.25); o.refused = body();
  await tap(.25); o.bigger = body(); br("del"); await tap(.4); o.delRoll = body();
  const b = body(); await drag(.6, .2); await wait(600); o.scroll = [body() === b, neo.s.view];
  await tap(1.3, neo.s.L.topH + 8); await wait(600); o.ruler = neo.s.view;
  return o;
}
export async function sound() {
  const o = {}, sr = 22050, n = sr * 20, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), s = (p, t) => [...t].forEach((c, i) => v.setUint8(p + i, c.charCodeAt(0)));
  s(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); s(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, "data"); v.setUint32(40, n * 2, true);
  const beat = 60 / 170; for (let i = 0; i < n; i++) { const t = i / sr - 1.5, p = ((t % beat) + beat) % beat; v.setInt16(44 + i * 2, t < 0 ? 0 : Math.sin(t * 2000) * Math.exp(-p * 14) * 26000, true); }
  const tja = "TITLE:サンプル\nBPM:170\nWAVE:t.wav\nOFFSET:-1.5\nCOURSE:Oni\nLEVEL:9\nBALLOON:8\n#START\n1011201010202010,\n1011201022102020,\n#GOGOSTART\n1011201010222010,\n3000500000080000,\n#GOGOEND\n7000000000080000,\n1000200010002000,\n#END\n";
  await neo.files([new File([tja], "t.tja"), new File([b], "t.wav", { type: "audio/wav" })]); o.peaks = neo.s.peaks; await wait(300);
  const count = async ms => { const a = starts; await wait(ms); return starts - a; };
  btn("play"); await wait(60); o.autoOn = await count(1200); o.view = neo.s.view; btn("auto"); await wait(50); o.autoOff = await count(1000); btn("auto"); o.autoAgain = await count(600);
  $("rate").click(); [...document.querySelectorAll("#pop button")][2].click(); await wait(200); o.rate = [neo.s.rate, !!neo.s.playing]; const p0 = neo.s.playing.pos, t0 = performance.now(); await wait(1000); o.speed = (neo.s.playing.pos - p0) / (performance.now() - t0) * 1000;
  const bb = body(); ev("pointerdown", cv, 300, my()); ev("pointerup", cv, 300, my()); await wait(300); o.stopTap = [!neo.s.playing, bb === body()];
  $("rate").click(); document.querySelector("#pop button").click();
  const L = neo.s.L; ev("pointerdown", cv, L.pl + (L.W - L.pl - L.pr) * .4, L.songY + 5); ev("pointerup", cv, 300, L.songY + 5); await wait(300); o.song = neo.s.view;
  const t = performance.now(); for (let i = 0; i < 100; i++) neo.draw(); o.drawMs = (performance.now() - t) / 100;
  return o;
}
const pen = n => $("cmds").querySelector(`[data-c=${n}]`).click(), rowY = k => { const r = neo.s.L.rows.find(z => z.kind === k); return r.y + r.h / 2; };
const say = async (...v) => { const i = $("ask").querySelectorAll("input"); v.forEach((x, k) => { i[k].value = x; i[k].dispatchEvent(new Event("input", { bubbles: true })); }); $("ask").querySelector(".pri").click(); await wait(30); };
const full = () => neo.text().split("#START\n")[1].split("#END")[0].trim().replace(/\n/g, " ");
export async function cmds() {
  const o = {}; await wait(200);
  neo.open("TITLE:t\nBPM:120\nOFFSET:0\nCOURSE:Oni\nLEVEL:1\n#START\n1000200010002000,\n1000100010001000,\n0,\n#END\n"); await wait(200);
  document.querySelector("#tabs [data-m=cmd]").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true })); await wait(60);
  const mid = neo.s.L.rows[2].y + 10;
  pen("GOGOSTART"); pen("SCROLL"); await wait(20); o.noAsk = $("ask").hidden; pen("SCROLL"); await say("1.5"); await tap(.25, mid); o.scroll = full();
  const chip = async n => { neo.draw(); const q = neo.s.chips.find(z => z.cmd.name === n); ev("pointerdown", cv, q.x + 8, q.y + q.h / 2); ev("pointerup", cv, q.x + 8, q.y + q.h / 2); await wait(30); };
  await chip("SCROLL"); $("ask").querySelector("[data-s]").click(); $("ask").querySelector(".pri").click(); await wait(30); o.minus = full();
  await chip("SCROLL"); $("ask").querySelector("input").value = "abc"; $("ask").querySelector(".pri").click(); o.bad = !$("ask").hidden; $("ask").querySelector("[data-x]").click();
  pen("GOGOSTART"); await tap(.5, mid); pen("GOGOEND"); await tap(1.5, mid); o.gogo = [full(), neo.s.c.gogos.map(z => [z.w0, z.w1])];
  pen("LYRIC"); await tap(0, mid); await say("きみの声が"); await tap(1, mid); await say(""); o.lyric = full();
  pen("del"); await tap(1, rowY("GOGO")); o.delBand = full(); await chip("LYRIC"); await chip("SCROLL"); o.del = full();
  pen("MEASURE"); pen("MEASURE"); await say("3", "4"); await tap(.1, mid); o.measure = [full(), neo.s.c.notes.map(n => n.sec).join()];
  await chip("MEASURE"); await say("4", "4"); o.back = [full(), neo.s.c.notes.map(n => n.sec).join()];
  pen("BPMCHANGE"); pen("BPMCHANGE"); await say("170.25"); await tap(1, mid); o.bpm = [full(), $("cmds").querySelector("[data-c=BPMCHANGE]").innerText]; btn("undo"); o.undo = full();
  // ☰ の BPM・OFFSET は、やめたら戻る
  const h = k => neo.text().match(new RegExp(k + ":.*"))[0]; $("menu").click(); $("fOff").click(); $("ask").querySelector("[data-d='-1']").click(); o.offLive = h("OFFSET"); $("ask").querySelector("[data-x]").click(); o.offBack = h("OFFSET");
  $("menu").click(); $("fBpm").click(); await say("150"); o.bpmHead = h("BPM"); const u = neo.s.undo; btn("undo"); o.bpmUndo = [h("BPM"), u - neo.s.undo];
  $("menu").click(); $("fInfo").click(); $("iT").value = "あ"; $("iL").value = "8"; $("yes").click(); o.info = [h("TITLE"), h("LEVEL"), h("COURSE")];
  return o;
}
export async function show() {
  neo.open("TITLE:サンプル\nBPM:170\nCOURSE:Oni\nLEVEL:9\n#START\n#LYRIC きみの声が\n1011\n#SCROLL 1.25\n2010\n#GOGOSTART\n10202010,\n#MEASURE 3/4\n#BPMCHANGE 185\n#BARLINEOFF\n3000\n#SCROLL 2\n#LYRIC\n50000008,\n#BARLINEON\n#MEASURE 4/4\n1011201010222010,\n#GOGOEND\n#END\n");
  document.querySelector("#tabs [data-m=cmd]").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true })); pen("SCROLL"); await wait(200); return 1;
}
