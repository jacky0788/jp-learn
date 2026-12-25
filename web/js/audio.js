// 發音。有預錄音檔（_a）就播音檔，沒有才請裝置語音代唸。
// 全站只用一個 <audio>：iPhone 要由使用者點一下才准出聲，之後同一個元件可以一直接著播，鎖屏也不會斷。
// 句子之間的停頓用「無聲音檔」而不是計時器：螢幕鎖住時計時器會被凍結，音檔不會。
(function (root) {
  "use strict";
  const JP = root.JP, C = JP.core;
  const st = () => JP.store;

  const BASE = "audio/";
  const CACHE = "jp-audio-v1";                    // 和 sw.js 的 AUDIO 相同
  const http = /^https?:$/.test(root.location.protocol);
  const el = new Audio();
  el.preload = "auto";
  el.setAttribute("playsinline", "");

  let token = 0;                                  // 換播別的就 +1，前一段還沒觸發的回呼自動失效
  let stepKind = "";                              // 正在播：clip／gap／tts
  const listeners = [];
  const on = fn => listeners.push(fn);
  const emit = type => listeners.forEach(fn => fn(type));

  const speed = () => st().num("speed", 0.5, 2, 1);
  const volume = () => st().num("volume", 0, 1, 1);
  const useClips = () => st().settings.voiceMode !== "device";

  // ---- 單一段聲音 ----
  function load(src, rate) {
    el.src = src;
    el.defaultPlaybackRate = rate;
    el.playbackRate = rate;
    el.preservesPitch = el.webkitPreservesPitch = true;
    el.volume = volume();
    return el.play();
  }
  function playClip(id, done, fail) {
    stepKind = "clip";
    el.onended = done;
    el.onerror = fail;
    const p = load(BASE + id + ".mp3", speed());
    if (p && p.catch) p.catch(e => {
      if (!e || e.name === "AbortError") return;  // 被下一段播放打斷，不是錯誤
      if (e.name === "NotAllowedError") { halt(); JP.ui.toast("瀏覽器擋下了自動播放，請再按一次播放。"); } else fail();
    });
  }
  const silences = new Map();
  function silence(sec) {
    const key = Math.max(0.1, Math.round(sec * 10) / 10);
    if (!silences.has(key)) {
      const rate = 8000, n = Math.round(rate * key), buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
      const tag = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
      tag(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); tag(8, "WAVEfmt "); v.setUint32(16, 16, true);
      v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true);
      v.setUint16(32, 2, true); v.setUint16(34, 16, true); tag(36, "data"); v.setUint32(40, n * 2, true);
      silences.set(key, URL.createObjectURL(new Blob([buf], { type: "audio/wav" })));
    }
    return silences.get(key);
  }
  function playGap(sec, done) {
    if (!(sec > 0.05)) { done(); return; }
    stepKind = "gap";
    el.onended = done;
    el.onerror = () => setTimeout(done, sec * 1000);
    const p = load(silence(sec), 1);
    if (p && p.catch) p.catch(e => { if (e && e.name !== "AbortError") setTimeout(done, sec * 1000); });
  }

  // ---- 裝置語音（後備）----
  const synth = root.speechSynthesis;
  let voices = [], warnedNoJa = false;
  function refreshVoices() {
    if (!synth) return;
    const v = synth.getVoices() || [];
    if (v.length) voices = v;
  }
  if (synth) {
    refreshVoices();
    synth.onvoiceschanged = refreshVoices;
    setTimeout(refreshVoices, 800);               // 部分手機不觸發事件，補抓一次
  }
  function jaVoices() {
    refreshVoices();
    return voices.filter(v => (v.lang || "").toLowerCase().indexOf("ja") === 0);
  }
  function voiceScore(v) {
    const n = (v.name || "").toLowerCase();
    let s = v.localService ? 0 : 5;
    if (/siri/.test(n)) s += 110;
    if (/google/.test(n)) s += 100;
    if (/natural|online/.test(n)) s += 90;
    if (/kyoko|otoya|o-ren|hattori/.test(n)) s += 85;
    if (/enhanced|premium|拡張|進階/.test(n)) s += 15;
    if (/nanami|keita|ayumi|haruka|ichiro|sayaka/.test(n)) s += 60;
    if (/espeak|eloquence|compact|android speech/.test(n)) s -= 80;
    return s;
  }
  function jaVoice() {
    const vs = jaVoices();
    return vs.find(v => v.name === st().settings.voiceName) || vs.sort((a, b) => voiceScore(b) - voiceScore(a))[0] || null;
  }
  function speak(text, lang, done) {
    if (!synth || !text) { done(); return; }
    stepKind = "tts";
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text), rate = Math.max(0.4, speed() * 0.9);
    u.lang = lang; u.rate = rate; u.volume = volume();
    if (lang === "ja-JP") {
      const v = jaVoice();
      if (v) u.voice = v;
      else if (!warnedNoJa) {
        warnedNoJa = true;
        JP.ui.toast("這句還沒有錄音，而且這台裝置沒有日文語音，唸出來可能不正確。可以到系統設定的「文字轉語音」安裝日文。", { hold: true });
      }
    }
    // 有些瀏覽器唸完不通知，或唸超過 15 秒就卡住：定時喚醒，並設一個最長等待
    const wake = setInterval(() => { try { synth.resume(); } catch (e) { /* 舊瀏覽器沒有 resume */ } }, 4000);
    const timer = setTimeout(() => end(), 5000 + (text.length * 450) / rate);
    let ended = false;
    const end = () => { if (ended) return; ended = true; clearInterval(wake); clearTimeout(timer); done(); };
    u.onend = end; u.onerror = end;
    synth.speak(u);
  }

  // ---- 依序執行：錄音、停頓、裝置語音 ----
  function run(steps, done) {
    const mine = token;
    let i = 0;
    const next = () => {
      if (mine !== token) return;
      const s = steps[i++];
      if (!s) { done(); return; }
      let used = false;
      const once = f => () => { if (used || mine !== token) return; used = true; f(); };
      if (s.gap != null) playGap(s.gap, once(next));
      else if (s.a && useClips() && s.lang !== "zh-TW")
        playClip(s.a, once(next), once(() => speak(s.say, "ja-JP", () => { if (mine === token) next(); })));
      else speak(s.say, s.lang || "ja-JP", once(next));
    };
    next();
  }
  function silenceAll() {
    token++;
    stepKind = "";
    el.onended = el.onerror = null;
    el.pause();
    if (synth) synth.cancel();
  }

  // ---- 點一下唸一次 ----
  let single = null;                              // 正在唸的按鈕
  function say(item, btn) {
    if (!item || !(item.a || item.say)) return;
    if (Q.on && !Q.paused) pause();
    silenceAll();
    single = btn || null;
    resumable = false;
    emit("single");
    run([item], () => { single = null; emit("single"); });
  }

  // ---- 連續播放（單字、例句、文章、廣播共用）----
  const Q = { on: false, paused: false, items: [], i: 0, title: "", source: {}, opts: {}, endAt: 0, left: 0, loop: false, finished: "" };
  let resumable = false;                          // 暫停後中間沒播過別的 → 可以從停下的地方接著播
  function start(spec) {
    silenceAll();
    if (single) { single = null; emit("single"); }
    Object.assign(Q, { on: true, paused: false, finished: "", items: spec.items, i: spec.index || 0, title: spec.title || "",
      source: spec.source || {}, opts: spec.opts || {}, loop: !!spec.loop, onEnd: spec.onEnd || null,
      endAt: spec.minutes ? Date.now() + spec.minutes * 60000 : 0 });
    if (!Q.items.length) { Q.on = false; emit("queue"); return; }
    keepAwake();
    playItem();
  }
  function playItem() {
    silenceAll();
    if (Q.endAt && Date.now() >= Q.endAt) { finish("time"); return; }
    if (Q.i >= Q.items.length) {
      if (!Q.loop) { finish("end"); return; }
      Q.i = 0;
    }
    if (Q.i < 0) Q.i = 0;
    const it = Q.items[Q.i], o = Q.opts, steps = [], rep = Math.max(1, o.repeat || 1);
    for (let k = 0; k < rep; k++) {
      steps.push({ a: it.a, say: it.say });
      if (k < rep - 1) steps.push({ gap: o.repeatGap || 0.5 });
    }
    if (o.zh && it.zh) steps.push({ gap: 0.4 }, { say: C.stripSymbols(it.zh), lang: "zh-TW" });
    steps.push({ gap: o.gap == null ? 0.4 : o.gap });
    emit("item");
    session(it);
    run(steps, () => { Q.i++; playItem(); });
    prefetch(Q.items[Q.i + 1]);
  }
  function finish(why) {
    const next = why === "end" && Q.onEnd ? Q.onEnd() : null;
    if (next) { start(next); return; }
    silenceAll();
    Q.on = false; Q.paused = false; Q.finished = why;
    releaseAwake();
    session(null);
    emit("queue");
  }
  function stop() {
    if (!Q.on) return;
    silenceAll();
    Q.on = false; Q.paused = false; Q.finished = "stop";
    releaseAwake();
    session(null);
    emit("queue");
  }
  function pause() {
    if (!Q.on || Q.paused) return;
    Q.paused = true;
    if (Q.endAt) Q.left = Math.max(0, Q.endAt - Date.now());
    resumable = stepKind === "clip" || stepKind === "gap";
    if (resumable) el.pause(); else silenceAll();
    releaseAwake();
    emit("queue");
    playState();
  }
  function halt() { if (Q.on) { pause(); resumable = false; } else { silenceAll(); single = null; emit("single"); } }
  function resume() {
    if (!Q.on || !Q.paused) return;
    Q.paused = false;
    if (Q.endAt) Q.endAt = Date.now() + Q.left;
    keepAwake();
    emit("queue");
    playState();
    if (!resumable) { playItem(); return; }
    const p = el.play();
    if (p && p.catch) p.catch(() => { if (Q.on && !Q.paused) playItem(); });
  }
  const toggle = () => (Q.paused ? resume() : pause());
  function jump(i) {
    if (!Q.on) return;
    Q.i = Math.max(0, Math.min(Q.items.length - 1, i));
    if (Q.paused) { Q.paused = false; if (Q.endAt) Q.endAt = Date.now() + Q.left; keepAwake(); }
    emit("queue");
    playItem();
  }
  const next = () => (Q.i + 1 >= Q.items.length && !Q.loop ? finish("end") : jump((Q.i + 1) % Q.items.length));
  const prev = () => jump(Q.i - 1);
  function setSpeed(v) {
    st().settings.speed = v;
    st().saveSettings();
    if (stepKind === "clip") { el.defaultPlaybackRate = v; el.playbackRate = v; }
    emit("speed");
  }
  function setVolume(v) { st().settings.volume = v; st().saveSettings(); el.volume = v; }

  // 先把下一句抓進快取，句子之間才不會卡住
  function prefetch(it) {
    if (http && it && it.a && useClips()) fetch(BASE + it.a + ".mp3").catch(() => { /* 離線時會改用裝置語音 */ });
  }

  // ---- 鎖定畫面／耳機按鍵 ----
  const ms = root.navigator && root.navigator.mediaSession;
  if (ms) {
    const h = { play: resume, pause, previoustrack: prev, nexttrack: next, stop };
    Object.keys(h).forEach(k => { try { ms.setActionHandler(k, () => h[k]()); } catch (e) { /* 不支援的按鍵略過 */ } });
  }
  function session(it) {
    if (!ms) return;
    if (!it) { ms.metadata = null; ms.playbackState = "none"; return; }
    if (root.MediaMetadata) ms.metadata = new root.MediaMetadata({
      title: C.stripRuby(it.jp || ""), artist: Q.title, album: "日文複習",
      artwork: [{ src: "icon-512.png", sizes: "512x512", type: "image/png" }]
    });
    playState();
  }
  function playState() { if (ms) ms.playbackState = Q.on ? (Q.paused ? "paused" : "playing") : "none"; }

  // ---- 播放時不要鎖螢幕 ----
  let lock = null;
  async function keepAwake() {
    if (!Q.opts.awake || !root.navigator.wakeLock || lock) return;
    try { lock = await root.navigator.wakeLock.request("screen"); lock.addEventListener("release", () => { lock = null; }); } catch (e) { lock = null; }
  }
  function releaseAwake() { if (lock) { lock.release().catch(() => { /* 已經解除 */ }); lock = null; } }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && Q.on && !Q.paused) keepAwake();
  });

  // ---- 把課程資料變成可以播的項目 ----
  const track = (item, tag, extra) => Object.assign({ a: item._a || "", say: C.sayText(item), jp: item.jp, kana: item.kana, zh: item.zh, _ruby: item._ruby, tag }, extra);
  function idsOf(o) {                             // 一課或一篇文章用到的全部音檔
    const ids = new Set(), add = x => x && ids.add(x);
    (o.body || []).forEach(s => add(s._a));
    (o.vocab || []).forEach(v => { add(v._a); if (v.ex) add(v.ex._a); });
    (o.grammar || []).forEach(g => {
      (g.examples || []).forEach(e => add(e._a));
      if (g.table && g.table._a) g.table._a.forEach(r => r.forEach(add));
    });
    (o.kana_chart || []).forEach(s => (s.rows || []).forEach(r => (r.cells || []).forEach(c => { if (c) { add(c._a); add(c._wa); } })));
    return [...ids];
  }

  // ---- 離線：把音檔存進快取 ----
  const canStore = () => http && "caches" in root;
  async function storedIds() {
    if (!canStore()) return new Set();
    const keys = await (await caches.open(CACHE)).keys();
    return new Set(keys.map(r => (r.url.split("/" + BASE)[1] || "").replace(/\.mp3.*$/, "")));
  }
  async function download(ids, onProgress, cancelled) {
    const have = await storedIds(), todo = ids.filter(id => !have.has(id));
    const c = await caches.open(CACHE);
    let done = ids.length - todo.length, failed = 0;
    onProgress(done, ids.length, failed);
    const worker = async () => {
      while (todo.length && !(cancelled && cancelled())) {
        const url = BASE + todo.shift() + ".mp3";
        try {
          const res = await fetch(url);
          if (!res.ok) throw new Error(res.status);
          await c.put(url, res);
          done++;
        } catch (e) { failed++; }
        onProgress(done, ids.length, failed);
      }
    };
    await Promise.all([1, 2, 3, 4, 5, 6].map(worker));
    return { done, failed };
  }
  const clearStored = () => caches.delete(CACHE);

  JP.audio = {
    on, say, start, stop, pause, resume, toggle, next, prev, jump, setSpeed, setVolume, speed, Q,
    singleButton: () => single, track, idsOf, canStore, storedIds, download, clearStored, jaVoices, jaVoice
  };
})(window);
