// 重い計算は画面と別の所で: ogg への変換と、BPM・OFFSET の当たり
import { guess } from "./guess.js";
async function ogg(ch, rate, tell) {
  const none = { wasi_snapshot_preview1: { proc_exit: c => { throw Error("exit " + c); } }, env: { emscripten_notify_memory_growth() { } } };
  const m = (await WebAssembly.instantiate(await (await fetch("lib/ogg.wasm")).arrayBuffer(), none)).instance.exports; m._initialize();
  const p = m.malloc(16); new Uint32Array(m.memory.buffer, p, 2).set([ch.length, rate]);
  new Float32Array(m.memory.buffer, p + 8, 1)[0] = 6; new Int32Array(m.memory.buffer, p + 12, 1)[0] = Math.random() * 2 ** 31;   // 音質は PC 版と同じ 6
  const ref = m.enc_init(p), out = [], N = 65536, len = ch[0].length; m.free(p); if (!ref) throw Error("enc_init");
  const got = n => { if (n < 0) throw Error("encode " + n); const at = m.enc_get_out_buf(ref); out.push(new Uint8Array(m.memory.buffer, at, n).slice()); };
  for (let i = 0; i < len; i += N) {
    const n = Math.min(N, len - i), at = m.enc_get_pcm(ref, n), ps = [...new Int32Array(m.memory.buffer, at, ch.length)];
    ps.forEach((q, k) => new Float32Array(m.memory.buffer, q, n).set(ch[k].subarray(i, i + n)));
    got(m.enc_encode(ref, n)); tell(Math.min(1, (i + n) / len));
  }
  got(m.enc_flush(ref)); return new Uint8Array(await new Blob(out).arrayBuffer());
}
onmessage = async e => {
  try {
    const { ch, rate, enc } = e.data, mono = ch.length < 2 ? ch[0] : ch[0].map((v, i) => (v + ch[1][i]) / 2), g = guess(mono, rate);
    postMessage({ guess: g }); const o = enc ? await ogg(ch, rate, p => postMessage({ p })) : null;
    postMessage({ done: true, ogg: o }, o ? [o.buffer] : []);
  } catch (x) { postMessage({ error: String(x) }); }
};
