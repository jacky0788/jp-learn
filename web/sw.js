// 離線用的 Service Worker。
// 網頁本體（index.html、manifest）：有網路就抓最新的，沒網路才用快取。
// 帶 ?v= 的 js、css、data.js：網址裡就有版本號，快取有就直接用，開啟比較快。
// 音檔：檔名由內容決定，抓過一次就一直留著；網站改版也不清掉。
// VER 和 FILES 由 scripts/build.py 依 index.html 自動寫入，不要手動改。
const VER = "300f1fc2";
const FILES = ["css/app.css", "data.js", "js/core.js", "js/store.js", "js/library.js", "js/audio.js", "js/ui.js", "js/views/read.js", "js/views/home.js", "js/views/lesson.js", "js/views/cards.js", "js/views/quiz.js", "js/views/listen.js", "js/views/words.js", "js/views/settings.js", "js/app.js"];
const CACHE = "jp-learn-" + VER;
const AUDIO = "jp-audio-v1";                       // 和 js/audio.js 的 CACHE 相同
const CORE = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"].concat(FILES.map(f => `./${f}?v=${VER}`));
// 在本機改程式時，還沒重新 build 就不會換版本號 → 一律抓最新的
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(self.location.hostname);

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(CORE.map(u => new Request(u, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== AUDIO).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const keep = (req, res) => caches.open(CACHE).then(c => c.put(req, res)).catch(() => { /* 空間不足就不留 */ });

// 有網路就拿最新的；斷線、或訊號差到 4 秒還沒回應，才改用快取
function networkFirst(req) {
  const page = req.mode === "navigate";
  const cached = () => caches.match(page ? "./index.html" : req, { ignoreSearch: true });
  return new Promise(resolve => {
    const timer = setTimeout(() => cached().then(r => { if (r) resolve(r); }), 4000);
    // 頁面本身要跳過瀏覽器快取，否則剛改版的幾分鐘內可能拿到舊頁面、卻找不到舊檔案
    fetch(page ? req.url : req, page ? { cache: "no-cache" } : undefined).then(res => {
      if (res.ok) keep(page ? "./index.html" : req, res.clone());
      resolve(res);
    }).catch(() => cached().then(r => resolve(r || Response.error()))).finally(() => clearTimeout(timer));
  });
}

function cacheFirst(req) {
  return caches.match(req).then(hit => hit || fetch(req).then(res => {
    if (res.ok) keep(req, res.clone());
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || Response.error())));
}

// iPhone 播音檔時會分段要資料（Range），一定要照著回 206，整份回傳它不肯播
async function audio(req) {
  const cache = await caches.open(AUDIO);
  let res = await cache.match(req.url);
  if (!res) {
    res = await fetch(req.url);
    if (!res.ok) return res;
    const copy = res.clone();
    cache.put(req.url, copy).catch(() => { /* 空間不足就不留 */ });
  }
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") || "");
  if (!m) return res;
  const buf = await res.arrayBuffer(), size = buf.byteLength;
  const from = m[1] === "" ? Math.max(0, size - Number(m[2])) : Number(m[1]);
  const to = m[1] !== "" && m[2] !== "" ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (from > to) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  return new Response(buf.slice(from, to + 1), {
    status: 206,
    headers: { "Content-Type": "audio/mpeg", "Content-Range": `bytes ${from}-${to}/${size}`, "Content-Length": String(to - from + 1), "Accept-Ranges": "bytes" }
  });
}

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (/\/audio\/.+\.mp3$/.test(url.pathname)) e.respondWith(audio(e.request).catch(() => Response.error()));
  else if (url.searchParams.has("v") && !LOCAL) e.respondWith(cacheFirst(e.request));
  else e.respondWith(networkFirst(e.request));
});
