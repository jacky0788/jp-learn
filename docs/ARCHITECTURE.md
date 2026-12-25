# 程式架構

要改網站或產生程式時看這一份。只加課程內容的話，看 [MAINTENANCE.md](MAINTENANCE.md) 就夠了。

## 資料怎麼變成網站

| 順序 | 做什麼 | 結果 |
|---|---|---|
| 1 | `data/**/*.yaml` 是唯一的內容來源 | 人和 agent 只改這裡 |
| 2 | `scripts/build_audio.py`（只在本機跑） | `web/audio/**.mp3`、`data/audio.tsv`，要 commit |
| 3 | `scripts/build.py` | `web/data.js`、`exports/anki_*.tsv`，不進 git |
| 4 | push 到 main，GitHub Actions 再跑一次 `build.py` | 上傳 `web/` 到 GitHub Pages |

網站不會去讀 YAML，只讀 `web/data.js`。**改完 YAML 沒跑 `build.py`，網站就不會變。**
雲端只裝 `pyyaml`，所以 `build.py`、`lint.py`、`speech.py` 不能用到其他套件；`build_audio.py` 才能用 numpy、ffmpeg。

## 產生程式（scripts/）

| 檔案 | 負責 |
|---|---|
| `build.py` | 讀 YAML、判斷動詞類別、標注音、接上音檔編號、寫出 `data.js` 和 Anki、更新版本號 |
| `lint.py` | 內容檢查規則。只放不會誤報的規則，現有資料要一直是 0 個提醒 |
| `speech.py` | 哪些文字要唸、誰唸、怎麼唸：拆對話、選聲音、套用 `pronounce.yaml`、管理錄音清單 `audio.tsv` |
| `build_audio.py` | 開語音引擎、核對讀音、錄音、修剪頭尾和音量、轉 MP3 |
| `check.py` | 上線前一次查完：內容、注音、錄音、測試、隱私、更新紀錄 |

### 標注音（build.py）

- `ruby_markup()`：用 `jp` 裡的假名當定位點去切 `kana`，**切法只有一種才採用**。
- `assign_ruby()`：全部讀完後，切法不只一種的再用全站已確定的讀音當佐證；還是分不出來就不標。
- `annotate_lessons()`、`annotate_text()`：替沒有 `kana` 的欄位標注音。整段漢字查得到才標，**絕不逐字拆**，不然中文會被標成日文。
  優先順序：手寫 → 數字後的量詞 → `readings.yaml` 帶兩個送假名 → 例句學到的 → `readings.yaml` → 全站唯一的讀音。
- `is_reading_quiz()`：考「怎麼唸」的題目，題目不標。

### 錄音（speech.py、build_audio.py）

- 每條錄音的鍵（`Line.key`）由聲音、文字、讀音、停頓、指定的重音算出來。任何一項改了，舊的就不算數，會列為「還沒錄」。
- 音檔檔名（例 `3a/63201350.mp3`）由聲音內容算出來，內容不變檔名就不變，所以瀏覽器可以永久快取。
- 引擎唸的假名和 `kana` 用 `canon()` 比對（同音的寫法視為相同），不同就改用假名重唸，還是不同就列出來給人看。
- `pronounce.yaml` 的 `phrase` 規則改了之後，`stale()` 會找出重音已經過時的錄音，只重錄那些。

### build.py 加上的欄位

底線開頭的都是自動產生，**不要寫在 YAML 裡**。

| 欄位 | 內容 |
|---|---|
| `_code`、`_group`、`_label`、`_file` | 課代碼、分組、選單短名、檔名 |
| `_vgroup` | 動詞類別 I、II、III |
| `_ruby` | `jp` 加上注音記號 |
| `_rq`、`_ra`、`_rpoint`、`_rsetsuzoku` | 題目、答案、標題、接續加上注音；原欄位保持乾淨，判分和 Anki 用原欄位 |
| `_a`、`_wa`、`table._a` | 音檔編號（單字、例句；五十音例字；表格每一格） |
| `_sec` | 整篇文章唸完幾秒 |

### 版本號

