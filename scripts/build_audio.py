#!/usr/bin/env python3
"""把課程裡還沒錄的日文錄成自然語音（web/audio/）。只在本機執行，雲端部署不需要。

用法：
  python scripts/build_audio.py            只錄新增或改過的句子（引擎沒開會自動開、錄完自動關）
  python scripts/build_audio.py --check    只核對讀音，不錄音；唸錯的會列出來
  python scripts/build_audio.py --list     只列出還沒錄的句子，不需要引擎
  python scripts/build_audio.py --redo 字  重錄文字裡有「字」的句子（聽起來怪的時候用）
  python scripts/build_audio.py --prune    刪掉已經沒有任何課程用到的音檔
  python scripts/build_audio.py --setup    剛裝好引擎時執行一次：下載日文語言模型（約 0.8 GB）

錄完要再跑一次 python scripts/build.py，音檔編號才會寫進網站。
語音引擎的安裝方式、讀音或重音不對時怎麼修，見 docs/MAINTENANCE.md 的〈錄音〉。
"""
import argparse
import difflib
import hashlib
import http.client
import io
import json
import os
import queue
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.parse
import wave

import build
import speech

try:
    import numpy as np
except ImportError:
    sys.exit("缺少 numpy，請先執行：pip install numpy")

TTS_DIR = speech.ROOT / ".tts"                       # 引擎與語音模型（gitignore，不上傳）
STYLE = {"f": 497929760, "m": 606865152}             # AivisSpeech 的聲音編號：morioki／fumifumi
SPEED = {"f": 1.0, "m": 0.94}                        # 男聲原本偏快，放慢到和女聲差不多
RATE, BITRATE = 24000, "48k"
LOUD, PEAK = 0.1, 0.89                               # 說話部分的平均音量與最高峰值（1.0＝滿格）


# ==== 語音引擎 ====
def engine_exe():
    if os.environ.get("JP_TTS_ENGINE"):
        return os.environ["JP_TTS_ENGINE"]
    found = [p for n in ("run.exe", "run") for p in sorted(TTS_DIR.glob("engine/*/" + n)) if p.is_file()]
    return str(found[0]) if found else ""


def engine_env(online):
    """引擎自己會連網：下載官方預設的聲音（每個約 250 MB）、回報使用次數。錄音用不到，
    所以把代理伺服器指到不存在的位址，讓它連不出去；online 時只放行下載日文語言模型的 huggingface。"""
    data, dead = str(TTS_DIR / "data"), "http://127.0.0.1:9"
    env = {k: v for k, v in os.environ.items() if not k.lower().endswith("_proxy")}
    env.update(PYTHONUTF8="1", PYTHONIOENCODING="utf-8", VV_OUTPUT_LOG_UTF8="1", HF_HUB_DISABLE_TELEMETRY="1", DO_NOT_TRACK="1",
               HTTP_PROXY=dead, HTTPS_PROXY=dead, ALL_PROXY=dead,
               NO_PROXY="127.0.0.1,localhost" + (",huggingface.co,hf.co" if online else ""),
               WIN_PD_OVERRIDE_APPDATA=data, WIN_PD_OVERRIDE_LOCAL_APPDATA=data, XDG_DATA_HOME=data)
    if not online:
        env["HF_HUB_OFFLINE"] = "1"
    return env


