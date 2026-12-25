// 單字總覽（跨課複習）與搜尋。
(function (root) {
  "use strict";
  const JP = root.JP, C = JP.core, U = JP.ui, L = JP.lib, S = JP.store, esc = C.esc;

  JP.views.words = {
    nav: "words", title: () => "單字",
    html() {
      const all = L.allVocab(), due = all.filter(v => S.isDue(v._id)).length, fresh = all.filter(v => S.isNew(v._id)).length;
      const weak = all.filter(v => S.isWeak(v._id)), known = all.filter(v => S.isKnown(v._id)).length;
      const row = l => {
        const t = L.titleOf(l), p = L.progress(l), d = L.vocabOf(l).filter(v => S.isDue(v._id)).length;
        return `<li><a class="lnk" href="#/lesson/${encodeURIComponent(L.code(l))}/vocab">${t.no ? `<span class="no" lang="ja">${t.no}</span>` : ""}<span class="lnk-b"><b>${t.no ? t.html : esc(l._label || t.name)}</b>
          <small>已熟 ${p.known}／${p.total}${d ? `，今天 ${d} 個` : ""}</small></span>${p.known ? U.bar(p.known, p.total, `已熟 ${p.pct}%`) : U.icon("right")}</a></li>`;
      };
      const groups = [].concat(...L.visibleGroups().filter(g => g.id !== "文章").map(g => {
        const secs = L.sections(g.id);
        return g.id === "文法" ? secs : [{ name: g.name, items: [].concat(...secs.map(s => s.items)) }];
      })).map(s => ({ name: s.name, items: s.items.filter(l => (l.vocab || []).length) })).filter(s => s.items.length);
      return `<div class="page"><h1 class="h-page">單字</h1>
        <div class="sheet"><div class="deck-bar"><p>${fresh === all.length ? `一共有 <b>${all.length}</b> 個字，從最新一課開始學。`
          : `${due ? `今天要複習 <b>${due}</b> 個字` : "今天到期的字都看過了"}${fresh ? `，還有 <b>${fresh}</b> 個沒學過` : ""}。`}</p>
          <p class="note">全部 ${all.length} 個，已熟 ${known} 個。記得的字會隔 1、3、7、14、30、60 天再問你。</p>
          <div class="row">${due || fresh ? `<a class="btn main" href="#/cards/all/due">${due ? "開始複習" : "學新的字"}</a>` : ""}
            ${weak.length ? `<a class="btn" href="#/cards/all/weak">練不熟的 ${weak.length} 個</a>` : ""}</div></div></div>
        ${groups.map(s => `<section class="blk"><h2>${esc(s.name)}</h2><ul class="list">${s.items.map(row).join("")}</ul></section>`).join("")}</div>`;
    }
  };

  // ---- 搜尋 ----
  const TYPES = [["lesson", "課程"], ["point", "文法點"], ["vocab", "單字"], ["example", "例句"], ["article", "文章"], ["sentence", "文章裡的句子"]];
  const FIRST = 6;
  let opened = new Set(), last = "";
  function hit(text, q) {                          // 標出符合的字；正規化後長度不同就不標
    const s = C.stripRuby(text), a = C.searchNorm(s), b = C.searchNorm(q);
    const i = a.length === s.length ? a.indexOf(b) : -1;
    return i < 0 ? esc(s) : `${esc(s.slice(0, i))}<mark>${esc(s.slice(i, i + b.length))}</mark>${esc(s.slice(i + b.length))}`;
  }
  function row(e, q) {
    const it = e.item, from = it.l ? (L.titleOf(it.l).no || it.l._label || "") : it.a ? L.articleName(it.a).jp : "";
    if (e.type === "vocab" || e.ex || it.ex) {
      const x = it.v || it.ex;
      return `<li><div class="lnk">${U.sayBtn(x)}<a class="lnk-b" href="${esc(e.route)}"><b lang="ja">${hit(x.jp, q)}</b>${it.v && x.kana !== x.jp ? `<span class="kana" lang="ja">${hit(x.kana, q)}</span>` : ""}<small>${hit(x.zh || "", q)}</small></a><small class="from">${esc(from)}</small></div></li>`;
    }
    const main = e.type === "lesson" ? L.shortName(it.l) : e.type === "article" ? L.articleName(it.a).jp : C.pointTitle(it.g.point);
    const sub = e.type === "lesson" ? (L.titleOf(it.l).book || L.titleOf(it.l).name) : e.type === "article" ? L.articleName(it.a).zh : from;
    return `<li><a class="lnk" href="${esc(e.route)}"><span class="lnk-b"><b lang="ja">${hit(main, q)}</b><small>${hit(sub, q)}</small></span>${U.icon("right")}</a></li>`;
  }
  function results(q) {
    if (!q) return `<p class="note">可以找文法（てくる）、單字（中文、漢字、假名都行）、例句或文章。</p>`;
    const found = L.search(q);
    if (!found.length) return U.empty(`找不到「${esc(q)}」。試試看只打一部分，或改用假名。`);
    return TYPES.map(([type, name]) => {
      const list = found.filter(e => e.type === type);
      if (!list.length) return "";
      const show = opened.has(type) ? list.slice(0, 200) : list.slice(0, FIRST);
      return `<section class="blk"><h2>${name}<span class="cnt">${list.length}</span></h2><ul class="list">${show.map(e => row(e, q)).join("")}</ul>
        ${list.length > show.length && !opened.has(type) ? `<button type="button" class="txt" data-act="more" data-type="${type}">看全部 ${list.length} 個</button>` : ""}</section>`;
    }).join("");
  }
  let wait = null;
  JP.views.search = {
    nav: "search", title: () => "搜尋",
    html([q]) {
      if (q !== last) { opened = new Set(); last = q || ""; }
      return `<div class="page"><h1 class="h-page">搜尋</h1><label class="find">${U.icon("search")}<span class="sr">搜尋</span>
        <input type="search" id="q" value="${esc(q || "")}" placeholder="文法、單字、例句" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"></label>
        <div id="hits">${results(q || "")}</div></div>`;
    },
    ready(el, [q]) { const i = el.querySelector("#q"); if (!q) i.focus(); },
    input(e) {
      if (e.target.id !== "q" || e.isComposing) return;
      clearTimeout(wait);
      wait = setTimeout(() => {
        const q = e.target.value.trim();
        if (q === last) return;
        last = q;
        opened = new Set();
        JP.app.replace("#/search" + (q ? "/" + encodeURIComponent(q) : ""), true);
        document.getElementById("hits").innerHTML = results(q);
      }, 160);
    },
    act(name, btn, el, args) {
      if (name === "more") { opened.add(btn.dataset.type); document.getElementById("hits").innerHTML = results(last || args[0] || ""); }
    }
  };
})(window);
