// NeoTJAPlayer Mobile。1曲を開いて、画面の太鼓で叩く
import * as T from "../tja.js"; import * as O from "../out.js"; import * as M from "../malody.js";
import * as S from "./sound.js"; import { Judge, perNote, rankOf, crownOf, enter } from "./judge.js"; import { layout, draw, kindAt } from "./draw.js";
const $ = id => document.getElementById(id), cv = $("cv"), g = cv.getContext("2d", { alpha: false }), esc = s => String(s).replace(/[&<>"]/g, x => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[x]);
const KEY = "neotja-play", opt = { speed: 1, size: 1, down: 0, lag: 0, tap: true };
try { Object.assign(opt, JSON.parse(localStorage.getItem(KEY))); } catch (_) { }
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(opt)); } catch (_) { } };
let L = null, text = "", list = [], course = 0, buf = null, song = "", c = null, run = null, lock = null;
const toast = s => { const t = $("toast"); t.textContent = s; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2600); };

/* ---- 画面の大きさ。縦に持っていても横の画面のまま出す ---- */
let turn = false;
const pt = e => turn ? [e.clientY, document.body.clientWidth - e.clientX] : [e.clientX, e.clientY];
const inset = k => { const e = document.createElement("div"); e.style.cssText = `position:absolute;width:var(${k})`; $("app").append(e); const v = e.offsetWidth; e.remove(); return v; };
function fit() {
  const W = document.body.clientWidth, H = document.body.clientHeight, s = $("app").style; if (!W || !H) return;
  turn = H > W; document.documentElement.classList.toggle("turn", turn);
  s.width = turn ? H + "px" : ""; s.height = turn ? W + "px" : ""; s.transform = turn ? `translateX(${W}px) rotate(90deg)` : "";
  const w = turn ? H : W, h = turn ? W : H, r = Math.min(3, devicePixelRatio || 1); cv.width = Math.round(w * r); cv.height = Math.round(h * r);
  const el = Math.max(8, inset("--sl")), er = Math.max(8, inset("--sr")); s.setProperty("--el", el + "px"); L = layout(w, h, r, el, er, opt); if (c) paint(c.s);
}
addEventListener("resize", fit); addEventListener("orientationchange", () => setTimeout(fit, 250));

/* ---- 演奏 ---- */
function ready() {
  const doc = T.parse(text, course), h = T.heads(doc); c = T.compile(doc); const caps = T.captions(c.notes), J = new Judge(c.notes, perNote(c.notes, h.SCOREINIT, h.SCOREMODE)); c.fly = []; c.notes.forEach((n, i) => n.cap = caps[i]);
  c.all = c.notes.map(n => ({ n, j: J.notes.indexOf(n), q: J.spans.find(q => q.n === n) })); c.J = J;
  c.end = Math.max(0, ...c.notes.map(n => (n.end || n).sec)) + 2.5;
}
async function begin() {
  S.wake(); show(""); ready(); $("stop").hidden = false; paint(Math.min(0, c.offset) - 2);
  $("toast").classList.remove("on"); if (!await S.moving()) { menu(); return toast("音を出せませんでした。もう一度押してください"); }
  try { lock = await navigator.wakeLock.request("screen"); } catch (_) { }
  from(Math.min(0, c.offset) - 2);
}
function from(s) { run = { clock: S.start(buf, s, c.offset), s, lit: [] }; requestAnimationFrame(frame); }
function paint(s) { c.s = s; draw(g, L, c, c.J, s, run ? run.lit : [], c.fly, opt.speed); }
function strike(s, seen, k, side) { const q = c.J.press(s, k, side); c.fly = c.fly.filter(f => seen - f.s < .6); if (q && q.res && q.res !== "bad") c.fly.push({ s: seen, t: c.J.notes[q.i].type }); else if (q && q.roll) c.fly.push({ s: seen, t: k }); if (c.J.last && c.J.last.s === s) c.J.last.s = seen; run.lit = run.lit.filter(q => seen - q.s < .12); run.lit.push({ k, side, s: seen }); }
function frame() {
  if (!run) return; const s = run.s = run.clock.at();
  c.J.advance(s - opt.lag / 1000); paint(s);
  if (s > c.end) return finish(); requestAnimationFrame(frame);
}
function halt() { run = null; S.stop(); $("stop").hidden = true; if (lock) lock.release().catch(() => { }); lock = null; }
// 叩く。音を先に出してから判定する。指が触れた時刻は画面の更新を待たずに読む
function touch(e) {
  if (!run) return; e.preventDefault();
  const [x, y] = pt(e), k = kindAt(L, x, y), now = performance.now(), ms = now - e.timeStamp >= 0 && now - e.timeStamp < 100 ? e.timeStamp : now;
  if (opt.tap) S.hit(k);
  const seen = run.clock.at(ms); strike(seen - opt.lag / 1000, seen, k, x < L.cx ? 0 : 1);
}
cv.addEventListener("pointerdown", touch);
for (const n of ["touchstart", "touchmove", "touchend"]) cv.addEventListener(n, e => e.preventDefault(), { passive: false });
for (const n of ["gesturestart", "contextmenu", "dblclick"]) document.addEventListener(n, e => e.preventDefault());
// 鍵盤をつないだとき
addEventListener("keydown", e => { const k = { KeyD: ["k", 0], KeyF: ["d", 0], KeyJ: ["d", 1], KeyK: ["k", 1] }[e.code]; if (!run || e.repeat) return; if (e.code === "Escape") return pause(); if (!k) return; if (opt.tap) S.hit(k[0]); const s = run.clock.at(e.timeStamp); strike(s - opt.lag / 1000, s, ...k); });
$("stop").onclick = () => pause();
document.addEventListener("visibilitychange", () => { if (document.hidden && run) pause(); });
addEventListener("pagehide", () => { if (run) pause(); });

