// 文章：逐句對照，點哪一句就從哪一句開始唸，唸到哪裡就標到哪裡。
(function (root) {
  "use strict";
  const JP = root.JP, C = JP.core, U = JP.ui, L = JP.lib, S = JP.store, esc = C.esc;
  const href = a => `#/read/${encodeURIComponent(a._id)}`;

  // 朗讀長度：有錄音的才估得出來（秒數由 build.py 從音檔清單帶進來）
  function length(a) {
    if (!a._sec) return `　${(a.body || []).length} 句`;
    return `　約 ${Math.max(1, Math.round(a._sec / 60))} 分鐘`;
  }

  function spec(a, index) {
    const t = L.articleName(a);
    return {
      title: t.jp, index, items: a.body.map(s => JP.audio.track(s, t.jp)), opts: { gap: 0.35, awake: true },
      source: { hash: href(a), article: a._id },
      onEnd() {
        if (!S.settings.readNext) return null;
        const next = L.articles[L.articles.indexOf(a) + 1];
        if (!next) return null;
        // 人還在這篇文章頁面上，就跟著翻到下一篇
        if (JP.app.route.name === "read" && JP.app.route.args[0] === a._id) JP.app.replace(href(next));
        return spec(next, 0);
      }
    };
  }
  const play = (a, i) => JP.audio.start(spec(a, i || 0));
  const playing = a => JP.audio.Q.on && JP.audio.Q.source.article === a._id;

  function mark(el, a, scroll) {
    el.querySelectorAll(".rs.now").forEach(x => x.classList.remove("now"));
    if (!playing(a)) return;
    const p = el.querySelector("#s" + (JP.audio.Q.i + 1));
    if (!p) return;
    p.classList.add("now");
    if (scroll) p.scrollIntoView({ behavior: JP.app.calm() ? "auto" : "smooth", block: "center" });
  }
  const SHOW = [["all", "全部"], ["jp", "不看中文"], ["jpzh", "不看假名"]];

  JP.views.read = {
    nav: "listen",
    length, play,
    parent: () => "#/listen",
    title([id]) { const a = L.articleById(id); return a ? L.articleName(a).jp : "找不到這篇文章"; },
    html([id, n]) {
      const a = L.articleById(id);
      if (!a) return U.empty("找不到這篇文章，可能已經改名。", `<a class="btn" href="#/listen">回文章清單</a>`);
      const t = L.articleName(a), i = L.articles.indexOf(a), fav = S.playlist.has(a._key), k = U.showKana();
      S.setLast({ hash: href(a) + (n ? "/" + n : ""), title: t.jp, sub: `文章，${t.zh}` });
      const next = L.articles[i + 1], prev = L.articles[i - 1];
      return `<div class="page"><header class="board"><h1 lang="ja">${esc(t.jp)}</h1><p>${esc(t.zh)}${a.level ? `，${esc(a.level)}` : ""}，${a.body.length} 句</p></header>
        <div class="sheet read ${{ jp: "no-zh", jpzh: "no-kana" }[S.settings.readShow] || ""}">
          ${a.intro ? `<div class="prose lead">${C.proseHtml(a.intro, k)}</div>` : ""}
          <div class="row"><button type="button" class="btn main" data-act="play">${U.icon("play")}從頭播放</button>
            <button type="button" class="btn" data-act="fav" aria-pressed="${fav}">${U.icon("star")}<span>${fav ? "已在廣播清單" : "加入廣播清單"}</span></button></div>
          <div class="row filters">${U.seg("show", S.settings.readShow, SHOW)}<label class="check"><input type="checkbox" data-act="cont" ${S.settings.readNext ? "checked" : ""}>播完接下一篇</label></div>
          <div class="rs-list">${a.body.map((s, j) => `<div class="rs" id="s${j + 1}" data-act="from" data-i="${j}">
            <button type="button" class="say" aria-label="從這句開始播：${esc(C.stripRuby(s.jp))}">${U.icon("sound")}</button>
            <div><p class="jp" lang="ja">${U.jpHtml(s)}</p>${U.kanaLine(s)}<p class="zh">${esc(s.zh || "")}</p></div></div>`).join("")}</div>
          <nav class="around" aria-label="前後">${prev ? `<a class="to-prev" href="${href(prev)}"><small>上一篇</small><span lang="ja">${esc(L.articleName(prev).jp)}</span></a>` : "<span></span>"}${next ? `<a class="to-next" href="${href(next)}"><small>下一篇</small><span lang="ja">${esc(L.articleName(next).jp)}</span></a>` : ""}</nav>
        </div></div>`;
    },
    ready(el, [id, n]) {
      const a = L.articleById(id);
      if (!a) return;
      mark(el, a, false);
      const p = n && el.querySelector("#s" + n);
      if (p) { p.scrollIntoView({ block: "center" }); p.classList.add("found"); }
    },
    audio(type, el, [id]) { const a = L.articleById(id); if (a && (type === "item" || type === "queue")) mark(el, a, type === "item"); },
    act(name, btn, el, [id]) {
      const a = L.articleById(id);
      if (name === "play") play(a, 0);
      else if (name === "from") {
        if (String(root.getSelection() || "").length) return;      // 正在選取文字，不要開始播
        const i = +btn.dataset.i;
        if (playing(a) && JP.audio.Q.i === i) JP.audio.toggle(); else if (playing(a)) JP.audio.jump(i); else play(a, i);
      } else if (name === "fav") {
        const on = S.togglePlaylist(a._key);
        btn.setAttribute("aria-pressed", on);
        btn.querySelector("span").textContent = on ? "已在廣播清單" : "加入廣播清單";
      } else if (name === "cont") { S.settings.readNext = btn.checked; S.saveSettings(); }
    },
    click(e, el) {
      const b = e.target.closest("[data-show]");
      if (!b) return;
      S.settings.readShow = b.dataset.show;
      S.saveSettings();
      const box = el.querySelector(".read");
      box.classList.toggle("no-zh", b.dataset.show === "jp");
      box.classList.toggle("no-kana", b.dataset.show === "jpzh");
      el.querySelectorAll("[data-show]").forEach(x => x.setAttribute("aria-pressed", x === b));
    }
  };
})(window);
