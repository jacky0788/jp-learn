// 單字卡：一張一字，翻面看讀音和意思，再標「還不熟／記得了」。
// 網址：#/cards/<課代碼或 all>/<due 今天的份｜all 全部｜weak 不熟的>
(function (root) {
  "use strict";
  const JP = root.JP, C = JP.core, U = JP.ui, L = JP.lib, S = JP.store, esc = C.esc;
  let R = null;                                   // 這一輪：{ key, deck, i, open, good:Set, bad:Set }

  const poolOf = scope => { const l = L.byCode(scope); return l ? L.vocabOf(l) : L.allVocab(); };
  function deckOf(scope, mode) {
    const pool = poolOf(scope), lim = S.num("cardLen", 0, 999, 20);
    if (mode === "due") return L.buildDeck(pool, lim);
    const list = mode === "weak" ? pool.filter(v => S.isWeak(v._id)) : pool;
    const w = new Map(list.map(v => [v._id, S.srsOf(v._id).score + Math.random() * 0.5]));   // 分數低的先出
    const sorted = list.sort((a, b) => w.get(a._id) - w.get(b._id));
    return lim ? sorted.slice(0, lim) : sorted;
  }
  function begin(key, deck) { R = { key, deck, i: 0, open: false, reading: false, good: new Set(), bad: new Set() }; }
  const backTo = scope => (L.byCode(scope) ? `#/lesson/${encodeURIComponent(scope)}/vocab` : "#/words");

  function card(v) {
    const s = S.srsOf(v._id), off = !U.showKana();
    if (!R.open) return `<div class="fc-in">${U.squares(v, false)}<p class="fc-tip">想一下讀音和意思</p></div>`;
    const kana = C.str(v.kana), same = kana === C.stripRuby(v.jp);
    const line = off ? (same || R.reading ? "" : `<button type="button" class="txt" data-act="reading">看讀音</button>`)
      : v._ruby || same ? "" : `<p class="kana" lang="ja">${esc(kana)}</p>`;
    return `<div class="fc-in">${U.squares(v, true)}${off && R.reading && !same ? `<p class="kana" lang="ja">${esc(kana)}</p>` : line}
      <div class="fc-mean">${U.sayBtn(v, "big")}<div><p class="fc-zh">${esc(v.zh || "")}</p>
        <p class="fc-pos">${U.pos(v)}${U.badges(v)}</p></div></div>
      ${v.note ? `<p class="note">${C.inline(v.note, U.showKana())}</p>` : ""}
      ${v.ex ? U.sentence(v.ex) : ""}
      <p class="w-s">${JP.views.lesson.level(s.score)}<span>${S.dueText(v._id)}</span></p></div>`;
  }
  function controls(v) {
    const s = S.srsOf(v._id), t = S.today(), kept = !s.isNew && s.due > t;
    const days = kept ? s.due - t : S.interval(s.streak);
    return `<div class="dock">
      ${R.open ? `<div class="two"><button type="button" class="btn bad" data-act="bad">還不熟<small>今天再出現</small></button>
        <button type="button" class="btn main" data-act="good">記得了<small>${days <= 1 ? "明天" : days + " 天後"}再問</small></button></div>`
      : `<button type="button" class="btn main wide" data-act="flip">看答案</button>`}
      <div class="row split"><button type="button" class="txt" data-act="prev" ${R.i ? "" : "disabled"}>${U.icon("left")}上一個</button>
        <button type="button" class="txt" data-act="skip">先跳過${U.icon("right")}</button></div></div>`;
  }
  function result(scope) {
    const pool = poolOf(scope), known = pool.filter(v => S.isKnown(v._id)).length;
    const bad = R.deck.filter(v => R.bad.has(v._id)), good = R.deck.filter(v => R.good.has(v._id)).length;
    const skip = R.deck.length - bad.length - good, left = pool.filter(v => S.isDue(v._id)).length;
    const graded = good + bad.length, pct = graded ? Math.round((good / graded) * 100) : 0;
    return `<div class="page narrow result">${graded ? U.stamp(pct) : ""}
      <h1>${graded ? `記得 ${good} 個，還不熟 ${bad.length} 個` : "這一輪都先跳過了"}</h1>
      <p>${skip && graded ? `跳過 ${skip} 個。` : ""}${L.byCode(scope) ? "這一課" : "全部單字"}已熟 ${known}／${pool.length}${left ? `，今天還有 ${left} 個要複習。` : "，今天到期的字都看過了。"}</p>
      <div class="row center">${bad.length ? `<button type="button" class="btn main" data-act="redo">再看不熟的 ${bad.length} 個</button>` : ""}
        ${left || pool.some(v => S.isNew(v._id)) ? `<button type="button" class="btn${bad.length ? "" : " main"}" data-act="more">下一輪</button>` : ""}
        <button type="button" class="btn" data-act="again">同一批再看一次</button><a class="btn" href="${backTo(scope)}">回單字清單</a></div>
      ${bad.length ? `<section class="blk"><h2>還不熟的字</h2><ul class="words">${bad.map(v => `<li class="w"><div class="w-h">${U.sayBtn(v)}<div class="w-m"><p class="w-jp" lang="ja">${U.jpHtml(v)}</p>${U.kanaLine(v)}</div><div class="w-z"><p>${esc(v.zh || "")}</p></div></div></li>`).join("")}</ul></section>` : ""}</div>`;
  }

  const V = JP.views.cards = {
    nav: "words", focus: true,
    parent: ([scope]) => backTo(scope),
    title: () => (R && R.i < R.deck.length ? `${R.i + 1}／${R.deck.length}` : "這一輪結束"),
    progress: () => (R && R.deck.length ? R.i / R.deck.length : 0),
    before([scope, mode]) {
      const key = scope + "/" + (mode || "due");
      if (!R || R.key !== key || R.i >= R.deck.length) begin(key, deckOf(scope, mode || "due"));
    },
    html([scope]) {
      if (!R.deck.length) return `<div class="page narrow">${U.empty(R.key.endsWith("/weak") ? "沒有標成「還不熟」的字。" : "今天沒有要複習的字。",
        `<div class="row center"><a class="btn main" href="#/cards/${encodeURIComponent(scope)}/all">照樣練一輪</a><a class="btn" href="${backTo(scope)}">回單字清單</a></div>`)}</div>`;
      if (R.i >= R.deck.length) return result(scope);
      const v = R.deck[R.i], t = L.titleOf(v._lesson);
      return `<div class="page narrow session"><div class="fc${R.open ? " open" : ""}" data-act="${R.open ? "" : "flip"}">
        <p class="fc-from">${esc(t.no || v._lesson._label || t.name)}</p>${card(v)}
        <span class="sw sw-l">還不熟</span><span class="sw sw-r">記得了</span></div>${controls(v)}</div>`;
    },
    ready(el) { swipe(el.querySelector(".fc")); },
    act(name, btn, el, args) {
      const v = R.deck[R.i];
      if (name === "flip" && !R.open) { R.open = true; if (S.settings.autoSay) JP.audio.say({ a: v._a, say: C.sayText(v) }); }
      else if (name === "reading") R.reading = true;
      else if (name === "prev") move(-1);
      else if (name === "skip") move(1);
      else if (name === "good" || name === "bad") grade(v, name === "good");
      else if (name === "redo") begin(R.key, R.deck.filter(x => R.bad.has(x._id)));
      else if (name === "again") begin(R.key, R.deck.slice());
      else if (name === "more") begin(R.key, deckOf(args[0], args[1] || "due"));
      else return;
      JP.app.render(name === "reading");
    },
    key(e, args) {
      const v = R && R.deck[R.i];
      if (!v) return false;
      const k = e.key, go = n => { V.act(n, null, null, args); return true; };
      if (k === " " || k === "Enter") return go(R.open ? "good" : "flip");
      if (k === "1" && R.open) return go("bad");
      if (k === "2" && R.open) return go("good");
      if (k === "ArrowLeft") return go("prev");
      if (k === "ArrowRight") return go("skip");
      if (k === "p" || k === "P") { JP.audio.say({ a: v._a, say: C.sayText(v) }); return true; }
      return false;
    }
  };
  function move(d) { R.i = Math.max(0, R.i + d); R.open = false; R.reading = false; }
  function grade(v, up) {
    const g = S.grade(v._id, up);
    (up ? R.good : R.bad).add(v._id);
    (up ? R.bad : R.good).delete(v._id);
    U.toast(!up ? "還不熟，今天會再出現" : g.kept ? `記得了，維持 ${g.days <= 1 ? "明天" : g.days + " 天後"}再問` : `記得了，${g.days <= 1 ? "明天" : g.days + " 天後"}再問`, { kind: up ? "good" : "bad", ms: 1500 });
    move(1);
  }

  // 翻面後左右滑也能評分（右＝記得了，左＝還不熟）
  function swipe(fc) {
    if (!fc || !R.open) return;
    let x0 = null, y0 = 0, dx = 0;
    fc.addEventListener("pointerdown", e => { if (e.pointerType !== "mouse" && !e.target.closest("button")) { x0 = e.clientX; y0 = e.clientY; dx = 0; } });
    fc.addEventListener("pointermove", e => {
      if (x0 == null) return;
      dx = e.clientX - x0;
      if (Math.abs(dx) < 12 || Math.abs(e.clientY - y0) > Math.abs(dx)) return;
      fc.style.transform = `translateX(${dx}px) rotate(${dx / 40}deg)`;
      fc.classList.toggle("to-r", dx > 70);
      fc.classList.toggle("to-l", dx < -70);
    });
    const end = ok => () => {
      if (x0 == null) return;
      const d = dx;
      x0 = null; dx = 0;
      fc.style.transform = "";
      fc.classList.remove("to-r", "to-l");
      if (ok && Math.abs(d) > 90) V.act(d > 0 ? "good" : "bad", null, null, []);
    };
    fc.addEventListener("pointerup", end(true));
    fc.addEventListener("pointercancel", end(false));
  }
})(window);