/* ---- 板 ---- */
function show(html, over) { const p = $("page"); p.hidden = !html; p.className = over ? "over" : ""; p.innerHTML = html; p.scrollTop = 0; }
const on = (id, f) => { $(id).onclick = f; }, LOGO = "<h1>NeoTJA<b>Player</b></h1>";
const blank = () => { g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = "#1c1c1c"; g.fillRect(0, 0, cv.width, cv.height); };
function home() {
  halt(); c = null; blank();
  show(LOGO + `<label class="b go"><span>譜面を選ぶ</span><input type="file" id="file" multiple></label><p>zip・mcz、または .tja と音源</p><div class="row"><button id="back"><span>戻る</span></button><button id="set"><span>設定</span></button></div>`); on("back", () => { location.href = "./"; });
  $("file").onchange = e => { const f = [...e.target.files]; e.target.value = ""; if (f.length) open(f); }; on("set", () => settings(home));
}
// 難易度選択。札を押すとそのまま始まる。裏は、あるときだけ右端に出す
const CARD = [["かんたん", "#d2452b"], ["ふつう", "#6a9c2e"], ["むずかしい", "#2f8a93"], ["おに", "#d11a80"], ["裏", "#7a35c8"]];
function menu() {
  halt(); ready(); blank();
  const at = k => list.findIndex(q => q.name === k), cards = CARD.filter(([k]) => k !== "裏" || at(k) >= 0).map(([k, col]) => [k === "裏" ? "おに" : k, col, at(k)]);
  list.forEach((q, i) => { if (!CARD.some(([k]) => k === q.name)) cards.push([q.name, "#888", i]); });
  show(`<div class="name"><h2>${esc(c.title || "無題")}</h2>${c.subtitle ? `<p>${esc(c.subtitle)}</p>` : ""}</div>
<div class="cards">${cards.map(([k, col, i]) => `<button style="border-top-color:${col}" ${i < 0 ? "disabled" : `data-c="${i}"`}><b>${esc(k)}</b><span>${i < 0 ? "—" : list[i].level ? "★" + esc(list[i].level) : ""}</span></button>`).join("")}</div>
<div class="row"><button id="back"><span>戻る</span></button><button id="set"><span>設定</span></button></div>`); $("page").classList.add("full");
  $("page").querySelectorAll("[data-c]").forEach(b => { b.onclick = () => { course = +b.dataset.c; begin(); }; });
  on("set", () => settings(menu)); on("back", home);
}
function pause() {
  const s = run.clock.at(); paint(s); halt(); board(s);
}
// 続けるときは少し前から流す。叩き終えた音符はそのまま
function board(s) {
  show(`<button class="go" id="go"><span>続ける</span></button><div class="row"><button id="again"><span>最初から</span></button><button id="set"><span>設定</span></button><button id="back"><span>難易度選択へ</span></button></div>`, true);
  on("go", async () => { S.wake(); show(""); $("stop").hidden = false; if (!await S.moving()) return board(s); from(s - 1.5); }); on("again", begin); on("set", () => settings(() => board(s))); on("back", menu);
}
const SETS = [["speed", "音符の速さ", .1, .5, 3, v => "×" + v.toFixed(1)], ["size", "太鼓の大きさ", .05, .6, 1.5, v => Math.round(v * 100) + "%"], ["down", "太鼓の高さ", -.02, -.2, .4, v => (v > 0 ? "−" : v < 0 ? "+" : "") + Math.round(Math.abs(v) * 100)], ["lag", "判定の調整", 5, -200, 400, v => (v > 0 ? "+" : "") + v + " ms"]];
function settings(back) {
  if (c) paint(c.s ?? -1);
  show(SETS.map(([k, t], i) => `<div class="set"><span>${t}</span><button data-i="${i}" data-d="-1" aria-label="${t}を減らす"><span>−</span></button><b id="v${i}"></b><button data-i="${i}" data-d="1" aria-label="${t}を増やす"><span>＋</span></button></div>`).join("")
    + `<div class="set"><span>叩いた音</span><button class="sw" id="tap"><span></span></button></div><button id="back"><span>戻る</span></button>`, true);
  const see = () => { SETS.forEach(([k, , , , , f], i) => { $("v" + i).textContent = f(opt[k]); }); $("tap").className = "sw" + (opt.tap ? " on" : ""); $("tap").firstChild.textContent = opt.tap ? "ON" : "OFF"; }; see();
  $("page").querySelectorAll("[data-i]").forEach(b => { b.onclick = () => { const [k, , d, a, z] = SETS[+b.dataset.i]; opt[k] = Math.round(Math.min(z, Math.max(a, opt[k] + d * b.dataset.d)) * 1000) / 1000; keep(); see(); fit(); }; });
  on("tap", () => { opt.tap = !opt.tap; keep(); see(); }); on("back", back);
}
// この端末での記録。譜面の中身で見分けるので、名前を変えて開き直しても続く
const BOOK = "neotja-play-scores", book = () => { try { const q = JSON.parse(localStorage.getItem(BOOK)); return q && typeof q === "object" ? q : {}; } catch (_) { return {}; } };
function chartId() { const q = list[course], t = text.split(/\r?\n/).slice(q.start, q.end).map(l => l.trim()).join("\n"); let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < t.length; i++) { const k = t.charCodeAt(i); a = Math.imul(a ^ k, 2654435761); b = Math.imul(b ^ k, 1597334677); } return q.name + (a >>> 0).toString(36) + (b >>> 0).toString(36); }
const SEAL = [["粋", "#e8e8e8"], ["粋", "#d99a5b"], ["粋", "#ffd23c"], ["雅", "#ff8ac0"], ["雅", "#c98aff"], ["雅", "#8a5cff"], ["極", "#7fe3ff"]], CROWN = { silver: "#cfe3e6", gold: "#ffd23c", rainbow: "url(#rb)" }, fmt = n => n.toLocaleString("en");
const crown = k => `<svg class="crown" viewBox="0 0 48 40" aria-label="${k}"><defs><linearGradient id="rb"><stop stop-color="#ff7a7a"/><stop offset=".35" stop-color="#ffe15c"/><stop offset=".65" stop-color="#6fe08a"/><stop offset="1" stop-color="#6fa8ff"/></linearGradient></defs><path d="M6 34 3 11l12 9L24 4l9 16 12-9-3 23z" ${k ? `fill="${CROWN[k]}" stroke="#000"` : 'fill="none" stroke="#666"'} stroke-width="2.5" stroke-linejoin="round"/></svg>`;
function finish() {
  const J = c.J, ms = Math.round(J.average() * 1000), v = J.gauge / J.cap, seal = SEAL[rankOf(J, c.notes)], B = book(), id = chartId(); halt(); paint(c.end);
  let table = Array.isArray(B[id]) ? B[id] : [], mine; const was = table[0];
  [table, mine] = enter(table, { score: J.score, good: J.good, ok: J.ok, bad: J.bad, rolls: J.rolls, at: Date.now() }); B[id] = table; try { localStorage.setItem(BOOK, JSON.stringify(B)); } catch (_) { toast("空きが足りず、記録を残せませんでした"); }
  const rows = [0, 1, 2].map(i => { const q = table[i]; return `<tr class="${i === mine ? "me" : ""}">${q ? `<td>${["1st", "2nd", "3rd"][i]}</td><td class="sc">${fmt(q.score)}</td><td>${q.good}</td><td>${q.ok}</td><td>${q.bad}</td><td>${q.rolls}</td>` : '<td colspan="6">&nbsp;</td>'}</tr>`; }).join("");
  show(`<h2>${esc(c.title || "無題")}</h2><div class="res"><section><header><b>${esc(c.course)}${c.level ? " ★" + esc(c.level) : ""}</b><div class="bar"><i style="width:${v * 100}%;background:${v >= .8 ? "#ffd21c" : "#f84828"}"></i></div></header>
<div class="two"><div class="left"><div class="best${mine === 0 ? "" : " none"}">${mine === 0 ? `ベストスコア更新！${was ? `<span>+${fmt(J.score - was.score)}</span>` : ""}` : "&nbsp;"}</div><div class="pts">${fmt(J.score)}</div><div class="marks"><b style="color:${seal ? seal[1] : "#555"}">${seal ? seal[0] : ""}</b>${crown(crownOf(J))}</div></div>
<dl>${[["良", J.good, "#ffb02e"], ["可", J.ok, "#fff"], ["不可", J.bad, "#8f9bff"], ["連打数", J.rolls, "#f8b800"], ["最大コンボ数", J.best, "#ff7a3c"]].map(([t, n, col]) => `<div><dt style="color:${col}">${t}</dt><dd>${n}</dd></div>`).join("")}</dl></div></section>
<section><table><thead><tr><th colspan="2">Ranking</th><th style="color:#ffb02e">良</th><th>可</th><th style="color:#8f9bff">不可</th><th style="color:#f8b800">連打数</th></tr></thead><tbody>${rows}</tbody></table>
${J.offs.length ? `<div class="lag"><span>Average　<b>${ms > 0 ? "+" : ""}${ms}ms</b></span></div>` : ""}</section></div>
<div class="row"><button id="again"><span>もう一度</span></button><button id="back"><span>難易度選択へ</span></button></div>`, true); $("page").classList.add("full");
  on("again", begin); on("back", menu);
}

