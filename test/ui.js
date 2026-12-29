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
export const tab = m => press(document.querySelector(`#tabs [data-m=${m}]`));
export const br = t => press(document.querySelector(`[data-t=${t}]`)), btn = id => press($(id));
const key = s => [...s].forEach(k => press(document.querySelector(`#pad [data-n="${k === "<" ? "back" : k}"]`)));
const step = d => { const b = $("ask").querySelector(`[data-d="${d}"]`); press(b); b.dispatchEvent(new PointerEvent("pointerup", { bubbles: true })); };
export const body = () => neo.text().split("#START\n")[1].split("#END")[0].replace(/\n/g, "");
export const bal = () => neo.text().match(/BALLOON:.*/)?.[0];

export async function notes() {
  const o = {}; tab("note"); await wait(300);
  neo.open("TITLE:t\nBPM:120\nOFFSET:0\nCOURSE:Oni\nLEVEL:1\nBALLOON:\n#START\n0000000000000000,\n0,\n0,\n#END\n"); await wait(300);
  br("d"); await tap(0); br("K"); await tap(.125); o.place = body(); await tap(.125); o.erase = body(); br("k"); await tap(0); o.replace = body();
  br("r"); await tap(.25); o.roll = body(); await drag(.5, .75); o.tail = body(); await drag(.75, 1.25); o.tailNextBar = body();
  btn("undo"); o.undo = body(); btn("redo"); o.redo = body();
  br("b"); await tap(1.5); o.balloon = [body(), bal()]; br("d"); await tap(1.4375); o.before = body();
  ev("pointerdown", cv, X(1.5), my()); await wait(520); ev("pointerup", cv, X(1.5), my()); o.ask = !$("ask").hidden;
  key("12"); step(1); $("ask").querySelector(".pri").click(); await wait(30); o.count = bal();
  br("d"); await tap(2.125); br("r"); await tap(2); o.shortRoll = body(); br("d"); await tap(2.3125); br("R"); await tap(2.25); o.refused = body();
  await tap(.25); o.bigger = body(); br("del"); await tap(.4); o.delRoll = body();
  const b = body(); await drag(.6, .2); await wait(1500); o.scroll = [body() === b, neo.s.view];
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
const pen = n => { const b = $("cmds").querySelector(`[data-c=${n}]`); n === "LYRIC" ? b.click() : press(b); }, at = async w => { await tap(w, neo.s.L.rows[2].y + 10); for (let i = 0; i < 60 && neo.s.aim != null; i++) await wait(20); }, rowY = k => { const r = neo.s.L.rows.find(z => z.kind === k); return r.y + r.h / 2; };
const say = async (...v) => { const i = $("ask").querySelector("input"); if (i) i.value = v[0]; else v.forEach((x, k) => { $("ask").querySelectorAll(".val")[k].click(); key(x); }); $("ask").querySelector(".pri").click(); await wait(30); };
const full = () => neo.text().split("#START\n")[1].split("#END")[0].trim().replace(/\n/g, " ");
export async function cmds() {
  const o = {}; await wait(200);
  neo.open("TITLE:t\nBPM:120\nOFFSET:0\nCOURSE:Oni\nLEVEL:1\n#START\n1000200010002000,\n1000100010001000,\n0,\n#END\n"); await wait(200);
  tab("cmd"); await wait(60);
  // レーンを押しても命令は入らず、押した所が赤い線へ来るだけ。流れている間に触ったら止まるだけ
  const b0 = full(); await at(.25); o.moveOnly = [full() === b0, neo.s.view]; { const y = neo.s.L.rows[2].y + 10; ev("pointerdown", cv, 600, y); for (let i = 1; i <= 6; i++) { await wait(10); ev("pointermove", cv, 600 - i * 30, y); } ev("pointerup", cv, 420, y); await wait(60); const m = neo.s.aim != null; ev("pointerdown", cv, 500, y); ev("pointerup", cv, 500, y); await wait(20); o.fling = [m, full() === b0]; await wait(400); neo.open(neo.text()); }
  await at(.25); pen("SCROLL"); o.asks = !$("ask").hidden; await say("1.5"); o.scroll = full();
  const chip = async n => { neo.draw(); const q = neo.s.chips.find(z => z.cmd.name === n); ev("pointerdown", cv, q.x + 8, q.y + q.h / 2); ev("pointerup", cv, q.x + 8, q.y + q.h / 2); await wait(30); };
  await chip("SCROLL"); o.noSign = !$("ask").querySelector("[data-s]"); await say("0.75"); o.minus = full();
  await chip("SCROLL"); key("<<<<"); $("ask").querySelector(".pri").click(); o.bad = !$("ask").hidden; $("ask").querySelector("[data-x]").click();
  await at(.5); pen("GOGO"); await at(1.5); pen("GOGO"); o.gogo = [full(), neo.s.c.gogos.map(z => [z.w0, z.w1])];
  await at(1); pen("LYRIC"); await say(""); await at(0); pen("LYRIC"); await say("きみの声が"); o.lyric = full();
  pen("del"); await tap(1, rowY("GOGO")); o.delBand = full(); await chip("LYRIC"); await chip("SCROLL"); o.del = full(); pen("del");
  await at(.125); pen("MEASURE"); await say("3", "4"); o.measure = [full(), neo.s.c.notes.map(n => n.sec).join()];
  await chip("MEASURE"); await say("4", "4"); o.back = [full(), neo.s.c.notes.map(n => n.sec).join()];
  await at(1); pen("BPMCHANGE"); await say("170.25"); o.bpm = [full(), $("cmds").querySelector("[data-c=BPMCHANGE]").innerText]; btn("undo"); o.undo = full();
  // ☰ の BPM・OFFSET は、やめたら戻る
  const h = k => neo.text().match(new RegExp(k + ":.*"))[0]; $("menu").click(); $("fOff").click(); step(-1); o.offLive = h("OFFSET"); $("ask").querySelector("[data-x]").click(); o.offBack = h("OFFSET");
  $("menu").click(); $("fBpm").click(); await say("150"); o.bpmHead = h("BPM"); const u = neo.s.undo; btn("undo"); o.bpmUndo = [h("BPM"), u - neo.s.undo];
  $("menu").click(); $("fInfo").click(); $("iT").value = "あ"; $("iL").value = "8"; $("yes").click(); o.info = [h("TITLE"), h("LEVEL"), h("COURSE")];
  return o;
}
export async function show() {
  neo.open("TITLE:サンプル\nBPM:170\nCOURSE:Oni\nLEVEL:9\n#START\n#LYRIC きみの声が\n1011\n#SCROLL 1.25\n2010\n#GOGOSTART\n10202010,\n#MEASURE 3/4\n#BPMCHANGE 185\n#BARLINEOFF\n3000\n#SCROLL 2\n#LYRIC\n50000008,\n#BARLINEON\n#MEASURE 4/4\n1011201010222010,\n#GOGOEND\n#END\n");
  tab("cmd"); await wait(200); return 1;
}
const PLAY = "TITLE:サンプル\nSUBTITLE:--サブタイトル\nBPM:170\nCOURSE:Oni\nLEVEL:9\nBALLOON:8\n#START\n1011201010202010,\n#GOGOSTART\n#LYRIC きみの声が 聞こえた\n1010201000300000,\n#SCROLL 1.5\n5000000800002000,\n#GOGOEND\n7000000000080000,\n#SCROLL 1\n#LYRIC\n1000200010002000,\n0,\n#END\n";
// プレビュー: 絵の位置を Neo の式で確かめ、編集されないことも見る
export async function preview() {
  const o = {}; neo.open(PLAY); tab("play"); await wait(100); const L = neo.s.L, b = body();
  o.ratio = [(L.W - L.px0 - 4) / L.ph, 947 / 130]; o.beat = neo.s.ppw / 4 / L.ps;
  btn("play"); await wait(150); const p = []; for (let i = 0; i < 90; i++) { await new Promise(r => requestAnimationFrame(r)); p.push([performance.now(), neo.s.playing.pos]); }
  const v = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0]) * 1000); o.flow = [Math.min(...v), Math.max(...v), (p[89][1] - p[0][1]) / (p[89][0] - p[0][0]) * 1000].map(x => +x.toFixed(3));
  const y = L.py + L.ph / 2; ev("pointerdown", cv, 500, y); ev("pointerup", cv, 500, y); await wait(400); o.stopped = !neo.s.playing;
  ev("pointerdown", cv, 500, y); ev("pointerup", cv, 500, y); await wait(60); o.same = body() === b;
  const t = performance.now(); for (let i = 0; i < 100; i++) neo.draw(); o.drawMs = (performance.now() - t) / 100; return o;
}
export async function see(w) { neo.open(PLAY); tab("play"); const S = neo.s.song; for (const [t, x] of [["pointerdown", w], ["pointerup", w]]) ev(t, cv, S.x + S.w * x / 6, S.y + 5); await wait(500); return [neo.s.view, neo.s.c.cmds.filter(x => x.name === "LYRIC").map(x => +x.sec.toFixed(4))]; }
// 歌詞の帯: 途中を押すと新しい歌詞、字の上を押すと直す、消すは帯のどこでも
export async function lyric() {
  const o = {}; neo.open("TITLE:t\nBPM:120\nCOURSE:Oni\n#START\n0,\n0,\n#END\n"); tab("cmd"); await wait(100); const y = () => rowY("LYRIC");
  pen("LYRIC"); await say("きみの"); neo.draw(); o.toEnd = neo.s.chips[0].end > neo.s.L.W; await at(.5); pen("LYRIC"); o.newOne = $("ask").querySelector("input").value; await say("声が"); o.two = full();
  neo.draw(); const q = neo.s.chips.find(z => z.cmd.value === "きみの"); o.cut = Math.abs(q.end - X(.5)) < 1; await at(0); await tap(.02, y()); o.edit = $("ask").querySelector("input").value; await say("ぼくの");
  pen("del"); await tap(.4, y()); o.del = full(); return o;
}
// 選択: 範囲・1つずつ・動かす・コピー・貼り付け・切り取り・消す
export async function pick() {
  const o = {}, n = () => neo.s.sel.length, go = (w, y, t) => ev(t, cv, X(w), y); tab("note"); await wait(50);
  neo.open("TITLE:t\nBPM:120\nCOURSE:Oni\nBALLOON:7\n#START\n1020304050008000,\n7008000010002000,\n0,\n0,\n#END\n"); setTimeout(() => 0); await wait(200); neo.setGrid(16);
  btn("sel"); o.off = [$("eCopy").disabled, $("ePaste").disabled]; const b = body();
  await tap(.7); o.tapEmpty = [n(), body() === b]; await tap(0); await tap(.125); o.two = n(); await tap(0); o.one = n(); btn("eNone"); o.none = n();
  await drag(-.05, .3); o.range = n(); await drag(.125, .1875); o.move = [body(), n()]; btn("undo"); o.undo = [body() === b, n()];
  await drag(-.05, .3); await drag(0, -.5); o.head = body() === b;                 // 曲の頭より前へは行かない
  await drag(.125, .3); o.hit = body(); if (body() !== b) btn("undo");
  await drag(-.05, .9); btn("eCopy"); o.copied = neo.s.clip; await tap(2.1, neo.s.L.topH + 8); await wait(700); btn("ePaste"); await wait(30); o.paste = [body(), neo.s.view, n()]; btn("eCut"); o.cut = body() === b;
  await tap(1.05, neo.s.L.topH + 8); await wait(700); await drag(.95, 1.3); btn("eCopy"); btn("eDel"); o.del = [body(), bal()]; btn("undo");
  await tap(2.1, neo.s.L.topH + 8); await wait(700); btn("ePaste"); o.balloon = [body(), bal()]; btn("undo");
  btn("sel"); o.exit = [$("edit").hidden, !$("pal").hidden, n()];
  // 命令
  neo.open("TITLE:t\nBPM:120\nCOURSE:Oni\n#START\n10\n#SCROLL 2\n10,\n#GOGOSTART\n1,\n#GOGOEND\n#MEASURE 3/4\n0,\n0,\n#END\n"); tab("cmd"); await wait(100); btn("sel");
  const rows = neo.s.L.rows; o.cmdOther = $("ePaste").disabled; await drag(-.05, .9, rows[0].y + 5); o.rowOnly = n();
  go(-.05, rows[0].y + 5, "pointerdown"); for (let i = 1; i <= 5; i++) go(.9 * i / 5, rows[6].y, "pointermove"); go(.9, rows[6].y, "pointerup"); o.rows = n();
  await drag(.5, .75, rowY("SCROLL")); o.cmdMove = full(); btn("eNone"); await tap(.95, neo.s.L.topH + 8); await tap(1.05, neo.s.L.topH + 8); await wait(700); await tap(1.5, rowY("GOGO")); o.band = n(); btn("eCopy"); await tap(2.05, neo.s.L.topH + 8); await wait(700); btn("ePaste"); o.cmdPaste = full(); btn("sel"); return o;
}
// 書き出し: 保存に渡る中身を横取りして見る
export async function out() {
  const o = {}, got = [], click = HTMLAnchorElement.prototype.click, url = URL.createObjectURL; let last; URL.createObjectURL = b => (last = b, url.call(URL, b)); HTMLAnchorElement.prototype.click = function () { got.push([this.download, last]); };
  const wav = new Uint8Array(44 + 4000), v = new DataView(wav.buffer); [["RIFF", 0], ["WAVEfmt ", 8], ["data", 36]].forEach(([s, p]) => [...s].forEach((c, i) => v.setUint8(p + i, c.charCodeAt(0)))); v.setUint32(4, 4036, true); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); v.setUint32(40, 4000, true);
  const take = async f => { got.length = 0; f(); await wait(30); return Promise.all(got.map(async ([n, b]) => [n, new Uint8Array(await b.arrayBuffer())])); }, sj = b => new TextDecoder("shift_jis").decode(b);
  const zip = () => { $("menu").click(); $("fZip").click(); }, two = () => { $("menu").click(); $("fTwo").click(); };
  const load = async (tja, name, snd) => { await neo.files([new File([tja], name), ...snd ? [new File([wav], snd)] : []]); await wait(150); };
  await load("TITLE:テスト〜\nBPM:120\nWAVE:曲.wav\nCOURSE:Oni\n#START\n1,\n#END\n", "ファイル名.tja", "download-1.wav");
  let z = await take(zip); const raw = new TextDecoder("latin1").decode(z[0][1]); o.zip = [z.length, z[0][0], raw.slice(0, 4), z[0][1].length]; o.names = neo.pack().list.map(f => f.name); o.crlf = sj(neo.pack().list[0].bytes);
  two(); o.cards = [...$("card").querySelectorAll("[data-f]")].map(b => b.textContent); z = await take(() => $("card").querySelectorAll("[data-f]").forEach(b => b.click())); o.two = z.map(([n, b]) => [n, b.length]); o.same = z[1][1].every((x, i) => x === wav[i]); $("no").click();
  await load("TITLE:t\nBPM:120\nWAVE:a.ogg\nCOURSE:Oni\n#START\n1,\n#END\n", "a.tja", "b.wav"); o.wave = [neo.pack().list.map(f => f.name), sj(neo.pack().list[0].bytes).match(/WAVE:.*/)[0].trim()];
  await load("TITLE:t😀\nBPM:120\nCOURSE:Oni\n#START\n1,\n#END\n", "e/moji?.tja"); zip(); o.note = [...$("card").querySelectorAll("p")].map(p => p.textContent); o.bom = [...neo.pack().list[0].bytes.slice(0, 3)]; await wait(50); return o;
}
// 音源が残るか: kept(1) → 読み直す → kept(2) → 読み直す → kept(3)。neo.s.track が残っていれば良い
export async function kept(n) {
  const o = { track: neo.s.track, peaks: neo.s.peaks, title: neo.text().split("\n")[0] };
  if (n === 1) { await sound(); btn("play"); await wait(100); btn("play"); o.track = neo.s.track; tab("note"); neo.open(neo.text().replace("サンプル", "残る"), 0, "t"); }
  if (n === 2) { neo.files([new File([new Uint8Array(9)], "bad.wav")]); await neo.files([new File(["TITLE:別\nBPM:120\nCOURSE:Oni\n#START\n1,\n#END\n"], "b.tja")]); await wait(100); o.after = neo.s.track; }
  return o;
}
// 新規作成。file は test/tmp に置いた動画など
export async function fresh(file) {
  const o = {}, set = (id, v) => { $(id).value = v; }, pick = async (b, n) => { const d = new DataTransfer(); d.items.add(new File([b], n)); $("nFile").files = d.files; $("nFile").dispatchEvent(new Event("change")); };
  const b = await (await fetch("/test/tmp/" + file)).arrayBuffer(), done = async () => { for (let i = 0; i < 80 && $("yes").disabled; i++) await wait(100); };
  $("menu").click(); $("fNew").click(); o.fit = [$("card").scrollHeight, $("card").clientHeight]; pick(b, file); await wait(50); o.busy = $("yes").disabled; await done(); o.auto = ["iT", "iB", "iO"].map(i => $(i).value); o.label = $("nPick").textContent;
  set("iT", "テスト曲/1"); set("iB", "１８０．５"); pick(b, "IMG_1.mov"); await done(); o.mine = ["iT", "iB", "iO"].map(i => $(i).value);
  set("iB", "0"); $("yes").click(); o.bad = !$("sheet").hidden; set("iB", "１８０．５"); set("iL", "9"); $("yes").click(); await wait(700); o.text = neo.text(); o.track = neo.s.track; o.peaks = neo.s.peaks; o.names = neo.pack().list.map(f => f.name);
  await tap(.25); o.place = body(); $("menu").click(); $("fNew").click(); pick(new Uint8Array(50), "x.mp4"); await wait(400); o.fail = [$("toast").textContent, $("yes").disabled]; pick(b, file); await wait(100); $("no").click(); await wait(1500); o.kept = [neo.text() === o.text.replace("0,", o.place), neo.s.track]; return o;
}
// 音の出口の作り直し。先に sound() で曲を読んでおく
export async function again() {
  const o = {}, N = window.AudioContext, made = []; window.AudioContext = class extends N { constructor(...a) { super(...a); made.push(this); } };
  try {
    const press2 = async () => { const s = starts; $("snd").click(); await wait(900); return [starts - s, $("toast").textContent]; };
    o.first = await press2(); o.second = await press2(); o.states = made.map(x => x.state);
    btn("play"); await wait(300); const p = neo.s.playing.pos; $("snd").click(); await wait(600); o.kept = neo.s.playing && neo.s.playing.pos - p; const q = neo.s.playing.pos; await wait(1000); o.moved = [neo.s.playing.pos - q, neo.s.rate]; btn("play"); await wait(100); o.stopped = !neo.s.playing;
    await made.at(-1).close(); const t = N.prototype.resume; N.prototype.resume = function () { return new Promise(() => { }); };
    const S = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, "state"); Object.defineProperty(BaseAudioContext.prototype, "state", { configurable: true, get: () => "suspended" });
    $("snd").click(); await wait(2400); o.fail = $("toast").textContent;
    N.prototype.resume = t; Object.defineProperty(BaseAudioContext.prototype, "state", S); o.back = await press2();
  } finally { window.AudioContext = N; }
  return o;
}
// 譜面だけ・zip を開く
export async function zips() {
  const O = await import("/out.js"), o = {}, enc = s => new TextEncoder().encode(s), wav = n => { const b = new Uint8Array(44 + n), v = new DataView(b.buffer); [["RIFF", 0], ["WAVEfmt ", 8], ["data", 36]].forEach(([s, p]) => b.set(enc(s), p)); v.setUint32(4, 36 + n, true); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); v.setUint32(40, n, true); return b; };
  const tja = (t, w) => enc(`TITLE:${t}\nBPM:120\n${w ? "WAVE:" + w + "\n" : ""}COURSE:Oni\n#START\n1,\n#END\n`), now = () => [neo.s.c.title, neo.s.track, $("sheet").hidden ? "" : $("card").innerText.replace(/\n+/g, "|"), $("toast").textContent];
  const go = async (...f) => { await neo.files(f); await wait(150); return now(); }, z = (l, n = "a.zip") => new File([O.zip(l)], n), F = (b, n) => new File([b], n);
  const pick = async f => { const d = new DataTransfer(); d.items.add(f); $("sFile").files = d.files; $("sFile").dispatchEvent(new Event("change")); await wait(300); return now(); };
  o.only = await go(F(tja("甲", "曲.wav"), "a.tja")); o.wrong = await pick(F(enc("x"), "a.txt")); o.broken = await pick(F(enc("x"), "a.wav")); o.picked = await pick(F(wav(4000), "曲.wav"));
  o.noWave = await go(F(tja("乙"), "a.tja")); $("no").click(); o.skip = now(); o.both = await go(F(wav(4000), "x.wav"), F(tja("丙", "x.wav"), "x.tja"));
  const p = neo.pack(); o.ours = await go(z(p.list));
  o.many = await go(z([{ name: "一/a.tja", bytes: tja("一", "s.wav") }, { name: "一/s.wav", bytes: wav(2000) }, { name: "二/b.tja", bytes: tja("二", "S.wav") }, { name: "二/s.wav", bytes: wav(6000) }]));
  $("card").querySelectorAll("[data-z]")[1].click(); await wait(300); o.second = now();
  o.noSong = await go(z([{ name: "a.tja", bytes: tja("丁", "無い.wav") }])); const keep = async (...f) => (await go(...f)).slice(0, 2).concat($("toast").textContent);
  o.noTja = await keep(z([{ name: "a.txt", bytes: enc("x") }])); o.junk = await keep(F(enc("PK junk"), "b.zip"));
  const bad = new Uint8Array(await O.zip([{ name: "a.tja", bytes: tja("壊", "") }]).arrayBuffer()); bad[45] ^= 1; o.crc = await keep(F(bad, "c.zip")); return o;
}
// 合作に入る。相手は test 用のホスト(PC 版の CollabSession)で、チャットで命令する
export async function room(url = "ws://127.0.0.1:7499") {
  const o = {}, c = $("cv"), type = (id, v) => { $(id).value = v; }, say = async (s, t = 250) => { neo.room.say(s); await wait(t); }, till = async (f, t = 5000) => { for (const e = Date.now() + t; Date.now() < e;) { if (f()) return true; await wait(20); } return false; };
  const go = async () => { $("menu").click(); $("fRoom").click(); type("rN", "はな"); type("rC", "これ neotja1:" + url + " だよ"); $("yes").click(); return till(() => neo.room && neo.room.people.length > 1, 8000); };
  const same = async () => { const n = neo.room.log.length; await say("!hash", 0); await till(() => neo.room.log.slice(n).some(x => x[1].startsWith("H "))); const [, h, r] = neo.room.log.at(-1)[1].split(" "), b = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(neo.room.ot.text)); return [[...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("").startsWith(h), neo.text() === neo.room.ot.text, +r === neo.room.ot.rev]; };
  await sound(); if (neo.s.playing) btn("play"); const own = JSON.stringify(neo.s.track); br("d"); await tap(.5); const mine = neo.text(); await wait(500); const kept = localStorage.getItem("neotja-web");
  o.bad = [["", ""], ["はな", ""], ["はな", "あいうえお"]].map(([n, k]) => { $("menu").click(); $("fRoom").click(); type("rN", n); type("rC", k); $("yes").click(); return $("toast").textContent; });
  o.in = await go(); o.lobby = $("card").innerText.replace(/\n+/g, "|"); $("sheet").click(); o.hold = !$("sheet").hidden; await say("!hello"); o.chat = $("tLog").textContent;
  await say("!begin", 0); o.start = await till(() => neo.room.state === "on"); o.course = [neo.s.c.title, neo.s.c.course, neo.s.c.level]; o.song = await till(() => neo.s.peaks, 8000); o.track = neo.s.track; o.same = await same();
  await say("!edit"); o.edit = [neo.text().includes("2222000000000000"), await same()]; await say("!title"); o.title = [neo.s.c.title, await same()];
  const v0 = neo.s.view; await drag(.7, .2); await wait(500); o.scroll = neo.s.view > v0; const b = neo.text(); await tap(.25); o.look = [neo.text() === b, $("toast").textContent]; o.keep = localStorage.getItem("neotja-web") === kept;
  btn("play"); await wait(300); await say("!many", 1600); o.many = [!!neo.s.playing, await same()]; await say("!bpm"); o.bpm = [!!neo.s.playing, neo.s.c.bars[1].sec, await same()]; btn("play");
  await say("!nostart"); await say("!undo"); o.broke = await same(); await say("!drift", 600); o.drift = await same();
  $("menu").click(); o.menu = $("card").innerText.replace(/\n+/g, "|"); $("sheet").click(); $("who").click(); o.talk = !$("talk").hidden; $("tOut").click(); o.out = $("card").innerText.replace(/\n+/g, "|"); $("sheet").click(); o.hold2 = !$("sheet").hidden;
  $("yes").click(); await wait(300); o.home = [neo.text() === mine, neo.room, neo.s.undo > 0, JSON.stringify(neo.s.track) === own, neo.s.peaks > 0]; await wait(500); o.kept = JSON.parse(localStorage.getItem("neotja-web")).text === mine;
  o.again = await go(); await till(() => neo.room.state === "on"); await say("!kick", 0); await till(() => $("card").innerText.includes("外され")); o.kick = $("card").innerText.split("\n")[0]; $("yes").click(); await wait(900);
  return o;
}
// 合作で書く。test ホスト(PC 版の CollabSession)と、1手ごとに本文が同じかを見る
export async function write(url = "ws://127.0.0.1:7499") {
  const o = {}, say = async (s, t = 250) => { neo.room.say(s); await wait(t); }, till = async (f, t = 6000) => { for (const e = Date.now() + t; Date.now() < e;) { if (f()) return true; await wait(20); } return false; };
  const same = async () => { const n = neo.room.log.length; await wait(120); await say("!hash", 0); await till(() => neo.room.log.slice(n).some(x => x[1].startsWith("H "))); const h = neo.room.log.at(-1)[1].split(" ")[1], b = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(neo.room.ot.text)), m = [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("").slice(0, h.length); return m === h && !neo.room.ot.sent; };
  const T = await import("/tja.js"), L = () => neo.room.ot.text.split("\n").slice(neo.room.ot.text.split("\n").indexOf("COURSE:Oni") + 4), msg = () => $("toast").textContent, tab = m => document.querySelector(`#tabs [data-m=${m}]`).dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true })), cmd = async (n, w) => { await at(w); pen(n); if (!$("ask").hidden) $("ask").querySelector(".pri").click(); await wait(80); };
  if (neo.s.playing) btn("play"); br("d"); $("menu").click(); $("fRoom").click(); $("rN").value = "はな"; $("rC").value = "neotja1:" + url; $("yes").click(); await till(() => neo.room && neo.room.people.length > 1); await say("!begin", 0); o.start = await till(() => neo.room.state === "on" && neo.s.peaks);
  const t0 = neo.room.ot.text; br("k"); await tap(1 / 16); o.put = [L()[0], await same()]; await tap(3 / 16); br("del"); await tap(0); o.del = [L()[0], await same()];
  btn("undo"); await wait(60); o.undo1 = L()[0]; await say("!m3"); btn("undo"); btn("undo"); await wait(60); o.undo = [L()[0], L()[2], await same()]; btn("redo"); btn("redo"); btn("redo"); await wait(60); o.redo = [L()[0], L()[2], await same()]; btn("undo"); btn("undo"); btn("undo");
  await say("!lock"); neo.draw(); o.tint = [...neo.room.locks.values()].map(x => x.who); br("d"); await tap(1 / 16); o.lock = [msg(), L()[0]]; await wait(3100); await tap(1 / 16); o.free = [L()[0], await same()];
  await wait(600); br("d"); await tap(2 + 1 / 16); await say("!ins"); btn("undo"); await wait(60); o.moved = [L().slice(0, 4), await same()];
  tab("cmd"); await wait(100); await cmd("GOGO", .5); o.gogo = [L().slice(1, 8), neo.s.c.gogos.map(g => [g.w0, g.w1]), await same()]; const g0 = neo.room.ot.text; await cmd("BPMCHANGE", .25); o.perm = [msg(), neo.room.ot.text === g0]; await say("!allow"); await cmd("BPMCHANGE", .25); o.allow = [neo.room.ot.text !== g0, await same()];
  tab("note"); await wait(80); br("r"); const e = neo.s.c.written; await tap(0); o.roll = [L().join(",").match(/[58]/g).length, await same()];
  // 連打の終わりを動かしている間に、ほかの人が前へ小節を足す
  const c = $("cv"), n = neo.s.c.notes.find(z => z.end), X = w => neo.s.L.nx + (w - neo.s.view) * neo.s.ppw, y = (neo.s.L.laneY + neo.s.L.gogoY) / 2, R = c.getBoundingClientRect(), ev = (t, x) => c.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 77, clientX: R.left + x, clientY: R.top + y }));
  neo.s.L; const x0 = X(n.end.w); ev("pointerdown", x0); for (let i = 1; i < 6; i++) { ev("pointermove", x0 + i * 20); await wait(10); } await say("!ins", 300); ev("pointerup", x0 + 100); await till(() => neo.s.c.notes.find(z => z.end).w > n.w, 2000); const m = neo.s.c.notes.find(z => z.end); o.hold = [m.w - n.w, m.end.w - n.end.w, await same()];
  const all = neo.room.ot.text; let k = 0; while (!$("undo").disabled && k++ < 40) { btn("undo"); await wait(30); } o.end = [t0.split("COURSE:Oni")[1].slice(0, 150), neo.room.ot.text.split("COURSE:Oni")[1].slice(0, 150), all.split("COURSE:Oni")[1].slice(0, 220)]; { const [h, z] = t0.split("COURSE:Oni"), M = z.split("\n"); M.splice(4, 0, "0,", "0,"); M[8] = "4" + M[8].slice(1); o.all = [k, neo.room.ot.text === h + "COURSE:Oni" + M.join("\n"), await same()]; }
  $("who").click(); o.open = !$("talk").hidden; const v = neo.room.ot.text; await tap(1); o.outside = [$("talk").hidden, neo.room.ot.text === v]; await wait(600); $("who").click(); $("tX").click(); o.x = $("talk").hidden; $("who").click(); $("tOut").click(); $("yes").click(); await wait(200); o.home = neo.room; return o;
}
// 再生の始まり: 終わりで押したら頭から・音の時計が飛んでも続く・起きるのを待つ間にもう一度押したら始めない
export async function start() {
  const o = {}; await sound(); if (neo.s.playing) btn("play"); await wait(100); const go = async w => { await tap(.5); for (let i = 0; i < 60 && neo.s.view < w; i++) await drag(neo.s.view + .9, neo.s.view - .9); await wait(300); };
  neo.open("TITLE:t\nBPM:170\nOFFSET:0\nCOURSE:Oni\n#START\n" + "1111,\n".repeat(16) + "#END\n"); await wait(100); tab("play"); await wait(50); const b = neo.s.song, z = b.x + b.w - 1, y = b.y + b.h / 2; ev("pointerdown", cv, z, y); ev("pointerup", cv, z, y); await wait(300); o.at = neo.s.view; btn("play"); await wait(500); o.end = [!!neo.s.playing, neo.s.playing && neo.s.playing.pos]; btn("play"); tab("note"); await wait(200);
  const P = BaseAudioContext.prototype, d = Object.getOwnPropertyDescriptor(P, "currentTime"); let J = 0; Object.defineProperty(P, "currentTime", { configurable: true, get() { return d.get.call(this) + J; } });
  btn("play"); await wait(300); const p = neo.s.playing.pos; J = 500; await wait(700); o.jump = [!!neo.s.playing, neo.s.playing && neo.s.playing.pos - p]; btn("play"); Object.defineProperty(P, "currentTime", d); await wait(200);
  const q = Object.getOwnPropertyDescriptor(P, "state"); let S = "suspended"; Object.defineProperty(P, "state", { configurable: true, get() { return S || q.get.call(this); } }); btn("play"); await wait(150); o.wait = !!neo.s.playing; S = ""; await wait(120); o.woke = !!neo.s.playing; btn("play"); S = "suspended"; btn("play"); btn("play"); S = ""; await wait(100); o.twice = !!neo.s.playing; Object.defineProperty(P, "state", q); if (neo.s.playing) btn("play");
  // 「動いている」のに時計が止まった口: 作り直して流れる
  await wait(400); for (const early of [0, 1]) { const stuck = new WeakMap(); let on = true; Object.defineProperty(P, "currentTime", { configurable: true, get() { if (on && !(this instanceof OfflineAudioContext)) { if (!stuck.has(this)) stuck.set(this, d.get.call(this)); return stuck.get(this); } return stuck.has(this) ? stuck.get(this) : d.get.call(this); } });
    const n = neo.s; await wait(early ? 50 : 700); btn("play"); on = false; $("play").click(); await wait(2200); o["frozen" + early] = [!!neo.s.playing, neo.s.playing && neo.s.playing.pos > 0]; const p0 = neo.s.playing && neo.s.playing.pos; await wait(1500); o["frozen" + early].push(neo.s.playing && neo.s.playing.pos - p0); Object.defineProperty(P, "currentTime", d); if (neo.s.playing) btn("play"); await wait(500); }
  return o;
}
// 居場所と入り直し
export async function people(url = "ws://127.0.0.1:7499") {
  const o = {}, say = async (s, t = 250) => { neo.room.say(s); await wait(t); }, till = async (f, t = 9000) => { for (const e = Date.now() + t; Date.now() < e;) { if (f()) return true; await wait(20); } return false; }, msg = () => $("toast").textContent;
  tab("note"); $("menu").click(); $("fRoom").click(); $("rN").value = "はな"; $("rC").value = "neotja1:" + url; $("yes").click(); await till(() => neo.room && neo.room.people.length > 1); await say("!begin", 0); o.start = await till(() => neo.room.state === "on" && neo.s.peaks);
  const same = async () => { const n = neo.room.log.length; await wait(150); await say("!hash", 0); await till(() => neo.room.log.slice(n).some(x => x[1].startsWith("H "))); const h = neo.room.log.at(-1)[1].split(" ")[1], b = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(neo.room.ot.text)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("").startsWith(h); };
  await say("!here 2.6", 600); neo.draw(); o.here = [...neo.room.here].map(([k, v]) => [k, v.ct, v.x, v.course]); await tap(1, neo.s.L.topH + 8); await wait(900); await say("!where", 300); o.mine = [neo.s.view, neo.room.log.at(-1)[1]];
  br("k"); await tap(neo.s.view + 1 / 16); const t = neo.room.ot.text, log = neo.room.log.length; await wait(200); await say("!drop", 0); o.off = await till(() => neo.room.off, 3000); await tap(neo.s.view + 3 / 16); o.no = [msg(), neo.room.ot.text === t]; o.back = await till(() => !neo.room.off); o.again = [msg(), neo.room.me, neo.room.ot.text === t, await same()];
  btn("undo"); await wait(100); o.undo = [neo.room.ot.text !== t, await same()]; btn("redo"); await wait(100); await say("!away", 0); await till(() => neo.room.off, 3000); await till(() => !neo.room.off); o.away = [neo.room.ot.text === t, await same()]; btn("undo"); await wait(100); o.undo2 = await same();
  await say("!kick", 0); await till(() => $("card").innerText.includes("外され")); o.kick = $("card").innerText.split("\n")[0]; $("yes").click(); await wait(300); o.home = neo.room; return o;
}
// 過去のルームから入る。閉じたルームは消える
export async function past(url = "ws://127.0.0.1:7499") {
  const o = {}, till = async (f, t = 9000) => { for (const e = Date.now() + t; Date.now() < e;) { if (f()) return true; await wait(50); } return false; }, list = () => JSON.parse(localStorage.getItem("neotja-web-rooms") || "[]"), open = () => { $("menu").click(); $("fRoom").click(); }, seen = () => [...document.querySelectorAll("[data-r]")].map(b => b.innerText.replace("\n", "/"));
  localStorage.removeItem("neotja-web-rooms"); open(); o.none = seen(); $("rN").value = "はな"; $("rC").value = "neotja1:" + url; $("yes").click(); await till(() => neo.room && neo.room.people.length > 1 && neo.room.info.title); await wait(100); o.saved = list(); neo.room.close("out"); await wait(200);
  open(); o.shown = seen(); document.querySelector("[data-r]").click(); o.back = await till(() => neo.room && neo.room.people.length > 1); neo.room.close("out"); await wait(200); o.one = list().length;
  localStorage.setItem("neotja-web-rooms", JSON.stringify([{ url: "wss://no-such-room-for-test-0128.trycloudflare.com/abc", title: "<b>終わった曲</b>", host: "PC" }, ...list()])); open(); o.two = seen(); const t0 = Date.now(); document.querySelector("[data-r]").click(); await till(() => !neo.room, 15000); o.gone = [$("toast").textContent, Date.now() - t0, list().length, $("sheet").hidden]; return o;
}
// Malody の mcz。数字の名前の音源が、曲名で書き出される
export async function mcz() {
  const O = await import("/out.js"), o = {}, enc = s => new TextEncoder().encode(s), wav = n => { const b = new Uint8Array(44 + n), v = new DataView(b.buffer); [["RIFF", 0], ["WAVEfmt ", 8], ["data", 36]].forEach(([s, p]) => b.set(enc(s), p)); v.setUint32(4, 36 + n, true); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); v.setUint32(40, n, true); return b; };
  const mc = (version, mode = 5) => JSON.stringify({ meta: { mode, version, song: { title: "Test?: Song", titleorg: "試験/の曲", artist: "だれか" }, mode_ext: { bar_begin: 0 } }, time: [{ beat: [0, 0, 1], bpm: 150 }], note: [{ beat: [0, 0, 4], style: 0 }, { beat: [1, 2, 4], style: 2 }, { beat: [4, 0, 1], endbeat: [6, 0, 1], style: 6, hits: 7 }, { beat: [0, 0, 1], type: 1, sound: "1491412240.wav", offset: 100 }] });
  const now = () => [neo.s.c.title, neo.s.c.course, neo.s.c.level, neo.s.track, $("sheet").hidden ? "" : $("card").innerText.replace(/\n+/g, "|")], go = async (...f) => { await neo.files(f); await wait(300); return now(); }, F = (b, n) => new File([b], n), e = (name, b) => ({ name, bytes: typeof b === "string" ? enc(b) : b });
  o.one = await go(F(await O.zip([e("0/1503072925.mc", mc("Oni Lv.20")), e("0/1.mc", mc("4K", 0)), e("0/1.jpg", "x"), e("0/1491412240.wav", wav(4000))]).arrayBuffer(), "a.mcz")); o.text = neo.text(); o.pack = neo.pack().list.map(x => x.name);
  o.two = await go(F(await O.zip([e("1.mc", mc("Hard Lv.13")), e("2.mc", mc("Taiko Oni")), e("1491412240.wav", wav(4000))]).arrayBuffer(), "b.mcz")); $("card").querySelectorAll("[data-z]")[0].click(); await wait(300); o.picked = now();
  o.bare = await go(F(mc("Oni"), "x.mc"), F(wav(3000), "1491412240.wav")); await go(F(await O.zip([e("1.mc", mc("4K", 0))]).arrayBuffer(), "c.mcz")); o.key = $("toast").textContent; await go(F("{", "d.mc")); o.junk = $("toast").textContent; return o;
}
// オートを切ると、良・コンボ・打音・太鼓の光が消え、音符は判定枠を素通りする
export async function off() {
  const o = {}, A = await import("/audio.js"), real = CanvasRenderingContext2D.prototype.fillText; let words = [];
  neo.open("TITLE:t\nBPM:120\nCOURSE:Oni\nBALLOON:3\n#START\n1111,\n1111,\n7008,\n5008,\n1111,\n#END\n"); tab("play"); if (!neo.s.auto) btn("auto"); await wait(100);
  const at = s => { words = []; const p = neo.s.playing; if (p) { p.pos = s; p.i = 1e9; } CanvasRenderingContext2D.prototype.fillText = function (t, x, y, ...r) { words.push([String(t), Math.round(x), Math.round(y)]); return real.call(this, t, x, y, ...r); }; try { neo.draw(); } finally { CanvasRenderingContext2D.prototype.fillText = real; } const L = neo.s.L, jx = L.px0 + 4 + 81 * L.ps; return [words.some(w => w[0] === "良"), (words.find(w => w[1] === Math.round(neo.s.playing ? L.el + 60 : L.pl + 25)) || [""])[0], words.filter(w => /^(ド|ドン|カ|カッ)$/.test(w[0]) && w[1] < jx - 5).length]; };
  btn("play"); await wait(80); o.on = at(1.05); btn("auto"); o.cut = at(1.06); o.through = at(2.1); o.balloon = at(4.03); o.roll = at(6.5); btn("auto"); o.again = at(8.05); o.more = at(8.55); btn("play"); o.stopOn = at(0).slice(0, 2);
  btn("auto"); o.stopOff = at(0).slice(0, 2); btn("play"); await wait(80); o.startOff = at(1.55); btn("play"); btn("auto"); return o;
}
// 小節・あべこべ・ハイスピ・直接編集・校正・難易度の追加・画像
export async function tools() {
  const o = {}, T0 = "TITLE:t\nBPM:120\nOFFSET:0\nCOURSE:Oni\nLEVEL:9\nBALLOON:7,12\n#START\n1020,\n7008,\n1111,\n700\n8,\n#END\n", menu = async id => { $("menu").click(); await wait(40); $(id).click(); await wait(60); }, bar = async k => { $("eBar").click(); await wait(30); $("pop").children[k].click(); await wait(60); };
  tab("note"); await wait(200); neo.open(T0); await wait(200); btn("sel"); o.idle = ["eCopy", "eFlip", "eSpeed", "eBar", "eNone"].map(x => $(x).disabled);
  $("eBar").click(); o.pop = !$("pop").hidden; $("eBar").click(); o.popShut = $("pop").hidden;
  await bar(0); o.dup = [full(), neo.s.aim ?? neo.s.view]; btn("undo"); neo.open(T0); await wait(100); btn("sel"); btn("sel"); await tap(1); await bar(0); o.dupBalloon = [full(), bal()]; btn("undo"); o.undo = neo.text() === T0;
  await tap(1); await bar(2); o.del = [full(), bal()]; btn("undo"); await tap(0); await bar(1); o.ins = full(); btn("undo"); o.undo2 = neo.text() === T0;
  btn("eNone"); o.all = [neo.s.sel.length, $("eNone").textContent]; btn("eFlip"); o.flip = full(); btn("undo"); btn("eNone");
  neo.open("TITLE:t\nBPM:120\nCOURSE:Oni\nLEVEL:9\n#START\n1111,\n2020,\n#END\n"); await wait(100); await drag(-.05, .9); o.sel = neo.s.sel.length; $("eSpeed").click(); await wait(40); o.speed = full(); $("ask").querySelector(".tog").click(); o.speedNext = full();
  $("ask").querySelectorAll(".val")[1].click(); key("3"); o.speed3 = full(); $("ask").querySelector("[data-x]").click(); o.cancel = full(); $("eSpeed").click(); $("ask").querySelector(".pri").click(); await wait(30); o.kept = [full(), neo.s.undo];
  tab("cmd"); await wait(60); btn("sel"); btn("eNone"); o.cmdSel = [neo.s.sel.length, $("eFlip").hidden]; $("eSpeed").click(); await wait(30); $("ask").querySelectorAll(".val")[1].click(); key("2"); $("ask").querySelector(".pri").click(); await wait(30); o.cmdSpeed = full(); btn("sel"); tab("note");
  neo.open(T0); await menu("fTidy"); o.tidy = full(); btn("undo"); o.tidyUndo = neo.text() === T0;
  await menu("fText"); const t = $("wT"); o.text = [t.value === T0, t.selectionStart, $("write").getBoundingClientRect().height]; t.value = t.value.replace("1111,", "11112222\n33334444,"); $("wOk").onclick(); await wait(30); o.edited = [full(), $("write").hidden]; btn("undo"); o.textUndo = neo.text() === T0;
  await menu("fText"); t.value = "TITLE:x"; $("wOk").onclick(); o.noStart = [$("wS").textContent, $("write").hidden]; $("wX").onclick(); o.textKept = neo.text() === T0;
  $("menu").click(); await wait(30); $("fAdd").click(); await wait(30); o.addList = [...$("iC").options].map(x => x.value); $("iF").value = "0"; $("iF").onchange(); $("yes").click(); await wait(60); o.add = [neo.text().slice(T0.length - 1), full()]; await tap(0); o.addWrite = neo.text().split("COURSE:Edit")[1];
  const n = $("menu"); n.click(); await wait(30); o.courses = [...document.querySelectorAll("#card [data-k]")].map(b => b.textContent + b.className); $("sheet").hidden = true;
  $("menu").click(); await wait(30); await $("fImg").onclick(); await wait(150); const i = $("card").querySelector("img"); o.img = [i.naturalWidth, i.naturalHeight]; $("no").click();
  return o;
}
// 合作の部屋での、小節・あべこべ・ハイスピ
export async function roomTools(url = "ws://127.0.0.1:7499") {
  const o = {}, till = async (f, t = 6000) => { for (const e = Date.now() + t; Date.now() < e;) { if (f()) return true; await wait(20); } return false; }, L = () => neo.room.ot.text.split("COURSE:Oni")[1].split("#START\n")[1].split("\n"), msg = () => $("toast").textContent;
  const same = async () => { const n = neo.room.log.length; await wait(120); neo.room.say("!hash"); await till(() => neo.room.log.slice(n).some(x => x[1].startsWith("H "))); const h = neo.room.log.at(-1)[1].split(" ")[1], b = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(neo.room.ot.text)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("").slice(0, h.length) === h && !neo.room.ot.sent; };
  const bar = async k => { $("eBar").click(); await wait(30); $("pop").children[k].click(); await wait(120); };
  $("menu").click(); $("fRoom").click(); $("rN").value = "はな"; $("rC").value = "neotja1:" + url; $("yes").click(); await till(() => neo.room && neo.room.people.length > 1); neo.room.say("!begin"); o.start = await till(() => neo.room.state === "on" && neo.s.peaks);
  $("menu").click(); await wait(40); o.menu = [...document.querySelectorAll("#card h3")].map(x => x.textContent); $("sheet").hidden = true;
  const t0 = neo.room.ot.text; tab("note"); await tap(0); btn("undo"); await wait(60); o.back = neo.room.ot.text === t0; btn("sel"); await bar(0); o.noPerm = [msg(), neo.room.ot.text === t0];
  neo.room.say("!allow"); await wait(300); await bar(0); o.dup = [L().length, await same()]; await bar(1); o.ins = [L().slice(0, 4), await same()]; await bar(2); o.del = [L().length, await same()];
  btn("undo"); btn("undo"); btn("undo"); await wait(100); o.undo = [neo.room.ot.text === t0, await same()];
  if (!neo.s.selOn) btn("sel"); await drag(-.05, .9); o.sel = neo.s.sel.length; btn("eFlip"); await wait(80); o.flip = [L()[0], await same()]; $("eSpeed").click(); await wait(40); o.live = neo.room.ot.text.includes("#SCROLL"); $("ask").querySelector(".pri").click(); await wait(100); o.speed = [L().slice(0, 6), await same()];
  btn("undo"); btn("undo"); await wait(100); o.end = [neo.room.ot.text === t0, await same()]; return o;
}