class Engine:
    """一個 AivisSpeech Engine，只在這台電腦上跑。"""

    def __init__(self, port, threads, online=False):
        self.port, self.proc, self.local = port, None, threading.local()
        if self.alive():
            return
        exe = engine_exe()
        if not exe:
            sys.exit("找不到語音引擎。安裝方式見 docs/MAINTENANCE.md 的〈錄音〉。")
        cmd = [exe, "--host", "127.0.0.1", "--port", str(port), "--no-use_gpu", "--cpu_num_threads", str(threads),
               "--output_log_utf8", "--disable_sentry", "--cors_policy_mode", "localapps"]
        low = {"creationflags": subprocess.BELOW_NORMAL_PRIORITY_CLASS} if os.name == "nt" else {}
        self.proc = subprocess.Popen(cmd, cwd=os.path.dirname(exe), env=engine_env(online), stdout=subprocess.DEVNULL,
                                     stderr=subprocess.DEVNULL, **low)
        for _ in range(1800 if online else 180):
            time.sleep(1)
            if self.alive():
                return
            if self.proc.poll() is not None:
                sys.exit("語音引擎啟動失敗（結束代碼 %s），請先手動執行一次看錯誤訊息：%s" % (self.proc.returncode, exe))
        self.close()
        sys.exit("語音引擎一直沒有回應，紀錄在 .tts/data/AivisSpeech-Engine/Logs/。")

    def alive(self):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=3)
        try:
            conn.request("GET", "/version")
            return conn.getresponse().status == 200
        except (http.client.HTTPException, OSError):
            return False
        finally:
            conn.close()

    def close(self):
        if self.proc and self.proc.poll() is None:
            self.proc.terminate()

    def post(self, path, body=None, **params):
        data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else b""
        for last in (False, True):                   # 每個執行緒共用一條連線；連線斷了就重連一次
            conn = getattr(self.local, "conn", None)
            if conn is None:
                conn = self.local.conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=300)
            try:
                conn.request("POST", path + "?" + urllib.parse.urlencode(params), data, {"Content-Type": "application/json"})
                res = conn.getresponse()
                out = res.read()
                break
            except (http.client.HTTPException, OSError):
                conn.close()
                self.local.conn = None
                if last:
                    raise
        if res.status != 200:
            raise RuntimeError("語音引擎回應 %d：%s" % (res.status, out[:200].decode("utf-8", "replace")))
        return out

    def query(self, text, voice):
        return json.loads(self.post("/audio_query", speaker=STYLE[voice], text=text))

    def phrases(self, notation, voice):
        return json.loads(self.post("/accent_phrases", speaker=STYLE[voice], text=notation, is_kana="true"))


# ==== 讀音與重音 ====
def spoken(phrases):
    """引擎打算唸的假名（不含標點）"""
    return re.sub(r"[^ァ-ヺー]", "", "".join(m["text"] for a in phrases for m in a["moras"]))


MARKS = str.maketrans({",": "、", ".": "。", "?": "？", "!": "！"})


def notation(phrases):
    """寫成看得懂的重音記法：' 之前是高音，/ 分開每一段。和 pronounce.yaml 的寫法相同。"""
    out = []
    for a in phrases:
        s = "".join(m["text"] + ("'" if i + 1 == a["accent"] else "") for i, m in enumerate(a["moras"]))
        if a.get("pause_mora"):
            s += "、"
        if a.get("is_interrogative"):
            s += "？"
        out.append(s)
    return re.sub(r"([、。？！])/", r"\1", "/".join(out).translate(MARKS))


def rephrase(phrases, said):
    """把引擎的唸法改成記法 said 的重音與分段。只動 ' 和 / 的位置，假名頂多把長音 イ、ウ 改成 エ、オ。"""
    out, cur, high, at = [], [], 0, 0

    def close():
        nonlocal cur, high
        if cur:
            if not high:
                raise ValueError("少了 ' ：" + said)
            out.append(dict(cur[-1][1], moras=[m for m, _a in cur], accent=high))
        cur, high = [], 0
    for m, a in [(m, a) for a in phrases for m in a["moras"]] + [(None, None)]:
        while said[at:at + 1] in ("'", "/"):
            if said[at] == "'":
                high = len(cur)
            else:
                close()
            at += 1
        if m is None:
            break
        t = m["text"].translate(MARKS)
        long = {"イ": ("エ", "e"), "ウ": ("オ", "o")}.get(t)
        if said.startswith(t, at):
            at += len(t)
        elif long and said.startswith(long[0], at):
            m, at = dict(m, text=long[0], vowel=long[1]), at + 1
        elif t not in MARKS.values():                # 記法裡可以省略句尾的標點
            raise ValueError("假名對不上：%s（%s）" % (said, t))
        cur.append((m, a))
        if t in MARKS.values():
            if said[at:at + 1] == "'":
                high, at = len(cur), at + 1
            close()
    close()
    if at < len(said):
        raise ValueError("記法多出來的部分：" + said[at:])
    return out


