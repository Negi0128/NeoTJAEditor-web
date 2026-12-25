// BPM と OFFSET の下書き。PC 版 neotja/audio_guess.py と同じ計算(数字も同じ)。
const LO = 90, HI = 200, TEETH = 16, FLOOR = .02, WEIGHT = .6, FASTER = .7;
const round = x => { const f = Math.floor(x), d = x - f; return d < .5 ? f : d > .5 ? f + 1 : f % 2 ? f + 1 : f; };   // Python と同じ丸め

// その場で変換する FFT(長さは 2 の冪)
function fft(n) {
  const rev = new Uint32Array(n), co = new Float64Array(n / 2), si = new Float64Array(n / 2), bits = Math.log2(n);
  for (let i = 0; i < n; i++) rev[i] = rev[i >> 1] >> 1 | (i & 1) << bits - 1;
  for (let i = 0; i < n / 2; i++) { co[i] = Math.cos(2 * Math.PI * i / n); si[i] = -Math.sin(2 * Math.PI * i / n); }
  return (re, im) => {
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let s = 2; s <= n; s *= 2) for (let h = s / 2, st = n / s, i = 0; i < n; i += s) for (let k = 0; k < h; k++) {
      const c = co[k * st], w = si[k * st], a = i + k, b = a + h, x = re[b] * c - im[b] * w, y = re[b] * w + im[b] * c;
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
    }
  };
}
// 最初に音が鳴る秒。10ミリ秒ごとの大きさが床を超えた所を、標本まで寄せる
export function firstSound(x, sr) {
  let peak = 0; for (const v of x) { const a = Math.abs(v); if (a > peak) peak = a; }
  if (!(peak > 0)) return null;
  const floor = Math.max(10 ** (-45 / 20), .03 * peak), win = Math.max(1, round(sr * .01)), n = Math.floor(x.length / win);
  const hit = (a, b) => { for (let i = a; i < b; i++) if (Math.abs(x[i]) >= floor) return i; return -1; };
  for (let w = 0; w < n; w++) {
    let s = 0; for (let i = w * win; i < (w + 1) * win; i++) s += x[i] * x[i];
    if (Math.sqrt(s / win) >= floor) { const i = hit(w * win, (w + 1) * win); return (i < 0 ? w * win : i) / sr; }
  }
  const i = hit(n * win, x.length); return i < 0 ? null : i / sr;
}
function onsets(x, sr) {
  const hop = Math.max(1, round(sr * .005)); let win = 1; while (win < hop * 4) win *= 2;
  const n = Math.floor((x.length - win) / hop) + 1; if (n < 16) return null;
  const f = fft(win), re = new Float64Array(win), im = new Float64Array(win), h = win / 2 + 1, han = new Float64Array(win), flux = new Float64Array(n);
  for (let i = 0; i < win; i++) han[i] = .5 - .5 * Math.cos(2 * Math.PI * i / (win - 1));
  let prev = new Float64Array(h), mag = new Float64Array(h);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < win; k++) re[k] = x[i * hop + k] * han[k];
    im.fill(0); f(re, im); let s = 0;
    for (let k = 0; k < h; k++) { mag[k] = Math.log1p(Math.hypot(re[k], im[k]) * 10); if (i && mag[k] > prev[k]) s += mag[k] - prev[k]; }
    flux[i] = s; [prev, mag] = [mag, prev];
  }
  // ゆっくりした音量の変化を引いて、立ち上がりだけ残す
  const rate = sr / hop, k = Math.max(1, round(rate * .4)), sum = new Float64Array(n + 1), out = new Float64Array(n), c = (Math.min(n, k) - 1) >> 1;
  for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + flux[i];
  let m = 0, v = 0;
  for (let i = 0; i < n; i++) { const e = i + c; out[i] = Math.max(0, flux[i] - (sum[Math.min(n, e + 1)] - sum[Math.min(n, Math.max(0, e - k + 1))]) / k); m += out[i] / n; }
  for (let i = 0; i < n; i++) v += (out[i] - m) ** 2 / n;
  return Math.sqrt(v) < 1e-9 ? null : { on: out, rate };
}
function autocorr(s) {
  let n = 1; while (n < 2 * s.length) n *= 2;
  const re = new Float64Array(n), im = new Float64Array(n), f = fft(n); let m = 0; for (const v of s) m += v; m /= s.length;
  for (let i = 0; i < s.length; i++) re[i] = s[i] - m;
  f(re, im); for (let i = 0; i < n; i++) { re[i] = re[i] * re[i] + im[i] * im[i]; im[i] = 0; }
  f(re, im); const z = re[0], out = re.slice(0, s.length); return z > 0 ? out.map(v => v / z) : out.fill(0);
}
const interp = (y, i) => { if (i <= 0 || i >= y.length - 1) return i; const a = y[i - 1], b = y[i + 1], d = a - 2 * y[i] + b; return Math.abs(d) < 1e-12 ? i : i + .5 * (a - b) / d; };
function near(ac, p, tol) { let v = -Infinity; for (let i = Math.max(1, round(p - tol)), e = Math.min(ac.length - 1, round(p + tol)); i <= e; i++) if (ac[i] > v) v = ac[i]; return v === -Infinity ? 0 : v; }

export function bpmOf(on, rate) {
  const ac = autocorr(on), a = Math.max(2, Math.floor(rate * 60 / 320)); let b = Math.ceil(rate * 60 / 50);
  if (b >= ac.length >> 1) b = (ac.length >> 1) - 1;
  if (b <= a + 2) return null;
  let best = 0, top = -Infinity;
  for (let l = a + 1; l < b; l++) {
    if (!(ac[l] > ac[l - 1] && ac[l] >= ac[l + 1] && ac[l] > 0)) continue;
    // 拍の周期なら 16 倍までどこも山に乗る。偽物はどこかで拍の裏に落ちる
    let s = 0; for (let k = 1; k <= TEETH; k++) { const p = l * k; s += Math.log((p * 1.05 >= ac.length ? 0 : Math.max(0, near(ac, p, Math.max(1, .03 * p)))) + FLOOR); }
    const q = 60 * rate / l; if (q < LO || q > HI) s += Math.log(WEIGHT);
    if (s > top) { top = s; best = l; }
  }
  if (!best) return null;
  const lag = interp(ac, best); let fine = lag; if (lag <= 0) return null;
  for (const k of [8, 4, 2]) {
    const c = lag * k, h = Math.max(2, round(lag * .25)), i0 = round(c - h), i1 = round(c + h); if (i0 < 1 || i1 >= ac.length) continue;
    let j = i0; for (let i = i0; i <= i1; i++) if (ac[i] > ac[j]) j = i;
    const p = interp(ac, j); if (j > i0 && j < i1 && p > 0) { fine = p / k; break; }
  }
  let bpm = 60 * rate / fine; while (bpm > HI) bpm /= 2; while (bpm < LO) bpm *= 2;
  if (bpm * 2 <= HI) { const l = 60 * rate / bpm, h = near(ac, l / 2, Math.max(1, .015 * l)), n = near(ac, l, Math.max(1, .03 * l)); if (n > 0 && h >= FASTER * n) bpm *= 2; }
  return bpm;
}
export function guess(mono, sr) {
  const t = firstSound(mono, sr), o = onsets(mono, sr), b = o && bpmOf(o.on, o.rate);
  return { bpm: b ? round(b) : null, offset: t === null ? null : -round(t * 1000) / 1000 || 0 };
}
