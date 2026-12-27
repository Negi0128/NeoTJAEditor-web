// 音源と打音。打音は free/ の音(いわさん作、CC0)。読めなければ合成音。
let ac = null, out = null, song = null, se = null, don = null, ka = null, src = null;
export const track = { bytes: null, buf: null, name: "" };

// 最初の1打から鳴るように、触られる前に読んでおく
const ready = {};
for (const k of ["don", "ka"]) fetch(`free/${k}.wav`).then(r => r.ok ? r.arrayBuffer() : null).then(b => b &&
  new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100).decodeAudioData(b)).then(b => { if (b) ready[k] = b; }).catch(() => { });

function noise(sec, f) {
  const n = Math.floor(ac.sampleRate * sec), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = f(i / ac.sampleRate);
  return b;
}
export function wake() {
  if (!ac) {
    // 消音スイッチが入っていても曲が鳴るように(iOS 16.4 から)
    try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (_) { }
    ac = new (window.AudioContext || window.webkitAudioContext)();
    // 曲と打音の足し算が 1.0 を超えて割れないように、最後で抑える
    out = ac.createDynamicsCompressor();
    out.threshold.value = -3; out.knee.value = 0; out.ratio.value = 20; out.attack.value = .002; out.release.value = .3;
    out.connect(ac.destination);
    song = ac.createGain(); song.gain.value = .6; song.connect(out);
    se = ac.createGain(); se.gain.value = .6; se.connect(out);
    let ph = 0, prev = 0;
    const sr = ac.sampleRate;
    don = noise(.22, t => { ph += 2 * Math.PI * (85 + 105 * Math.exp(-t * 45)) / sr;
      return Math.tanh((.9 * (Math.sin(ph) + .35 * Math.sin(2 * ph)) * Math.exp(-t * 20) + .45 * (Math.random() * 2 - 1) * Math.exp(-t * 500)) * 1.3) * .85; });
    ka = noise(.05, t => { const z = Math.random() * 2 - 1, hp = z - prev; prev = z;
      return Math.tanh((.9 * hp + .25 * Math.sin(2 * Math.PI * 950 * t)) * Math.exp(-t * 85) * 1.2) * .8; });
  }
  if (ac.state !== "running") ac.resume();
  return ac;
}
// iPhone では、別のアプリから戻った後に「running」のまま時計が止まっていることがある。進んでいるかを見張る
let seen = null, ran = false, lastP = 0;
export function pulse() {
  const n = performance.now(), gap = n - lastP > 1000; lastP = n; if (!ac || ac.state !== "running") { seen = null; return; }
  const t = ac.currentTime; if (seen && t !== seen.t) ran = true; if (!seen || gap || t !== seen.t) seen = { t, at: n };
}
export function live() { if (!ac || ac.state !== "running") return false; if (seen && ac.currentTime !== seen.t) seen = { t: ac.currentTime, at: performance.now() }; return !seen || performance.now() - seen.at < 300; }
export const worked = () => ran;
// 音の口を捨てて作り直す。押された手の中で呼ぶこと
export function renew() {
  stop(); const old = ac; ac = null; seen = null; ran = false; if (old) old.close().catch(() => { });
  try { if (navigator.audioSession) navigator.audioSession.type = "auto"; } catch (_) { }
  return wake();
}
let ahead = [];                        // これから鳴る打音
export function hush() { for (const s of ahead) try { s.stop(); } catch (_) { } ahead = []; }
export function hit(kind, when = 0) {
  wake();
  const s = ac.createBufferSource();
  s.buffer = kind === "k" || kind === "K" ? ready.ka || ka : ready.don || don; s.connect(se);
  s.start(Math.max(when, ac.currentTime));
  if (when > ac.currentTime) { ahead.push(s); s.onended = () => { ahead = ahead.filter(x => x !== s); }; }
}
// 波形を描くための、5ミリ秒ごとの大きさ(0〜1)
export const PEAK = .005;
function peaks(buf) {
  const n = Math.ceil(buf.duration / PEAK), out = new Float32Array(n), d = buf.getChannelData(0), st = buf.sampleRate * PEAK;
  let top = 1e-6;
  for (let i = 0; i < n; i++) { let m = 0; for (let k = Math.floor(i * st), e = Math.min(d.length, (i + 1) * st); k < e; k += 2) { const v = Math.abs(d[k]); if (v > m) m = v; } out[i] = m; if (m > top) top = m; }
  for (let i = 0; i < n; i++) out[i] /= top;
  return out;
}
export async function load(bytes, name) {
  track.bytes = bytes; track.name = name; track.buf = track.peaks = null;
  // 鳴らす口は、まだ無いことも止まっていることもあるので使わない
  const buf = await new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, ac ? ac.sampleRate : 48000).decodeAudioData(bytes.slice(0));
  if (track.bytes !== bytes) return false;   // 読んでいる間に別の曲になった
  track.buf = buf; track.peaks = peaks(buf); return true;
}
// 曲の at 秒から rate 倍で流す。戻り値は「いま耳に届いている秒」を返す関数。
export function start(at, rate) {
  wake();
  const t0 = ac.currentTime + .08;
  if (track.buf) {
    src = ac.createBufferSource(); src.buffer = track.buf; src.playbackRate.value = rate; src.connect(song);
    if (at >= 0) src.start(t0, at); else src.start(t0 - at / rate, 0);
  }
  const lat = () => ac.outputLatency || ac.baseLatency || 0;
  return { now: () => at + (ac.currentTime - t0 - lat()) * rate,
    when: sec => t0 + (sec - at) / rate, clock: () => ac.currentTime };
}
// 音の出口を捨てて作り直す(イヤホンの抜き差しや着信の後に黙ったとき)。押された手の中で呼ぶこと。鳴り出したら true
export async function again() {
  const now = renew(); hit("d");
  for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 100)); if (now.state === "running" && now.currentTime > .1) return true; }
  return false;
}
export function stop() { hush(); try { if (src) src.stop(); } catch (_) { } src = null; }

export const loaded = () => Object.keys(ready);
