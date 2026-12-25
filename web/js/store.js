// 本機儲存：單字熟練度、設定、廣播清單、上次看到哪裡。全部只存在這個瀏覽器（localStorage）。
(function (root) {
  "use strict";
  const JP = root.JP;

  // 瀏覽器封鎖網站資料、空間滿、或資料壞掉時，都不能讓整頁掛掉
  let warned = false;
  function warn() {
    if (warned) return;
    warned = true;
    setTimeout(() => JP.ui && JP.ui.toast(
      "這個瀏覽器不允許網站儲存資料（可能是無痕模式），單字熟練度和設定不會被保存。", { hold: true, kind: "bad" }), 300);
  }
  function get(key) { try { return root.localStorage.getItem(key); } catch (e) { warn(); return null; } }
  function set(key, val) { try { root.localStorage.setItem(key, val); return true; } catch (e) { warn(); return false; } }
  function json(key, def) {                       // 沒有、壞掉或型別不對都回預設值
    try {
      const v = JSON.parse(get(key));
      return v != null && typeof v === typeof def && Array.isArray(v) === Array.isArray(def) ? v : def;
    } catch (e) { return def; }
  }

  // ---- 設定 ----
  const saved = json("jp_settings", {});
  const settings = Object.assign({
    theme: "auto", color: "green", minimal: false, fontScale: 100, kanaMode: "line", vocabEx: true,
    quizLen: 20, cardLen: 20,
    speed: 1, volume: 1, voiceMode: "clip", voiceName: "",
    repeats: 3, repeatGap: 0.8, gap: 4,
    readShow: "all", readNext: true,
    radioScope: "article", radioMins: 20, radioRepeat: 2, radioGap: 1.5, radioZh: false, radioShowZh: false, radioWake: false
  }, saved);
  // 舊版只有 rate（裝置語音用，預設 0.9）。使用者調過才沿用，沒調過就用錄音原速
  if (saved.speed == null && saved.rate != null && Number(saved.rate) !== 0.9)
    settings.speed = clamp(saved.rate, 0.5, 2, 1);
  function clamp(v, lo, hi, def) {
    const n = Number(v);
    return isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def;
  }
  const saveSettings = () => set("jp_settings", JSON.stringify(settings));
  const num = (key, lo, hi, def) => clamp(settings[key] === "" || settings[key] == null ? def : settings[key], lo, hi, def);
  const kanaMode = () => (["line", "ruby", "off"].indexOf(settings.kanaMode) >= 0 ? settings.kanaMode : "line");
  function isDark() {
    if (settings.theme === "dark" || settings.theme === "light") return settings.theme === "dark";
    return !!(root.matchMedia && root.matchMedia("(prefers-color-scheme: dark)").matches);
  }

  // ---- 單字熟練度與間隔複習：記得了→間隔拉長；還不熟→打回今天 ----
  const srs = json("jp_srs", {});
  const saveSrs = () => set("jp_srs", JSON.stringify(srs));
  const STEPS = [1, 3, 7, 14, 30, 60];
  function today() { const d = new Date(); d.setHours(0, 0, 0, 0); return Math.round(d.getTime() / 86400000); }
  const interval = streak => STEPS[Math.min(streak, STEPS.length - 1)];
  function srsOf(id) {
    const r = srs[id];
    if (!r) return { score: 0, streak: 0, due: 0, isNew: true };
    return {
      score: r.score || 0,
      streak: r.streak != null ? r.streak : Math.max(0, r.score || 0),
      due: r.due != null ? r.due : 0,
      isNew: false
    };
  }
  const isDue = id => { const s = srsOf(id); return !s.isNew && s.due <= today(); };   // 學過、今天到期
  const isNew = id => srsOf(id).isNew;
  const isKnown = id => srsOf(id).score >= 3;
  const isWeak = id => { const s = srsOf(id); return !s.isNew && s.score < 3; };
  function dueText(id) {
    const s = srsOf(id);
    if (s.isNew) return "還沒學過";
    const d = s.due - today();
    return d <= 0 ? "今天要複習" : d === 1 ? "明天再問" : `${d} 天後再問`;
  }
  // 評分。還沒到期的字按「記得了」不拉長間隔，否則同一天連按幾次就被推到兩個月後
  function grade(id, up) {
    const s = srsOf(id), t = today();
    if (up && !s.isNew && s.due > t) return { kept: true, days: s.due - t, score: s.score };
    const score = Math.max(-3, Math.min(5, s.score + (up ? 1 : -1)));
    const days = up ? interval(s.streak) : 0;
    srs[id] = { score, streak: up ? s.streak + 1 : 0, due: t + days };
    saveSrs();
    return { kept: false, days, score };
  }
  function resetWord(id) { delete srs[id]; saveSrs(); }

  // 舊版鍵的搬家：①「課代碼:v位置」②單字改寫法時 YAML 用 was 記下舊寫法
  function migrate(lessons) {
    let changed = false;
    const move = (from, to) => {
      if (from === to || !srs[from]) return;
      if (!srs[to]) srs[to] = srs[from];
      delete srs[from];
      changed = true;
    };
    lessons.forEach(l => (l.vocab || []).forEach((v, i) => {
      const id = JP.lib.vocabId(l, v);
      move(JP.lib.code(l) + ":v" + i, id);
      [].concat(v.was || []).forEach(old => move(JP.lib.code(l) + ":" + old, id));
    }));
    if (changed) saveSrs();
  }

  // ---- 廣播自選清單 ----
  const playlist = new Set(json("jp_playlist", []));
  function togglePlaylist(id, on) {
    if (on == null ? playlist.has(id) : !on) playlist.delete(id); else playlist.add(id);
    set("jp_playlist", JSON.stringify([...playlist]));
    return playlist.has(id);
  }

  // ---- 上次看到哪裡（首頁「接著看」）----
  const last = () => json("jp_last", {});
  const setLast = v => set("jp_last", JSON.stringify(v));

  // ---- 備份：匯出成檔案，換手機或清除瀏覽資料前先存一份 ----
  const BACKUP_KEYS = ["jp_srs", "jp_settings", "jp_playlist"];
  function exportFile() {
    const data = {};
    BACKUP_KEYS.forEach(k => { const v = get(k); if (v != null) data[k] = v; });
    const d = new Date(), p = JP.core.pad2;
    const blob = new Blob([JSON.stringify({ app: "jp-learn", version: 2, exported: d.toISOString(), data }, null, 1)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `jp-learn-進度-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function parseBackup(text) {
    let o = null;
    try { o = JSON.parse(text); } catch (e) { return null; }
    if (!o || o.app !== "jp-learn" || !o.data || typeof o.data !== "object") return null;
    let n = 0;
    try { n = Object.keys(JSON.parse(o.data.jp_srs || "{}")).length; } catch (e) { /* 壞掉的紀錄當作 0 筆 */ }
    return { data: o.data, words: n, when: String(o.exported || "").slice(0, 10) };
  }
  function restore(backup) {
    return BACKUP_KEYS.every(k => typeof backup.data[k] !== "string" || set(k, backup.data[k]));
  }

  JP.store = {
    get, set, json, settings, saveSettings, num, kanaMode, isDark,
    today, interval, srsOf, isDue, isNew, isKnown, isWeak, dueText, grade, resetWord, migrate,
    playlist, togglePlaylist, last, setLast, exportFile, parseBackup, restore, STEPS
  };
})(typeof window !== "undefined" ? window : globalThis);