// GOGO と BARLINE は1つのボタン。外なら始まり、中なら終わり、そこにあれば消す
export async function marks() {
  const o = {}; neo.open("TITLE:t\nBPM:120\nCOURSE:Oni\n#START\n0,\n0,\n0,\n#END\n"); tab("cmd"); await wait(200); const t = () => neo.text().split("#START\n")[1].split("#END")[0].trim().replace(/\n/g, "/");
  for (const n of ["GOGO", "BARLINE"]) { const l = o[n] = []; for (const w of [.5, 1.5, .5, 1.5, 1.5, 1.5]) { await at(w); pen(n); l.push(t()); } while (neo.s.undo) btn("undo"); }
  return o;
}
// 直接編集の中の校正
export async function neat() {
  const o = {}; neo.open("TITLE:t\nBPM:120\nCOURSE:Oni\n#START\n1000000000000000,\n#SCROLL 1.50\n10000000,\n#END\n"); $("menu").click(); $("fText").click(); const t = $("wT");
  $("wTidy").click(); o.a = [$("wS").textContent, t.value.split("#START\n")[1]]; $("wTidy").click(); o.b = $("wS").textContent; t.value = "x"; $("wTidy").click(); o.c = $("wS").textContent; $("wX").click(); o.kept = neo.text().includes("1000000000000000,"); return o;
}
// 最近の3曲。音源も譜面ごとに戻る。n=1 で作り、読み込み直して n=2
export async function lately(n) {
  const o = {}, tja = (t, x = "1,") => new File([`TITLE:${t}\nBPM:120\nCOURSE:Oni\nLEVEL:5\n#START\n${x}\n#END\n`], t + ".tja"), wav = t => { const N = 8000, b = new ArrayBuffer(44 + N * 2), v = new DataView(b), w = (p, s) => [...s].forEach((c, i) => v.setUint8(p + i, c.charCodeAt(0))); w(0, "RIFF"); v.setUint32(4, 36 + N * 2, true); w(8, "WAVEfmt "); [[16, 16, 4], [20, 1, 2], [22, 1, 2], [24, 8000, 4], [28, 16000, 4], [32, 2, 2], [34, 16, 2]].forEach(([p, x, z]) => z === 4 ? v.setUint32(p, x, true) : v.setUint16(p, x, true)); w(36, "data"); v.setUint32(40, N * 2, true); return new File([b], t + ".wav", { type: "audio/wav" }); };
  const keys = () => new Promise(r => { const q = indexedDB.open("neotja-web", 1); q.onsuccess = () => { const k = q.result.transaction("song").objectStore("song").getAllKeys(); k.onsuccess = () => { q.result.close(); r(k.result.length); }; }; }), seen = () => [...document.querySelectorAll("[data-l]")].map(b => b.querySelector("span").textContent), now = () => [neo.text().match(/TITLE:(.*)/)[1], neo.s.track && neo.s.track[0]], pick = async i => { document.querySelector(`[data-l="${i}"]`).click(); await wait(300); };
  if (n === 1) {
    o.first = $("hNext").disabled;
    for (const t of ["A", "B", "C", "D"]) { await neo.files([tja(t), wav(t)]); await wait(80); if (t === "B") { br("k"); await tap(.5); o.edit = body(); } }
    o.now = now(); o.keys = await keys(); $("menu").click(); $("fLast").click(); o.list = seen(); await pick(2); o.b = [...now(), body(), $("sheet").hidden]; o.keys2 = await keys(); $("menu").click(); $("fLast").click(); o.list2 = seen(); $("no").click(); await wait(500);
  } else {
    o.home = !$("home").hidden; o.now = now(); $("hNext").click(); o.list = seen(); await pick(1); o.d = [...now(), $("home").hidden]; await wait(500); $("menu").click(); $("fLast").click(); o.list2 = seen(); await pick(0); o.same = now(); o.keys = await keys();
  }
  return o;
}
// ☰ から起動画面へ戻り、続きから元の譜面へ
export async function title() {
  const o = {}; neo.open("TITLE:t\nBPM:120\nCOURSE:Oni\n#START\n1,\n#END\n"); btn("sel"); btn("play"); await wait(100); $("menu").click(); $("fHome").click(); await wait(50); o.home = [!$("home").hidden, neo.s.playing, neo.s.selOn, $("hNext").disabled, $("sheet").hidden];
  $("hNext").click(); if (!$("sheet").hidden) document.querySelector("[data-l]").click(); o.back = [$("home").hidden, neo.text().includes("TITLE:t")]; $("menu").click(); $("fHelp").click(); await wait(300); o.help = !$("help").hidden; $("hX").click(); return o;
}