`stamp_version()` 把 `index.html` 列出的 js、css、`data.js` 一起算雜湊，寫進 `index.html` 的 `?v=` 和 `sw.js` 的 `VER`、`FILES`。
不用手動改版本。**要新增 js 或 css，只要在 `index.html` 加一行 `檔名?v=dev`**，離線快取清單會自己跟上。

## 網站（web/）

原生 HTML、CSS、JS，沒有框架、不打包，所有程式掛在 `window.JP` 底下，照 `index.html` 的順序載入。
用一般的 `<script>` 而不是模組，直接開檔案也能用。

| 檔案 | 負責 | 掛在 |
|---|---|---|
| `js/core.js` | 純文字處理：注音記號、說明文排版、判分、日期。不碰畫面，可以在 Node 測 | `JP.core` |
| `js/store.js` | 熟練度、設定、廣播清單、備份還原 | `JP.store` |
| `js/library.js` | 分組、排序、題庫、搜尋 | `JP.lib` |
| `js/audio.js` | 播放錄音、連續播放、鎖定畫面控制、裝置語音後備、離線下載 | `JP.audio` |
| `js/ui.js` | 共用的畫面零件：例句、表格、方格、印章、提示訊息 | `JP.ui` |
| `js/views/*.js` | 每一頁一個物件 | `JP.views` |
| `js/app.js` | 網址、外框、側邊欄、播放列、鍵盤、自動更新 | `JP.app` |
| `css/app.css` | 全部樣式 | |
| `sw.js` | 離線 | |
| `app.js`、`style.css`（在 `web/` 最外層） | 換版用的過渡檔，新版網站不會載入。2026-12-25 改版前的舊頁面還存在使用者手機裡，收訊差時會先被拿出來用，這兩個檔讓它顯示「網站更新中」並自動換成新版。2027 年 3 月以後可以刪 | |

### 一頁怎麼寫

`JP.views.名稱` 是一個物件，網址 `#/名稱/參數1/參數2` 就會開它。只有 `title` 和 `html` 是必要的：

| 欄位 | 用途 |
|---|---|
| `title(args)`、`html(args)` | 頁面標題、內容（回傳 HTML 字串） |
| `nav` | 主選單要標示哪一項：`home`、`lessons`、`words`、`listen`、`search`、`settings` |
| `parent(args)` | 有寫才會出現返回鈕；沒有上一頁紀錄時回到這裡 |
| `before(args)`、`ready(el, args)`、`leave()` | 進入前、畫好後、離開時 |
| `act(name, el, view, args)` | 按下有 `data-act="name"` 的東西 |
| `click`、`change`、`input`、`key`、`audio`、`resized`、`link` | 其他事件；`key`（按鍵）、`link`（站內連結）自己處理了就回傳 `true` |
| `focus`、`progress()` | 專心模式（隱藏選單）、上方進度條 0 到 1 |

`html()` 裡的所有資料都要經過 `C.esc()`、`C.inline()` 或 `C.proseHtml()`，不要直接拼進去。
`C.inline()` 第二個參數是要不要顯示讀音，用 `U.showKana()`；**題目和單字卡正面固定傳 `false`**。

### 網址

| 網址 | 頁面 |
|---|---|
| `#/` | 今天 |
| `#/lessons/<分組>` | 課程清單（`bunpou`、`kaiwa`、`kiso`、`articles`） |
| `#/lesson/<課代碼>/<intro、grammar、vocab、quiz>/<第幾個文法點>` | 一課的內容；手機上文法點有 5 個以上就一頁看一個 |
| `#/cards/<課代碼或 all>/<due、all、weak>` | 單字卡 |
| `#/quiz/<課代碼>/<all、vocab、practice>` | 測驗 |
| `#/words`、`#/search/<關鍵字>` | 單字總覽、搜尋 |
| `#/listen`、`#/read/<文章>`、`#/play` | 廣播與文章、朗讀、正在播放 |
| `#/settings`、`#/log` | 設定、更新紀錄 |

### 存在瀏覽器裡的資料

全部經過 `JP.store`，瀏覽器封鎖儲存時不會讓整頁掛掉。

