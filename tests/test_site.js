// 網站程式的自動測試。執行：node tests/test_site.js（要 Node 18 以上；先跑過 python scripts/build.py）
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..", "web");
const read = f => fs.readFileSync(path.join(WEB, f), "utf8");

// 假的瀏覽器儲存空間，讓 store.js 可以在 Node 裡跑
const box = new Map();
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem: k => (box.has(k) ? box.get(k) : null), setItem: (k, v) => box.set(k, String(v)), removeItem: k => box.delete(k) } });
globalThis.window = globalThis;
["data.js", "js/core.js", "js/store.js", "js/library.js"].forEach(f => vm.runInThisContext(read(f), { filename: f }));
const { core: C, store: S, lib: L } = globalThis.JP;

test("注音標記：顯示、拿掉、關閉", () => {
  assert.equal(C.stripRuby("{{学校|がっこう}}へ"), "学校へ");
  assert.equal(C.inline("{{学校|がっこう}}へ", true), "<ruby>学校<rt>がっこう</rt></ruby>へ");
  assert.equal(C.inline("{{学校|がっこう}}へ", false), "学校へ");
  assert.equal(C.inline("<b>&", true), "&lt;b&gt;&amp;");
  assert.equal(C.cellHtml("書[か]ない", true), "書<mark>か</mark>ない");
});

test("測驗對答案：標點、全形、可省略的括號、斜線代表兩種都對", () => {
  const ok = (input, a, q, alts) => C.answerOK(input, { a, q: q || "", alts });
  assert.ok(ok("学校へ行きます", "学校へ 行きます。"));
  assert.ok(ok("ＣＤ", "CD"));
  assert.ok(ok("行きます", "（学校へ）行きます"));
  assert.ok(ok("学校へ行きます", "（学校へ）行きます"));
  assert.ok(ok("くれる", "くれる／もらう", "＿＿"));
  assert.ok(!ok("くれる", "くれる／もらう", "＿＿、＿＿"), "有兩格時斜線只是分隔，不能只寫一個");
  assert.ok(ok("くれる／もらう", "くれる／もらう", "＿＿、＿＿"), "照抄答案一定要對");
  assert.ok(ok("くれる、もらう", "くれる／もらう", "＿＿、＿＿"));
  ["もっと深刻です", "更に深刻です", "深刻です"].forEach(x => assert.ok(ok(x, "（もっと／更に）深刻です。"), x));
  assert.ok(!ok("もっと", "（もっと／更に）深刻です。"));
  assert.ok(ok("よむ", "読む", "讀", ["よむ"]));
  assert.ok(!ok("", "読む"));
});

test("練習題：答案分配到每個空格、題號拆開", () => {
  assert.deepEqual(C.splitAnswers("＿＿と＿＿", "本／雑誌"), ["本", "雑誌"]);
  assert.equal(C.splitAnswers("＿＿と＿＿", "本"), null);
  assert.equal(C.splitAnswers("没有空格", "本"), null);
  assert.deepEqual(C.splitNo("練3(1) 雨が降る"), { no: "練3(1)", q: "雨が降る" });
  assert.deepEqual(C.splitNo("3.5キロ走る"), { no: "", q: "3.5キロ走る" });
});

test("說明文：斷行接回去、編號與條列認得出來", () => {
  const b = C.parseProse("這一句被\n斷成兩行。\n① 第一點\n② 第二點\n⚠️ 注意");
  assert.deepEqual(b.map(x => x.type), ["p", "li", "li", "warn"]);
  assert.equal(b[0].text, "這一句被斷成兩行。");
});

test("今天的日期唸法", () => {
  assert.deepEqual(C.todayJa(new Date(2026, 11, 25)), { date: "十二月二十五日", week: "金曜日", kana: "じゅうにがつ にじゅうごにち、きんようび" });
  assert.match(C.todayJa(new Date(2026, 3, 20)).kana, /^しがつ はつか/);
  assert.match(C.todayJa(new Date(2026, 8, 4)).kana, /^くがつ よっか/);
});

test("熟練度：間隔拉長、同一天不重複加、不熟就打回今天", () => {
  const id = "測試:字", t = S.today();
  assert.ok(S.isNew(id));
  assert.equal(S.grade(id, true).days, 1);
  assert.ok(S.grade(id, true).kept, "還沒到期再按一次，不會再拉長");
  assert.equal(S.srsOf(id).due, t + 1);
  JSON.parse(box.get("jp_srs"));
  assert.equal(S.grade(id, false).days, 0);
  assert.ok(S.isDue(id) && S.isWeak(id));
  S.resetWord(id);
  assert.ok(S.isNew(id));
});

test("改了單字寫法（was）進度會跟著搬", () => {
  const l = { _code: "T1", vocab: [{ jp: "新しい", was: "あたらしい" }] };
  S.grade("T1:あたらしい", true);
  S.migrate([l]);
  assert.ok(S.isNew("T1:あたらしい") && !S.isNew("T1:新しい"));
  S.resetWord("T1:新しい");
});

