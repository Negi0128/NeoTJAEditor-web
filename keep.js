// 音源を端末に残す(IndexedDB)。譜面ごとの印(id)で1つずつ。印が "now" のものは、1曲だけ残していた頃のもの
let db = null, line = Promise.resolve();
const open = () => db || (db = new Promise((ok, no) => {
  const r = indexedDB.open("neotja-web", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("song");
  r.onsuccess = () => { r.result.onclose = () => { db = null; }; ok(r.result); };
  r.onerror = () => no(r.error);
}).catch(e => { db = null; throw e; }));
// 頼んだ順に片づける。書き終わる(complete)まで待つ
const run = (mode, f) => line = line.catch(() => { }).then(async () => {
  const t = (await open()).transaction("song", mode), q = f(t.objectStore("song"));
  return new Promise((ok, no) => { t.oncomplete = () => ok(q.result); t.onabort = t.onerror = () => no(t.error); });
});
export const get = id => run("readonly", s => s.get(id));
export const del = id => run("readwrite", s => s.delete(id));
export const put = (id, bytes, name) => run("readwrite", s => s.put({ bytes, name }, id));
// ids に無いものを片づける
export const only = ids => run("readwrite", s => { const q = s.getAllKeys(); q.onsuccess = () => { for (const k of q.result) if (!ids.includes(k)) s.delete(k); }; return q; });
