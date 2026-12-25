// 純文字處理：不碰畫面、不碰儲存，所以可以在 Node 裡單獨測試（tests/test_site.js）。
(function (root) {
  "use strict";
  const JP = (root.JP = root.JP || {});
  JP.views = JP.views || {};

  const str = s => (s == null ? "" : String(s));
  const esc = s => str(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  // ---- 漢字注音 {{漢字|假名}} ----
  const RUBY = /\{\{([^|{}]+)\|([^{}]+)\}\}/g;
  const stripRuby = s => str(s).replace(RUBY, "$1");
  const rubyTags = html => html.replace(RUBY, "<ruby>$1<rt>$2</rt></ruby>");
  const KANJI = /[㐀-鿿豈-﫿々〆ヶ]/;
  const KANA = /[ぁ-ゖァ-ヺ]/;

  // 把 {{漢字|假名}} 標記拆成段落：[{t:"文字", r:"讀音或空字串"}]
  function rubyParts(s) {
    const out = [];
    let last = 0;
    str(s).replace(RUBY, (m, k, r, at, all) => {
      if (at > last) out.push({ t: all.slice(last, at), r: "" });
      out.push({ t: k, r });
      last = at + m.length;
      return m;
    });
    if (last < str(s).length) out.push({ t: str(s).slice(last), r: "" });
    return out;
  }

  // ---- 行內格式：注音、**粗體**、「日文」用日文字型 ----
  function inline(s, showKana) {
    let t = esc(s);
    t = showKana === false ? t.replace(RUBY, "$1") : rubyTags(t);
    t = t.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
    // 引號裡有假名＝日文例子，標成日文，瀏覽器才會用日文字形
    return t.replace(/「([^「」]*)」/g, (m, x) => (KANA.test(x) ? `「<span lang="ja">${x}</span>」` : m));
  }

  // ---- 說明文：把 YAML 裡為了排版而斷的行接回去，認出編號、條列、提醒 ----
  const SENTENCE_END = /[。！？!?](?:[」』）)〕]|\*\*)*$/;
  const LIST_BREAK = /(?:[：:]|[—─―]{1,2})\**$/;
  const MARKERS = [
    [/^(\*\*)?([①-⑳])[\s　]*/, "li"],
    [/^(\*\*)?（(\d+)）[\s　]*/, "li"],
    [/^()\(([a-z])\)[\s　]*/, "li"],
    [/^()[・•][\s　]*/, "dot"],
    [/^()⚠️?[\s　]*/, "warn"],
    [/^()💡[\s　]*/, "tip"],
    [/^()(?:⭐|★)[\s　]*/, "star"],
    [/^()[※＊][\s　]*/, "memo"],
    [/^()(?:📘|📖)[\s　]*/, "memo"],
    [/^()✅[\s　]*/, "p"]
  ];
  function marker(s) {
    for (const [re, type] of MARKERS) {
      const m = s.match(re);
      if (!m) continue;
      const rest = (m[1] || "") + s.slice(m[0].length);
      return { type, mark: m[2] || "", text: rest };
    }
    return null;
  }
  function parseProse(text) {
    const blocks = [];
    let cur = null;
    str(text).replace(/\r/g, "").split("\n").forEach(raw => {
      const lead = (raw.match(/^[\s　]*/) || [""])[0];
      const s = raw.slice(lead.length).replace(/[\s　]+$/, "").replace(/　{2,}/g, "　");
      if (!s) { cur = null; return; }
      const indent = [...lead].reduce((n, c) => n + (c === "　" ? 2 : 1), 0);
      const m = marker(s);
      if (m) {
        const nested = indent >= 2 && blocks.length > 0 && (m.type === "li" || m.type === "dot");
        cur = { type: m.type, mark: m.mark, text: m.text, lv: nested ? 1 : 0 };
        // 「①」等標號後面整行都是粗體時，粗體記號要成對
        blocks.push(cur);
        return;
      }
      if (cur) {
        const prev = cur.text;
        const comma = /[，、；,;・]\**$/.test(prev);                       // 句子還沒說完 → 一定要接
        const open = !SENTENCE_END.test(prev) && !LIST_BREAK.test(prev) && !/^\*\*[^*]+\*\*$/.test(prev);
        const paren = /^[（(]/.test(s) && !/[）)]\**$/.test(prev);
        const newLine = /^(?:→|⇒|＝|——|例[：:]|【|\*\*)/.test(s);
        const dedent = (cur.type === "sub" || cur.type === "dot") && indent === 0;
        if (comma ? !/^【/.test(s) : (open && !newLine && !dedent && (indent < 2 || paren))) {
          cur.text = prev + (/[A-Za-z0-9]$/.test(prev) && /^[A-Za-z0-9]/.test(s) ? " " : "") + s;
          return;
        }
      }
      const label = s.match(/^【([^】]+)】[\s　]*/);
      if (label && s.length > label[0].length) {
        cur = { type: "p", label: label[1], text: s.slice(label[0].length), lv: 0 };
      } else {
        cur = { type: indent >= 2 || /^例[：:]/.test(s) ? "sub" : "p", text: s, lv: 0 };
      }
      blocks.push(cur);
    });
    return blocks;
  }
  function balanceBold(s) {                       // 標號拆走後，** 可能落單
    const n = (s.match(/\*\*/g) || []).length;
    return n % 2 ? s.replace(/\*\*/, "") : s;
  }
  function proseHtml(text, showKana) {
    const tx = b => inline(balanceBold(b.text), showKana);
    return parseProse(text).map(b => {
      if (b.type === "li" || b.type === "dot")
        return `<p class="pi${b.lv ? " pi2" : ""}"><span class="pm">${b.mark ? esc(/^\d/.test(b.mark) ? b.mark + "." : /^[a-z]/.test(b.mark) ? b.mark + "." : b.mark) : ""}</span><span>${tx(b)}</span></p>`;
      if (b.type === "warn" || b.type === "tip" || b.type === "star" || b.type === "memo")
        return `<p class="pn pn-${b.type}"><span>${tx(b)}</span></p>`;
      if (b.type === "sub") return `<p class="ps">${tx(b)}</p>`;
      return `<p>${b.label ? `<span class="plabel">${esc(b.label)}</span>` : ""}${tx(b)}</p>`;
    }).join("");
  }

  // ---- 圖解表格的格子：[標色] 與 {{漢字|假名}} ----
  function cellHtml(s, showKana) {
    let t = esc(s);
    t = showKana === false ? t.replace(RUBY, "$1") : rubyTags(t);
    return t.replace(/\[([^\]]+)\]/g, "<mark>$1</mark>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  }

  // ---- 搜尋：全形半形、大小寫、片假名平假名都當作一樣 ----
  function searchNorm(s) {
    return str(s).normalize("NFKC").toLowerCase()
      .replace(/[ァ-ヶ]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x60));
  }

  // ---- 沒有預錄音檔時，交給裝置語音唸的文字：拿掉會打斷節奏的符號 ----
  function stripSymbols(s) {
    let t = str(s);
    t = t.replace(/【[^】]*】/g, " ").replace(/[（(][^）)]*[）)]/g, " ");
    t = t.replace(/[「」『』《》〈〉〔〕［］\[\]｛｝{}"'`＂＇]/g, " ");
    t = t.replace(/[／/・･｜|―—–\-→⇒⇨←↑↓↗↘]/g, "、");
    t = t.replace(/[…‥※＊*#~〜～≒=＝＋+×✕✖%％°★☆♪◎○●△▲□■◆◇＜＞<>≦≧≠÷±§¶’”“‘•‧]/g, " ");
    t = t.replace(/\s*、\s*/g, "、").replace(/、{2,}/g, "、").replace(/。[、。]+/g, "。").replace(/、。/g, "。");
    return t.replace(/\s{2,}/g, " ").replace(/^[、。\s]+/, "").trim();
  }
  // 單字唸假名（不會唸錯）；句子唸漢字原文並去掉分字空格（語調才自然）
  function sayText(item) {
    if (!item) return "";
    if (item._say) return stripSymbols(item._say);
    const jp = stripRuby(item.jp), kana = str(item.kana);
    const word = jp.length <= 8 && !/[。、！？]/.test(jp);
    return stripSymbols(word && kana ? kana : jp || kana).replace(/[\s　]+/g, "");
  }

  // ---- 測驗：比對答案時不計較全形半形、大小寫、空白、標點 ----
  function normAns(s) {
    return stripRuby(s).normalize("NFKC").toLowerCase()
      .replace(/\s/g, "")
      .replace(/[。.、,，!?~〜「」『』"'“”‘’…・]/g, "");
  }
  const BLANK = /＿+|_{2,}/g;
  const blankCount = q => (str(q).match(BLANK) || []).length;
  // 括號內可以省略，括號裡的「A／B」任選一個；
  // 只有一個空格時，括號外的「A／B」代表兩種都對，多個空格時「／」只是分隔
  function ansVariants(a, q) {
    const s = stripRuby(a).normalize("NFKC");
    const out = new Set();
    const add = x => { const n = normAns(x).replace(/[/()]/g, ""); if (n) out.add(n); };
    const open = t => {
      const m = t.match(/\(([^()]*)\)/);
      if (!m) return [t];
      return [...new Set(["", m[1], ...m[1].split("/")])]
        .flatMap(x => open(t.slice(0, m.index) + x + t.slice(m.index + m[0].length)));
    };
    const parts = blankCount(q) <= 1 ? splitOutsideRuby(s, /\//) : [];
    [s, ...parts].forEach(p => open(p).forEach(add));
    return out;
  }
  function answerOK(input, cur) {
    const a = normAns(input).replace(/[/()]/g, "");
    if (!a) return false;
    return [cur.a].concat(cur.alts || []).some(x => ansVariants(x, cur.q).has(a));
  }

  // 練習題：把答案分配到每個空格。分不出來就回傳 null（改成在題目後面整段顯示答案）
  function splitAnswers(q, a) {
    const n = blankCount(q);
    if (!n) return null;
    if (n === 1) return [str(a)];
    for (const sep of [/、/, /[／/]/, /，/]) {
      const parts = splitOutsideRuby(str(a), sep);
      if (parts.length === n) return parts.map(x => x.trim());
    }
    return null;
  }
  function splitOutsideRuby(s, sep) {
    const out = [""];
    let depth = 0;
    for (const ch of s) {
      if (/[{（(]/.test(ch)) depth++;
      if (!depth && sep.test(ch)) out.push("");
      else out[out.length - 1] += ch;
      if (/[}）)]/.test(ch) && depth) depth--;
    }
    return out;
  }

  // 對話例句：A：…　B：… 或 …―… 換成一人一行
  function turns(html) {
    return html.replace(/[\s　]+(?=[A-DＡ-Ｄ][：:])/g, "<br>").replace(/([。？！」])[\s　]*―[\s　]*/g, "$1<br>―");
  }

  // 文法點標題開頭的 ①②、🔖⭐⚠️ 不顯示：畫面已經有編號和「重點」標記
  const pointTitle = s => str(s).replace(/^[①-⑳]\s*/, "").replace(/^(?:🔖|⭐|⚠️?)\s*/u, "");
  // 練習題開頭的題號（①、(2)、練3(1)、【講義】⑤…）拆出來單獨排版
  const QNO = /^((?:【[^】]+】\s*)?(?:HW|練)?\d*(?:[①-⑳㉑-㊿]'?|\(\d+\)|[.．](?!\d)|例\d?[：:；]?))\s*/;
  function splitNo(q) {
    const s = str(q).replace(/^([^{]{0,8})\{\{例\|れい\}\}/, "$1例"), m = s.match(QNO);
    return m ? { no: m[1].replace(/[：:；]$/, ""), q: s.slice(m[0].length) } : { no: "", q: s };
  }
  // 這一題是日文句子嗎（有假名，而且不是用中文在問問題）→ 用日文字型
  function isJa(q) {
    const s = stripRuby(q), k = (s.match(/[ぁ-ゖァ-ヺー]/g) || []).length, h = (s.match(/[一-鿿]/g) || []).length;
    return k > 0 && (/＿{2}|→/.test(s) || k / (k + h) >= 0.45);
  }

  const pad2 = n => String(n).padStart(2, "0");
  function clock(sec) {
    const s = Math.max(0, Math.round(sec));
    return Math.floor(s / 60) + ":" + pad2(s % 60);
  }
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  // ---- 今天的日期（日文唸法）----
  const DAY_KANA = ["", "ついたち", "ふつか", "みっか", "よっか", "いつか", "むいか", "なのか", "ようか", "ここのか", "とおか",
    "じゅういちにち", "じゅうににち", "じゅうさんにち", "じゅうよっか", "じゅうごにち", "じゅうろくにち", "じゅうしちにち", "じゅうはちにち", "じゅうくにち", "はつか",
    "にじゅういちにち", "にじゅうににち", "にじゅうさんにち", "にじゅうよっか", "にじゅうごにち", "にじゅうろくにち", "にじゅうしちにち", "にじゅうはちにち", "にじゅうくにち", "さんじゅうにち", "さんじゅういちにち"];
  const MONTH_KANA = ["いち", "に", "さん", "し", "ご", "ろく", "しち", "はち", "く", "じゅう", "じゅういち", "じゅうに"];
  const NUM = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
  const kanjiNum = n => n < 10 ? NUM[n] : (n < 20 ? "" : NUM[Math.floor(n / 10)]) + "十" + NUM[n % 10];
  const WEEK = [["日", "にち"], ["月", "げつ"], ["火", "か"], ["水", "すい"], ["木", "もく"], ["金", "きん"], ["土", "ど"]];
  function todayJa(d) {
    const m = d.getMonth(), day = d.getDate(), w = WEEK[d.getDay()];
    return {
      date: kanjiNum(m + 1) + "月" + kanjiNum(day) + "日", week: w[0] + "曜日",
      kana: MONTH_KANA[m] + "がつ " + DAY_KANA[day] + "、" + w[1] + "ようび"
    };
  }

  JP.core = {
    str, esc, stripRuby, rubyTags, rubyParts, KANJI, KANA, inline, parseProse, proseHtml, cellHtml, searchNorm,
    stripSymbols, sayText, normAns, ansVariants, answerOK, blankCount, BLANK, splitAnswers, pointTitle, splitNo, isJa, turns, clock, shuffle, pad2, todayJa
  };
  if (typeof module !== "undefined" && module.exports) module.exports = JP.core;
})(typeof window !== "undefined" ? window : globalThis);
