// 換版用的過渡檔，新版網站不會載入它。說明見 style.css。
// 收訊差的時候，舊的離線程式會先拿出手機裡存的舊頁面，它再來要這個檔 → 等新版準備好就重新整理。
(function () {
  "use strict";
  var KEY = "jp_upgrade", tries = 0, done = false, sw = navigator.serviceWorker;
  try { tries = Number(sessionStorage.getItem(KEY)) || 0; sessionStorage.setItem(KEY, String(tries + 1)); } catch (e) { /* 無痕模式 */ }
  if (tries >= 4) { document.body.className = "stuck"; return; }          // 一直換不過來就停，不要無限重新整理
  function reload() { if (!done) { done = true; location.reload(); } }
  // 直接抓新頁面（同一個網址，舊的離線程式會順便把存起來的那份換掉）
  function direct() {
    fetch(location.href.split("#")[0], { cache: "reload" }).then(function (r) { if (r.ok) reload(); else again(); }, again);
  }
  function again() { setTimeout(direct, 5000); }
  if (sw && sw.controller) {
    sw.addEventListener("controllerchange", reload);                       // 新版離線程式裝好了
    sw.getRegistration().then(function (r) { if (r) return r.update(); }).catch(function () { /* 沒有網路 */ });
    setTimeout(direct, 12000);
  } else direct();
})();
