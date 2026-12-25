// 課程清單，以及一課的內容：導讀、文法、單字、測驗入口。
(function (root) {
  "use strict";
  const JP = root.JP, C = JP.core, U = JP.ui, L = JP.lib, S = JP.store, esc = C.esc;
  const url = (l, tab, n) => `#/lesson/${encodeURIComponent(L.code(l))}${tab ? "/" + tab : ""}${n ? "/" + n : ""}`;

  // ---- 課程清單 ----
  function lessonRow(l) {
    const t = L.titleOf(l), p = L.progress(l), g = (l.grammar || []).length;
    const sub = t.no ? [g ? `${g} 個文法點` : "", p ? `${p.total} 個單字` : ""].filter(Boolean).join("，") : esc(t.name);
    return `<li><a class="lnk" href="${url(l)}">${t.no ? `<span class="no" lang="ja">${t.no}</span>` : ""}<span class="lnk-b"><b>${t.no ? t.html : C.inline(l._label || t.name, false)}</b><small>${sub}</small></span>${
      p && p.known ? U.bar(p.known, p.total, `單字已熟 ${p.known}／${p.total}`) : U.icon("right")}</a></li>`;
  }
  function articleRow(a) {
    const t = L.articleName(a), on = S.playlist.has(a._key);
    return `<li><div class="lnk"><button type="button" class="round" data-act="listen" data-id="${esc(a._id)}" aria-label="播放：${esc(t.jp)}">${U.icon("play")}</button>
      <a class="lnk-b" href="#/read/${encodeURIComponent(a._id)}"><b lang="ja">${esc(t.jp)}</b><small>${esc(t.zh)}${a.level ? `　${esc(a.level)}` : ""}${JP.views.read.length(a)}</small></a>
      <button type="button" class="star" data-act="star" data-id="${esc(a._id)}" aria-pressed="${on}" aria-label="加入廣播清單">${U.icon("star")}</button></div></li>`;
  }
  const listOf = gid => L.sections(gid).map(s => `<section class="blk">${s.name ? `<h2>${esc(s.name)}</h2>` : ""}
    <ul class="list">${s.items.map(gid === "文章" ? articleRow : lessonRow).join("")}</ul></section>`).join("");
  function articleAct(name, btn) {
    const a = L.articleById(btn.dataset.id);
    if (name === "listen") { JP.views.read.play(a, 0); JP.app.go(`#/read/${encodeURIComponent(a._id)}`); return true; }
    if (name === "star") {
      const on = S.togglePlaylist(a._key);
      btn.setAttribute("aria-pressed", on);
      U.toast(on ? "已加入廣播清單" : "已從廣播清單移除");
      return true;
    }
    return false;
  }
  JP.views.lessons = {
    nav: "lessons",
    title: () => "課程",
    html([slug]) {
      const groups = L.visibleGroups(), g = groups.find(x => x.slug === slug) || groups[0];
      return `<div class="page"><h1 class="h-page">課程</h1>
        <nav class="tabs" aria-label="課程分類">${groups.map(x => `<a href="#/lessons/${x.slug}" data-replace ${x === g ? 'aria-current="page"' : ""}>${x.name}</a>`).join("")}</nav>
        ${listOf(g.id)}</div>`;
    },
    act: articleAct
  };

  // ---- 一課 ----
  const phone = () => root.matchMedia("(max-width: 719px)").matches;
  const PAGED_FROM = 5;                           // 手機上文法點達到這個數量，就先列目錄、一頁看一個
  let showAll = false;                            // 手機上改成整頁一次看完（只記到關閉網頁）
  const paged = l => phone() && !showAll && (l.grammar || []).length >= PAGED_FROM;

  function boardHead(l, tab) {
    const t = L.titleOf(l), g = (l.grammar || []).length, v = (l.vocab || []).length;
    const where = L.groupOf(l) === "文法" ? t.book : L.groupOf(l) === "会話" ? (l.lesson ? `會話課第${l.lesson}課` : l.date ? `會話課，${L.classDate(l.date)}` : "會話課") : "基礎文法";
    const meta = [where, g ? `${g} 個文法點` : "", v ? `${v} 個單字` : ""].filter(Boolean).join("，");
    return `<header class="board">
      <h1>${t.no ? `<span class="no">${t.no}</span>` : ""}<span>${t.html}</span></h1><p>${esc(meta)}</p></header>
      <nav class="tabs sticky" aria-label="這一課的內容">${L.tabsOf(l).map(([id, name]) =>
        `<a href="${url(l, id)}" data-replace ${id === tab ? 'aria-current="page"' : ""}>${name}</a>`).join("")}</nav>`;
  }

  function intro(l) {
    const vs = L.vocabOf(l), due = vs.filter(v => S.isDue(v._id)).length, n = L.neighbors(l), k = U.showKana();
    const tabs = L.tabsOf(l).map(t => t[0]);
    const ids = JP.audio.idsOf(l);
    return `<div class="sheet">
      ${l.intro ? `<div class="prose">${C.proseHtml(l.intro, k)}</div>` : ""}
      ${(l.goals || []).length ? `<section class="part"><h2>學完會什麼</h2><ul class="ticks">${l.goals.map(g => `<li>${C.inline(g, k)}</li>`).join("")}</ul></section>` : ""}
      ${(l.notes || []).length ? `<section class="part"><h2>重點筆記</h2><div class="prose">${l.notes.map(x => C.proseHtml(x, k)).join("")}</div></section>` : ""}
      <div class="row next-steps">
        ${tabs.includes("grammar") ? `<a class="btn main" href="${url(l, "grammar")}" data-replace>看文法</a>` : ""}
        ${tabs.includes("vocab") ? `<a class="btn" href="#/cards/${encodeURIComponent(L.code(l))}/due">背單字${due ? `（今天 ${due} 個）` : ""}</a>` : ""}
        ${tabs.includes("quiz") ? `<a class="btn" href="${url(l, "quiz")}" data-replace>做測驗</a>` : ""}
      </div>
      ${ids.length && JP.audio.canStore() ? `<div class="offline" data-offline="${esc(L.code(l))}"><button type="button" class="btn small" data-act="offline">${U.icon("down")}下載這一課的發音</button><span class="note">沒有網路時也能聽，共 ${ids.length} 段。</span></div>` : ""}
      ${around(n.prev, n.next, x => url(x), L.shortName)}
    </div>`;
  }
  function around(prev, next, href, name, replace) {
    if (!prev && !next) return "";
    const a = (x, cls, label) => x ? `<a class="${cls}" href="${href(x)}"${replace ? " data-replace" : ""}><small>${label}</small><span>${C.inline(name(x).replace(/　/g, " "), false)}</span></a>` : "<span></span>";
    return `<nav class="around" aria-label="前後">${a(prev, "to-prev", "上一個")}${a(next, "to-next", "下一個")}</nav>`;
  }

  // ---- 文法 ----
  const sec = (name, body, extra) => `<section class="sec"><h3>${name}${extra || ""}</h3><div class="sec-b">${body}</div></section>`;
  function point(l, g, i) {
    const k = U.showKana(), total = l.grammar.length;
    const rs = k && g._rsetsuzoku ? g._rsetsuzoku : g.setsuzoku || [];
    const ex = g.examples || [], pr = g.practice || [];
    return `<article class="pt" id="p${i + 1}" data-i="${i}">
      <h2 tabindex="-1">${total > 1 ? `<span class="pt-n">${i + 1}</span>` : ""}<span lang="ja">${C.inline(C.pointTitle((k && g._rpoint) || g.point), k)}</span>${U.badges(g)}</h2>
      ${rs.length ? sec("接續", `<ul class="setsu" lang="ja">${rs.map(s => `<li>${C.inline(s.replace(/[ 　]{2,}/g, "　"), k)}</li>`).join("")}</ul>`) : ""}
      ${g.explain ? sec("說明", `<div class="prose">${C.proseHtml(g.explain, k)}</div>`) : ""}
      ${g.table ? sec("圖解", U.table(g.table)) : ""}
      ${ex.length ? sec("例句", ex.map(e => U.sentence(e)).join(""), ex.length > 1 ? `<button type="button" class="mini" data-act="playall" data-i="${i}">${U.icon("play")}全部播放</button>` : "") : ""}
      ${pr.length ? sec("練習", `${g.practice_note ? `<p class="note">${C.inline(g.practice_note, k)}</p>` : ""}${practiceList(pr)}`,
        `<button type="button" class="mini" data-act="answers" aria-pressed="false">看全部答案</button>`) : ""}
    </article>`;
  }
  // 點題目，答案就用紅筆填進空格
  function practice(p) {
    const k = U.showKana(), raw = (k && p._ra) || p.a, parts = C.splitAnswers(p.q, raw);
    const s = C.splitNo((k && p._rq) || p.q), long = s.no && !/^(?:[①-㊿]'?|\(\d+\)|\d+[.．])$/.test(s.no);
    let q = C.inline(s.q, k), n = 0;
    if (parts) q = q.replace(/＿+|_{2,}/g, () => `<span class="gap"><span class="an" lang="ja">${C.inline(parts[n++], k)}</span></span>`);
    return `<li><button type="button" class="pq${long ? " long" : ""}" data-act="answer" aria-expanded="false"><span class="pq-n">${esc(s.no)}</span>
      <span class="pq-b"><span class="pq-q"${C.isJa(p.q) ? ' lang="ja"' : ""}>${C.turns(q)}</span>
      ${parts ? "" : `<span class="an-line"><span class="an" lang="ja">${C.inline(raw, k)}</span></span>`}${p.note ? `<span class="an-note">${C.inline(p.note, k)}</span>` : ""}</span></button></li>`;
  }
  // 題目自己有題號（課本、講義的編號）就照用，都沒有才依序編號
  const practiceList = list => `<ol class="pr${list.some(p => C.splitNo(p.q).no) ? " own" : ""}">${list.map(practice).join("")}</ol>`;
  function kanaChart(l) {
    return (l.kana_chart || []).map(s => `<section class="kc"><h2>${esc(s.title || "五十音")}</h2>
      ${s.note ? `<p class="note">${C.inline(s.note, true)}</p>` : ""}
      <div class="kc-grid" style="--c:${Math.max(...(s.rows || []).map(r => (r.cells || []).length))}">${(s.rows || []).map(r => (r.cells || []).map(c => (c
        ? `<div class="kc-c${c.rare ? " rare" : ""}"><button type="button" class="kc-k" lang="ja" data-play data-a="${esc(c._a || "")}" data-say="${esc(c.h)}" aria-label="發音：${esc(c.h)}"><b>${esc(c.h)}</b>${c.k ? `<i>${esc(c.k)}</i>` : ""}<small>${esc(c.r || "")}</small></button>
          ${c.w ? `<button type="button" class="kc-w" lang="ja" data-play data-a="${esc(c._wa || "")}" data-say="${esc(c.w)}">${esc(c.w)}<small lang="zh-Hant">${esc(c.wz || "")}</small></button>` : ""}</div>`
        : `<div class="kc-c none"></div>`)).join("")).join("")}</div></section>`).join("");
  }
  const plainPoint = g => C.stripRuby(C.pointTitle(g.point));
  function grammar(l, n) {
    const pts = l.grammar || [];
    if (paged(l)) {
      if (n && pts[n - 1]) {
        const at = i => (pts[i] ? { i, g: pts[i] } : null);
        return `<div class="sheet one">${point(l, pts[n - 1], n - 1)}
          ${around(at(n - 2), at(n), x => url(l, "grammar", x.i + 1), x => plainPoint(x.g), true)}</div>`;
      }
      return `<div class="sheet">${kanaChart(l)}<ol class="idx">${pts.map((g, i) => `<li><a href="${url(l, "grammar", i + 1)}"><span class="pt-n">${i + 1}</span><span lang="ja">${C.inline(plainPoint(g), false)}</span>${U.icon("right")}</a></li>`).join("")}</ol>
        <button type="button" class="btn small" data-act="showall">改成整頁一次看完</button></div>`;
    }
    const toc = pts.length > 1 ? `<ol>${pts.map((g, i) => `<li><a href="${url(l, "grammar", i + 1)}" data-replace data-to="${i + 1}">${C.inline(plainPoint(g), false)}</a></li>`).join("")}</ol>` : "";
    return `<div class="withtoc"><div class="sheet">
        ${showAll && phone() ? `<button type="button" class="btn small" data-act="showall">改成一頁看一個</button>` : ""}
        ${kanaChart(l)}
        ${toc ? `<details class="toc-in"><summary>文法點目錄（${pts.length} 個）</summary>${toc}</details>` : ""}
        ${pts.map((g, i) => point(l, g, i)).join("")}</div>
      ${toc ? `<nav class="toc" aria-label="文法點目錄"><h2>這一課的文法</h2>${toc}</nav>` : ""}</div>`;
  }

  // ---- 單字清單 ----
  let weakOnly = false;
  function wordRow(v) {
    const s = S.srsOf(v._id), ruby = U.rubyMode() && v._ruby;
    return `<li class="w" data-id="${esc(v._id)}"><div class="w-h">${U.sayBtn(v)}
        <div class="w-m"><p class="w-jp" lang="ja">${U.jpHtml(v)}${U.badges(v)}</p>${ruby ? "" : U.kanaLine(v)}</div>
        <div class="w-z"><p>${esc(v.zh || "")}</p><small>${U.pos(v)}</small>${v.note ? `<small>${C.inline(v.note, U.showKana())}</small>` : ""}</div></div>
      ${v.ex && S.settings.vocabEx ? U.sentence(v.ex, { cls: "w-ex" }) : ""}
      <p class="w-s">${level(s.score)}<span>${S.dueText(v._id)}</span>${s.isNew ? "" : `<button type="button" class="txt" data-act="reset" aria-label="把「${esc(v.jp)}」的熟練度歸零">歸零</button>`}</p></li>`;
  }
  const level = score => `<span class="lv" role="img" aria-label="熟練度 ${Math.max(0, score)}／5">${[1, 2, 3, 4, 5].map(i => `<i${score >= i ? ' class="on"' : ""}></i>`).join("")}</span>`;
  function vocab(l) {
    const all = L.vocabOf(l), weak = all.filter(v => !S.isKnown(v._id)), due = all.filter(v => S.isDue(v._id)).length, fresh = all.filter(v => S.isNew(v._id)).length;
    const items = weakOnly ? weak : all, base = `#/cards/${encodeURIComponent(L.code(l))}`;
    return `<div class="sheet"><div class="deck-bar"><p>${due ? `今天要複習 <b>${due}</b> 個` : "今天沒有到期的字"}${fresh ? `，還有 <b>${fresh}</b> 個沒學過` : ""}。</p>
        <div class="row">${due || fresh ? `<a class="btn main" href="${base}/due">${due ? "開始複習" : "學新的字"}</a>` : ""}<a class="btn" href="${base}/all">全部練一輪</a>
        <button type="button" class="btn" data-act="autoplay">${U.icon("play")}連續播放</button></div></div>
      <div class="row filters">${U.seg("weak", weakOnly ? "1" : "", [["", `全部 ${all.length}`], ["1", `還不熟 ${weak.length}`]])}
        <label class="check"><input type="checkbox" data-act="toggleex" ${S.settings.vocabEx ? "checked" : ""}>顯示例句</label></div>
      ${items.length ? `<ul class="words">${items.map(wordRow).join("")}</ul>` : U.empty("這一課的字都熟了。")}</div>`;
  }

  // ---- 測驗入口：範圍、題數、題庫 ----
  let quizKind = "all";
  function quiz(l) {
    const pool = L.quizPool(l), nv = pool.filter(p => p.kind === "vocab").length, np = pool.length - nv;
    if (quizKind !== "all" && !pool.some(p => p.kind === quizKind)) quizKind = "all";
    const list = pool.filter(p => quizKind === "all" || p.kind === quizKind), lim = S.num("quizLen", 0, 999, 20), n = lim ? Math.min(lim, list.length) : list.length;
    const kinds = [["all", `全部 ${pool.length}`]].concat(nv && np ? [["vocab", `單字 ${nv}`], ["practice", `文法練習 ${np}`]] : []);
    return `<div class="sheet"><div class="deck-bar"><p>從 ${list.length} 題裡隨機出 <b>${n}</b> 題。想不起來就直接看答案，再自己判斷對不對。</p>
        <div class="row"><a class="btn main" href="#/quiz/${encodeURIComponent(L.code(l))}/${quizKind}">開始測驗</a></div></div>
      ${kinds.length > 1 ? `<div class="row filters">${U.seg("kind", quizKind, kinds)}</div>` : ""}
      <details class="pool"><summary>先看題庫（點題目看答案）</summary>${practiceList(list.map(p => ({ q: p.q, a: p.a, note: p.sub })))}</details></div>`;
  }

  let spy = null;
  JP.views.lesson = {
    nav: "lessons",
    parent: ([c, tab, n]) => {
      const l = L.byCode(c);
      return n && l && paged(l) ? url(l, tab) : `#/lessons/${(L.GROUPS.find(g => l && g.id === L.groupOf(l)) || L.GROUPS[0]).slug}`;
    },
    title([c, tab, n]) {
      const l = L.byCode(c);
      if (!l) return "找不到這一課";
      if (tab === "grammar" && n && paged(l)) return `文法 ${n}／${l.grammar.length}`;
      const t = L.titleOf(l);
      return t.no || l._label || t.name;
    },
    html([c, tab, n]) {
      const l = L.byCode(c);
      if (!l) return U.empty("找不到這一課，可能已經改名。", `<a class="btn" href="#/lessons">回課程清單</a>`);
      const tabs = L.tabsOf(l).map(t => t[0]);
      if (tabs.indexOf(tab) < 0) tab = tabs[0];
      const t = L.titleOf(l);
      S.setLast({ hash: url(l, tab, n), title: (t.no ? t.no + "　" : "") + (t.no ? t.name : l._label || t.name),
        sub: { intro: "導讀", grammar: n && l.grammar[n - 1] ? `文法 ${n}：${plainPoint(l.grammar[n - 1])}` : "文法", vocab: "單字", quiz: "測驗" }[tab] });
      const one = tab === "grammar" && n && paged(l);
      const body = tab === "grammar" ? grammar(l, +n || 0) : tab === "vocab" ? vocab(l) : tab === "quiz" ? quiz(l) : intro(l);
      return `<div class="page${tab === "grammar" && !paged(l) ? " wide" : ""}">${one ? "" : boardHead(l, tab)}${body}</div>`;
    },
    ready(el, [c, tab, n]) {
      const l = L.byCode(c);
      if (!l || tab !== "grammar" || paged(l)) return;
      if (n) this.scrollTo(el, n, true);
      // 捲動時，右邊的目錄跟著標出目前看到哪一個文法點
      const links = [...el.querySelectorAll(".toc a")];
      if (!links.length || !root.IntersectionObserver) return;
      const seen = new Set();
      spy = new IntersectionObserver(es => {
        es.forEach(e => (e.isIntersecting ? seen.add(+e.target.dataset.i) : seen.delete(+e.target.dataset.i)));
        const cur = seen.size ? Math.min(...seen) : -1;
        links.forEach((a, i) => (i === cur ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
        const on = links[cur];
        if (on) { const box = on.closest(".toc"), r = on.offsetTop; if (r < box.scrollTop + 40 || r > box.scrollTop + box.clientHeight - 60) box.scrollTop = r - box.clientHeight / 2; }
      }, { rootMargin: "-110px 0px -60% 0px" });
      el.querySelectorAll(".pt").forEach(p => spy.observe(p));
    },
    scrollTo(el, n, instant) {
      const p = el.querySelector("#p" + n);
      if (p) p.scrollIntoView({ behavior: instant || JP.app.calm() ? "auto" : "smooth", block: "start" });
    },
    leave() { if (spy) { spy.disconnect(); spy = null; } },
    // 同一課的目錄連結：只捲動，不重畫
    link(a, el) {
      if (!a.dataset.to) return false;
      this.scrollTo(el, a.dataset.to);
      const d = a.closest("details");
      if (d) d.open = false;
      return true;
    },
    act(name, btn, el, [c]) {
      const l = L.byCode(c), again = () => JP.app.render(true);
      if (name === "answer") { const o = btn.getAttribute("aria-expanded") !== "true"; btn.setAttribute("aria-expanded", o); }
      else if (name === "answers") {
        const o = btn.getAttribute("aria-pressed") !== "true";
        btn.setAttribute("aria-pressed", o);
        btn.textContent = o ? "蓋住全部答案" : "看全部答案";
        btn.closest(".sec").querySelectorAll(".pq").forEach(b => b.setAttribute("aria-expanded", o));
      } else if (name === "showall") { showAll = !showAll; JP.app.replace(url(l, "grammar")); again(); }
      else if (name === "playall") {
        const g = l.grammar[+btn.dataset.i];
        JP.audio.start({ title: plainPoint(g), items: g.examples.map(e => JP.audio.track(e, L.shortName(l))), opts: { gap: 0.8 }, source: { hash: url(l, "grammar", +btn.dataset.i + 1) } });
      } else if (name === "autoplay") {
        JP.audio.start({ title: `${L.shortName(l)}的單字`, items: C.shuffle(L.vocabOf(l)).map(v => JP.audio.track(v, L.shortName(l))),
          opts: { repeat: S.num("repeats", 1, 10, 3), repeatGap: S.num("repeatGap", 0, 10, 0.8), gap: S.num("gap", 1, 30, 4) }, source: { hash: "#/play" } });
        JP.app.go("#/play");
      } else if (name === "toggleex") { S.settings.vocabEx = btn.checked; S.saveSettings(); again(); }
      else if (name === "reset") { S.resetWord(btn.closest(".w").dataset.id); U.toast("這個字的熟練度已歸零"); again(); }
      else if (name === "offline") offline(btn, JP.audio.idsOf(l));
    },
    click(e) {
      const w = e.target.closest("[data-weak]"), k = e.target.closest("[data-kind]");
      if (w) { weakOnly = !!w.dataset.weak; JP.app.render(true); }
      if (k) { quizKind = k.dataset.kind; JP.app.render(true); }
    },
    resized: () => JP.app.render(true)
  };

  // 下載發音供離線使用（這一課，或設定頁的全部）
  async function offline(btn, ids) {
    const note = btn.parentElement.querySelector(".note");
    btn.disabled = true;
    try {
      const r = await JP.audio.download(ids, (n, all) => { note.textContent = `下載中 ${n}／${all}`; });
      note.textContent = r.failed ? `有 ${r.failed} 段沒下載成功，檢查網路後再按一次。` : "已下載，沒有網路時也能聽。";
    } catch (e) { note.textContent = "下載失敗：瀏覽器的儲存空間可能不夠。"; }
    btn.disabled = false;
  }
  JP.views.lesson.offline = offline;
  JP.views.lesson.level = level;
  JP.views.lesson.practiceList = practiceList;
  JP.views.lesson.articleRow = articleRow;
  JP.views.lesson.articleAct = articleAct;
  JP.views.lesson.listOf = listOf;
})(window);
