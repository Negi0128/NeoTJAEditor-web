// node test/out.test.mjs 出力先 [譜面のフォルダ] … 字の表と zip を書き、譜面が元のバイトへ戻るかを見る
import fs from "fs"; import path from "path"; import * as O from "../out.js"; import * as T from "../tja.js";
const [, , to, dir] = process.argv, tab = [];
for (let n = 0x80; n < 0x10000; n++) { if (n >= 0xD800 && n < 0xE000) continue; const e = O.encode(String.fromCharCode(n)); if (!e.bad.length) tab.push([n, [...e.bytes]]); }
fs.writeFileSync(path.join(to, "table.json"), JSON.stringify(tab));
fs.writeFileSync(path.join(to, "t.zip"), Buffer.from(await O.zip([{ name: "日本語 曲.tja", bytes: O.encode("TITLE:あ〜\r\n").bytes }, { name: "音.ogg", bytes: new Uint8Array(3e6).map((_, i) => i * 7) }]).arrayBuffer()));
let n = 0, utf = 0; const bad = [];
const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.tja$/i.test(p)) {
  const b = fs.readFileSync(p), a = new Uint8Array(b); let u = b[0] === 0xEF; if (!u) try { new TextDecoder("utf-8", { fatal: true }).decode(a); u = a.some(x => x > 127); } catch (_) { } if (u || b[0] === 0xFF) { utf++; continue; }
  const t = T.decode(a.buffer), e2 = O.encode(t); n++; if (e2.bad.length || Buffer.compare(Buffer.from(e2.bytes), b)) bad.push(p + " " + e2.bad.slice(0, 5).join("")); } } };
if (dir) walk(dir); console.log(`譜面 ${n}(ほかに UTF-8 など ${utf}) 元と違う ${bad.length}`); bad.slice(0, 12).forEach(x => console.log(x));
