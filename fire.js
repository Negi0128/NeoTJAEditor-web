// ゴーゴーの見た目。レーンは虹色、判定枠はオレンジの丸になり、炎が右上へ1本なびく。絵は使わずに描く
export const OUT = .1;                               // 終わってから消えるまで
const SKY = [[0, "#cfe64e"], [.13, "#a0c99c"], [.28, "#86a9cf"], [.43, "#838bc9"], [.62, "#9a83be"], [.82, "#9a82b0"], [1, "#8f7b94"]];
export function lane(g, x, y, w, h) { const k = g.createLinearGradient(x, 0, x + w, 0); for (const [p, c] of SKY) k.addColorStop(p, c); g.fillStyle = k; g.fillRect(x, y, w, h); }
// 丸から右上へ伸びる尾。len は枠の半径の何倍先まで届くか
function tail(g, x, y, r, a, len, col) {
  const tx = x + Math.cos(a) * r * len, ty = y + Math.sin(a) * r * len, s = 1.15, p = (q, d) => [x + Math.cos(q) * r * d, y + Math.sin(q) * r * d];
  g.beginPath(); g.arc(x, y, r, a + s, a - s + 2 * Math.PI); g.quadraticCurveTo(...p(a - .36, 1.2), tx, ty); g.quadraticCurveTo(...p(a + .12, 1.3), ...p(a + s, 1)); g.closePath(); g.fillStyle = col; g.fill();
}
export function fire(g, x, y, r, t, out) {
  const a = -.82 + .05 * Math.sin(t * 9), k = r * (1 + .15 * Math.max(0, 1 - t / .15)), w = Math.sin(t * 15), R = .94 * k; g.save(); g.globalAlpha = .82 * Math.max(0, 1 - out / OUT);
  tail(g, x, y, k * 1.08, a, 2.35 + .12 * w, "#f0643c"); tail(g, x, y, k, a + .03, 1.85 - .1 * w, "#f78c2c");
  g.globalAlpha = Math.max(0, 1 - out / OUT); g.beginPath(); g.arc(x, y, R, 0, 7); g.fillStyle = "#f7a021"; g.fill();
  g.beginPath(); g.arc(x, y, R * .9, 0, 7); g.lineWidth = Math.max(1.5, r * .05); g.strokeStyle = "#ffdc3c"; g.stroke(); g.restore();
}