def segments(markup):
    """[文字, 假名, 在整句假名裡的起點, 終點, 是不是漢字]"""
    segs, at = [], 0
    for t in re.split(r"(\{\{[^{}]+\}\})", markup):
        m = speech.RUBY.fullmatch(t)
        kana = m.group(2) if m else t
        n = len(speech.canon(kana))
        if t:
            segs.append([m.group(1) if m else t, kana, at, at + n, bool(m)])
        at += n
    return segs


def misread(part, segs, phrases):
    """引擎唸的和課程寫的哪裡不同，回傳 want 裡的區間清單；空清單＝全部唸對"""
    want, said = speech.canon(part.reading), spoken(phrases)
    got = speech.canon(said)
    if got != want:
        return [(a, max(b, a + 1)) for op, a, b, _c, _d in
                difflib.SequenceMatcher(None, want, got, autojunk=False).get_opcodes() if op != "equal"]
    # 漢字讀音裡的「は」「へ」不是助詞，唸成 wa、e 就是斷錯詞（一日に入れる → 一日には・いれる）
    kana, said = re.sub(r"[^ぁ-ゖー]", "", speech.kata2hira(part.reading)), speech.kata2hira(said)
    return [(i, i + 1) for s in segs if s[4] for i in range(s[2], s[3]) if kana[i] in "はへ" and said[i] != kana[i]]


def read(engine, part, segs, kanji):
    """問引擎怎麼唸，回傳 (audio_query, 修正說明, 是否正確)。
    先照原文問；和課程寫的讀音不同，就把唸錯的漢字換成假名再問，直到唸對。"""
    q = engine.query(part.text, part.voice)
    bad = misread(part, kanji, q["accent_phrases"])
    if not bad:
        return q, "", True
    first = notation(q["accent_phrases"])
    for _ in range(4):
        hit = [s for s in segs if s[4] and any(s[2] < b and s[3] > a for a, b in bad)]
        for s in hit or segs:                        # 漢字都對、是假名唸錯 → 整句改用假名
            s[0], s[4] = s[1], False
        text = "".join(s[0] for s in segs)
        q = engine.query(text, part.voice)
        bad = misread(part, kanji, q["accent_phrases"])
        if not bad:
            return q, "%s → %s" % (first, text), True
        if not hit:
            break
    return q, first, False


def plan(engine, part):
    """決定一段話怎麼唸，回傳 (audio_query, 引擎原本的唸法, 修正說明, 讀音是否正確)。
    讀音對了之後，再套用 pronounce.yaml 改正重音。"""
    segs = segments(part.markup)
    kanji = [list(s) for s in segs]                  # 換成假名以後還要知道原本哪裡是漢字
    q, note, ok = read(engine, part, segs, kanji)
    raw = notation(q["accent_phrases"])
    said = part.accent or speech.retone(raw)
    if said != raw:
        try:
            q["accent_phrases"] = rephrase(q["accent_phrases"], said)
        except ValueError:                           # 連假名都和引擎不同，整段照人工寫的（句尾標點留著，語氣才對）
            end = q["accent_phrases"][-1]["moras"][-1]
            q["accent_phrases"] = engine.phrases(re.sub("[。！]", "", said), part.voice)
            if end["text"].translate(MARKS) in ("。", "！"):
                q["accent_phrases"][-1]["moras"].append(end)
            ok = not misread(part, kanji, q["accent_phrases"])
    return q, raw, "" if part.accent else note, ok


