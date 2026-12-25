// 音源を1曲ぶんだけ端末に残す(IndexedDB)。次の曲を入れると入れ替わる。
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
export const get = () => run("readonly", s => s.get("now"));
export const del = () => run("readwrite", s => s.delete("now"));
export const put = (bytes, name) => run("readwrite", s => s.put({ bytes, name }, "now"));