test("每一課、每篇文章都開得起來，題庫沒有空的題目", () => {
  assert.ok(L.lessons.length > 30 && L.articles.length > 20);
  assert.equal(new Set(L.lessons.map(L.code)).size, L.lessons.length, "課代碼不能重複");
  L.lessons.forEach(l => {
    assert.ok(L.titleOf(l).name, L.code(l) + " 沒有課名");
    assert.ok(L.tabsOf(l).length, L.code(l) + " 沒有內容");
    L.quizPool(l).forEach(p => {
      assert.ok(p.q && p.a, L.code(l));
      assert.ok(C.answerOK(C.stripRuby(p.a), p), `${L.code(l)}：照抄答案卻判成答錯「${p.q}」`);
    });
    const ids = L.vocabOf(l).map(v => v._id);
    assert.equal(new Set(ids).size, ids.length, L.code(l) + " 有重複的單字，熟練度會共用");
  });
  L.articles.forEach(a => a.body.forEach(s => assert.ok(s.jp && s.zh, a._file)));
});

test("今天的份：同一天順序固定，不超過設定的張數", () => {
  const all = L.allVocab(), a = L.buildDeck(all, 20).map(v => v._id);
  assert.equal(a.length, 20);
  assert.deepEqual(L.buildDeck(all, 20).map(v => v._id), a);
});

test("搜尋：片假名、平假名、漢字、中文都找得到", () => {
  ["食べ", "たべ", "タベ", "旅行", "りょこう"].forEach(q => assert.ok(L.search(q).length, q));
  assert.equal(L.search("　").length, 0);
});

test("index.html 有載入每一支程式，而且檔案都在", () => {
  const used = [...read("index.html").matchAll(/(?:src|href)="([\w./-]+\.(?:js|css))\?v=/g)].map(m => m[1]);
  used.forEach(f => assert.ok(fs.existsSync(path.join(WEB, f)), f));
  const have = fs.readdirSync(path.join(WEB, "js"), { recursive: true }).filter(f => /\.js$/.test(f)).map(f => "js/" + String(f).replace(/\\/g, "/"));
  assert.deepEqual(have.filter(f => used.indexOf(f) < 0), [], "有程式檔沒寫進 index.html");
});

// ---- 離線用的 sw.js：假的快取與網路 ----
function loadSW(net) {
  const on = {}, stores = {};
  const key = r => String(r.url || r).replace(/^\.\//, "http://x.test/app/");
  const open = async n => {
    const m = (stores[n] = stores[n] || new Map());
    return { put: async (r, res) => { m.set(key(r), res); }, keys: async () => [...m.keys()],
      match: async r => { const v = m.get(key(r)); return v && v.clone(); },
      addAll: async rs => { for (const r of rs) m.set(key(r), new Response("core:" + key(r))); } };
  };
  const caches = { open, keys: async () => Object.keys(stores), delete: async k => delete stores[k],
    match: async (r, o) => { const u = key(r), cut = s => (o && o.ignoreSearch ? s.split("?")[0] : s);
      for (const m of Object.values(stores)) for (const [k, v] of m) if (cut(k) === cut(u)) return v.clone();
      return undefined; } };
  class Req { constructor(u, o) { this.url = new URL(String(u), "http://x.test/app/").href; Object.assign(this, { method: "GET", mode: "cors", headers: new Headers((o && o.headers) || {}) }, o && { mode: o.mode || "cors" }); } }
  const self = { location: { hostname: "x.test", origin: "http://x.test" }, addEventListener: (t, f) => { on[t] = f; }, skipWaiting: async () => {}, clients: { claim: async () => {} } };
  vm.runInNewContext(read("sw.js"), { self, caches, URL, Response, Request: Req, setTimeout, clearTimeout, Promise, Number, Math, String,
    fetch: (r, o) => net(String(r.url || r), o) });
  const wait = t => new Promise(done => on[t]({ waitUntil: p => p.then(done) }));
  const get = (u, o) => new Promise((done, no) => { let used = false; on.fetch({ request: new Req(u, o), respondWith: p => { used = true; Promise.resolve(p).then(done, no); } }); if (!used) done(null); });
  return { wait, get, stores };
}
test("離線：斷網時頁面和音檔都從快取拿，舊版快取會清掉、音檔留著", async () => {
  let online = true;
  const sw = loadSW(async u => { if (!online) throw new TypeError("offline"); return new Response(/mp3/.test(u) ? new Uint8Array(1000) : "net:" + u); });
  sw.stores["jp-learn-old"] = new Map(); sw.stores["jp-audio-v1"] = new Map();
  await sw.wait("install"); await sw.wait("activate");
  assert.ok(!("jp-learn-old" in sw.stores) && "jp-audio-v1" in sw.stores);
  assert.equal((await sw.get("audio/ab/cdef0123.mp3")).status, 200);
  assert.match(await (await sw.get("", { mode: "navigate" })).text(), /^net:/);
  online = false;
  assert.match(await (await sw.get("", { mode: "navigate" })).text(), /^(net|core):/);
  assert.equal((await (await sw.get("audio/ab/cdef0123.mp3")).arrayBuffer()).byteLength, 1000);
  assert.equal((await sw.get("audio/zz/notcached.mp3")).type, "error");
});
test("iPhone 分段要音檔時回 206，範圍正確", async () => {
  const sw = loadSW(async () => new Response(Uint8Array.from({ length: 1000 }, (_, i) => i % 256)));
  const ask = async range => { const r = await sw.get("audio/ab/cdef0123.mp3", { headers: { range } }); return [r.status, r.headers.get("content-range"), (await r.arrayBuffer()).byteLength]; };
  assert.deepEqual(await ask("bytes=0-1"), [206, "bytes 0-1/1000", 2]);
  assert.deepEqual(await ask("bytes=900-"), [206, "bytes 900-999/1000", 100]);
  assert.deepEqual(await ask("bytes=-50"), [206, "bytes 950-999/1000", 50]);
  assert.equal((await ask("bytes=2000-"))[0], 416);
});