# ==== 合成與轉檔 ====
def synth(engine, part, q):
    q.update(speedScale=SPEED[part.voice], prePhonemeLength=0.05, postPhonemeLength=0.12, outputSamplingRate=44100,
             outputStereo=False)
    with wave.open(io.BytesIO(engine.post("/synthesis", q, speaker=STYLE[part.voice]))) as w:
        rate = w.getframerate()
        x = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype(np.float32) / 32768
    n = rate // 100                                  # 每 10 毫秒算一次音量，只看有在說話的部分
    fr = np.sqrt(np.mean(x[:len(x) // n * n].reshape(-1, n) ** 2, axis=1) + 1e-12)
    voiced = fr > max(fr.max() * 0.1, 1e-4)
    gain = LOUD / float(np.sqrt(np.mean(fr[voiced] ** 2)))
    y = np.tanh(x * gain / PEAK * 0.9) / np.tanh(0.9) * PEAK if np.abs(x).max() * gain > PEAK else x * gain
    on = np.flatnonzero(voiced)
    return y, rate, float(on[-1] - on[0] + 1) / 100


def odd(part, secs):
    """說話的長度和拍數差太多＝可能吃字或多出雜音"""
    moras = max(1, len(re.sub(r"[^ぁ-ゖァ-ヺー]|[ゃゅょャュョぁぃぅぇぉァィゥェォ]", "", part.reading)))
    rest = 0.7 * len(re.findall("[、。？！](?=.)", part.text))              # 句子中間的停頓
    return not (0.085 * moras <= secs <= (0.62 if moras < 2 else 0.42 if moras < 4 else 0.26) * moras + rest)


def record(engine, line):
    """錄一條，回傳 Clip、修正說明、是否要人工確認"""
    waves, notes, warn, says, raws = [], [], [], [], []
    for p in line.parts:
        q, raw, fix, ok = plan(engine, p)
        if fix:
            notes.append(fix)
        if not ok:
            warn.append("讀音不對：" + notation(q["accent_phrases"]))
        for _ in range(3):                           # 偶爾會吃字，重錄最多三次
            x, rate, secs = synth(engine, p, q)
            if not odd(p, secs):
                break
        else:
            warn.append("長度異常：%.2f 秒" % secs)
        if p.gap:
            waves.append(np.zeros(int(rate * p.gap), dtype=np.float32))
        waves.append(x)
        says.append(notation(q["accent_phrases"]))
        raws.append(raw)
    x = np.concatenate(waves)
    pcm = (np.clip(x, -1, 1) * 32767).astype("<i2").tobytes()
    mp3 = subprocess.run([FFMPEG, "-v", "error", "-f", "s16le", "-ar", str(rate), "-ac", "1", "-i", "pipe:0", "-ar", str(RATE),
                          "-c:a", "libmp3lame", "-b:a", BITRATE, "-map_metadata", "-1", "-id3v2_version", "0", "-f", "mp3", "pipe:1"],
                         input=pcm, stdout=subprocess.PIPE, check=True).stdout
    name = hashlib.sha1(mp3).hexdigest()
    cid = name[:2] + "/" + name[2:10]
    path = speech.clip_path(cid)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(mp3)
    clip = speech.Clip(cid, len(x) / rate, "".join(p.voice for p in line.parts), line.text, "｜".join(says),
                       "" if raws == says else "｜".join(raws))
    return clip, notes, warn


FFMPEG = shutil.which("ffmpeg") or ""


# ==== 主程式 ====
def all_lines():
    lessons, articles = build.load_all()
    out = {}
    for _h, _s, line in speech.each(lessons, articles):
        if line is not None:
            out.setdefault(line.key, line)
    return out


def run(todo, engines, work, done):
    """幾個引擎一起分著做；done 在主執行緒依序收結果"""
    jobs, results = queue.Queue(), queue.Queue()
    for ln in todo:
        jobs.put(ln)
    stop = threading.Event()

    def worker(eng):
        while not stop.is_set():
            try:
                ln = jobs.get_nowait()
            except queue.Empty:
                return
            try:
                results.put((ln, work(eng, ln), None))
            except Exception as e:                   # 一句失敗不影響其他句
                results.put((ln, None, e))
    threads = [threading.Thread(target=worker, args=(e,), daemon=True) for e in engines]
    for t in threads:
        t.start()
    try:
        for i in range(len(todo)):
            done(i + 1, *results.get())
    finally:
        stop.set()


def main():
    global FFMPEG
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description="錄製課程語音", formatter_class=argparse.RawDescriptionHelpFormatter, epilog=__doc__)
    ap.add_argument("--check", action="store_true", help="只核對讀音，不錄音")
    ap.add_argument("--list", action="store_true", help="只列出還沒錄的句子")
    ap.add_argument("--redo", metavar="字", help="重錄文字裡有這個字的句子")
    ap.add_argument("--all", action="store_true", help="全部重來（約一小時）")
    ap.add_argument("--prune", action="store_true", help="刪掉沒有用到的音檔")
    ap.add_argument("--setup", action="store_true", help="剛裝好引擎時執行一次，下載日文語言模型")
    ap.add_argument("--limit", type=int, default=0, help="最多做幾句（試跑用）")
    ap.add_argument("--engines", type=int, default=2, help="同時開幾個引擎（預設 2）")
    ap.add_argument("--threads", type=int, default=5, help="每個引擎用幾個處理器執行緒（預設 5）")
    a = ap.parse_args()

    if a.setup:
        Engine(10101, a.threads, online=True).close()
        print("語言模型下載好了。接著執行 python scripts/build_audio.py --check --limit 20 試試看。")
        return
    lines, index = all_lines(), speech.load_index()
    if a.prune:
        keep = {index[k].id for k in lines if k in index}
        gone = [p for p in speech.AUDIO_DIR.glob("*/*.mp3") if p.parent.name + "/" + p.stem not in keep]
        for p in gone:
            p.unlink()
        speech.save_index({k: c for k, c in index.items() if k in lines})
        print("刪掉 %d 個沒有用到的音檔，留下 %d 個。" % (len(gone), len(keep)))
        return
    todo = [ln for k, ln in lines.items() if a.all or a.check or k not in index or not speech.clip_path(index[k].id).exists()
            or speech.stale(ln, index[k]) or (a.redo and a.redo in ln.text)]
    if a.redo:
        todo = [ln for ln in todo if a.redo in ln.text]
    if a.limit:
        todo = todo[:a.limit]
    print("全部 %d 條，這次要%s %d 條。" % (len(lines), "核對" if a.check else "錄", len(todo)), flush=True)
    if a.list or not todo:
        for ln in todo:
            print("  [%s] %s" % (ln.where, ln.text))
        return
    if not a.check and not FFMPEG:
        sys.exit("找不到 ffmpeg，請先安裝（Windows：winget install Gyan.FFmpeg；Mac：brew install ffmpeg）。")

    engines = [Engine(10101 + i, a.threads) for i in range(max(1, min(a.engines, 1 + len(todo) // 40)))]
    fixes, warns, rules, t0 = [], [], set(), time.time()

    def check(eng, ln):
        res = [plan(eng, p) for p in ln.parts]
        for p, (_q, raw, _f, _ok) in zip(ln.parts, res):
            if not p.accent:
                speech.retone(raw, rules)
        return ("｜".join(notation(q["accent_phrases"]) for q, _r, _f, _ok in res), [f for _q, _r, f, _ok in res if f],
                ["讀音不對：" + notation(q["accent_phrases"]) for q, _r, _f, ok in res if not ok])

    def done(i, ln, res, err):
        if err is not None:
            warns.append((ln, ["失敗：%s" % err]))
        else:
            what, notes, warn = res
            if notes:
                fixes.append((ln, notes, what if a.check else what.reading))
            if warn:
                warns.append((ln, warn))
            if not a.check:
                index[ln.key] = what
        if i % 50 == 0 or i == len(todo):
            if not a.check:
                speech.save_index(index)
            left = (time.time() - t0) / i * (len(todo) - i)
            print("  %d／%d，還要約 %d 分 %02d 秒" % (i, len(todo), left // 60, left % 60), flush=True)
    try:
        run(todo, engines, check if a.check else record, done)
    finally:
        for e in engines:
            e.close()
        if not a.check:
            speech.save_index(index)
    if fixes:
        print("\n自動改用假名才唸對的句子（請看一下重音，不對就寫進 data/pronounce.yaml）：")
        for ln, notes, said in fixes:
            print("  [%s] %s\n      %s\n      現在唸：%s" % (ln.where, ln.text, "；".join(notes), said))
    if warns:
        print("\n⚠️ 要人工處理的句子（修法見 docs/MAINTENANCE.md 的〈錄音〉）：")
        for ln, w in warns:
            print("  [%s] %s／%s\n      %s" % (ln.where, ln.text, ln.reading, "；".join(w)))
    if a.check and len(todo) == len(lines) and set(speech.PHRASE) - rules:
        print("\n目前用不到的 phrase 規則（引擎已經唸對，或句子改過了；留著也沒關係）：\n  "
              + "\n  ".join(k for k in speech.PHRASE if k not in rules))
    print("\n%s %d 條，花了 %d 分鐘。%s" % ("核對" if a.check else "錄好", len(todo) - len(warns), (time.time() - t0) // 60,
                                       "" if a.check else "接著執行 python scripts/build.py，音檔才會接到網站上。"))


if __name__ == "__main__":
    main()
