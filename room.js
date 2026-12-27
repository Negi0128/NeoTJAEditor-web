// 合作(NeoTJA MultiEditor)への入室。話す中身は PC 版の collab.py と同じで、こちらは入る側だけ。
import { Client } from "./ot.js";
export const COLORS = ["#7aa2f7", "#9ece6a", "#e0af68", "#bb9af7", "#f7768e", "#2ac3de", "#ff9e64", "#ff7ac6", "#73daca", "#c0caf5"];
const BIG = 3e8, wait = t => new Promise(r => setTimeout(r, t));
// 名前は幅で切る(全角5文字・半角8文字)。相手の名札に出るので PC 版と同じ
export function clip(s) { let w = 0, o = ""; for (const c of s.trim()) { w += c.codePointAt(0) < 128 ? 1 : 1.6; if (w > 8.000001) break; o += c; } return o; }
// 招待コード → { url, name(トンネルの名前) }。使えなければ { bad }
export function address(code, secure) {
  let s = (code.match(/(?:neotja1:)?(?:https?|wss?):\/\/[^\s"'<>]+/i) || code.match(/neotja1:[^\s"'<>]+/i) || [""])[0].replace(/^neotja1:/i, "").replace(/\/+$/, "");
  if (!s) return { bad: "招待コードが正しくありません" };
  s = /^https:/i.test(s) ? "wss:" + s.slice(6) : /^http:/i.test(s) ? "ws:" + s.slice(5) : /^wss?:/i.test(s) ? s : "ws://" + s;
  let u; try { u = new URL(s); } catch (_) { return { bad: "招待コードが正しくありません" }; }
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
  constructor(on, id) { this.on = on; this.id = id; this.state = "off"; this.me = ""; this.people = []; this.colors = {}; this.allowed = new Set(); this.info = {}; this.log = []; this.ot = null; this.course = ""; this.song = ""; this.waited = 0; this.locks = new Map(); this.told = new Map(); }
  // 書いた小節を3秒だけ守る(PC 版と同じ)
  lock(keys) { const now = Date.now(), list = []; for (const q of keys) { const k = q.join("\n"); if (now - (this.told.get(k) || 0) > 500) { this.told.set(k, now); list.push(q); } } if (list.length) this.send({ t: "lock", who: this.me, keys: list }); }
  holder(keys) { const now = Date.now(); for (const q of keys) { const l = this.locks.get(q.join("\n")); if (l && l.who !== this.me && l.until > now) return l.who; } return ""; }
  color(n) { const i = this.colors[n]; return COLORS[(Number.isInteger(i) && i >= 0 ? i : 0) % COLORS.length]; }
  async join({ url, name }, me) {
    this.me = me; this.state = "join"; this.on.change(); const live = () => this.state === "join";
    for (let turn = 0, no = 0, t0 = Date.now(); name && live();) {
      try { if (await found(name, turn++)) break; no = 0; } catch (_) { if (++no >= 8) break; }   // 調べられない回線なら、そのまま行ってみる
      if (!live()) return; this.waited = Math.round((Date.now() - t0) / 1000); if (this.waited > 1800) return this.close("fail"); this.on.change(); await wait(3000);
    }
    this.waited = 0;
    for (let left = name ? 36 : 6; live(); await wait(5000)) { if (await this.dial(url) || !live()) return; if (--left <= 0) return this.close("fail"); }
  }
  dial(url) {
    return new Promise(ok => {
      let up = false, ws; try { ws = new WebSocket(url); } catch (_) { return ok(false); }
      ws.binaryType = "arraybuffer"; this.ws = ws;
      ws.onopen = () => { if (this.ws !== ws) return ws.close(); up = true; this.state = "lobby"; this.send({ t: "hello", who: this.me, song: "", id: this.id }); this.on.change(); ok(true); };
      ws.onmessage = e => { if (this.ws === ws) typeof e.data === "string" ? this.take(e.data) : this.chunk(e.data); };
      ws.onclose = () => { if (!up) return ok(false); if (this.ws === ws) this.close(this.why || "lost"); };
    });
  }
  send(m) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  close(why) { const ws = this.ws; this.ws = null; this.state = "off"; this.recv = null; if (ws) ws.close(); this.on.end(why); }
  say(s) { s = s.replace(/\s+/g, " ").trim().slice(0, 200); if (!s) return; this.send({ t: "chat", who: this.me, text: s }); this.hear(this.me, s); }
  hear(who, s) { this.log.push([who, s]); if (this.log.length > 200) this.log.shift(); this.on.chat(who, s); }
  take(raw) {
    let m; try { m = JSON.parse(raw); } catch (_) { return; } if (!m || typeof m !== "object") return;
    const S = x => x == null ? "" : String(x), list = x => Array.isArray(x) ? x : [], rev = Number.isInteger(m.rev) ? m.rev : 0;
    if (m.t === "you") { if (S(m.who) && m.who !== this.me) { this.me = S(m.who); this.on.say(`同じ名前の人がいるので「${this.me}」になりました`); } this.on.change(); }
    else if (m.t === "who") { this.people = list(m.list).map(S).slice(0, 50); this.colors = m.colors && typeof m.colors === "object" ? m.colors : {}; this.allowed = new Set(list(m.allowed).map(S)); this.on.change(); }
    else if (m.t === "room") { this.info = { title: S(m.title), subtitle: S(m.subtitle) }; this.on.change(); }
    else if (m.t === "chat") { const s = S(m.text).slice(0, 200); if (S(m.who) && s) this.hear(S(m.who), s); }
    else if (m.t === "old_code") this.why = "old"; else if (m.t === "kicked") this.why = "kicked"; else if (m.t === "full_room") this.why = "full";
    else if (m.t === "full") {
      const first = this.state !== "on"; this.ot = new Client(S(m.text), rev); if (first) this.course = S(m.course); this.state = "on";
      this.on.text(null, first); this.on.change(); if (S(m.song) && m.song !== this.song) { this.song = m.song; this.send({ t: "song_req" }); }
    }
    else if (m.t === "ops" && this.ot) { try { this.on.text(this.ot.remote(list(m.ops), rev)); } catch (_) { this.send({ t: "resync" }); } }
    else if (m.t === "ack" && this.ot) { const o = this.ot.ack(rev); if (o) this.send({ t: "ops", ...o }); }
    else if (m.t === "lock") { const who = S(m.who); if (who && who !== this.me) { for (const q of list(m.keys).slice(0, 999)) if (Array.isArray(q) && Number.isInteger(q[1])) this.locks.set(S(q[0]) + "\n" + q[1], { who, until: Date.now() + 3000 }); this.on.lock(); } }
    else if (m.t === "sum" && this.ot) this.check(rev, S(m.hash));
    else if (m.t === "song_begin") { this.recv = m.size > 0 && m.size <= BIG ? { name: S(m.name), size: m.size, got: 0, parts: [] } : null; if (this.recv) this.on.load(0); else this.on.say("音源が大きすぎるので受け取れません"); }
    else if (m.t === "song_end" && this.recv) { const r = this.recv; this.recv = null; if (r.got === r.size) new Blob(r.parts).arrayBuffer().then(b => this.state === "on" && this.on.song(b, r.name)); else { this.song = ""; this.on.say("音源を受け取れませんでした"); } }
  }
  chunk(b) { const r = this.recv; if (!r) return; r.got += b.byteLength; if (r.got > r.size) { this.recv = null; return; } r.parts.push(b); this.on.load(r.got / r.size); }
  // ホストがときどき配る指紋と違っていたら、丸ごと貰い直す
  async check(rev, want) { const o = this.ot, t = o.text; if (!want || o.sent || o.wait.length || o.rev !== rev || !crypto.subtle) return; if (await sha(t) !== want && this.ot === o) { this.on.say("ずれを見つけたので、譜面を受け取り直します"); this.send({ t: "resync" }); } }
}
