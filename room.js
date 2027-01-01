// 合作(NeoTJA MultiEditor)への入室。話す中身は PC 版の collab.py と同じで、こちらは入る側だけ。
import { Client, between } from "./ot.js";
export const COLORS = ["#7aa2f7", "#9ece6a", "#e0af68", "#bb9af7", "#f7768e", "#2ac3de", "#ff9e64", "#ff7ac6", "#73daca", "#c0caf5"];
const BIG = 3e8, wait = t => new Promise(r => setTimeout(r, t));
// 名前は幅で切る(全角5文字・半角8文字)。相手の名札に出るので PC 版と同じ
export function clip(s) { let w = 0, o = ""; for (const c of s.trim()) { w += c.codePointAt(0) < 128 ? 1 : 1.6; if (w > 8.000001) break; o += c; } return o; }
// 招待コード → { url, name(トンネルの名前) }。使えなければ { bad }
// 招待リンク(公開ページの #部屋の名前/鍵)は、トンネルの住所に直してから読む
const PAGE = /https:\/\/negi0128\.github\.io\/NeoTJAEditor\/room\/#([a-z0-9][a-z0-9-]*)((?:\/[0-9a-f]{12})?)(?![\/-]?[0-9a-z])/i;
export function address(code, secure) {
  code = code.replace(PAGE, "neotja1:https://$1.trycloudflare.com$2");
  let s = (code.match(/(?:neotja1:)?(?:https?|wss?):\/\/[^\s"'<>]+/i) || code.match(/neotja1:[^\s"'<>]+/i) || [""])[0].replace(/^neotja1:/i, "").replace(/\/+$/, "");
  if (!s || /github\.io\/NeoTJAEditor\/room/i.test(s)) return { bad: "招待リンクが正しくありません" };
  s = /^https:/i.test(s) ? "wss:" + s.slice(6) : /^http:/i.test(s) ? "ws:" + s.slice(5) : /^wss?:/i.test(s) ? s : "ws://" + s;
  let u; try { u = new URL(s); } catch (_) { return { bad: "招待リンクが正しくありません" }; }
  if (secure && u.protocol === "ws:" && u.hostname !== "localhost" && u.hostname !== "127.0.0.1") return { bad: "同じ家の中用のコードなので、ここからは入れません" };
  return { url: u.href, name: /^[a-z0-9-]+\.trycloudflare\.com$/i.test(u.hostname) ? u.hostname : "" };
}
// 入口の名前がもう引けるか。引けないうちに行くと「無い」と覚えられて、しばらく入れなくなる
async function found(name, turn) {
  const at = turn % 2 ? "https://dns.google/resolve" : "https://cloudflare-dns.com/dns-query";
  const c = new AbortController(), t = setTimeout(() => c.abort(), 4000);
  try { const r = await fetch(`${at}?name=${name}&type=A`, { headers: { accept: "application/dns-json" }, signal: c.signal, cache: "no-store" }); const j = await r.json(); return !!(j.Answer && j.Answer.length); } finally { clearTimeout(t); }
}
const sha = async t => [...new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 12);

// on: { change(), text(edits|null), song(bytes, name), load(0〜1), chat(who, text), end(理由), say(文) }
export class Room {
  constructor(on, id) { this.on = on; this.id = id; this.state = "off"; this.me = ""; this.people = []; this.colors = {}; this.allowed = new Set(); this.info = {}; this.log = []; this.ot = null; this.course = ""; this.song = ""; this.waited = 0; this.locks = new Map(); this.told = new Map(); this.here = new Map(); this.off = false; this.heardAt = this.fullAt = this.sentAt = 0; }
  // 書いた小節を3秒だけ守る(PC 版と同じ)
  lock(keys) { const now = Date.now(), list = []; for (const q of keys) { const k = q.join("\n"); if (now - (this.told.get(k) || 0) > 500) { this.told.set(k, now); list.push(q); } } if (list.length) this.send({ t: "lock", who: this.me, keys: list }); }
  holder(keys) { const now = Date.now(); for (const q of keys) { const l = this.locks.get(q.join("\n")); if (l && l.who !== this.me && l.until > now) return l.who; } return ""; }
  color(n) { const i = this.colors[n]; return COLORS[(Number.isInteger(i) && i >= 0 ? i : 0) % COLORS.length]; }
  // past: 前に入ったルーム。入口の名前が消えていたら、もう開いていない(同じ名前は二度と使われない)
  async join({ url, name }, me, past) {
    this.me = this.want = me; this.url = url; this.state = "join"; this.on.change(); const live = () => this.state === "join";
    for (let turn = 0, no = 0, t0 = Date.now(); name && live();) {
      try { if (await found(name, turn++)) break; no = 0; if (past && turn > 1) return live() && this.close("gone"); } catch (_) { if (++no >= 8) break; }   // 調べられない回線なら、そのまま行ってみる
      if (!live()) return; this.waited = Math.round((Date.now() - t0) / 1000); if (this.waited > 1800) return this.close("fail"); this.on.change(); await wait(past ? 300 : 3000);
    }
    this.waited = 0;
    for (let left = past ? 2 : name ? 36 : 6; live(); await wait(past ? 1500 : 5000)) { if (await this.dial(url) || !live()) return; if (--left <= 0) return this.close("fail"); }
  }
  dial(url) {
    return new Promise(ok => {
      let up = false, ws; try { ws = new WebSocket(url); } catch (_) { return ok(false); }
      ws.binaryType = "arraybuffer"; this.ws = ws;
      ws.onopen = () => { if (this.ws !== ws) return ws.close(); up = true; if (this.state === "join") this.state = "lobby"; this.heardAt = Date.now(); this.send({ t: "hello", who: this.want, song: "", id: this.id }); this.on.change(); ok(true); };
      ws.onmessage = e => { if (this.ws !== ws) return; this.heardAt = Date.now(); typeof e.data === "string" ? this.take(e.data) : this.chunk(e.data); };
      ws.onclose = () => { if (!up) return ok(false); if (this.ws !== ws) return; if (this.off && this.why === "full") this.why = ""; this.why ? this.close(this.why || "lost") : this.again(); };
    });
  }
  // 切れた。手元の譜面はそのまま、入り直せるまで試す。画面が消えている間は数えない
  async again() {
    const ws = this.ws; this.ws = null; if (ws) { ws.onclose = null; ws.close(); } if (this.trying) return;
    this.trying = this.off = true; if (this.recv) { this.recv = null; this.song = ""; } this.locks.clear(); this.here.clear(); this.on.change();
    for (let left = 60; this.state !== "off"; left--) {
      while (document.hidden) await wait(300);
      const ok = await Promise.race([this.dial(this.url), wait(8000).then(() => null)]); if (this.state === "off") return;
      if (ok) { this.trying = false; return; }   // 譜面が届いたら off が下りる(take の full)。開始前なら名簿で下りる
      const w = this.ws; this.ws = null; if (w) { w.onclose = null; w.close(); } if (left <= 0) return this.close("lost"); await wait(2000);
    }
  }
  // 繋がったままに見えて切れていることがある(iPhone の画面を消した後など)。返事が無ければ入り直す
  async probe() { if (this.off || !this.ws || this.state === "join") return; const t = Date.now(), ws = this.ws; if (ws.readyState !== 1) return this.again(); if (this.state !== "on") return; this.send({ t: "resync" }); await wait(6000); if (this.ws === ws && this.fullAt < t) this.again(); }
  // 自分の書いた分が届いた返事が、8秒たっても来ない
  watch() { if (!this.off && this.ot && this.ot.sent && this.sentAt && Date.now() - this.sentAt > 8000 && this.heardAt < this.sentAt) { this.sentAt = 0; this.again(); } }
  write(op) { const m = this.ot.local(op); if (m) { this.sentAt = Date.now(); this.send({ t: "ops", ...m }); } }
  send(m) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  close(why) { const ws = this.ws; this.ws = null; this.state = "off"; this.recv = null; if (ws) ws.close(); this.on.end(why); }
  say(s) { s = s.replace(/\s+/g, " ").trim().slice(0, 200); if (!s) return; this.send({ t: "chat", who: this.me, text: s }); this.hear(this.me, s); }
  hear(who, s) { this.log.push([who, s]); if (this.log.length > 200) this.log.shift(); this.on.chat(who, s); }
  take(raw) {
    let m; try { m = JSON.parse(raw); } catch (_) { return; } if (!m || typeof m !== "object") return;
    const S = x => x == null ? "" : String(x), list = x => Array.isArray(x) ? x : [], rev = Number.isInteger(m.rev) ? m.rev : 0;
    if (m.t === "you") { if (S(m.who) && m.who !== this.me) { this.me = S(m.who); if (this.me !== this.want) this.on.say(`同じ名前の人がいるので「${this.me}」になりました`); } if (this.off) { this.log = []; this.on.wipe(); if (this.state !== "on") this.off = false; } this.on.change(); }
    else if (m.t === "who") { this.people = list(m.list).map(S).slice(0, 50); this.colors = m.colors && typeof m.colors === "object" ? m.colors : {}; this.allowed = new Set(list(m.allowed).map(S)); for (const k of this.here.keys()) if (!this.people.includes(k)) this.here.delete(k); this.told.clear(); this.on.change(); }
    else if (m.t === "here") { const who = S(m.who); if (who && who !== this.me && Number.isFinite(m.ct)) { this.here.set(who, { ...this.here.get(who), ct: m.ct, course: m.course == null ? null : S(m.course) }); this.on.lock(); } }
    else if (m.t === "room") { this.info = { title: S(m.title), subtitle: S(m.subtitle) }; this.on.change(); }
    else if (m.t === "chat") { const s = S(m.text).slice(0, 200); if (S(m.who) && s) this.hear(S(m.who), s); }
    else if (m.t === "old_code") this.why = "old"; else if (m.t === "kicked") this.why = "kicked"; else if (m.t === "full_room") this.why = "full";
    else if (m.t === "full") {
      this.fullAt = Date.now(); const first = this.state !== "on", was = this.ot, back = this.off; this.ot = new Client(S(m.text), rev); if (first) this.course = S(m.course); this.state = "on"; this.off = false;
      this.on.text(first ? null : [between(was.text, this.ot.text)], first); if (back) this.on.say(was.sent && was.text !== this.ot.text ? "入り直しました。切れる直前に書いた分は届いていないかもしれません" : "入り直しました"); this.on.change(); if (S(m.song) && m.song !== this.song) { this.song = m.song; this.send({ t: "song_req" }); }
    }
    else if (m.t === "ops" && this.ot) { try { this.on.text(this.ot.remote(list(m.ops), rev)); } catch (_) { this.send({ t: "resync" }); } }
    else if (m.t === "ack" && this.ot) { const o = this.ot.ack(rev); if (o) { this.sentAt = Date.now(); this.send({ t: "ops", ...o }); } }
    else if (m.t === "lock") { const who = S(m.who); if (who && who !== this.me) { for (const q of list(m.keys).slice(0, 999)) if (Array.isArray(q) && Number.isInteger(q[1])) this.locks.set(S(q[0]) + "\n" + q[1], { who, until: Date.now() + 3000 }); this.on.lock(); } }
    else if (m.t === "sum" && this.ot) this.check(rev, S(m.hash));
    else if (m.t === "song_begin") { this.recv = m.size > 0 && m.size <= BIG ? { name: S(m.name), size: m.size, got: 0, parts: [] } : null; if (this.recv) this.on.load(0); else this.on.say("音源が大きすぎるので受け取れません"); }
    else if (m.t === "song_end" && this.recv) { const r = this.recv; this.recv = null; if (r.got === r.size) new Blob(r.parts).arrayBuffer().then(b => this.state === "on" && this.on.song(b, r.name)); else { this.song = ""; this.on.say("音源を受け取れませんでした"); } }
  }
  chunk(b) { const r = this.recv; if (!r) return; r.got += b.byteLength; if (r.got > r.size) { this.recv = null; return; } r.parts.push(b); this.on.load(r.got / r.size); }
  // ホストがときどき配る指紋と違っていたら、丸ごと貰い直す
  async check(rev, want) { const o = this.ot, t = o.text; if (!want || o.sent || o.wait.length || o.rev !== rev || !crypto.subtle) return; if (await sha(t) !== want && this.ot === o) { this.on.say("ずれを見つけたので、譜面を受け取り直します"); this.send({ t: "resync" }); } }
}
