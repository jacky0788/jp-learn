#!/usr/bin/env python3
"""上線前總檢查：重新產生網站資料，把所有檢查跑一次，列出還缺什麼、用什麼指令補。

用法：python scripts/check.py
全部通過（結束代碼 0）才可以 commit。每一項怎麼處理見 docs/MAINTENANCE.md。
"""
import datetime
import re
import shutil
import subprocess
import sys

import build
import speech

ROOT = build.ROOT
SHOW = 12                                          # 每一項最多列幾條


def run(*cmd):
    """執行指令，回傳 (結束代碼, 輸出)"""
    p = subprocess.run(cmd, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    return p.returncode, p.stdout.decode("utf-8", "replace")


def git(*args):
    code, out = run("git", "-c", "core.quotepath=off", *args)
    return out.splitlines() if code == 0 else []


# ==== 各項檢查：回傳有問題的清單，空的就是通過 ====
def ruby():
    s = build.RUBY_STATS
    word = {"nomatch": "對不齊，多半是 kana 寫錯", "ambiguous": "切法不只一種，請在 jp 手寫 {{漢字|假名}}"}
    return ["[%s] %s：%s ／ %s" % (src, word[st], jp, kana) for st, src, jp, kana in s.get("_list", [])]


def orphans(lessons, articles):
    """已經沒有課程在用的音檔"""
    index = speech.load_index()
    lines = {ln.key for _h, _s, ln in speech.each(lessons, articles) if ln}
    keep = {c.id for k, c in index.items() if k in lines}
    old = len(set(index) - lines)
    return ["web/audio/%s/%s" % (p.parent.name, p.name) for p in speech.AUDIO_DIR.glob("*/*.mp3")
            if p.parent.name + "/" + p.stem not in keep] + (["data/audio.tsv 裡有 %d 條舊紀錄" % old] if old else [])


def tests():
    bad = []
    code, out = run(sys.executable, "tests/test_data.py")
    if code:
        bad += ["資料測試：" + x for x in re.findall(r"^(?:FAIL|ERROR): .*|^\w*Error: .*", out, re.M)] or ["資料測試沒有跑完"]
    if not shutil.which("node"):
        return bad + ["沒有安裝 Node.js，網站程式沒有測到（https://nodejs.org）"]
    code, out = run("node", "tests/test_site.js")
    if code:
        bad += ["網站測試：" + x.strip() for x in dict.fromkeys(re.findall(r"✖ (?!failing)[^\n(]+|AssertionError[^\n]*", out))]
    return bad


def private():
    """公開 repo 不能有的東西：照片、信箱、電腦上的個人路徑"""
    allow = {"jp-learn@users.noreply.github.com"}
    bad = []
    for name in dict.fromkeys(git("ls-files", "-co", "--exclude-standard")):
        path = ROOT / name
        if name.startswith(("raw/", ".tts/")) or re.search(r"\.(heic|jpe?g|mov|mp4|pdf|zip|7z|aivmx?|wav)$", name, re.I):
            bad.append("不可以進 repo：" + name)
        elif path.is_file() and path.suffix not in (".png", ".mp3"):
            text = path.read_text(encoding="utf-8", errors="replace")
            found = set(re.findall(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+", text)) - allow
            found |= set(re.findall(r"[A-Za-z]:[\\/]+Users[\\/]+\w+|/(?:Users|home)/\w+", text))
            bad += ["%s 裡有個人資訊：%s…" % (name, x[:6]) for x in sorted(found)]
    mail = "".join(git("config", "user.email"))
    if mail not in allow:
        bad.append("commit 身分不對，請執行：git config user.email jp-learn@users.noreply.github.com")
    return bad


def changelog():
    log, today = build.load_changelog(), datetime.date.today().isoformat()
    top = str(log[0].get("date")) if log else ""
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", top) or top > today:
        return ["最上面一筆的日期不對：" + top]
    changed = [x[3:] for x in git("status", "--porcelain") if re.match(r"(data/|web/)", x[3:].strip('"'))]
    if changed and top != today:
        return ["課程或網站有改，但還沒有 %s 的更新紀錄（使用者看不到的改動可以不寫）" % today]
    return []


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    lessons, articles, audio, ver, _nv, _ng = build.build_all()
    print("日文複習 上線前檢查（網站版本 %s，語音 %d 條、%.1f MB）\n" % (ver, audio["count"], audio["bytes"] / 1e6))
    name = lambda ln: "[%s] %s" % (ln.where, ln.text)
    checks = [
        ("課程內容", build.content_problems(lessons, articles, audio), "改 data/ 裡的 YAML"),
        ("漢字注音", ruby(), "改 kana，或在 jp 手寫 {{漢字|假名}}"),
        ("語音錄音", [name(x) for x in audio["missing"]] + [name(x) + "（重音規則改過）" for x in audio["stale"]],
         "python scripts/build_audio.py"),
        ("沒用到的音檔", orphans(lessons, articles), "python scripts/build_audio.py --prune"),
        ("自動測試", tests(), "照訊息修正，或請寫程式的 agent 處理"),
        ("隱私", private(), "拿掉後再檢查一次；不確定就問使用者"),
        ("更新紀錄", changelog(), "在 data/changelog.yaml 最上面加一筆"),
    ]
    for title, bad, how in checks:
        print("%s %s%s" % ("⚠️" if bad else "✅", title, "：%d 項　→ %s" % (len(bad), how) if bad else ""))
        for x in bad[:SHOW]:
            print("     - " + x)
        if len(bad) > SHOW:
            print("     …還有 %d 項" % (len(bad) - SHOW))
    left = sum(1 for _t, bad, _h in checks if bad)
    print("\n" + ("還有 %d 類要處理，修好再跑一次。" % left if left else "全部通過 ✅ 可以請使用者確認後 commit。"))
    return 1 if left else 0


if __name__ == "__main__":
    sys.exit(main())
