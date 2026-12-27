// ゴーゴーの炎。素材は使わず、揺らぎを計算して絵を作る。半径 1 の判定枠のまわりが燃え、上へ伸びる
const N = 16, S = 150, REACH = 2.5, UP = 1.62;      // コマの数、1コマの大きさ、描く広さ(枠の半径の何倍か)、枠の中心を下げる割合
let sheet = null;
const rnd = (() => { let s = 20261227; return () => (s = Math.imul(s ^ s >>> 15, s | 1), s ^= s + Math.imul(s ^ s >>> 7, s | 61), ((s ^ s >>> 14) >>> 0) / 4294967296); })();
const G = new Float32Array(4096).map(rnd), soft = t => t * t * (3 - 2 * t);
// 縦は 8 で一回りする揺らぎ。上へ流して最後のコマから最初のコマへ戻れる
function noise(x, y, k) {
  const X = Math.floor(x), Y = Math.floor(y), a = soft(x - X), b = soft(y - Y), q = (i, j) => G[((i & 31) + ((j % 8 + 8) % 8) * 32 + k * 256) & 4095];
  return (q(X, Y) * (1 - a) + q(X + 1, Y) * a) * (1 - b) + (q(X, Y + 1) * (1 - a) + q(X + 1, Y + 1) * a) * b;
}
const mix = (a, b, t) => a + (b - a) * t, RAMP = [[0, 120, 8, 0, 0], [.22, 226, 36, 6, 120], [.45, 255, 104, 14, 205], [.7, 255, 184, 44, 235], [1, 255, 244, 176, 255]];
function make() {
  const cv = document.createElement("canvas"); cv.width = S * 4; cv.height = S * N / 4; const g = cv.getContext("2d");
  for (let f = 0; f < N; f++) {
    const im = g.createImageData(S, S), d = im.data, t = f / N * 8;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const x = (i / S * 2 - 1) * REACH, y = (j / S * 2 - UP + .38) * REACH - .3, w = noise(x * 1.5 + 9, y * 1.1 + t, 1) - .5, sx = x + w * .42 * Math.max(0, .5 - y), up = Math.max(0, -y);
      const r = Math.hypot(sx * (1 + up * .16), y < 0 ? y / 1.42 : y * 1.06), n = noise(sx * 2.6, y * 1.25 + t, 2) * .62 + noise(sx * 5.4 + 3, y * 2.4 + t * 2, 3) * .38;
      let v = r < 1 ? .5 + .5 * r * r : 1 - (r - 1) * 1.55; v += (n - .52) * (r < .8 ? .35 : 1.55); 
      const h = Math.hypot(x, y); v = Math.max(0, Math.min(h < 1.25 ? .8 + .2 * soft(Math.max(0, h - .85) / .4) : 1, v)); if (!v) continue;
      let k = 1; while (RAMP[k][0] < v) k++; const a = RAMP[k - 1], b = RAMP[k], u = (v - a[0]) / (b[0] - a[0]), p = (j * S + i) * 4; for (let z = 0; z < 4; z++) d[p + z] = mix(a[z + 1], b[z + 1], u);
      d[p + 3] *= .5 + .5 * soft(Math.max(0, Math.min(1, (h - .55) / .5)));   // 枠の中は薄く。音符と輪が埋もれない
    }
    g.putImageData(im, f % 4 * S, (f >> 2) * S);
  }
  return cv;
}
// 時間は PC 版の実測に合わせる: 2コマで山、16コマで落ち着き、終わって 0.1 秒で消える
export const OUT = .1;
export function size(t) { return t < .033 ? .61 + (1.78 - .61) * (Math.max(0, t) / .033) ** .3 : 1 + .78 * Math.max(0, 1 - (t - .033) / .267) ** .7; }
export const open = t => t < .033 ? .16 : Math.min(1, .16 + .84 * (t - .033) / .083);
// 絵づくりは少し重いので、ゴーゴーの頭で引っかからないよう先に済ませておく
export const warm = () => { sheet = sheet || make(); };
export function fire(g, x, y, r, t, out) {
  sheet = sheet || make(); const f = Math.floor(Math.max(0, t) * 22) % N, k = size(t) * r * REACH, a = 1 - out / OUT; if (a <= 0) return;
  g.save(); g.globalCompositeOperation = "lighter"; g.globalAlpha = .86 * a; g.drawImage(sheet, f % 4 * S, (f >> 2) * S, S, S, x - k, y - k * (UP - .38 + .3 / REACH), 2 * k, 2 * k); g.restore();
}
// 始まりの輪と火花
const BITS = Array.from({ length: 26 }, () => [rnd() * 6.283, .55 + rnd() * .9, 1 + rnd() * 1.6, rnd()]);
export function burst(g, x, y, r, t) {
  if (t < 0 || t > .7) return; g.save(); g.globalCompositeOperation = "lighter"; g.lineCap = "round";
  if (t < .32) { const u = t / .32, e = 1 - (1 - u) ** 3; g.globalAlpha = (1 - u) ** 1.4; g.lineWidth = r * .34 * (1 - u) + 1; g.strokeStyle = "#ffe9a8"; g.beginPath(); g.arc(x, y, r * (1 + 1.5 * e), 0, 7); g.stroke(); }
  for (const [a, v, w, h] of BITS) {
    const u = t / (.35 + .35 * h); if (u >= 1) continue; const e = 1 - (1 - u) ** 2.4, q = r * (1 + 3.1 * v * e), z = q + r * .42 * (1 - u), dy = r * 1.1 * u * u;
    g.globalAlpha = 1 - u * u; g.strokeStyle = h > .5 ? "#ffd45c" : "#ff8a2e"; g.lineWidth = w * r / 26 + .5; g.beginPath(); g.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q + dy); g.lineTo(x + Math.cos(a) * z, y + Math.sin(a) * z + dy); g.stroke();
  }
  g.restore();
}
