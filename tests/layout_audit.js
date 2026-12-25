// 版面檢查：在瀏覽器裡把每一課、每一頁走一遍，列出超出畫面、太小、對比不足、程式錯誤的地方。
// 用法：開本機網站，把整個檔案貼進主控台（或瀏覽器工具的 JavaScript 指令），再執行
//   await layoutAudit()                          全部頁面
//   await layoutAudit({ from: 0, count: 150 })   分段跑（工具有時間限制時）
//   await layoutAudit({ only: /B3L07/ })         只看某一課
// 寬度至少看 320、375、768、1024、1440，深色淺色、黑板綠和墨藍（設定的「配色」）都要。結果裡的「×12」是出現次數，後面是其中一頁的網址。
// 一頁約 0.12 秒，手機寬度全部走完約 45 秒。
window.layoutAudit = async function ({ only, from = 0, count = 9999, wait = 105, top = 14 } = {}) {
  const L = JP.lib, W = document.documentElement.clientWidth, phone = W < 720;
  const sleep = ms => new Promise(r => setTimeout(r, ms));       // 每 10 秒換超過 200 頁會被 Chrome 擋，所以要等
  const found = {}, errors = [], checked = new Set();
  const note = (kind, what, route) => {
    const group = (found[kind] = found[kind] || {}), row = (group[what] = group[what] || { n: 0, route });
    row.n++;
  };

  // ---- 要走的頁面 ----
  let routes = ["#/", "#/words", "#/listen", "#/search", "#/settings", "#/log", "#/cards/all/all"];
  L.visibleGroups().forEach(g => routes.push("#/lessons/" + g.slug));
  L.lessons.forEach(l => {
    const base = "#/lesson/" + encodeURIComponent(L.code(l)) + "/";
    L.tabsOf(l).forEach(([tab]) => routes.push(base + tab));
    if (phone && (l.grammar || []).length >= 5) l.grammar.forEach((g, i) => routes.push(base + "grammar/" + (i + 1)));
    routes.push(`#/quiz/${encodeURIComponent(L.code(l))}/all`);
  });
  L.articles.forEach(a => routes.push("#/read/" + encodeURIComponent(a._id)));
  if (only) routes = routes.filter(r => only.test(decodeURIComponent(r)));
  const total = routes.length;
  routes = routes.slice(from, from + count);

  // ---- 顏色對比 ----
  function rgba(css) {
    let m = /^rgba?\(([^)]+)\)/.exec(css), scale = 1;
    if (!m) { m = /^color\(srgb ([^)]+)\)/.exec(css); scale = 255; }
    if (!m) return null;
    const v = m[1].split(/[ ,/]+/).map(Number);
    return [v[0] * scale, v[1] * scale, v[2] * scale, v[3] == null ? 1 : v[3]];
  }
  const mix = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  function light(c) {
    const f = x => ((x /= 255) <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4));
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  }
  function background(el) {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const c = rgba(getComputedStyle(e).backgroundColor);
      if (c && c[3] > 0) { layers.push(c); if (c[3] === 1) break; }
    }
    return layers.reverse().reduce((under, c) => mix(c, under), [255, 255, 255, 1]);
  }

  const label = e => e.tagName.toLowerCase() + (typeof e.className === "string" && e.className ? "." + e.className.trim().split(/\s+/).slice(0, 2).join(".") : "");
  function scrolls(e) {                                          // 在可以左右捲的框裡，超出是正常的
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(p).overflowX)) return true;
    return false;
  }
  function look(e, route) {
    const box = e.getBoundingClientRect();
    if (box.width <= 1 || box.height <= 1) return;               // 看不到的，或只給螢幕報讀用的
    const css = getComputedStyle(e);
    if ((box.right > W + 1 || box.left < -1) && css.position !== "absolute" && !scrolls(e)) note("超出畫面", label(e), route);
    if (/^(BUTTON|A|SUMMARY|INPUT|SELECT)$/.test(e.tagName) && !e.closest(".prose") && !(e.tagName === "INPUT" && e.closest("label")) &&
        (box.height < (phone ? 36 : 24) || box.width < (phone ? 32 : 24)))
      note("太小難點", `${label(e)} ${Math.round(box.width)}×${Math.round(box.height)}`, route);
    if (![...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim())) return;
    if (css.visibility === "hidden" || css.opacity === "0" || e.closest(".sr")) return;
    const size = parseFloat(css.fontSize);
    if (size < (e.tagName === "RT" ? 9 : 11.5)) note("字太小", `${label(e)} ${size.toFixed(1)}px`, route);
    if (css.overflowX === "hidden" && e.scrollWidth > e.clientWidth + 1) note("文字被截斷", `${label(e)}：${e.textContent.trim().slice(0, 16)}`, route);
    const key = [label(e), css.color, label(e.parentElement), !!e.closest(".board"), !!e.closest("[aria-current],[aria-pressed=true]")].join("|");
    if (checked.has(key) || e.closest(":disabled") || e.closest(".an")) return;
    checked.add(key);
    const color = rgba(css.color);
    if (!color) return note("顏色讀不出來", css.color, route);
    const under = background(e), a = light(mix(color, under)), b = light(under);
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), big = size >= 24 || (size >= 18.6 && +css.fontWeight >= 700);
    if (ratio < (big ? 3 : 4.5)) note("對比不足", `${label(e)} ${ratio.toFixed(2)}「${e.textContent.trim().slice(0, 8)}」`, route);
  }

  const onError = e => errors.push(location.hash + " " + e.message);
  window.addEventListener("error", onError);
  for (const route of routes) {
    JP.app.go(route);
    await sleep(wait);
    const wide = document.documentElement.scrollWidth - W;
    if (wide > 1) note("整頁可以左右捲", wide + "px", route);
    document.querySelectorAll("#view *, #bar *, #tabs *, #player *").forEach(e => { if (e instanceof HTMLElement) look(e, route); });
  }
  window.removeEventListener("error", onError);
  const out = {};
  Object.entries(found).forEach(([kind, group]) => {
    out[kind] = Object.entries(group).sort((a, b) => b[1].n - a[1].n).slice(0, top).map(([what, x]) => `${what} ×${x.n} ${x.route}`);
  });
  return { 寬: W, 高: innerHeight, 深色: document.documentElement.classList.contains("dark"), 走過: `${routes.length}／${total} 頁`, 程式錯誤: errors.slice(0, 5), 問題: out };
};
