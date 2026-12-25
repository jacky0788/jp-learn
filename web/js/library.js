// 課程資料：分組、課名、跨課單字、搜尋。資料來自 build.py 產生的 data.js。
(function (root) {
  "use strict";
  const JP = root.JP, C = JP.core, S = () => JP.store;

  const GROUPS = [
    { id: "文法", slug: "bunpou", name: "文法課", icon: "book" },
    { id: "会話", slug: "kaiwa", name: "會話課", icon: "talk" },
    { id: "基礎", slug: "kiso", name: "基礎文法", icon: "base" },
    { id: "文章", slug: "articles", name: "文章", icon: "read" }
  ];
  const rank = g => Math.max(0, GROUPS.findIndex(x => x.id === g));
  const groupOf = l => l._group || "文法";

  const lessons = (root.LESSONS || []).slice().sort((a, b) =>
    rank(groupOf(a)) - rank(groupOf(b)) ||
    (a.book || 0) - (b.book || 0) || (a.lesson || 0) - (b.lesson || 0) || (a.order || 0) - (b.order || 0));
  const articles = (root.ARTICLES || []).map((a, i) => {
    a._id = a._file ? a._file.replace(/\.ya?ml$/, "") : String(i);
    a._key = a._file || a.title || "";            // 廣播清單用的鍵（和舊版相同）
    return a;
  });
  const LONG = 40;                                // 這個句數以上算長文章
  const isLong = a => (a.body || []).length >= LONG;

  const code = l => l._code || l.title || l._file;
  const byCode = c => lessons.find(l => code(l) === c);
  const articleById = id => articles.find(a => a._id === id);
  const vocabId = (l, v) => code(l) + ":" + (v.jp || v.kana || "");

  // 「第三冊 第6課（第26課）　学校へ 行ってきます」→ { no:"第26課", name:"学校へ行ってきます", book:"第三冊第6課" }
  // html 是畫面用的：課名裡的空格代表「可以在這裡換行」，才不會把一個詞切成兩行
  function titleOf(l) {
    const t = C.str(l.title);
    if (groupOf(l) === "文法") {
      const m = t.match(/^(第.冊)\s*(第\d+課)(?:（(第\d+課)）)?[\s　]*(.*)$/);
      if (m) return { no: m[3] || m[2], name: m[4].replace(/[\s　]+/g, ""), book: m[3] ? m[1] + m[2] : m[1],
        html: `<span class="kp" lang="ja">${m[4].split(/[\s　]+/).map(C.esc).join("<wbr>")}</span>` };
    }
    const name = t.replace(/^(?:會話|会話|基礎)｜/, "") || l._label || code(l);
    return { no: "", name, book: "", html: C.inline(name, false) };
  }
  // 清單裡用的短名
  function shortName(l) {
    const t = titleOf(l);
    return t.no ? `${t.no}　${t.name}` : l._label || t.name;
  }
  function classDate(d) {
    const m = C.str(d).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${+m[2]} 月 ${+m[3]} 日上課` : C.str(d);
  }
  function articleName(a) {                       // 「秋の公園（秋天的公園）」→ 日文、中文分開
    const m = C.str(a.title).match(/^(.*?)（([^（）]*)）\s*$/);
    return m ? { jp: m[1], zh: m[2] } : { jp: C.str(a.title), zh: "" };
  }

  // 每一組底下再細分：文法依冊、會話依課別→上課日→未分類、文章依長短
  function sections(gid) {
    const items = lessons.filter(l => groupOf(l) === gid);
    const uniq = f => [...new Set(items.map(f).filter(Boolean))];
    if (gid === "文法") {
      return uniq(l => l.book || -1).sort((a, b) => b - a)
        .map(b => ({ key: "b" + b, name: b > 0 ? `第${"一二三四五六七八九十"[b - 1] || b}冊` : "其他", items: items.filter(l => (l.book || -1) === b) }));
    }
    if (gid === "会話") {
      const out = uniq(l => l.lesson).sort((a, b) => a - b)
        .map(n => ({ key: "L" + n, name: `第${n}課`, items: items.filter(l => l.lesson === n) }));
      uniq(l => (l.lesson ? "" : C.str(l.date))).sort()
        .forEach(d => out.push({ key: "D" + d, name: classDate(d), items: items.filter(l => !l.lesson && C.str(l.date) === d) }));
      const rest = items.filter(l => !l.lesson && !l.date);
      if (rest.length) out.push({ key: "rest", name: "其他主題", items: rest });
      return out;
    }
    if (gid === "文章") {
      return [
        { key: "short", name: "短文章", items: articles.filter(a => !isLong(a)) },
        { key: "long", name: "長文章", items: articles.filter(isLong) }
      ].filter(s => s.items.length);
    }
    return items.length ? [{ key: "all", name: "", items }] : [];
  }
  const visibleGroups = () => (S().settings.minimal ? GROUPS.slice(0, 2) : GROUPS)
    .filter(g => (g.id === "文章" ? articles.length : lessons.some(l => groupOf(l) === g.id)));
  const isVisible = l => visibleGroups().some(g => g.id === groupOf(l));

  const latest = () => { const b = lessons.filter(l => groupOf(l) === "文法"); return b[b.length - 1] || lessons[0]; };
  function neighbors(l) {
    const list = lessons.filter(x => groupOf(x) === groupOf(l)), i = list.indexOf(l);
    return { prev: list[i - 1], next: list[i + 1] };
  }

  const tabsOf = l => [
    ["intro", "導讀", !!(l.intro || (l.goals || []).length || (l.notes || []).length)],
    ["grammar", "文法", (l.grammar || []).length > 0 || (l.kana_chart || []).length > 0],
    ["vocab", "單字", (l.vocab || []).length > 0],
    ["quiz", "測驗", quizPool(l).length > 0]
  ].filter(t => t[2]);

  // ---- 單字（帶上課別與進度鍵）----
  const vocabOf = l => (l.vocab || []).map(v => Object.assign({}, v, { _id: vocabId(l, v), _lesson: l }));
  const allVocab = () => [].concat(...lessons.filter(isVisible).map(vocabOf));
  function progress(l) {
    const vs = l.vocab || [];
    if (!vs.length) return null;
    const known = vs.filter(v => S().isKnown(vocabId(l, v))).length;
    return { known, total: vs.length, pct: Math.round((known / vs.length) * 100) };
  }
  // 每天換一次的亂數（0～0.5）：同一天順序固定，首頁黑板上的字就是第一張卡
  function daily(id) {
    let h = 2166136261 ^ S().today();
    for (const c of id) h = Math.imul(h ^ c.codePointAt(0), 16777619);
    return ((h ^ (h >>> 15)) >>> 0) % 1000 / 2000;
  }
  // 今天的份：先出到期的（分數低的優先），再補還沒學過的字（最新一課優先）
  function buildDeck(pool, limit) {
    const st = S();
    const jitter = new Map(pool.map(v => [v._id, daily(v._id)]));
    const due = pool.filter(v => st.isDue(v._id)).sort((a, b) => st.srsOf(a._id).score + jitter.get(a._id) - st.srsOf(b._id).score - jitter.get(b._id));
    const order = l => rank(groupOf(l)) * 1000 - lessons.indexOf(l);
    const fresh = pool.filter(v => st.isNew(v._id)).sort((a, b) => order(a._lesson) - order(b._lesson) || jitter.get(a._id) - jitter.get(b._id));
    const all = due.concat(fresh);
    return limit ? all.slice(0, limit) : all;
  }

  // ---- 測驗題庫 ----
  const EX_ASK = { translate: "把中文翻成日文", fill: "填入正確形態", choice: "選出正確答案" };
  const arr = x => (Array.isArray(x) ? x : x ? [x] : []);
  function quizPool(l) {
    const pool = [];
    (l.vocab || []).forEach(v => {
      if (!v.zh || !v.jp) return;
      const alts = [...new Set([v.kana, C.searchNorm(v.kana)])].filter(x => x && x !== v.jp);
      pool.push({ kind: "vocab", q: v.zh, a: v.jp, sub: v.kana !== v.jp ? v.kana || "" : "", alts, ask: "看中文，寫出日文單字", kana: v.kana || "", item: v });
    });
    (l.grammar || []).forEach(g => (g.practice || []).forEach(p => {
      if (p.q && p.a) pool.push({ kind: "practice", q: p.q, a: p.a, sub: p.note || "", alts: arr(p.alt), ask: C.stripRuby(C.pointTitle(g.point)) });
    }));
    (l.exercises || []).forEach(e => {
      if (e.q && e.a) pool.push({ kind: "practice", q: e.q, a: e.a, sub: e.explain || "", alts: arr(e.alt), ask: EX_ASK[e.type] || "" });
    });
    return pool;
  }

  // ---- 搜尋：文法點、單字、例句、文章，逐項比對並能直接跳過去 ----
  let index = null;
  function buildIndex() {
    index = [];
    const add = (type, route, item, parts) =>
      index.push({ type, route, item, hay: C.searchNorm(C.stripRuby(parts.filter(x => typeof x === "string").join(" "))) });
    lessons.forEach(l => {
      const base = `#/lesson/${encodeURIComponent(code(l))}`;
      add("lesson", base, { l }, [l._label, l._code, l.title, l.intro].concat(l.goals || [], l.notes || []));
      (l.grammar || []).forEach((g, i) => {
        const r = `${base}/grammar/${i + 1}`;
        const cells = g.table ? [g.table.caption].concat(g.table.headers || [], ...(g.table.rows || [])) : [];
        add("point", r, { l, g }, [g.point, g.explain, g.practice_note].concat(g.setsuzoku || [], cells));
        (g.examples || []).forEach(e => add("example", r, { l, ex: e }, [e.jp, e.kana, C.str(e.kana).replace(/[\s　]/g, ""), e.zh]));
      });
      (l.vocab || []).forEach(v => {
        add("vocab", `${base}/vocab`, { l, v }, [v.jp, v.kana, v.zh, v.note, v.pos]);
        if (v.ex) add("example", `${base}/vocab`, { l, ex: v.ex }, [v.ex.jp, v.ex.kana, C.str(v.ex.kana).replace(/[\s　]/g, ""), v.ex.zh]);
      });
    });
    articles.forEach(a => {
      const r = `#/read/${encodeURIComponent(a._id)}`;
      add("article", r, { a }, [a.title, a.level]);
      (a.body || []).forEach((s, i) => add("sentence", `${r}/${i + 1}`, { a, ex: s }, [s.jp, s.kana, C.str(s.kana).replace(/[\s　]/g, ""), s.zh]));
    });
  }
  function search(q) {
    const key = C.searchNorm(q).trim();
    if (!key) return [];
    if (!index) buildIndex();
    const hideArticles = S().settings.minimal;
    return index.filter(e => e.hay.includes(key) &&
      (e.item.l ? isVisible(e.item.l) : !hideArticles))
      .sort((a, b) => starts(b, key) - starts(a, key));
  }
  const starts = (e, key) => (e.type === "vocab" && (C.searchNorm(e.item.v.jp) === key || C.searchNorm(e.item.v.kana) === key) ? 2 : e.hay.startsWith(key) ? 1 : 0);

  JP.lib = {
    GROUPS, lessons, articles, isLong, groupOf, code, byCode, articleById, vocabId, titleOf, shortName, classDate, articleName,
    sections, visibleGroups, isVisible, latest, neighbors, tabsOf, vocabOf, allVocab, progress, buildDeck, quizPool, search
  };
})(typeof window !== "undefined" ? window : globalThis);
