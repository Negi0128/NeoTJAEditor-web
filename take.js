// 端末の中のファイル(動画・音)から、譜面に使う ogg を作る。
const u32 = (v, p) => v.getUint32(p), tag = (v, p) => String.fromCharCode(v.getUint8(p), v.getUint8(p + 1), v.getUint8(p + 2), v.getUint8(p + 3));
const view = async (f, a, b) => new DataView(await f.slice(a, b).arrayBuffer());
function* boxes(v, a, b) { while (a + 8 <= b) { let n = u32(v, a), h = 8; if (n === 1 && a + 16 <= b) { n = Number(v.getBigUint64(a + 8)); h = 16; } else if (!n) n = b - a; if (n < h || a + n > b) return; yield { t: tag(v, a + 4), a: a + h, b: a + n }; a += n; } }
const inside = (v, box, ...path) => path.reduce((q, t) => q && [...boxes(v, q.a, q.b)].find(z => z.t === t), box);

// mp4・mov の中の AAC だけを抜き出す。映像は読まない。読めない形なら null
export async function aac(file) {
  let at = 0, moov = null;
  while (at + 8 <= file.size) {
    const h = await view(file, at, Math.min(file.size, at + 16)); if (h.byteLength < 8) break;
    let n = u32(h, 0); const t = tag(h, 4); if (!at && !["ftyp", "moov", "mdat", "wide", "free", "skip"].includes(t)) return null;
    if (n === 1 && h.byteLength === 16) n = Number(h.getBigUint64(8)); else if (!n) n = file.size - at;
    if (n < 8) return null; if (t === "moov") { if (n > 1 << 26) return null; moov = await view(file, at, at + n); break; } at += n;
  }
  if (!moov) return null;
  const v = moov, root = inside(v, { a: 0, b: v.byteLength }, "moov");
  for (const tr of root ? boxes(v, root.a, root.b) : []) {
    if (tr.t !== "trak") continue;
    const hd = inside(v, tr, "mdia", "hdlr"), st = inside(v, tr, "mdia", "minf", "stbl"); if (!hd || !st || tag(v, hd.a + 8) !== "soun") continue;
    const box = t => inside(v, st, t), sd = box("stsd"), sz = box("stsz"), sc = box("stsc"), co = box("stco") || box("co64"); if (!sd || !sz || !sc || !co || tag(v, sd.a + 12) !== "mp4a") continue;
    const c = config(v, sd); if (!c) continue;
    const n = u32(v, sz.a + 8), same = u32(v, sz.a + 4), size = i => same || u32(v, sz.a + 12 + i * 4), chunks = u32(v, co.a + 4), runs = u32(v, sc.a + 4); if (!n || !chunks || !runs) continue;
    const where = i => co.t === "stco" ? u32(v, co.a + 8 + i * 4) : Number(v.getBigUint64(co.a + 8 + i * 8)), list = [];   // [位置, 大きさ]
    for (let k = 0, r = 0, i = 0; k < chunks && i < n; k++) {
      while (r + 1 < runs && u32(v, sc.a + 8 + (r + 1) * 12) <= k + 1) r++;
      for (let p = where(k), e = Math.min(n, i + u32(v, sc.a + 12 + r * 12)); i < e; i++) { list.push([p, size(i)]); p += size(i); }
    }
    let total = 0; for (const [, z] of list) { if (z > 8184) return null; total += z + 7; }
    const out = new Uint8Array(total); let o = 0;
    for (let i = 0; i < list.length;) {
      // 近い所はまとめて読む(1回 4MB まで)
      const s = list[i][0]; let j = i, e = s; while (j < list.length && list[j][0] >= e && list[j][0] - e < 65536 && list[j][0] + list[j][1] - s < 1 << 22) { e = list[j][0] + list[j][1]; j++; }
      const b = new Uint8Array(await file.slice(s, e).arrayBuffer()); if (b.length < e - s) return null;
      for (; i < j; i++) { const [p, z] = list[i], l = z + 7; out.set([255, 241, c.type - 1 << 6 | c.fi << 2 | c.ch >> 2, (c.ch & 3) << 6 | l >> 11, l >> 3 & 255, (l & 7) << 5 | 31, 252], o); out.set(b.subarray(p - s, p - s + z), o + 7); o += l; }
    }
    return { bytes: out.buffer, rate: c.rate };
  }
  return null;
}
const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000];
function config(v, sd) {
  let p = -1; for (let i = sd.a + 16; i + 4 < sd.b; i++) if (tag(v, i) === "esds") { p = i + 8; break; } if (p < 0) return null;
  const head = () => { const t = v.getUint8(p++); let n = 0, b; do { b = v.getUint8(p++); n = n << 7 | b & 127; } while (b & 128); return [t, n]; };
  if (head()[0] !== 3) return null; const fl = v.getUint8(p + 2); p += 3 + (fl & 128 ? 2 : 0); if (fl & 64) p += 1 + v.getUint8(p); if (fl & 32) p += 2;
  if (head()[0] !== 4 || v.getUint8(p) !== 0x40) return null; p += 13; if (head()[0] !== 5) return null;
  let bit = p * 8; const read = n => { let x = 0; while (n--) { x = x << 1 | v.getUint8(bit >> 3) >> 7 - (bit & 7) & 1; bit++; } return x; };
  let type = read(5); const fi = read(4), ch = fi < 12 ? read(4) : 0; let rate = RATES[fi];
  if (type === 5 || type === 29) { rate = RATES[read(4)] || rate * 2; type = read(5); }
  return type < 1 || type > 4 || ch < 1 || ch > 7 ? null : { type, fi, ch, rate: rate < 32000 ? rate * 2 : rate };
}
const decode = (bytes, rate) => new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, rate).decodeAudioData(bytes);
const isOgg = async f => tag(await view(f, 0, 4).then(v => v.byteLength < 4 ? new DataView(new ArrayBuffer(4)) : v), 0) === "OggS";

// 戻り値 { bytes: ogg, guess: {bpm, offset}, sec }。tell は変換の進み(0〜1)
export async function take(file, tell = () => { }) {
  const ogg = await isOgg(file), cut = ogg ? null : await aac(file).catch(() => null), whole = async () => decode(await file.arrayBuffer(), 48000);
  let buf; try { buf = cut ? await decode(cut.bytes, cut.rate) : await whole(); } catch (e) { if (!cut) throw e; buf = await whole(); }
  const get = i => buf.getChannelData(i), n = buf.numberOfChannels, ch = [get(0).slice()]; if (n > 1) ch.push(get(1).slice());
  if (n > 4) { const c = get(2); for (const d of ch) for (let i = 0; i < d.length; i++) d[i] = (d[i] + .707 * c[i]) * .7; }   // 5.1ch は真ん中の声を左右へ
  const sec = buf.duration, rate = buf.sampleRate; buf = null;
  const w = new Worker(new URL("work.js", import.meta.url), { type: "module" }); let g = null;
  try {
    const out = await new Promise((ok, no) => {
      w.onerror = e => no(Error(e.message || "worker")); w.onmessage = ({ data: d }) => { if (d.guess) g = d.guess; else if (d.p) { if (tell(d.p) === false) no(Error("やめた")); } else if (d.error) no(Error(d.error)); else if (d.done) ok(d.ogg); };
      w.postMessage({ ch, rate, enc: !ogg }, ch.map(c => c.buffer));
    });
    return { bytes: ogg ? await file.arrayBuffer() : out.buffer, guess: g, sec, rate, cut: !!cut };
  } finally { w.terminate(); }
}
