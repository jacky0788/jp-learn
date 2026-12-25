// 設定與更新紀錄。
(function (root) {
  "use strict";
  const JP = root.JP, C = JP.core, U = JP.ui, L = JP.lib, S = JP.store, esc = C.esc;

  const SPEEDS = [[0.7, "0.7"], [0.85, "0.85"], [1, "原速"], [1.2, "1.2"], [1.5, "1.5"]];
  const COUNTS = u => [[10, `10 ${u}`], [20, `20 ${u}`], [30, `30 ${u}`], [50, `50 ${u}`], [0, "全部"]];
  const select = (key, list, cur) => `<select data-set="${key}">${list.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(cur) ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
  const opt = (label, control, hint) => `<label class="opt"><span>${label}${hint ? `<small>${hint}</small>` : ""}</span>${control}</label>`;
  const sw = (key, on) => `<input type="checkbox" class="sw-in" data-set="${key}" ${on ? "checked" : ""}>`;
  const number = (key, min, max, step, val) => `<input type="number" inputmode="decimal" data-set="${key}" min="${min}" max="${max}" step="${step}" value="${val}">`;

  function voiceInfo() {
    const info = root.AUDIO || {}, v = JP.audio.jaVoice();
    const clip = info.count ? `已錄好 ${info.count} 段自然語音（AI 合成，不是真人本人的聲音）。` : "還沒有錄音檔。";
    return `${clip}沒有錄音的句子改用裝置語音：${v ? esc(v.name) : "這台裝置沒有日文語音"}。`;
  }

  const V = JP.views.settings = {
    nav: "settings", title: () => "設定",
    html() {
      const s = S.settings, vs = JP.audio.jaVoices(), info = root.AUDIO || {};
      return `<div class="page"><h1 class="h-page">設定</h1><div class="sheet sets">
        <section><h2>畫面</h2>
          <div class="opt"><span>明暗</span>${U.seg("theme", s.theme === "dark" || s.theme === "light" ? s.theme : "auto", [["auto", "跟著系統"], ["light", "淺色"], ["dark", "深色"]])}</div>
          <div class="opt"><span>配色</span>${U.seg("color", s.color === "navy" ? "navy" : "green", [["green", "黑板綠"], ["navy", "墨藍"]])}</div>
          <div class="opt"><span>假名顯示</span>${U.seg("kana", S.kanaMode(), [["line", "整句在下面"], ["ruby", "標在漢字上"], ["off", "不顯示"]])}</div>
          <p class="preview" id="kana-pv"></p>
          <div class="opt"><span>字的大小</span><span class="step"><button type="button" class="btn small" data-act="font" data-d="-10" aria-label="縮小">－</button><output id="fs-out">${fontScale()}%</output><button type="button" class="btn small" data-act="font" data-d="10" aria-label="放大">＋</button></span></div>
          ${opt("只看文法課和會話課", sw("minimal", s.minimal), "隱藏基礎文法、文章和廣播")}</section>
        <section><h2>發音</h2>
          <div class="opt"><span>速度</span>${U.seg("speed", s.speed, SPEEDS)}</div>
          ${opt("音量", `<input type="range" min="0" max="100" step="5" value="${Math.round(S.num("volume", 0, 1, 1) * 100)}" data-set="volume">`, "iPhone 請用機身的音量鍵")}
          ${opt("翻開單字卡時自動發音", sw("autoSay", s.autoSay))}
          <div class="opt"><span>聲音來源</span>${U.seg("voice", s.voiceMode === "device" ? "device" : "clip", [["clip", "預錄的自然語音"], ["device", "裝置語音"]])}</div>
          ${vs.length > 1 ? opt("裝置語音用哪一個", select("voiceName", [["", "自動挑最好的"]].concat(vs.map(v => [v.name, v.name])), s.voiceName)) : ""}
          <p class="note" id="voice-info">${voiceInfo()}</p>
          <div class="row"><button type="button" class="btn small" data-act="try">${U.icon("sound")}試聽</button></div>
          ${info.count && JP.audio.canStore() ? `<div class="offline"><button type="button" class="btn small" data-act="all">${U.icon("down")}下載全部發音</button><button type="button" class="btn small" data-act="clear">清除已下載</button><span class="note" id="off-note">約 ${Math.max(1, Math.round((info.bytes || 0) / 1048576))} MB，下載後沒有網路也能聽。</span></div>` : ""}</section>
        <section><h2>練習</h2>
          ${opt("單字卡一輪幾張", select("cardLen", COUNTS("張"), s.cardLen))}
          ${opt("測驗一輪幾題", select("quizLen", COUNTS("題"), s.quizLen))}
          <h3>單字連續播放</h3>
          ${opt("每個字唸幾次", number("repeats", 1, 10, 1, S.num("repeats", 1, 10, 3)))}
          ${opt("同一個字隔幾秒再唸", number("repeatGap", 0, 10, 0.1, S.num("repeatGap", 0, 10, 0.8)))}
          ${opt("換下一個字前等幾秒", number("gap", 1, 30, 1, S.num("gap", 1, 30, 4)))}</section>
        <section><h2>學習紀錄</h2>
          <p class="note">熟練度只存在這個瀏覽器裡。清除瀏覽資料、換手機，或 iPhone 太久沒打開，都可能不見，建議偶爾匯出一份。</p>
          <div class="row"><button type="button" class="btn small" data-act="export">匯出紀錄</button><button type="button" class="btn small" data-act="import">匯入紀錄</button><input type="file" id="imp" accept="application/json,.json" hidden></div></section>
        <section class="desk-only"><h2>鍵盤快速鍵</h2>
          <dl class="keys"><dt>/</dt><dd>搜尋</dd><dt>空白鍵</dt><dd>單字卡：翻面，再按一次是「記得了」。其他頁：暫停或繼續播放</dd><dt>1、2</dt><dd>單字卡：還不熟、記得了</dd><dt>←、→</dt><dd>單字卡：上一個、跳過。播放中：上一句、下一句</dd><dt>P</dt><dd>單字卡：發音</dd></dl></section>
        <section><h2>關於</h2><p class="note">發音由 AivisSpeech 產生，聲音模型為 morioki、fumifumi。</p>
          <div class="row"><a class="btn small" href="#/log">看更新紀錄</a></div></section></div></div>`;
    },
    ready() { preview(); },
    click(e) {
      const t = e.target, by = n => { const b = t.closest(`[data-${n}]`); return b && b.closest(".seg") ? b.dataset[n] : null; };
      const theme = by("theme"), color = by("color"), kana = by("kana"), sp = by("speed"), voice = by("voice");
      if (theme) S.settings.theme = theme;
      else if (color) S.settings.color = color;
      else if (kana) S.settings.kanaMode = kana;
      else if (sp) { JP.audio.setSpeed(+sp); }
      else if (voice) S.settings.voiceMode = voice;
      else return;
      S.saveSettings();
      JP.app.look();
      t.closest(".seg").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b === t.closest("button")));
      if (kana) preview();
      if (sp || voice) sample();
    },
    change(e) {
      const t = e.target, k = t.dataset.set;
      if (t.id === "imp") { importFile(t); return; }
      if (!k) return;
      if (t.type === "checkbox") S.settings[k] = t.checked;
      else if (k === "volume") JP.audio.setVolume(t.value / 100);
      else if (t.type === "number") { S.settings[k] = Math.max(+t.min, Math.min(+t.max, Number(t.value) || +t.min)); t.value = S.settings[k]; }
      else S.settings[k] = k === "voiceName" ? t.value : +t.value;
      S.saveSettings();
      JP.app.look();
      if (k === "minimal") JP.app.shell();
      if (k === "voiceName") { document.getElementById("voice-info").innerHTML = voiceInfo(); sample(); }
    },
    async act(name, btn) {
      if (name === "font") {
        S.settings.fontScale = Math.max(70, Math.min(200, fontScale() + Number(btn.dataset.d)));
        S.saveSettings();
        JP.app.look();
        document.getElementById("fs-out").textContent = fontScale() + "%";
      } else if (name === "try") sample();
      else if (name === "export") S.exportFile();
      else if (name === "import") document.getElementById("imp").click();
      else if (name === "all") {
        const ids = new Set();
        L.lessons.concat(L.articles).forEach(o => JP.audio.idsOf(o).forEach(x => ids.add(x)));
        JP.views.lesson.offline(btn, [...ids]);
      } else if (name === "clear") {
        await JP.audio.clearStored();
        document.getElementById("off-note").textContent = "已清除。之後播到哪一句，就會自動存哪一句。";
      }
    }
  };
  function fontScale() { return Math.round(S.num("fontScale", 70, 200, 100)); }
  function preview() {
    const l = L.latest(), g = l && (l.grammar || []).find(x => (x.examples || []).some(e => e._ruby)), ex = g && g.examples.find(e => e._ruby);
    const box = document.getElementById("kana-pv");
    if (box && ex) box.innerHTML = `<span class="jp" lang="ja">${U.jpHtml(ex)}</span>${U.kanaLine(ex).replace(/^<p/, "<span").replace(/<\/p>$/, "</span>")}`;
  }
  function sample() {
    const l = L.latest(), ex = l && [].concat(...(l.grammar || []).map(g => g.examples || [])).find(e => C.str(e.jp).length > 12);
    if (ex) JP.audio.say({ a: ex._a, say: C.sayText(ex) });
  }
  async function importFile(input) {
    const f = input.files && input.files[0];
    input.value = "";
    if (!f) return;
    const b = S.parseBackup(await f.text());
    if (!b) { U.toast("這不是日文複習匯出的紀錄檔。", { kind: "bad" }); return; }
    if (!(await U.confirm("用這個檔案取代目前的紀錄？", `檔案是 ${b.when || "不明日期"} 匯出的，有 ${b.words} 個單字的紀錄。現在這個瀏覽器裡的熟練度和設定會被覆蓋。`, "取代"))) return;
    if (S.restore(b)) root.location.reload(); else U.toast("寫入失敗：這個瀏覽器不允許網站儲存資料。", { kind: "bad" });
  }

  JP.views.log = {
    nav: "settings", title: () => "更新紀錄", parent: () => "#/settings",
    html: () => `<div class="page"><h1 class="h-page">更新紀錄</h1><div class="sheet log">${(root.CHANGELOG || []).map(e => `<section><h2>${esc(e.date || "")}</h2>
      <ul>${(e.items || []).map(i => `<li>${C.inline(i, false)}</li>`).join("")}</ul></section>`).join("") || U.empty("還沒有紀錄。")}</div></div>`
  };
})(window);
