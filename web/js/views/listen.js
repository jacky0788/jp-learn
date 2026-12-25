// 聽力：廣播（設定範圍和時間就一直播）、文章清單，以及「正在播放」的大畫面。
(function (root) {
  "use strict";
  const JP = root.JP, C = JP.core, U = JP.ui, L = JP.lib, S = JP.store, esc = C.esc;
  const A = () => JP.audio;

  const SCOPES = [["mine", "我的清單"], ["article", "全部文章"], ["short", "短文章"], ["long", "長文章"], ["kaiwa", "會話例句"], ["all", "全部例句"]];
  const isArticles = s => ["mine", "article", "short", "long"].indexOf(s) >= 0;
  function pool(scope) {
    if (isArticles(scope)) {
      const pick = L.articles.filter(a => (scope === "mine" ? S.playlist.has(a._key) : scope === "short" ? !L.isLong(a) : scope === "long" ? L.isLong(a) : true));
      return [].concat(...pick.map(a => a.body.map(s => A().track(s, L.articleName(a).jp))));
    }
    const out = [];
    L.lessons.filter(l => scope === "all" || L.groupOf(l) === "会話").forEach(l => {
      const tag = L.shortName(l);
      (l.grammar || []).forEach(g => (g.examples || []).forEach(e => out.push(A().track(e, tag))));
      (l.vocab || []).forEach(v => { if (v.ex) out.push(A().track(v.ex, tag)); });
    });
    return out;
  }
  function startRadio() {
    const s = S.settings, art = isArticles(s.radioScope), items = pool(s.radioScope);
    if (!items.length) { U.toast("清單還是空的，先按文章旁邊的星號加入。"); return; }
    A().start({
      title: "廣播：" + SCOPES.find(x => x[0] === s.radioScope)[1],
      items: art ? items : C.shuffle(items), loop: true, minutes: S.num("radioMins", 1, 180, 20),
      // 文章照順序連著唸、不重複；例句隨機，每句重複幾次
      opts: { repeat: art ? 1 : S.num("radioRepeat", 1, 5, 2), repeatGap: 0.8, gap: S.num("radioGap", 0, 10, 1.5), zh: s.radioZh, awake: s.radioWake, radio: true },
      source: { hash: "#/play" }
    });
    JP.app.go("#/play");
  }

  const MINS = [10, 20, 30, 60];
  JP.views.listen = {
    nav: "listen", title: () => "聽力",
    html() {
      const s = S.settings, art = isArticles(s.radioScope), n = pool(s.radioScope).length, mins = S.num("radioMins", 1, 180, 20);
      return `<div class="page"><h1 class="h-page">聽力</h1>
        <section class="sheet radio"><h2>廣播</h2><p class="note">選好範圍和時間就會一直播。有錄音的句子，手機鎖住螢幕也會繼續。</p>
          <h3>聽什麼</h3>${U.seg("scope", s.radioScope, SCOPES)}
          ${s.radioScope === "mine" ? `<p class="note">${S.playlist.size ? `清單裡有 ${S.playlist.size} 篇文章。` : "清單還是空的，按下面文章旁邊的星號就能加入。"}</p>` : ""}
          <h3>聽多久</h3><div class="row">${U.seg("min", MINS.indexOf(mins) >= 0 ? mins : "", MINS.map(m => [m, `${m} 分`]))}
            <label class="field">其他<input type="number" inputmode="numeric" min="1" max="180" value="${mins}" data-num="radioMins">分</label></div>
          <details class="more"><summary>播放細節</summary>
            ${art ? "" : `<label class="opt"><span>每句唸幾次</span><input type="number" inputmode="numeric" min="1" max="5" value="${S.num("radioRepeat", 1, 5, 2)}" data-num="radioRepeat"></label>`}
            <label class="opt"><span>句子之間停幾秒</span><input type="number" inputmode="decimal" min="0" max="10" step="0.5" value="${S.num("radioGap", 0, 10, 1.5)}" data-num="radioGap"></label>
            <label class="opt"><span>畫面顯示中文</span><input type="checkbox" class="sw-in" data-set="radioShowZh" ${s.radioShowZh ? "checked" : ""}></label>
            <label class="opt"><span>日文後面也唸中文<small>中文用裝置語音，鎖住螢幕時不會唸</small></span><input type="checkbox" class="sw-in" data-set="radioZh" ${s.radioZh ? "checked" : ""}></label>
            <label class="opt"><span>播放時不要關閉螢幕</span><input type="checkbox" class="sw-in" data-set="radioWake" ${s.radioWake ? "checked" : ""}></label></details>
          <div class="row"><button type="button" class="btn main" data-act="radio" ${n ? "" : "disabled"}>${U.icon("play")}開始播放</button><span class="note">${n} 句${art ? "，照文章順序" : "，隨機順序"}</span></div></section>
        ${JP.views.lesson.listOf("文章")}</div>`;
    },
    act(name, btn) {
      if (name === "radio") { startRadio(); return; }
      if (JP.views.lesson.articleAct(name, btn) && name === "star" && S.settings.radioScope === "mine") JP.app.render(true);
    },
    click(e) {
      const sc = e.target.closest("[data-scope]"), m = e.target.closest("[data-min]");
      if (sc) S.settings.radioScope = sc.dataset.scope; else if (m) S.settings.radioMins = +m.dataset.min; else return;
      S.saveSettings();
      JP.app.render(true);
    },
    change(e) {
      const t = e.target, n = t.dataset.num, b = t.dataset.set;
      if (n) { S.settings[n] = Math.max(+t.min, Math.min(+t.max, Number(t.value) || 0)); t.value = S.settings[n]; }
      else if (b) S.settings[b] = t.checked; else return;
      S.saveSettings();
      if (n === "radioMins") JP.app.render(true);
    }
  };

  // ---- 正在播放 ----
  function now() {
    const Q = A().Q, it = Q.items[Q.i % Math.max(1, Q.items.length)];
    if (!Q.on || !it) return `<div class="empty"><p>${Q.finished === "time" ? "設定的時間到了，播放結束。" : Q.finished === "end" ? "全部播完了。" : "現在沒有在播放。"}</p>
      <div class="row center">${Q.finished && Q.items.length ? `<button type="button" class="btn main" data-act="replay">再播一次</button>` : ""}<a class="btn" href="#/listen">選別的來聽</a></div></div>`;
    const word = C.stripRuby(it.jp).length <= 8 && !Q.opts.radio && !/[。！？]/.test(it.jp);
    const zh = it.zh && (!Q.opts.radio || S.settings.radioShowZh || S.settings.radioZh);
    return `<p class="np-tag">${esc(it.tag || Q.title)}</p>
      <div class="np-t">${word ? U.squares(it, true) : `<p class="jp" lang="ja">${C.turns(U.jpHtml(it))}</p>`}${word && it._ruby ? "" : U.kanaLine(it)}${zh ? `<p class="zh">${esc(it.zh)}</p>` : ""}</div>`;
  }
  const status = () => {
    const Q = A().Q;
    return Q.endAt ? `還剩 ${C.clock((Q.paused ? Q.left : Q.endAt - Date.now()) / 1000)}` : `${Math.min(Q.i + 1, Q.items.length)}／${Q.items.length}`;
  };
  let tick = null;
  JP.views.play = {
    nav: "listen", title: () => "正在播放", parent: () => "#/listen",
    html: () => `<div class="page narrow"><div class="np" id="np">${now()}</div>${A().Q.on ? `<p class="np-s" id="np-s">${status()}</p>` : ""}</div>`,
    ready() { tick = setInterval(() => { const e = document.getElementById("np-s"); if (e && A().Q.on) e.textContent = status(); }, 1000); },
    leave() { clearInterval(tick); },
    audio(type) {
      const e = document.getElementById("np"), s = document.getElementById("np-s");
      if (type === "queue" && !A().Q.on) JP.app.render(true);
      else if (e && type === "item") { e.innerHTML = now(); if (s) s.textContent = status(); }
    },
    act(name) {
      const Q = A().Q;
      if (name === "replay") {
        A().start({ title: Q.title, items: Q.items, opts: Q.opts, source: Q.source, loop: Q.loop, minutes: Q.endAt ? S.num("radioMins", 1, 180, 20) : 0 });
        JP.app.render(true);
      }
    }
  };
})(window);
