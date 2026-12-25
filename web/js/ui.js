// 各頁共用的畫面零件：圖示、發音鈕、例句、圖解表格、練習帳方格、印章、提示訊息。
(function (root) {
  "use strict";
  const JP = root.JP, C = JP.core, esc = C.esc;
  const showKana = () => JP.store.kanaMode() !== "off";
  const rubyMode = () => JP.store.kanaMode() === "ruby";

  const icon = (name, cls) => `<svg class="ic${cls ? " " + cls : ""}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;

  // ---- 日文文字：依「假名顯示方式」決定要不要標注音 ----
  const jpHtml = item => (rubyMode() && item._ruby ? C.rubyTags(esc(item._ruby)) : esc(C.stripRuby(item.jp)));
  // 沒有整句假名可放的地方（標題、接續、練習題）：只要不是「不顯示假名」就標在漢字上方
  const txt = (o, key, rkey) => C.inline((showKana() && o[rkey]) || o[key] || "", showKana());
  // 假名行：漢字上方已經標了、或整句本來就是假名，就不重複顯示
  const kanaLine = item => {
    if (!item.kana || !showKana()) return "";
    if (rubyMode() && item._ruby) return "";
    if (!C.KANJI.test(C.stripRuby(item.jp || "")) && !/\d/.test(item.jp || "")) return "";
    return `<p class="kana" lang="ja">${C.turns(esc(item.kana))}</p>`;
  };

  // ---- 發音鈕：data-a 是音檔編號，data-say 是沒有音檔時給裝置語音的文字 ----
  const sayAttrs = item => `data-a="${esc(item._a || "")}" data-say="${esc(C.sayText(item))}"`;
  function sayBtn(item, cls) {
    if (!item._a && !C.sayText(item)) return "";
    return `<button type="button" class="say${cls ? " " + cls : ""}" data-play ${sayAttrs(item)} aria-label="發音：${esc(C.stripRuby(item.jp))}">${icon("sound")}</button>`;
  }
  // 一句例句：發音鈕＋日文＋假名＋中文
  function sentence(item, opts) {
    const o = opts || {};
    return `<div class="ex${o.cls ? " " + o.cls : ""}">${sayBtn(item)}<div class="ex-b">
      <p class="jp" lang="ja" data-play ${sayAttrs(item)}>${C.turns(jpHtml(item))}</p>
      ${kanaLine(item)}${item.zh && !o.noZh ? `<p class="zh">${C.turns(esc(item.zh))}</p>` : ""}${o.after || ""}</div></div>`;
  }

  // ---- 圖解表格：有音檔的格子點了會唸 ----
  function table(tb) {
    if (!tb || !(tb.rows || []).length) return "";
    const k = showKana(), cols = Math.max(...tb.rows.map(r => r.length));
    const cell = (c, r, i) => {
      const a = tb._a && tb._a[r] && tb._a[r][i], html = C.cellHtml(c, k);
      if (!a) return `<td>${html}</td>`;
      return `<td><button type="button" class="tc" lang="ja" data-play data-a="${esc(a)}" data-say="${esc(cellSay(c))}">${html}</button></td>`;
    };
    const head = (tb.headers || []).length ? `<thead><tr>${tb.headers.map(h => `<th scope="col">${C.cellHtml(h, k)}</th>`).join("")}</tr></thead>` : "";
    return `<figure class="fig">${tb.caption ? `<figcaption>${C.cellHtml(tb.caption, k)}</figcaption>` : ""}
      <div class="tbl${cols >= 5 ? " tbl-wide" : ""}" tabindex="0" role="region" aria-label="${esc(C.stripRuby(tb.caption || "圖解表格"))}"><table>${head}
      <tbody>${tb.rows.map((r, ri) => `<tr>${r.map((c, i) => cell(c, ri, i)).join("")}</tr>`).join("")}</tbody></table></div></figure>`;
  }
  const cellSay = c => C.stripSymbols(C.stripRuby(c).replace(/[\[\]]/g, "")).replace(/\s+/g, "");

  // ---- 漢字練習帳方格：一字一格，上面的窄格寫讀音 ----
  function squares(item, reading) {
    const jp = C.stripRuby(item.jp), n = [...jp].length;
    const parts = item._ruby ? C.rubyParts(item._ruby) : [{ t: jp, r: "" }];
    const strip = showKana() && C.KANJI.test(jp) && !!item._ruby;
    return `<div class="sq${strip ? " sq-r" : ""}" style="--n:${n}" role="img" lang="ja" aria-label="${esc(jp)}">${parts.map(p => {
      const cs = [...p.t];
      return `<span class="sq-g" style="--k:${cs.length};--y:${Math.max(2, [...p.r].length)}">${strip ? `<span class="sq-y">${reading ? esc(p.r) : ""}</span>` : ""}<span class="sq-c">${cs.map(c => `<i>${esc(c)}</i>`).join("")}</span></span>`;
    }).join("")}</div>`;
  }

  // 詞性：「名詞・動詞III」→「名詞，第 III 類動詞」
  const pos = v => esc(C.str(v.pos).replace(/動詞(III|II|I)$/, "第 $1 類動詞").replace(/・/g, "，"));
  const badges = o => `${o.key ? `<span class="badge">重點</span>` : ""}`;

  // ---- 老師的印章：一輪結束時蓋一次 ----
  function stamp(pct) {
    const t = pct >= 90 ? ["たいへん", "よく", "できました"] : pct >= 75 ? ["よく", "できました"] : pct >= 55 ? ["がんばり", "ました"] : ["もうすこし", "がんばり", "ましょう"];
    const zh = pct >= 90 ? "非常好" : pct >= 75 ? "做得好" : pct >= 55 ? "有努力" : "再加把勁";
    const petals = [0, 72, 144, 216, 288].map(a => `<ellipse cx="100" cy="49" rx="37" ry="45" transform="rotate(${a} 100 100)"/>`).join("");
    const y0 = 100 - (t.length - 1) * 13;
    return `<div class="stamp" role="img" aria-label="${t.join("")}（${zh}）"><svg viewBox="0 0 200 200">
      <g class="stamp-line">${petals}</g><circle class="stamp-fill" cx="100" cy="100" r="56"/><g class="stamp-in">${petals}</g>
      ${t.map((x, i) => `<text x="100" y="${y0 + i * 26}" lang="ja">${x}</text>`).join("")}</svg></div>`;
  }

  // ---- 右下（手機在底部）的提示訊息 ----
  let timer = null;
  function toast(msg, opts) {
    const o = opts || {}, box = document.getElementById("toast");
    if (!box) return;
    clearTimeout(timer);
    box.innerHTML = `<div class="toast${o.kind ? " " + o.kind : ""}"><span>${o.html ? msg : esc(msg)}</span>${
      o.action ? `<button type="button" class="t-act">${esc(o.action)}</button>` : ""}${
      o.hold || o.action ? `<button type="button" class="t-x" aria-label="關閉">${icon("close")}</button>` : ""}</div>`;
    const act = box.querySelector(".t-act"), x = box.querySelector(".t-x");
    if (act) act.onclick = () => { box.innerHTML = ""; o.onAction(); };
    if (x) x.onclick = () => { box.innerHTML = ""; };
    if (!o.hold && !o.action) timer = setTimeout(() => { box.innerHTML = ""; }, o.ms || 2200);
  }
  // 需要使用者確認的對話框
  function confirm(title, body, ok) {
    const d = document.getElementById("dlg");
    if (!d || !d.showModal) return Promise.resolve(root.confirm(title + "\n" + body));
    d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2><p>${esc(body)}</p>
      <div class="row"><button class="btn" value="no">取消</button><button class="btn main" value="yes">${esc(ok)}</button></div></form>`;
    d.showModal();
    return new Promise(res => { d.onclose = () => res(d.returnValue === "yes"); });
  }

  const bar = (n, total, label) => `<span class="meter" role="img" aria-label="${esc(label)}"><i style="width:${total ? Math.round((n / total) * 100) : 0}%"></i></span>`;
  const seg = (name, cur, list) => `<div class="seg" role="group">${list.map(([v, t]) =>
    `<button type="button" data-${name}="${esc(v)}" aria-pressed="${String(v) === String(cur)}">${t}</button>`).join("")}</div>`;
  const empty = (msg, extra) => `<div class="empty"><p>${msg}</p>${extra || ""}</div>`;

  JP.ui = { icon, jpHtml, txt, kanaLine, sayAttrs, sayBtn, sentence, table, squares, pos, badges, stamp, toast, confirm, bar, seg, empty, showKana, rubyMode };
})(window);
