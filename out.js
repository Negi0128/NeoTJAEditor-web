// 書き出し。字は Shift_JIS(cp932)、zip は圧縮なし。
let table = null;
function build() {
  table = new Map(); const dec = new TextDecoder("shift_jis"), leads = [];
  for (let a = 0x81; a <= 0xFC; a++) if (a < 0xA0 || a > 0xDF) leads.push(a);
  for (const a of leads) for (let b = 0x40; b <= 0xFC; b++) {
    if (b === 0x7F) continue;
    const s = dec.decode(new Uint8Array([a, b])); if (s.length !== 1 || s === "\uFFFD") continue;
    // 同じ字が2か所にあるものは Windows と同じ側を使う(先の方。NEC 選定 IBM 拡張だけは後の方)
    const was = table.get(s); if (was === undefined || (was >> 8 === 0xED || was >> 8 === 0xEE)) table.set(s, a << 8 | b);
  }
  for (let b = 0xA1; b <= 0xDF; b++) table.set(String.fromCharCode(0xFF61 + b - 0xA1), b);
  // iPhone のキーボードが出す字のうち、Windows では別の番号になっているもの
  for (const [a, b] of ["〜～", "−－", "‖∥", "—―", "¢￠", "£￡", "¬￢"]) if (table.has(b) && !table.has(a)) table.set(a, table.get(b));
}
// { bytes, bad }。書けない字があるときは BOM 付きの UTF-8 にして、その字を bad に入れる
export function encode(text) {
  if (!table) build();
  const out = [], bad = new Set();
  for (const ch of text) { const n = ch.charCodeAt(0); if (ch.length === 1 && n < 0x80) { out.push(n); continue; } const v = table.get(ch); if (v === undefined) bad.add(ch); else if (v > 255) out.push(v >> 8, v & 255); else out.push(v); }
  return bad.size ? { bytes: new TextEncoder().encode("\uFEFF" + text), bad: [...bad] } : { bytes: new Uint8Array(out), bad: [] };
}

const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? n >>> 1 ^ 0xEDB88320 : n >>> 1; return n >>> 0; });
function crc(b) { let c = -1; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ c >>> 8; return (c ^ -1) >>> 0; }
// files: [{ name, bytes }]
export function zip(files, now = new Date()) {
  const parts = [], dir = []; let at = 0;
  const t = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1, d = now.getFullYear() - 1980 << 9 | now.getMonth() + 1 << 5 | now.getDate();
  const head = (sig, more, list) => { const b = new Uint8Array(4 + more), v = new DataView(b.buffer); v.setUint32(0, sig, true); let p = 4; for (const [n, x] of list) { n === 2 ? v.setUint16(p, x, true) : v.setUint32(p, x, true); p += n; } return b; };
  for (const f of files) {
    const name = new TextEncoder().encode(f.name), n = f.bytes.length, c = crc(f.bytes);
    const same = [[2, 20], [2, 0x800], [2, 0], [2, t], [2, d], [4, c], [4, n], [4, n], [2, name.length], [2, 0]];   // 0x800: 名前は UTF-8
    parts.push(head(0x04034B50, 26, same), name, f.bytes);
    dir.push(head(0x02014B50, 42, [[2, 20], ...same, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]]), name); at += 30 + name.length + n;
  }
  const size = dir.reduce((s, b) => s + b.length, 0);
  return new Blob([...parts, ...dir, head(0x06054B50, 18, [[2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, at], [2, 0]])], { type: "application/zip" });
}
// zip の中身の一覧 [{ name, read() }]。大きな zip でも、要る所だけを読む。読めない zip は投げる
export async function unzip(blob) {
  const get = async (a, n) => new DataView(await blob.slice(a, a + n).arrayBuffer()), from = Math.max(0, blob.size - 65557), tail = await get(from, 65557);
  let e = tail.byteLength - 22; while (e >= 0 && tail.getUint32(e, true) !== 0x06054B50) e--; if (e < 0) throw Error("zip ではない");
  const size = tail.getUint32(e + 12, true), at = tail.getUint32(e + 16, true), n = tail.getUint16(e + 10, true), v = await get(at, size), list = [];
  for (let i = 0, p = 0; i < n; i++) {
    if (v.getUint32(p, true) !== 0x02014B50) throw Error("壊れた zip");
    const flag = v.getUint16(p + 8, true), how = v.getUint16(p + 10, true), sum = v.getUint32(p + 16, true), packed = v.getUint32(p + 20, true), full = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), pos = v.getUint32(p + 42, true), raw = new Uint8Array(v.buffer, p + 46, nl);
    let name; try { name = new TextDecoder("utf-8", { fatal: true }).decode(raw); } catch (_) { name = new TextDecoder("shift_jis").decode(raw); }
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true); name = name.normalize("NFC").replace(/\\/g, "/");
    if (/\/$|(^|\/)(__MACOSX\/|\._)/.test(name)) continue;
    list.push({ name, read: async () => {
      if (flag & 1 || how !== 0 && how !== 8 || full > 4e8) throw Error("開けない形");
      const h = await get(pos, 30), a = pos + 30 + h.getUint16(26, true) + h.getUint16(28, true), part = blob.slice(a, a + packed);
      const b = new Uint8Array(await (how ? new Response(part.stream().pipeThrough(new DecompressionStream("deflate-raw"))) : part).arrayBuffer());
      if (b.length !== full || crc(b) !== sum) throw Error("中身が壊れている"); return b;
    } });
  }
  return list;
}
export const safe = s => s.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").replace(/^[\s.]+|[\s.]+$/g, "").slice(0, 80);
