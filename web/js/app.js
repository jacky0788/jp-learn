// 外框與啟動：網址路由、側邊欄／底部分頁、播放列、鍵盤、離線更新。
(function (root) {
  "use strict";
  const JP = root.JP, C = JP.core, U = JP.ui, L = JP.lib, S = JP.store, esc = C.esc;
  const $ = id => document.getElementById(id);
  const calm = () => root.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const NAV = [["home", "#/", "今天", "today"], ["lessons", "#/lessons", "課程", "book"], ["words", "#/words", "單字", "card"], ["listen", "#/listen", "聽力", "ear"], ["search", "#/search", "搜尋", "search"]];
  const navItems = () => NAV.filter(n => !(S.settings.minimal && n[0] === "listen"));

  // ---- 外觀設定套到整頁 ----
  function look() {
    const dark = S.isDark();
    document.documentElement.classList.toggle("dark", dark);
    document.documentElement.classList.toggle("navy", S.settings.color === "navy");
    document.body.classList.toggle("kana-off", S.kanaMode() === "off");
    document.documentElement.style.setProperty("--fs", S.num("fontScale", 70, 200, 100) / 100);
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.content = root.getComputedStyle(document.documentElement).getPropertyValue("--board").trim() || m.content;   // 手機的狀態列和上方列同色
  }

  // ---- 路由：#/lesson/B3L06/grammar/3 → { name:"lesson", args:["B3L06","grammar","3"] } ----
  const route = { name: "home", args: [], hash: "#/" };
  function parse(hash) {
    const p = hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(x => { try { return decodeURIComponent(x); } catch (e) { return x; } });
    const name = p.shift() || "home";
    return JP.views[name] ? { name, args: p, hash } : { name: "home", args: [], hash: "#/" };
  }
  const view = () => JP.views[route.name];
  const scrolls = new Map();                      // 每一頁捲到哪裡，按「上一頁」時還原
  let pos = (root.history.state && root.history.state.i) || 0;
  if ("scrollRestoration" in root.history) root.history.scrollRestoration = "manual";

  const go = hash => { if (root.location.hash === hash) render(true); else root.location.hash = hash; };
  function replace(hash, quiet) {                 // 換網址但不增加「上一頁」紀錄
    root.history.replaceState({ i: pos }, "", hash);
    if (quiet) { Object.assign(route, parse(hash)); return; }
    onRoute();
  }
  function onRoute() {
    const st = root.history.state, back = !!st && st.i != null && st.i < pos;
    if (st && st.i != null) pos = st.i; else { pos++; root.history.replaceState({ i: pos }, ""); }
    const next = parse(root.location.hash || "#/");
    if (view().leave) view().leave();
    Object.assign(route, next);
    if (JP.views[next.name].before) JP.views[next.name].before(next.args);
    // 走進另一組的課程時，左邊的課程樹跟著換過去
    const g = groupNow();
    if (g && g !== treeGroup && L.visibleGroups().some(x => x.id === g)) { treeGroup = g; tree(); }
    render(false, back ? scrolls.get(next.hash) || 0 : 0);
    const v = $("view");
    if (document.activeElement === document.body || !document.activeElement || !document.contains(document.activeElement)) v.focus({ preventScroll: true });
  }
  function render(keep, y) {
    const v = view(), el = $("view"), top = root.scrollY;
    if (keep && v.leave) v.leave();
    el.innerHTML = v.html(route.args);
    document.body.classList.toggle("focus", !!v.focus);
    document.body.classList.toggle("has-board", !!el.querySelector(".board:not(.home-board)"));
    document.title = (route.name === "home" ? "" : v.title(route.args) + "｜") + "日文複習";
    chrome();
    root.scrollTo(0, keep ? top : y || 0);
    if (v.ready) v.ready(el, route.args);
    markSingle();
  }

  // ---- 外框 ----
  function chrome() {
    const v = view();
    $("bar").innerHTML = `${v.parent ? `<button type="button" class="ib" id="back" aria-label="返回">${U.icon(v.focus ? "close" : "left")}</button>` : ""}
      <p class="bar-t" lang="ja">${esc(v.title(route.args))}</p>
      ${v.focus ? `<button type="button" class="ib${S.settings.autoSay ? " on" : ""}" id="autosay" aria-pressed="${!!S.settings.autoSay}" aria-label="翻面時自動發音" ${route.name === "cards" ? "" : "hidden"}>${U.icon("sound")}</button>`
      : `<a class="ib" href="#/settings" aria-label="設定" ${v.nav === "settings" ? 'aria-current="page"' : ""}>${U.icon("gear")}</a>`}
      ${v.progress ? `<span class="bar-p"><i style="width:${Math.round(v.progress() * 100)}%"></i></span>` : ""}`;
    const back = $("back"), as = $("autosay");
    if (back) back.onclick = goBack;
    if (as) as.onclick = () => { S.settings.autoSay = !S.settings.autoSay; S.saveSettings(); chrome(); U.toast(S.settings.autoSay ? "翻面時會自動發音" : "翻面時不發音"); };
    document.querySelectorAll("[data-nav]").forEach(a => (a.dataset.nav === v.nav ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
    const code = route.name === "lesson" || route.name === "quiz" ? route.args[0] : route.name === "read" ? "A:" + route.args[0] : "";
    document.querySelectorAll("#tree [data-code]").forEach(a => (a.dataset.code === code ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
    const on = document.querySelector("#tree [aria-current]");
    if (on) {
      const d = on.closest("details");
      if (d) d.open = true;
      const box = $("tree"), r = on.getBoundingClientRect(), b = box.getBoundingClientRect();
      if (r.top < b.top || r.bottom > b.bottom) box.scrollTop += r.top - b.top - b.height / 3;
    }
    player();
  }
  function goBack() {
    const v = view();
    if (pos > 0 && root.history.length > 1 && root.history.state && root.history.state.i > 0) root.history.back();
    else go(v.parent ? v.parent(route.args) : "#/");
  }
  let treeGroup = null;
  function shell() {
    const link = ([id, href, name, ic]) => `<a href="${href}" data-nav="${id}">${U.icon(ic)}<span>${name}</span></a>`;
    $("tabs").innerHTML = navItems().map(link).join("");
    $("nav").innerHTML = navItems().map(link).join("") + link(["settings", "#/settings", "設定", "gear"]);
    tree();
    if (view()) chrome();
  }
  function groupNow() {
    const l = route.name === "lesson" && L.byCode(route.args[0]);
    return l ? L.groupOf(l) : route.name === "read" ? "文章" : null;
  }
  // 電腦左側的課程樹
  function tree() {
    const groups = L.visibleGroups();
    if (!treeGroup || !groups.some(g => g.id === treeGroup)) treeGroup = groups.some(g => g.id === groupNow()) ? groupNow() : groups[0].id;
    const open = new Set(S.json("jp_tree", []));
    const item = x => {
      if (treeGroup === "文章") return `<li><a href="#/read/${encodeURIComponent(x._id)}" data-code="A:${esc(x._id)}" lang="ja">${esc(L.articleName(x).jp)}</a></li>`;
      const t = L.titleOf(x), p = L.progress(x);
      return `<li><a href="#/lesson/${encodeURIComponent(L.code(x))}" data-code="${esc(L.code(x))}" ${t.no ? 'lang="ja"' : ""}><span>${t.no ? `<span class="no">${t.no}</span>${t.html}` : esc(x._label || t.name)}</span>${p && p.pct ? `<i class="dot" style="--p:${p.pct}" title="單字已熟 ${p.pct}%"></i>` : ""}</a></li>`;
    };
    $("tree").innerHTML = `<div class="tree-g" role="group" aria-label="課程分類">${groups.map(g => `<button type="button" data-tree="${g.id}" aria-pressed="${g.id === treeGroup}">${g.name.replace(/課$|文法$/, m => (g.id === "基礎" ? "" : m === "課" ? "" : m))}</button>`).join("")}</div>
      ${L.sections(treeGroup).map((s, i) => s.name
        ? `<details data-key="${treeGroup}:${s.key}" ${open.has(treeGroup + ":" + s.key) || (i === 0 && treeGroup !== "文章") ? "open" : ""}><summary>${esc(s.name)}</summary><ul>${s.items.map(item).join("")}</ul></details>`
        : `<ul>${s.items.map(item).join("")}</ul>`).join("")}`;
    $("tree").querySelectorAll("details").forEach(d => { d.ontoggle = () => {
      const o = new Set(S.json("jp_tree", []));
      if (d.open) o.add(d.dataset.key); else o.delete(d.dataset.key);
      S.set("jp_tree", JSON.stringify([...o]));
    }; });
  }

  // ---- 播放列 ----
  const SPEEDS = [0.7, 0.85, 1, 1.2, 1.5];
  function player() {
    const A = JP.audio, Q = A.Q, box = $("player");
    document.body.classList.toggle("has-player", Q.on);
    if (!Q.on) { box.innerHTML = ""; return; }
    const it = Q.items[Q.i] || Q.items[0], top = h => C.str(h).split("/").slice(0, 3).join("/"), here = route.name === "play" || top(route.hash) === top(Q.source.hash);
    const sp = A.speed();
    box.innerHTML = `<div class="pl${here ? " here" : ""}">
      <a class="pl-t" href="${esc(Q.source.hash || "#/play")}"><b lang="ja">${esc(C.stripRuby(it.jp || ""))}</b><small>${esc(Q.title)}</small></a>
      <button type="button" class="ib spd" data-pl="speed" aria-label="播放速度，現在 ${sp} 倍">${sp === 1 ? "1.0" : sp}<small>倍</small></button>
      <button type="button" class="ib" data-pl="prev" aria-label="上一句">${U.icon("prev")}</button>
      <button type="button" class="ib go" data-pl="toggle" aria-label="${Q.paused ? "繼續" : "暫停"}">${U.icon(Q.paused ? "play" : "pause")}</button>
      <button type="button" class="ib" data-pl="next" aria-label="下一句">${U.icon("next")}</button>
      <button type="button" class="ib" data-pl="stop" aria-label="停止播放">${U.icon("close")}</button></div>`;
  }
  $("player").addEventListener("click", e => {
    const b = e.target.closest("[data-pl]"), A = JP.audio;
    if (!b) return;
    const k = b.dataset.pl;
    if (k === "speed") { const i = SPEEDS.findIndex(x => x > A.speed() + 0.001); A.setSpeed(SPEEDS[i < 0 ? 0 : i]); }
    else A[k]();
    const again = $("player").querySelector(`[data-pl="${k}"]`);
    if (again) again.focus({ preventScroll: true });
  });
  function markSingle() {
    document.querySelectorAll(".playing").forEach(x => x.classList.remove("playing"));
    const b = JP.audio.singleButton();
    if (b) b.classList.add("playing");
  }
  JP.audio.on(type => {
    if (type === "single") { markSingle(); return; }
    player();
    const v = view();
    if (v && v.audio) v.audio(type, $("view"), route.args);
  });

  // ---- 整頁共用的操作 ----
  document.addEventListener("click", e => {
    const play = e.target.closest("[data-play]");
    if (play && !e.target.closest("a")) {
      if (play.tagName !== "BUTTON" && String(root.getSelection() || "").length) return;   // 正在選取文字
      e.preventDefault();
      JP.audio.say({ a: play.dataset.a, say: play.dataset.say }, play.closest(".ex") ? play.closest(".ex").querySelector(".say") || play : play);
      return;
    }
    const v = view(), el = $("view");
    const a = e.target.closest("a[data-replace]");
    if (a && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      e.preventDefault();
      if (v.link && v.link(a, el)) { root.history.replaceState({ i: pos }, "", a.getAttribute("href")); Object.assign(route, parse(a.getAttribute("href"))); return; }
      replace(a.getAttribute("href"));
      return;
    }
    const tr = e.target.closest("[data-tree]");
    if (tr) { treeGroup = tr.dataset.tree; tree(); chrome(); return; }
    if (!el.contains(e.target)) return;
    const act = e.target.closest("[data-act]");
    if (act && act.dataset.act && v.act && act.type !== "checkbox") v.act(act.dataset.act, act, el, route.args);
    else if (v.click) v.click(e, el, route.args);
  });
  $("view").addEventListener("change", e => {
    const v = view();
    if (e.target.dataset.act && v.act) v.act(e.target.dataset.act, e.target, $("view"), route.args);
    else if (v.change) v.change(e, route.args);
  });
  $("view").addEventListener("input", e => { const v = view(); if (v.input) v.input(e, route.args); });

  document.addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== "checkbox";
    const v = view(), onButton = /^(BUTTON|A|SUMMARY)$/.test(e.target.tagName);
    if (typing) { if (v.key && v.key(e, route.args)) e.preventDefault(); return; }
    if (onButton && (e.key === "Enter" || e.key === " ")) return;
    if (v.key && v.key(e, route.args)) { e.preventDefault(); return; }
    const Q = JP.audio.Q;
    if (e.key === "/") { e.preventDefault(); go("#/search"); }
    else if (e.key === "Escape" && v.focus) goBack();
    else if (Q.on && e.key === " ") { e.preventDefault(); JP.audio.toggle(); }
    else if (Q.on && e.key === "ArrowRight") JP.audio.next();
    else if (Q.on && e.key === "ArrowLeft") JP.audio.prev();
  });

  // 捲過大標題後，手機上方的列才顯示課名
  let ticking = false;
  root.addEventListener("scroll", () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; document.body.classList.toggle("scrolled", root.scrollY > 90); if (pos >= 0) scrolls.set(route.hash, root.scrollY); });
  }, { passive: true });

  // 手機橫放、視窗縮放跨過版面分界時重畫（文法頁的手機／電腦版面不同）
  root.matchMedia("(max-width: 719px)").addEventListener("change", () => { const v = view(); if (v.resized) v.resized(); });
  root.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", look);

  JP.app = { go, replace, render, route, look, shell, calm };

  // 自動更新後回到剛才看的位置
  function updatedAt() {
    try {
      const v = JSON.parse(root.sessionStorage.getItem("jp_y") || "null");
      root.sessionStorage.removeItem("jp_y");
      return v && v.hash === route.hash ? v.y : 0;
    } catch (e) { return 0; }
  }

  // ---- 啟動 ----
  look();
  if (!L.lessons.length) {
    $("view").innerHTML = U.empty("還沒有課程資料。請先執行 python scripts/build.py 產生 data.js。");
    return;
  }
  S.migrate(L.lessons);
  Object.assign(route, parse(root.location.hash || "#/"));
  shell();
  root.addEventListener("hashchange", onRoute);
  document.querySelector(".skip").addEventListener("click", e => { e.preventDefault(); $("view").focus(); });
  if (view().before) view().before(route.args);
  root.history.replaceState({ i: pos }, "");
  render(false, updatedAt());
  // 請瀏覽器把本站資料標成「持久」，降低熟練度被自動清除的機會
  try { if (root.navigator.storage && root.navigator.storage.persist) root.navigator.storage.persist().catch(() => { /* 不同意也沒關係 */ }); } catch (e) { /* 舊瀏覽器 */ }

  // ---- 離線與更新：新版下載好就自動換上；正在播放、背單字、做測驗時先不動，等結束再換 ----
  if ("serviceWorker" in root.navigator && /^https?:$/.test(root.location.protocol)) {
    const sw = root.navigator.serviceWorker, had = !!sw.controller;
    let done = false;
    const busy = () => JP.audio.Q.on || (JP.views.quiz.busy() && route.name === "quiz") || route.name === "cards";
    const reload = () => {
      if (done) return;
      done = true;
      try { root.sessionStorage.setItem("jp_y", JSON.stringify({ hash: route.hash, y: root.scrollY })); } catch (e) { /* 無痕模式 */ }
      root.location.reload();
    };
    let waiting = false;
    sw.addEventListener("controllerchange", () => {
      if (!had || waiting) return;
      waiting = true;
      const t = setInterval(() => { if (!busy()) { clearInterval(t); reload(); } }, 2000);
    });
    root.addEventListener("load", () => sw.register("./sw.js").then(r => {
      const check = () => Promise.resolve(r.update()).catch(() => { /* 沒有網路，下次再檢查 */ });
      check();
      setInterval(check, 60 * 60 * 1000);
    }).catch(() => { /* 不支援離線時照常使用 */ }));
  }
})(window);
