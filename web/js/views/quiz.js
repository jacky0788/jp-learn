// 測驗：中文→日文單字，加上文法練習題。可以打字，也可以心裡想好再看答案自己判斷。
// 網址：#/quiz/<課代碼>/<all｜vocab｜practice>
(function (root) {
  "use strict";
  const JP = root.JP, C = JP.core, U = JP.ui, L = JP.lib, S = JP.store, esc = C.esc;
  let R = null;                                   // { key, pool, order, i, state, typed, ok, hint, wrong:Set }

  function begin(key, pool, order) {
    const lim = S.num("quizLen", 0, 999, 20);
    let o = C.shuffle(order || pool.map((_, i) => i));
    if (!order && lim) o = o.slice(0, lim);
    R = { key, pool, order: o, i: 0, state: "ask", typed: "", ok: false, hint: false, wrong: new Set() };
  }
  const cur = () => R.pool[R.order[R.i]];

  // 題目：練習題的空格留白，答完用紅筆填上
  function question(p, done) {
    const parts = done ? C.splitAnswers(p.q, p.a) : null;
    let n = 0;
    return C.turns(esc(C.stripRuby(C.splitNo(p.q).q))).replace(/＿+|_{2,}/g, () => `<span class="gap">${parts ? `<span class="an">${esc(C.stripRuby(parts[n++]))}</span>` : ""}</span>`);
  }
  function answer(p) {
    const other = !R.ok && R.typed && p.kind === "vocab" ? R.pool.find(x => x.kind === "vocab" && x !== p && C.answerOK(R.typed, x)) : null;
    const say = p.item ? U.sayBtn(p.item) : "";
    const mark = R.state === "self" ? "" : R.ok
      ? `<p class="mark ok"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M25 6C13 6 6 14 6 25s8 17 19 17 17-8 17-18S35 5 22 7"/></svg>答對了</p>`
      : `<p class="mark ng">${U.icon("close")}再看一次</p>`;
    return `<div class="qa" aria-live="polite">${mark}
      <div class="qa-a">${say}<p lang="ja">${esc(C.stripRuby(p.a))}</p></div>${p.sub ? `<p class="note">${C.inline(p.sub, false)}</p>` : ""}
      ${R.typed && !R.ok ? `<p class="note">你寫的是「<span lang="ja">${esc(R.typed)}</span>」。${other ? `那是這一課的另一個字，意思是「${esc(other.q)}」。` : ""}</p>` : ""}</div>`;
  }
  function dock() {
    if (R.state === "ask") return `<div class="dock"><div class="two"><button type="button" class="btn" data-act="show">看答案</button><button type="button" class="btn main" data-act="check">對答案</button></div>
      <div class="row split">${cur().kana && !R.hint ? `<button type="button" class="txt" data-act="hint">${U.icon("bulb")}給我提示</button>` : "<span></span>"}<span></span></div></div>`;
    if (R.state === "self") return `<div class="dock"><p class="note">剛剛心裡想的答案對嗎？</p><div class="two"><button type="button" class="btn bad" data-act="no">沒想出來</button><button type="button" class="btn main" data-act="yes">想對了</button></div></div>`;
    return `<div class="dock"><button type="button" class="btn main wide" data-act="next">${R.i + 1 >= R.order.length ? "看結果" : "下一題"}</button>
      ${R.ok ? "" : `<div class="row split"><button type="button" class="txt" data-act="force">我寫的也對，算我答對</button><span></span></div>`}</div>`;
  }
  function result([c]) {
    const total = R.order.length, wrong = R.order.filter(i => R.wrong.has(i)), right = total - wrong.length;
    return `<div class="page narrow result">${U.stamp(Math.round((right / total) * 100))}<h1>${total} 題答對 ${right} 題</h1>
      <div class="row center">${wrong.length ? `<button type="button" class="btn main" data-act="redo">重做錯的 ${wrong.length} 題</button>` : ""}
        <button type="button" class="btn${wrong.length ? "" : " main"}" data-act="again">再來一輪</button><a class="btn" href="#/lesson/${encodeURIComponent(c)}/quiz">回這一課</a></div>
      ${wrong.length ? `<section class="blk"><h2>答錯的題目</h2>${JP.views.lesson.practiceList(wrong.map(i => { const p = R.pool[i]; return { q: p.q, a: p.a, note: p.sub }; })).replace(/aria-expanded="false"/g, 'aria-expanded="true"')}</section>` : ""}</div>`;
  }

  const V = JP.views.quiz = {
    nav: "lessons", focus: true,
    parent: ([c]) => `#/lesson/${encodeURIComponent(c)}/quiz`,
    title: () => (R && R.i < R.order.length ? `${R.i + 1}／${R.order.length}` : "測驗結果"),
    progress: () => (R && R.order.length ? R.i / R.order.length : 0),
    busy: () => !!R && R.i > 0 && R.i < R.order.length,
    before([c, kind]) {
      const l = L.byCode(c), key = c + "/" + (kind || "all");
      if (R && R.key === key && R.i < R.order.length) return;
      const pool = l ? L.quizPool(l) : [], pick = pool.map((p, i) => i).filter(i => !kind || kind === "all" || pool[i].kind === kind);
      const lim = S.num("quizLen", 0, 999, 20);
      begin(key, pool, C.shuffle(pick).slice(0, lim || undefined));
    },
    html(args) {
      if (!R.order.length) return `<div class="page narrow">${U.empty("這一課沒有可以出的題目。", `<a class="btn" href="#/lessons">回課程清單</a>`)}</div>`;
      if (R.i >= R.order.length) return result(args);
      const p = cur(), done = R.state !== "ask";
      const k = C.str(p.kana).replace(/[\s　。、〜～]/g, ""), no = p.kind === "vocab" ? "" : C.splitNo(p.q).no;
      return `<div class="page narrow session"><div class="qz">
        ${p.ask ? `<p class="qz-ask">${esc(p.ask)}${no ? `<span class="qz-no">${esc(no)}</span>` : ""}</p>` : ""}
        <p class="qz-q${p.kind === "vocab" ? " zh" : ""}" ${C.isJa(p.q) ? 'lang="ja"' : ""}>${question(p, done)}</p>
        ${done ? answer(p) : `<label class="qz-in"><span class="sr">答案</span><input id="qin" lang="ja" placeholder="用日文輸入" value="${esc(R.typed)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done"></label>
          ${R.hint ? `<p class="note">讀音開頭是「<span lang="ja">${esc(k.charAt(0))}</span>」，一共 ${k.length} 個假名。</p>` : ""}`}
        </div>${dock()}</div>`;
    },
    ready(el) {
      const input = el.querySelector("#qin");
      if (input && !root.matchMedia("(pointer: coarse)").matches) input.focus();   // 手機不自動跳出鍵盤，畫面才看得完整
      const nx = el.querySelector('[data-act="next"],[data-act="yes"]');
      if (nx && !root.matchMedia("(pointer: coarse)").matches) nx.focus({ preventScroll: true });
    },
    act(name, btn, el, args) {
      const input = document.getElementById("qin");
      if (input) R.typed = input.value.trim();
      const i = R.order[R.i];
      if (name === "check" && !R.typed) name = "show";          // 沒寫就按「對答案」＝看答案、自己判斷
      if (name === "check") { R.ok = C.answerOK(R.typed, cur()); if (!R.ok) R.wrong.add(i); R.state = "done"; }
      else if (name === "show") { R.typed = ""; R.state = "self"; }
      else if (name === "yes" || name === "no") { if (name === "no") R.wrong.add(i); step(); }
      else if (name === "force") { R.wrong.delete(i); step(); }
      else if (name === "next") step();
      else if (name === "hint") R.hint = true;
      else if (name === "redo") begin(R.key, R.pool, R.order.filter(x => R.wrong.has(x)));
      else if (name === "again") { const a = args; R = null; V.before(a); }
      else return;
      JP.app.render(name === "hint");
      if (name === "hint") { const x = document.getElementById("qin"); if (x) x.focus(); }
    },
    key(e, args) {
      // 日文輸入法選字時按的 Enter 只是「確定選字」，不能當成送出
      if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return false;
      if (R && R.i < R.order.length && R.state === "ask" && e.target.id === "qin") { V.act("check", null, null, args); return true; }
      return false;
    }
  };
  function step() { R.i++; R.state = "ask"; R.typed = ""; R.ok = false; R.hint = false; }
})(window);
