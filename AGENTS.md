# 日文複習（jp-learn）：給 AI agent 的說明

不管用哪一種工具、哪一個模型，接手時先讀這一份。`CLAUDE.md` 只是引用它，要改規定就改這裡。

這個專案把「來學日本語」的課本、講義、板書照片整理成 YAML，產生手機和電腦都能離線複習的網站，以及 Anki 牌組。
線上版：<https://jacky0788.github.io/jp-learn/>，repo `jacky0788/jp-learn`（公開）。

## 一定要遵守

1. 用繁體中文回覆使用者；文件和 commit 訊息也用繁體中文。
2. **`raw/` 的照片絕對不能上傳。** 板書拍得到同學的臉。
3. **repo 是公開的。** 不能出現個人姓名、信箱、電腦上的路徑、照片。commit 身分固定是 `jp-learn <jp-learn@users.noreply.github.com>`。
4. **push 會直接更新公開網站。** 改完先告訴使用者改了什麼，同意後才 commit、push。
5. **日文不能猜。** 照片看不清楚、缺頁、文法拿不準，就列出來問使用者。漢字讀音不確定就不標。
6. **不要改單字的 `jp` 和課的 `topic`。** 使用者的熟練度記在上面；非改不可就加 `was: 舊寫法`。
7. 交出去之前，`python scripts/check.py` 要全部通過。
8. commit 訊息只寫改了什麼，不加 AI 署名。

## 要做什麼，看哪裡

| 要做的事 | 看這份 |
|---|---|
| **加新課、檢查文法、補錄音、上線** | [docs/MAINTENANCE.md](docs/MAINTENANCE.md)，照固定流程做，不用先看懂程式 |
| YAML 欄位、注音、題目怎麼寫 | [SCHEMA.md](SCHEMA.md)；新檔案從 [docs/templates/](docs/templates/) 複製 |
| 改網站或產生程式 | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| 部署設定 | [DEPLOY.md](DEPLOY.md) |
| 給使用者看的介紹 | [README.md](README.md) |

## 常用指令

Mac 沒有 `python` 時改打 `python3`。

```bash
python scripts/build.py          # 改完 data/ 或 web/ 一定要跑，網站才會更新
python scripts/build_audio.py    # 錄新增或改過的日文（要先裝語音引擎，見 MAINTENANCE 的〈錄音〉）
python scripts/check.py          # 上線前檢查：內容、注音、錄音、測試、隱私、更新紀錄
python start.py                  # 開本機網站，同一個 Wi-Fi 的手機也能連
```

## 檔案

| 位置 | 內容 |
|---|---|
| `data/lessons/`、`data/kaiwa/`、`data/kiso/`、`data/articles/` | 文法課、會話課、基礎文法、文章 |
| `data/readings.yaml`、`data/pronounce.yaml` | 漢字讀音補充、錄音的重音修正 |
| `data/audio.tsv` | 錄音清單，自動產生，要 commit，不要手改 |
| `data/changelog.yaml` | 網站上的更新紀錄 |
| `scripts/`、`tests/` | 產生程式、測試 |
| `web/` | 網站。`web/data.js` 是產生出來的，不進 git；`web/audio/` 是錄音，要 commit |
| `raw/`、`.tts/` | 原始照片、語音引擎，只留在本機 |

## 已經決定的事

要改這些，先問使用者：

- 網站不用框架、不用 npm、不打包，直接開 `web/index.html` 也要能用。
- 沒有後端和帳號，學習紀錄只存在使用者的瀏覽器。
- 發音用事先錄好的 AI 合成語音（2026-12-25 使用者選的），裝置內建語音只當後備，不用雲端語音服務。
- 網站「設定」裡的 AI 合成聲音說明要留著，這是聲音授權的要求。
- 測驗的題目和單字卡正面不顯示讀音。

## 環境

- 主要在 Windows 11，也會在 Mac 上用。
- `data/` 的課程檔和 `build.py` 是 Windows 換行（CRLF），其他多半是 LF。編輯時維持原樣，不要整檔轉換。
- Windows 主控台印日文出錯時，先設環境變數 `PYTHONUTF8=1`。
