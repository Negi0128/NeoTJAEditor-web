// 直接編集の色分け。決まりも色も PC 版(highlighter.py)と同じ
const NOTE = { 0: "z", 1: "d", 2: "k", 3: "d B", 4: "k B" }, BAND = { 5: "r", 6: "r B", 7: "b", 9: "b" }, NUM = /[5-9]/g;
const esc = s => s.replace(/[&<]/g, c => c === "&" ? "&amp;" : "&lt;"), tag = (k, s) => s ? `<b class="${k}">${esc(s)}</b>` : "", isCmd = s => /^\s*#/.test(s), codeOf = s => { const i = s.indexOf("//"); return i < 0 ? s : s.slice(0, i); };
// 行をまたぐもの(譜面の中かどうか・連打の帯・続いた SCROLL)だけ、先に全体を見ておく。返すのは i 行目の HTML を作る関数
export function colors(lines) {
  const inside = new Uint8Array(lines.length), warn = new Set(), bands = new Map(); let on = false, last = -1, open = null;
  const put = (i, a, b, k) => { if (!bands.has(i)) bands.set(i, []); bands.get(i).push([a, b, k]); }, lone = () => { if (open) put(open.i, open.at, open.at + 1, open.k); open = null; };
  for (let i = 0; i < lines.length; i++) {
    const s = lines[i];
    if (isCmd(s)) {
      const t = s.trim(); if (t.startsWith("#START")) on = true; else if (t.startsWith("#END")) { on = false; lone(); }
      if (t.startsWith("#SCROLL")) { if (last >= 0) warn.add(last).add(i); last = i; } else last = -1;
      continue;
    }
    if (!s.trim() || /[\d,]/.test(s) || /^\s*\/\//.test(s)) last = -1;
    if (!on) continue; inside[i] = 1;
    const c = codeOf(s); NUM.lastIndex = 0;
    for (let m; m = NUM.exec(c);) {
      if (m[0] !== "8") { if (!open) open = { i, at: m.index, k: BAND[m[0]] }; continue; }
      if (!open) continue;
      for (let n = open.i; n <= i; n++) if (n === open.i || n === i || inside[n]) put(n, n === open.i ? open.at : 0, n === i ? m.index + 1 : Infinity, open.k);
      open = null;
    }
  }
  lone();
  return i => {
    const s = lines[i], c = codeOf(s), rest = tag("c", s.slice(c.length));
    if (isCmd(s)) return tag(warn.has(i) ? "w" : /^\s*#LYRIC/.test(s) ? "l" : "m", s);
    if (!inside[i]) { const p = c.indexOf(":"); return (p < 0 ? esc(c) : tag("h", c.slice(0, p)) + ":" + tag("v", c.slice(p + 1))) + rest; }
    const l = bands.get(i) || []; let o = "", k = "", from = 0, n = 0;
    for (let x = 0; x <= c.length; x++) { while (n < l.length && x >= l[n][1]) n++; const q = x === c.length ? null : n < l.length && x >= l[n][0] ? l[n][2] : NOTE[c[x]] || ""; if (q !== k) { o += k ? tag(k, c.slice(from, x)) : esc(c.slice(from, x)); k = q; from = x; } }
    return o + rest;
  };
}
