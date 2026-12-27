// ゴーゴーの炎。平らな2色の、簡単な絵。判定枠(半径 r)のまわりに舌が並び、上の方だけ長く、ゆらゆら動く
export const OUT = .1;                               // 終わってから消えるまで
const TIPS = 11;
function shape(g, x, y, r, t, len, col) {
  const p = i => { const a = -Math.PI / 2 + i / TIPS * 2 * Math.PI, up = Math.max(0, -Math.sin(a)), q = r * (1 + len * (.35 + .9 * up * up) * (1 + .28 * Math.sin(t * 11 + i * 2.4))); return [x + Math.cos(a) * q * (1 - .22 * up) + r * .05 * Math.sin(t * 8 + i * 1.7), y + Math.sin(a) * q]; };
  g.beginPath(); g.moveTo(...p(0));
  for (let i = 0; i < TIPS; i++) { const a = -Math.PI / 2 + (i + .5) / TIPS * 2 * Math.PI; g.quadraticCurveTo(x + Math.cos(a) * r * .98, y + Math.sin(a) * r * .98, ...p((i + 1) % TIPS)); }
  g.closePath(); g.fillStyle = col; g.fill();
}
export function fire(g, x, y, r, t, out) {
  const k = r * (1 + .15 * Math.max(0, 1 - t / .15)); g.save(); g.globalAlpha = Math.max(0, 1 - out / OUT);
  shape(g, x, y, k * 1.1, t, .62, "#f0642d"); shape(g, x, y, k * 1.02, t + .4, .36, "#ffc13d"); g.restore();
}
