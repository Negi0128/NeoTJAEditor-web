// 曲と打音。叩いた音を少しでも早く出すため、打音には何も挟まない。打音は free/ の音(いわさん作、CC0)
let ac = null, song = null, se = null, src = null, diff = [];
const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext, raw = {}, ready = {};
for (const k of ["don", "ka"]) fetch(`free/${k}.wav`).then(r => r.arrayBuffer()).then(b => new Off(1, 1, 48000).decodeAudioData(b)).then(b => { raw[k] = b; });
export function wake() {
  if (!ac) {
    try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (_) { }
    ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: "interactive" });
    song = ac.createGain(); song.gain.value = .5; song.connect(ac.destination);
    se = ac.createGain(); se.gain.value = .5; se.connect(ac.destination);
  }
  if (ac.state !== "running") ac.resume();
  return ac;
}
export const decode = bytes => new Off(1, 1, ac ? ac.sampleRate : 48000).decodeAudioData(bytes.slice(0));
// 頭の無音を切っておく(叩いてから鳴るまでを縮める)
function trim(b) {
  const d = b.getChannelData(0); let i = 0; while (i < d.length && Math.abs(d[i]) < .01) i++;
  return Math.max(0, i / b.sampleRate - .0005);
}
export function hit(kind, when = 0) {
  const k = kind === "k" || kind === "K" ? "ka" : "don", b = raw[k]; if (!ac || !b) return;
  if (ready[k] == null) ready[k] = trim(b);
  const s = ac.createBufferSource(); s.buffer = b; s.connect(se); s.start(when, ready[k]);
}
// 音の時計は刻みが粗いので、細かい時計(performance)に重ねて読む。ms を渡すとその瞬間の音の時刻
export function clock(ms = performance.now()) {
  const p = performance.now() / 1000; diff.push([p, ac.currentTime - p]);
  while (diff[0][0] < p - .5) diff.shift();
  return ms / 1000 + Math.max(...diff.map(q => q[1]));
}
export const moving = async () => { for (let i = 0; i < 100; i++) { const t = ac.currentTime; await new Promise(r => setTimeout(r, 25)); if (ac.state === "running" && ac.currentTime > t) { diff = []; return true; } } return false; };
// 譜面の at 秒から始める。offset は TJA の OFFSET。戻り値は「ms の瞬間に聞こえている譜面の秒」を返す関数と、その逆
export function start(buf, at, offset) {
  const t0 = ac.currentTime + .1, from = at - offset; diff = [];
  if (buf) { src = ac.createBufferSource(); src.buffer = buf; src.connect(song); if (from >= 0) src.start(t0, from); else src.start(t0 - from, 0); }
  const late = ac.outputLatency || ac.baseLatency || 0;
  return { at: ms => at + clock(ms) - t0 - late, when: s => t0 + s - at };
}
export function stop() { try { if (src) src.stop(); } catch (_) { } src = null; }
