// 電波が無くても開けるように、アプリの中身を端末に置く。V は中身から作る印(node stamp.mjs)で、変わると全部を取り直す
const V = "309b2f527a", NAME = "neotja-mobile-";
const FILES = ["./", "style.css", "manifest.webmanifest", "icon-180.png", "icon-512.png", "app.js", "audio.js", "keep.js", "room.js", "ot.js", "share.js", "fire.js", "tap.js", "malody.js", "tja.js", "tools.js", "image.js", "color.js", "out.js", "take.js", "work.js", "guess.js", "help.js", "help/balloon.webp", "help/chart.webp", "help/command.webp", "help/course.webp", "help/menu.webp", "help/new.webp", "help/note.webp", "help/offset.webp", "help/preview.webp", "help/room.webp", "help/screen.webp", "help/select.webp", "help/write.webp", "lib/ogg.wasm", "free/don.wav", "free/ka.wav", "icon-editor.webp", "icon-player.webp", "play/index.html", "play/style.css", "play/play.js", "play/judge.js", "play/draw.js", "play/sound.js"];
addEventListener("install", e => e.waitUntil(caches.open(NAME + V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => skipWaiting())));
addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith(NAME) && n !== NAME + V).map(n => caches.delete(n)))).then(() => clients.claim())));
addEventListener("fetch", e => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(registration.scope)) return;
  e.respondWith(caches.open(NAME + V).then(c => c.match(e.request.mode === "navigate" ? e.request.url.startsWith(registration.scope + "play") ? "play/index.html" : "./" : e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
