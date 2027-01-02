// 連打の扇と、風船のふくらみ・破裂。PC 版でスキンを使ったときの形を、平らな色で簡単に描く。時間と大きさの段階は PC 版と同じ
export const HOLD = 1.433, FADE = .083, BURST = .167, POP = 45, ROLL = 18;    // 扇を残す秒、薄れる秒、破片の秒、風船と連打の速さ(打/秒)
const INK = "#1a1a1a", STEP = [[34, 19, "#f2642a"], [43, 26, "#f98a1d"], [52, 32, "#fcb41f"], [61, 46, "#ffe21c"], [61, 53, "#fff0a0"]];   // 結び目からの距離、半径、色
export const total = n => Math.max(1, Math.floor((n.end.sec - n.sec) * ROLL + 1e-6));
export const done = (n, s) => { const k = total(n), d = n.end.sec - n.sec; return s < n.sec - 1e-6 ? 0 : d <= 0 ? k : Math.min(k, Math.floor((s - n.sec) / d * k + 1e-6) + 1); };
export const popAt = n => n.sec + (n.count - 1) / POP;
export const pops = n => n.count >= 1 && Math.floor((n.end.sec - n.sec) * POP + 1e-6) >= n.count;
// 叩くほど黄色から赤へ。10打でいちばん赤い
export function heat(n, s) { const h = Math.min(1, done(n, s) / 10), m = (a, b) => Math.round(a + (b - a) * h); return h ? `rgb(${m(246, 245)},${m(201, 84)},${m(69, 58)})` : null; }
// いま出す数。連打は終わった後もしばらく残し、次の連打か風船が来たら替わる
export function now(notes, s) {
  let q = null; for (const n of notes) if (n.end && n.sec <= s + 1e-6) q = n; if (!q) return null;
  if (q.type === "b") { const k = Math.floor((s - q.sec) * POP + 1e-6) + 1; return s < q.end.sec && k < q.count ? { n: q, count: q.count - k, balloon: true, a: 1 } : null; }
  const left = q.end.sec + HOLD - s; return left <= 0 ? null : { n: q, count: done(q, s), a: Math.min(1, left / FADE) };
}
const num = (g, t, x, y, h, font, col, line) => { g.font = `800 ${h}px ${font}`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round"; if (line) { g.lineWidth = h * .2; g.strokeStyle = INK; g.strokeText(t, x, y); } g.fillStyle = col; g.fillText(t, x, y); };
export function fan(g, x, y, R, count, font) {
  const A = 1.1, N = 7, a0 = -Math.PI / 2 - A, arc = (p, q, col) => { g.beginPath(); g.arc(x, y, R, p, q); g.arc(x, y, R * .34, q, p, true); g.closePath(); g.fillStyle = col; g.fill(); };
  g.lineJoin = "round"; g.beginPath(); g.moveTo(x, y); g.arc(x, y, R, a0, a0 + 2 * A); g.closePath(); g.lineWidth = Math.max(3, R * .09); g.strokeStyle = INK; g.stroke(); g.fillStyle = "#8a4a22"; g.fill();
  for (let i = 0; i < N; i++) arc(a0 + i / N * 2 * A, a0 + (i + 1) / N * 2 * A, i % 2 ? "#ffe44d" : "#f7b71f");
  num(g, String(count), x, y - R * .6, R * .56, font, "#fff", true);
}
export function bubble(g, x, y, h, count, font) {
  const w = h * .68, v = h * .46, cy = y - h * .54; g.lineJoin = "round"; g.lineWidth = Math.max(3, h * .07); g.strokeStyle = INK; g.fillStyle = "#fff";
  g.beginPath(); g.ellipse(x, cy, w, v, 0, Math.PI * .68, Math.PI * 2.56); g.lineTo(x - w * .42, y + h * .06); g.closePath(); g.stroke(); g.fill(); num(g, String(count), x, cy + h * .02, h * .62, font, INK);
}
// 連打の下の字。PC 版と同じで、「連打」から「ー」を終わりまで伸ばし、「っ!!」で締める。短くて入らなければ「連打」だけ
export function rollWord(g, x, e, y, h, font, big) {
  g.font = `800 ${h}px ${font}`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round"; g.strokeStyle = "#000"; g.fillStyle = "#fff"; g.lineWidth = 3;
  const t = big ? "連打(大)" : "連打", put = (t, x) => { g.strokeText(t, x, y); g.fillText(t, x, y); }, a = x + g.measureText(t).width / 2 + h * .12, w = g.measureText("っ!!").width, b = e - w * .1, k = Math.max(1.5, h * .13);
  if (b - a > h * .4) { g.fillStyle = "#000"; g.fillRect(a - 1.5, y - k / 2 - 1.5, b - a + 3, k + 3); g.fillStyle = "#fff"; g.fillRect(a, y - k / 2, b - a, k); put("っ!!", b + w / 2 + h * .08); }
  put(t, x);
}
// (x, y) は判定枠の中心。結び目がそこに来て、右へふくらむ
export function balloon(g, x, y, k, n, s) {
  const e = pops(n) ? popAt(n) : n.end.sec, w = Math.max(1.5, 3 * k), knot = () => { g.beginPath(); g.ellipse(x, y, 8 * k, 9 * k, 0, 0, 7); g.lineWidth = w; g.strokeStyle = INK; g.fillStyle = "#e8402c"; g.fill(); g.stroke(); };
  if (s < e) {
    const [d, r, col] = STEP[Math.min(4, Math.max(0, Math.floor((s - n.sec) / Math.max(1e-6, e - n.sec) * 5)))], c = x + d * k, R = r * k, t = Math.max(x + 3 * k, c - R * 1.25);
    knot(); g.beginPath(); g.arc(c, y, R, -Math.PI * .72, Math.PI * .72); g.quadraticCurveTo(t, y + 5 * k, x + 4 * k, y + 5 * k); g.lineTo(x + 4 * k, y - 5 * k); g.quadraticCurveTo(t, y - 5 * k, c + Math.cos(Math.PI * .72) * R, y - Math.sin(Math.PI * .72) * R); g.closePath();
    g.lineJoin = "round"; g.lineWidth = w; g.strokeStyle = INK; g.fillStyle = col; g.fill(); g.stroke(); return;
  }
  const t = (s - e) / BURST; if (!pops(n) || t >= 1) return;
  const c = x + 67 * k, R = (52 + 16 * t) * k; g.save(); g.globalAlpha = t < .5 ? 1 : 2 - 2 * t; g.lineJoin = "round"; g.lineWidth = w; g.strokeStyle = INK; g.fillStyle = "#fff";
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + .3, b = .36 - .08 * (i % 2); g.beginPath(); g.arc(c, y, R, a - b, a + b); g.quadraticCurveTo(c + Math.cos(a + b * .3) * R * .9, y + Math.sin(a + b * .3) * R * .9, c + Math.cos(a) * R * .7, y + Math.sin(a) * R * .7); g.quadraticCurveTo(c + Math.cos(a - b * .3) * R * .9, y + Math.sin(a - b * .3) * R * .9, c + Math.cos(a - b) * R, y + Math.sin(a - b) * R); g.closePath(); g.stroke(); g.fill(); }
  g.restore();
}
// 流れてくる風船音符の、丸の右に付くしぼんだ風船。丸そのものは音符と同じ描き方で上に重ねる
export function limp(g, x, y, r) {
  const c = x + 2.95 * r, R = .8 * r, a = Math.PI * .62; g.lineJoin = "round"; g.lineWidth = Math.max(1.5, r * .08); g.strokeStyle = INK;
  g.beginPath(); g.moveTo(x + 1.2 * r, y - .32 * r); g.bezierCurveTo(x + 1.9 * r, y - .32 * r, x + 2.05 * r, y - .55 * r, c + Math.cos(a) * R, y - Math.sin(a) * R); g.arc(c, y, R, -a, a); g.bezierCurveTo(x + 2.05 * r, y + .55 * r, x + 1.9 * r, y + .32 * r, x + 1.2 * r, y + .32 * r); g.closePath(); g.fillStyle = "#ff6a1f"; g.fill(); g.stroke();
  g.beginPath(); g.rect(x + .85 * r, y - .4 * r, .47 * r, .8 * r); g.fillStyle = "#ff9a3c"; g.fill(); g.stroke();
}