/* ---- 曲を開く ---- */
const last = s => s.split(/[\\/]/).pop(), low = s => last(s).normalize("NFC").toLowerCase(), dir = f => f.name.slice(0, f.name.length - last(f.name).length), isTja = f => /\.tja$/i.test(f.name), isMc = f => /\.mc$/i.test(f.name), isSnd = f => /\.(ogg|mp3|wav|m4a|aac|flac|opus)$/i.test(f.name) || /^audio\//.test(f.type || "");
const bytes = async f => f.read ? (await f.read()).slice().buffer : f.arrayBuffer();
let turnNo = 0;
async function open(files) {
  const no = ++turnNo; S.wake(); toast("読み込んでいます");
  try {
    const z = files.find(f => /\.(zip|mcz)$/i.test(f.name) || /zip/.test(f.type)); let all = files; if (z && !files.some(isTja)) all = await O.unzip(z);
    const got = []; for (const f of all.filter(isTja)) got.push({ f, name: last(f.name).replace(/\.tja$/i, "") });
    for (const f of all.filter(isMc).slice(0, 200)) { const p = M.peek(new TextDecoder().decode(await bytes(f))); if (p) got.push({ f, p, name: p.title + (p.version ? " / " + p.version : "") }); }
    if (no !== turnNo) return; if (!got.length) return toast(all.some(isSnd) ? "譜面（.tja）も一緒に選んでください" : "中に譜面がありません");
    if (got.length === 1) return await take(got[0], all, no);
    show(got.map((q, i) => `<button data-n="${i}"><span>${esc(q.name)}</span></button>`).join("") + `<button id="back"><span>戻る</span></button>`); $("page").style.justifyContent = "flex-start";
    $("page").querySelectorAll("[data-n]").forEach(b => { b.onclick = () => { $("page").style.justifyContent = ""; take(got[+b.dataset.n], all, no).catch(bad); }; }); on("back", () => { $("page").style.justifyContent = ""; home(); });
  } catch (x) { bad(x); }
}
const bad = x => { console.warn(x); toast("このファイルは開けませんでした"); };
async function take({ f, p }, all, no) {
  const t = p ? M.convert(p, "song.ogg") : T.decode(await bytes(f)), q = T.courses(t); if (!q.length) return toast("譜面がありません");
  const want = p ? p.sound : T.heads(T.parse(t, 0)).WAVE || "", near = all.filter(x => isSnd(x) && dir(x) === dir(f)), s = near.find(x => want && low(x.name) === low(want)) || (near.length === 1 ? near[0] : null);
  let b = null; if (s) try { b = await S.decode(await bytes(s)); } catch (_) { toast("この音源は読めませんでした"); } if (no !== turnNo) return;
  text = t; list = q; buf = b; course = Math.max(0, q.map(x => x.name).lastIndexOf("おに")); menu(); if (buf) $("toast").classList.remove("on"); if (!s) ask(want);
}
function ask(want) {
  show(`<h2>${esc(c.title || "無題")}</h2><label class="b go"><span>${want ? esc(last(want)) + " を選ぶ" : "音源を選ぶ"}</span><input type="file" id="file"></label><div class="row"><button id="no"><span>音源なしで進む</span></button><button id="back"><span>戻る</span></button></div>`, true);
  $("file").onchange = async e => { const f = e.target.files[0]; if (!f) return; try { buf = await S.decode(await f.arrayBuffer()); menu(); } catch (_) { toast("この音源は読めませんでした"); } }; on("no", menu); on("back", home);
}
fit(); home();
window.neo = { open, begin, opt, fit, get c() { return c; }, get run() { return run; }, get L() { return L; } };
