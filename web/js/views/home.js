// 今天：黑板上寫著今天的日期和第一個要複習的字，下面是接著看、聽一篇、最新一課。
(function (root) {
  "use strict";
  const JP = root.JP, C = JP.core, U = JP.ui, L = JP.lib, S = JP.store, esc = C.esc;

  function board(all) {
    const due = all.filter(v => S.isDue(v._id)).length, fresh = all.filter(v => S.isNew(v._id)).length;
    const first = L.buildDeck(all, 1)[0], n = Math.min(due + fresh, S.num("cardLen", 0, 999, 20) || 9999);
    const d = C.todayJa(new Date());
    const date = U.showKana()
      ? `<ruby>${d.date}<rt>${d.kana.split("、")[0].replace(/\s/g, "")}</rt></ruby>　<ruby>${d.week}<rt>${d.kana.split("、")[1]}</rt></ruby>`
      : `${d.date}　${d.week}`;
    let head, text, act;
    if (due) {
      head = `今天要複習 ${due} 個字`;
      text = fresh ? `複習完會接著出新字，這一輪一共 ${n} 張。` : "這些字都是之前學過、今天該再確認一次的。";
      act = "開始複習";
    } else if (fresh) {
      head = all.length === fresh ? "從這個字開始" : "今天的字都複習完了";
      text = `還有 ${fresh} 個字沒學過，要不要先學 ${n} 個？`;
      act = "學新的字";
    } else {
      head = "今天的字都複習完了";
      const wait = Math.min(...all.map(v => S.srsOf(v._id).due)) - S.today();
      text = `下一批在${wait <= 1 ? "明天" : ` ${wait} 天後`}。想再練的話，可以從不熟的字開始。`;
    }
    return `<section class="board home-board">
      <div class="hb-main"><h1>${head}</h1>
        ${first ? U.squares(first, false) : ""}
        <p>${text}</p>
        <div class="row">${act ? `<a class="btn chalk" href="#/cards/all/due">${act}</a>` : `<a class="btn chalk" href="#/words">看單字總覽</a>`}</div></div>
      <p class="hb-date" lang="ja">${date}</p></section>`;
  }

  function resume() {
    const v = S.last();
    if (!v.hash || !v.title) return "";
    return `<section class="blk"><h2>接著看</h2>
      <a class="lnk" href="${esc(v.hash)}"><span class="lnk-b"><b lang="ja">${esc(v.title)}</b><small>${esc(v.sub || "")}</small></span>${U.icon("right")}</a></section>`;
  }

  function newest() {
    const l = L.latest();
    if (!l) return "";
    const t = L.titleOf(l), base = `#/lesson/${encodeURIComponent(L.code(l))}`, p = L.progress(l);
    return `<section class="blk"><h2>最新一課</h2>
      <a class="lnk" href="${base}">${t.no ? `<span class="no" lang="ja">${t.no}</span>` : ""}<span class="lnk-b"><b>${t.html}</b>
        <small>${p ? `單字已熟 ${p.known}／${p.total}` : ""}</small></span>${p && p.known ? U.bar(p.known, p.total, `單字已熟 ${p.pct}%`) : U.icon("right")}</a>
      <div class="row quick">${L.tabsOf(l).filter(x => x[0] !== "intro").map(([id, name]) => `<a class="btn" href="${base}/${id}">${name}</a>`).join("")}</div></section>`;
  }

  function listen() {
    if (S.settings.minimal || !L.articles.length) return "";
    const day = Math.floor(S.today()) % L.articles.length, a = L.articles[day], t = L.articleName(a);
    return `<section class="blk"><h2>今天聽這篇</h2>
      <div class="lnk"><button type="button" class="round" data-act="listen" data-id="${esc(a._id)}" aria-label="播放：${esc(t.jp)}">${U.icon("play")}</button>
        <a class="lnk-b" href="#/read/${encodeURIComponent(a._id)}"><b lang="ja">${esc(t.jp)}</b><small>${esc(t.zh)}${a.level ? `　${esc(a.level)}` : ""}${JP.views.read.length(a)}</small></a></div></section>`;
  }

  // 還不熟的字：分數最低的幾個，順手複習
  function weak(all) {
    const list = all.filter(v => S.isWeak(v._id)).sort((a, b) => S.srsOf(a._id).score - S.srsOf(b._id).score);
    if (!list.length) return "";
    return `<section class="blk"><h2>還不熟的字</h2><ul class="list">${list.slice(0, 4).map(v => `<li><div class="lnk">${U.sayBtn(v)}
        <span class="lnk-b"><b lang="ja">${U.jpHtml(v)}</b><small>${esc(v.zh || "")}</small></span></div></li>`).join("")}</ul>
      <a class="txt" href="#/cards/all/weak">全部 ${list.length} 個拿來練</a></section>`;
  }

  JP.views.home = {
    nav: "home",
    title: () => "日文複習",
    html() {
      const all = L.allVocab();
      return `<div class="page">${board(all)}<div class="cols2">${resume()}${newest()}${listen()}${weak(all)}</div></div>`;
    },
    act(name, btn) {
      if (name === "listen") { JP.views.read.play(L.articleById(btn.dataset.id), 0); JP.app.go(`#/read/${encodeURIComponent(btn.dataset.id)}`); }
    }
  };
})(window);
