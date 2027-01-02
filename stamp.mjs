// 公開の前に: sw.js の印を中身に合わせる。--check なら、合っているかだけ見る
import fs from "fs"; import { createHash } from "crypto";
const at = f => new URL(f, import.meta.url), sw = fs.readFileSync(at("sw.js"), "utf8"), files = JSON.parse(sw.match(/FILES = (\[.*?\])/)[1]), h = createHash("sha256");
// 改行の違い(git の CRLF)で変わらないように揃える
for (const f of files) { const b = fs.readFileSync(at(f === "./" ? "index.html" : f)); h.update(f).update(/\.(js|css|html|webmanifest)$|\/$/.test(f) ? b.toString("utf8").replace(/\r/g, "") : b); }
const v = h.digest("hex").slice(0, 10), ok = sw.includes(`V = "${v}"`);
if (process.argv[2] === "--check") { console.log(ok ? "合っている" : "古い。node stamp.mjs を実行する"); process.exit(ok ? 0 : 1); }
if (!ok) fs.writeFileSync(at("sw.js"), sw.replace(/V = "[^"]*"/, `V = "${v}"`)); console.log(v);
