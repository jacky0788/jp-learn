# 日文複習（jp-learn）

把「來學日本語」的課本、老師講義、上課板書整理成複習網站，手機和電腦都能用，沒有網路也能用。

**線上版：<https://jacky0788.github.io/jp-learn/>**　打開就能用，不用安裝，不用註冊。

## 網站怎麼用

| 分頁 | 做什麼 |
|---|---|
| **今天** | 今天該複習的單字、接著上次看的地方、最新的一課 |
| **課程** | 文法課（依冊、課）、會話課（依主題）、基礎文法。每一課都有導讀、文法、單字、測驗 |
| **單字** | 單字卡。記得的隔 1、3、7、14、30、60 天再出現，不熟的很快會再來 |
| **聽力** | 選範圍和時間就一直播的廣播，還有可以一句一句對照的文章 |
| **搜尋** | 漢字、平假名、片假名、中文都找得到 |

- **看不懂的漢字**：設定裡可以選讀音放在句子下面、標在漢字上，或不顯示。
- **發音**：例句、單字、文章、表格都能按。在設定或播放列可以調快慢。
- **電腦快捷鍵**：`/` 搜尋；單字卡用空白鍵翻面，`1` 還不熟、`2` 記得了、`←` 上一張；`Esc` 離開。

### 放到手機主畫面

- iPhone：用 Safari 開線上版，按分享，選「加入主畫面」。
- Android：用 Chrome 開線上版，按右上選單，選「安裝應用程式」或「加到主畫面」。

開過一次之後，沒有網路也能看全部課程。聽過的發音會留在手機裡；要先抓好，就到課程的「導讀」按「下載這一課的發音」，或在設定一次下載全部。

### 學習進度

只存在這支手機、這個瀏覽器，不會上傳。換手機或清除瀏覽資料之前，先到設定匯出成檔案，再到新手機匯入。

### 關於發音

發音是用 [AivisSpeech](https://github.com/Aivis-Project/AivisSpeech-Engine) 產生的 **AI 合成語音**，聲音模型是 morioki 和 fumifumi（[ACML 1.0](https://github.com/Aivis-Project/ACML)）。
不是聲音模型本人的錄音，也不是教材的官方錄音。

## 在自己的電腦上開

需要 [Python 3.8 以上](https://www.python.org/downloads/)，Windows 安裝時要勾選「Add Python to PATH」。

- Windows：點兩下 `start.bat`
- Mac、Linux：執行 `./start.sh`

會自動裝好需要的套件、產生網站、打開瀏覽器，並顯示 QR code。手機連同一個 Wi-Fi 掃了就能開。

## Anki

執行 `python scripts/build.py` 之後，匯入 `exports/anki_vocab.tsv` 和 `exports/anki_grammar.tsv`（分隔選「Tab」，勾選「允許 HTML」）。
卡片有課代碼、`文法`、`会話`、`重点` 標籤可以篩選。

## 加新的課程

把照片交給 AI agent（Claude Code、Codex 等），說是哪一課、文法課還是會話課，例如「匯入第三冊第 7 課」。
agent 會照 [docs/MAINTENANCE.md](docs/MAINTENANCE.md) 的流程整理內容、檢查文法、補錄音、測試，問過你之後才更新網站。

原始照片放在 `raw/`，只留在自己的電腦，不會上傳。

## 文件

| 文件 | 內容 |
|---|---|
| [AGENTS.md](AGENTS.md) | 給 AI agent 的規定，從這裡開始看 |
| [docs/MAINTENANCE.md](docs/MAINTENANCE.md) | 加新課、檢查文法、錄音、上線的步驟 |
| [SCHEMA.md](SCHEMA.md) | 課程資料怎麼寫 |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 程式架構 |
| [DEPLOY.md](DEPLOY.md) | 部署到 GitHub Pages |

## 疑難排解

| 狀況 | 解法 |
|---|---|
| 點兩下 `start.bat` 閃一下就關 | 沒裝 Python，或安裝時沒勾選「Add Python to PATH」 |
| 手機連不到電腦 | 要連同一個 Wi-Fi；Windows 防火牆按「允許」。公共 Wi-Fi 常會擋，改用線上版 |
| 「埠號可能已被占用」 | `python start.py --port 8080` |
| 套件裝不起來 | `pip install -r requirements.txt` |
| 發音聽起來像機器人 | 那一句還沒有錄音，或設定的「聲音來源」選了裝置語音 |
| 沒有聲音 | iPhone 先關掉側邊的靜音開關，再按一次播放 |