| 鍵 | 內容 |
|---|---|
| `jp_srs` | 熟練度，鍵是 `課代碼:單字`。`was` 和更舊的位置鍵在開站時自動搬移（`migrate()`） |
| `jp_settings` | 所有設定，預設值在 `store.js` 開頭 |
| `jp_playlist`、`jp_last`、`jp_tree` | 廣播自選清單、上次看到哪、左側課程樹 |

複習間隔是 1、3、7、14、30、60 天；還沒到期的字按「記得了」不會再往後延。

### 發音

- 有 `_a` 就播 `audio/<編號>.mp3`，沒有或播不出來才用裝置語音。
- 全站只有一個 `<audio>`：iPhone 要使用者先點一下才准出聲，用同一個元件才能一直接著播，鎖定螢幕也不會停。
- 句子之間的停頓是播一段無聲音檔，不用計時器，因為鎖定螢幕時計時器會被凍結。
- 每次換播別的，`token` 就加一，前一段還沒觸發的回呼自動失效。
- iPhone 播音檔會分段要資料，`sw.js` 和 `start.py` 都要能回應分段讀取（HTTP 206），不然播不出來。

### 離線與更新

- 頁面本身：先抓網路，斷線或 4 秒沒回應就用快取。
- 帶版本號的 js、css、`data.js`：快取有就直接用。
- 音檔：放在獨立的 `jp-audio-v1`，網站改版也不清掉。沒聽過的不會預先下載，課程導讀頁和設定頁可以按下載。
- 有新版會自動換上；正在播放、背單字、做測驗時等結束再換，並回到原本的位置。

### 版面

`app.css` 的斷點只有三段，新增樣式時沿用：

| 寬度 | 版面 |
|---|---|
| 小於 720 | 上方列加底部分頁；文法點一頁看一個 |
| 720 到 1079 | 左側圖示列 |
| 1080 以上 | 左側課程樹；內容區夠寬時，右邊再加文法點目錄 |

- 內容用 `rem`，跟著「字的大小」（70 到 200%）縮放；外框用 `px`。
- 顏色都用 `:root` 的變數。深色模式（`.dark`）和墨藍配色（`.navy`、`.navy.dark`）都只換變數，其他樣式共用。
  主色叫 `--accent`，不要寫死綠色或藍色。改了 `.navy` 的變數，`.navy.dark` 也要跟著給值，不然淺色的值會漏到深色。
  改顏色後，黑板綠、墨藍 × 淺色、深色四種組合都要用 `tests/layout_audit.js` 量過對比。
- 日文一定要包在 `lang="ja"` 裡，才會用日文字型。
- 按鈕至少 44 px 高。寬表格在自己的框裡左右滑，整頁不能左右捲。

## 想改什麼，從哪裡下手

| 想改 | 檔案 |
|---|---|
| 加一個設定 | `store.js` 開頭加預設值，`views/settings.js` 加畫面 |
| 加一頁 | 新增 `js/views/名稱.js`，在 `index.html` 加一行 |
| 判分太嚴或太寬 | `core.js` 的 `ansVariants()`，並在 `tests/test_site.js` 加例子 |
| 說明文字排版不對 | `core.js` 的 `parseProse()` |
| 新增 YAML 欄位 | `lint.py` 的 `_FIELDS`、SCHEMA.md，再改要用到它的那一頁 |
| 換聲音、語速 | `build_audio.py` 的 `STYLE`、`SPEED`。要全部重錄，先問使用者 |
| 哪些文字要唸 | `speech.py` 的 `each()`、`_cell()` |

## 測試

| 指令 | 測什麼 |
|---|---|
| `python tests/test_data.py` | 注音對齊、內容檢查規則、範本、聲音分配、重音規則 |
| `node tests/test_site.js` | 判分、排版、熟練度、每一課都打得開、每一題照抄答案都算對、離線 |
| `tests/layout_audit.js` | 貼到瀏覽器主控台，走過每一頁找出超出畫面、字太小、按鈕太小的地方 |

前兩個由 `check.py` 自動執行。`test_site.js` 讀的是 `web/data.js`，要先跑過 `build.py`。
