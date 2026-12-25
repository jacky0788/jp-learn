"""要錄成語音的清單：把課程內容變成「誰、唸什麼、該怎麼讀」。

build.py（把音檔編號寫進 data.js）和 build_audio.py（實際錄音）共用這一份，
所以網站上按得到的發音和錄好的音檔一定對得起來。這裡只用標準函式庫，雲端部署也跑得動。

一條語音 Line 由一到數段 Part 組成；對話的兩個人、「書く → 書いて」的前後都各自是一段，
分開合成再接起來，語調才自然。
"""
import hashlib
import json
import re
from collections import namedtuple
from pathlib import Path

try:
    import yaml
except ImportError:
    raise SystemExit("缺少 PyYAML，請先執行：pip install pyyaml")

ROOT = Path(__file__).resolve().parent.parent
AUDIO_DIR = ROOT / "web" / "audio"
INDEX = ROOT / "data" / "audio.tsv"              # 錄音清單：哪一句對應哪一個音檔
PRONOUNCE = ROOT / "data" / "pronounce.yaml"     # 人工指定的唸法與重音

VOICES = {"f": "女聲", "m": "男聲"}
TURN_GAP, STEP_GAP = 0.45, 0.35                  # 換人說話／「→」「／」前後的停頓（秒）

RUBY = re.compile(r"\{\{([^|{}]+)\|([^{}]+)\}\}")
KANJI = re.compile(r"[一-鿿々〆ヶ]")
KANA = re.compile(r"[ぁ-ゖァ-ヺ]")
_MALE = re.compile(r"僕|ぼく|俺|おれ")


class Part(namedtuple("Part", "voice markup gap accent")):
    """一段話：voice 聲音、markup 帶 {{漢字|假名}} 的日文、gap 前面停幾秒、accent 人工指定的唸法"""
    __slots__ = ()

    @property
    def text(self):
        return RUBY.sub(r"\1", self.markup)

    @property
    def reading(self):
        return RUBY.sub(r"\2", self.markup)


class Line:
    """一個音檔。key 由聲音、文字、讀音、停頓、重音決定：任何一項改了就會被當成還沒錄。"""

    def __init__(self, parts, kind, where):
        self.parts, self.kind, self.where = tuple(parts), kind, where
        raw = json.dumps([[p.voice, p.text, p.reading, p.gap, p.accent] for p in self.parts], ensure_ascii=False)
        self.key = hashlib.sha1(raw.encode("utf-8")).hexdigest()[:12]

    @property
    def text(self):
        return "｜".join(p.text for p in self.parts)

    @property
    def reading(self):
        return "｜".join(p.reading for p in self.parts)


def kata2hira(s):
    return "".join(chr(ord(c) - 0x60) if 0x30a1 <= ord(c) <= 0x30f6 else c for c in s)


def hira2kata(s):
    return "".join(chr(ord(c) + 0x60) if 0x3041 <= ord(c) <= 0x3096 else c for c in s)


# ==== 讀音比對：把「寫法不同但聲音一樣」的假名統一 ====
_VOWEL = {}
for _v, _row in {
    "あ": "あかさたなはまやらわがざだばぱぁゃゎ", "い": "いきしちにひみりぎじびぴぃ",
    "う": "うくすつぬふむゆるぐずぶぷぅゅゔ", "え": "えけせてねへめれげぜでべぺぇ",
    "お": "おこそとのほもよろをごぞどぼぽぉょ"}.items():
    for _c in _row:
        _VOWEL[_c] = _v


def canon(kana):
    """同音的寫法統一成一種：トウキョウ＝トオキョオ＝とーきょー；助詞的は＝わ、へ＝え、を＝お。"""
    s = re.sub(r"[^ぁ-ゖー]", "", kata2hira(kana))
    s = s.translate(str.maketrans({"を": "お", "ぢ": "じ", "づ": "ず", "は": "わ", "へ": "え"}))
    s = s.replace("いう", "ゆう")
    out = []
    for c in s:
        prev = next((_VOWEL[p] for p in reversed(out) if p in _VOWEL), "") if out else ""
        if out and (c == "ー" or c == prev or (c == "う" and prev == "お") or (c == "い" and prev == "え")):
            out.append("ー")
        else:
            out.append(c)
    return "".join(out)


# ==== 文字整理 ====
def _tidy(s):
    """拿掉不發音的符號；冒號、中黑點、刪節號換成停頓；↗↘ 是句尾往上或往下的語調"""
    s = re.sub(r"[「」『』《》〈〉\[\]［］\"'“”‘’★⭐⚠️○×✕✖～〜]", "", s)
    s = re.sub(r"[\s　]+", "", s)
    s = re.sub(r"[。？]?↗", "？", s)
    s = re.sub(r"[。？]?↘", "。", s)
    s = re.sub(r"[：:・]", "、", s)
    s = re.sub(r"(?:…|‥)+(?=[。！？]|$)", "", s)
    s = re.sub(r"(?:…|‥)+", "、", s)
    s = re.sub(r"、{2,}", "、", s)
    return re.sub(r"^[、。]+|、+(?=[。！？]|$)", "", s)


_LABEL = re.compile(r"(?:^|(?<=[\s　]))([A-DＡ-Ｄ])[：:]")
_CUT = re.compile(r"\ue001[fm]|[→⇒／/―－＋]")


def _split(markup, base):
    """切成 [(聲音, 標注文字, 停頓)]。A 女聲、B 男聲；「―」換另一個人回答。"""
    s = re.sub(r"[（(][^（）()]*[）)]", "", markup)                    # 括號裡是補充說明，不唸
    s = _LABEL.sub(lambda m: "\ue001" + ("f" if m.group(1) in "AＡCＣ" else "m"), s)
    out, voice, gap, at = [], base, 0.0, 0

    def push(seg):
        nonlocal gap
        seg = _tidy(seg)
        if not seg:
            return
        # 沒有句尾、三個以上用頓號連起來的是列舉（書く、飲む、話す）：一個一個分開唸才聽得清楚
        many = seg.count("、") > 1 and not re.search(r"[。！？]", seg)
        for i, x in enumerate(seg.split("、") if many else [seg]):
            out.append((voice, x, STEP_GAP if i else gap if out else 0.0))
        gap = 0.0
    for m in _CUT.finditer(s):
        push(s[at:m.start()])
        at = m.end()
        if m.group()[0] == "\ue001":
            voice, gap = m.group()[1], TURN_GAP
        elif m.group() == "―":
            voice, gap = ("m" if voice == "f" else "f"), TURN_GAP
        else:
            gap = STEP_GAP
    push(s[at:])
    return out


# ==== 人工修正 data/pronounce.yaml ====
_EDGE = "/、。？！"                                # 一個語調片段到這裡為止


def _rule(key, val):
    """phrase 的一條規則 → (正規式, 換成的內容)；* 是片段裡的任意幾個假名"""
    if canon(key) != canon(val) or any(p.count("'") > 1 for p in val.split("/")):
        raise SystemExit("data/pronounce.yaml 的 phrase 有錯，左右要是同樣的音、每段只能有一個 '：%s → %s" % (key, val))
    body = ("([^%s]*)" % _EDGE).join(re.escape(x) for x in key.split("*"))
    return re.compile("(?<![^%s])%s(?![^%s])" % (_EDGE, body, _EDGE)), val.split("*")


def _pronounce():
    d = {}
    if PRONOUNCE.exists():
        with open(PRONOUNCE, encoding="utf-8") as fp:
            d = yaml.safe_load(fp) or {}
    return ({str(k): str(v) for k, v in (d.get("accent") or {}).items() if k and v},
            {str(x) for x in d.get("skip") or []},
            {str(k): _rule(str(k), str(v)) for k, v in (d.get("phrase") or {}).items()})


ACCENT, SKIP, PHRASE = _pronounce()
_UNREAD = re.compile(r"[一-鿿々〆ヶ0-9０-９A-Za-zＡ-Ｚａ-ｚ]")


def retone(said, used=None):
    """把引擎的重音記法照 phrase 的規則改正；used 會收到用到的規則"""
    for key, (pat, val) in PHRASE.items():
        new = pat.sub(lambda m: val[0] + "".join(g + v for g, v in zip(m.groups(), val[1:])), said)
        if new != said and used is not None:
            used.add(key)
        said = new
    return said


def _accent(p, where, head):
    """人工指定的唸法：越明確的鍵越優先（課代碼:列首:文字 → 課代碼:文字 → 文字|假名 → 文字）"""
    code = where.split()[0]
    keys = (code + ":" + head + ":" + p.text, code + ":" + p.text, p.text + "|" + kata2hira(p.reading), p.text)
    return next((ACCENT[k] for k in keys if k in ACCENT), "")


def make_line(markup, kind, where, voice="f", head=""):
    """markup＝帶 {{漢字|假名}} 的日文；讀不出來（還有沒標讀音的漢字或英數）就回 None"""
    parts = []
    for v, seg, gap in _split(markup, voice):
        p = Part(v, seg, gap, "")
        if not KANA.search(p.reading) or _UNREAD.search(p.reading):
            return None
        parts.append(p._replace(accent=_accent(p, where, head)))
    return Line(parts, kind, where) if parts else None


def _item(d, kind, where, voice="f"):
    """單字、例句、文章的一句"""
    jp, kana = str(d.get("jp") or ""), str(d.get("kana") or "")
    mk = d.get("_ruby")
    if not mk:                                    # 沒有漢字標注：純假名就照原文，否則整句用 kana 唸
        mk = jp if not _UNREAD.search(jp) else kana
    if kind != "word" and _MALE.search(jp) and not _LABEL.search(jp):
        voice = "m"                               # 自稱「僕」「俺」的句子用男聲
    return make_line(mk, kind, where, voice)


_TERM = re.compile(r"(?:接|動詞|名詞|[いな]形容詞|[いな]形|[あいうえお]段|[イ促撥無]音便|[・／/、\s　])+")


def _cell(c, where, head):
    """圖解表格的格子：整格都是日文才唸；公式、錯誤示範（×）、文法名稱、中文說明、語尾（って）都不唸"""
    s = re.sub(r"[\[\]]", "", str(c))
    bare = re.sub(r"[（(][^（）()]*[）)]", "", s)
    text = RUBY.sub(r"\1", s)
    if text in SKIP or re.search(r"[＋+＝=×✕✖]", s) or not KANA.search(RUBY.sub("", bare)):
        return None
    if re.search(r"[～〜A-Za-z0-9]", RUBY.sub("", s)) or _TERM.fullmatch(text) or re.match(r"[っん].", text):
        return None
    return make_line(s, "cell", where, head=head)


def each(lessons, articles):
    """走過網站上每一個可以按的發音，產生 (放音檔編號的地方, 欄位, Line 或 None)"""
    for l in lessons:
        name = l["_code"]
        for v in l.get("vocab") or []:
            if isinstance(v, dict):
                yield v, "_a", _item(v, "word", name + " 單字")
                if isinstance(v.get("ex"), dict):
                    yield v["ex"], "_a", _item(v["ex"], "sentence", name + " 單字例句")
        for gi, g in enumerate(l.get("grammar") or []):
            where = "%s 文法%d" % (name, gi + 1)
            for e in g.get("examples") or []:
                yield e, "_a", _item(e, "sentence", where)
            tb = g.get("table")
            if tb and tb.get("rows"):
                tb["_a"] = [[""] * len(r) for r in tb["rows"]]
                for ri, r in enumerate(tb["rows"]):
                    head = RUBY.sub(r"\1", re.sub(r"[\[\]]", "", str(r[0])))
                    for ci, c in enumerate(r):
                        yield tb["_a"][ri], ci, _cell(c, where + " 圖解", head)
        for s in l.get("kana_chart") or []:
            for r in s.get("rows") or []:
                for c in r.get("cells") or []:
                    if c:
                        yield c, "_a", make_line(hira2kata(str(c["h"])), "kana", name + " 五十音")
                        if c.get("w"):
                            yield c, "_wa", make_line(str(c["w"]), "word", name + " 五十音例字")
    for a in articles:
        for s in a.get("body") or []:
            yield s, "_a", _item(s, "sentence", "文章 " + a["_file"], a.get("voice") or "f")


# ==== 錄音清單 data/audio.tsv ====
# reading＝錄音實際的唸法；raw＝引擎原本的唸法（和 reading 一樣時留空），規則改過以後靠它判斷要不要重錄
Clip = namedtuple("Clip", "id sec voice text reading raw")
HEADER = "# 自動產生，請不要手改：python scripts/build_audio.py\n# key\t" + "\t".join(Clip._fields) + "\n"


def load_index():
    out = {}
    if INDEX.exists():
        for ln in INDEX.read_text(encoding="utf-8").splitlines():
            f = (ln + "\t").split("\t")[:7]
            if not ln.startswith("#") and len(f) == 7:
                out[f[0]] = Clip(f[1], float(f[2]), *f[3:])
    return out


def save_index(index):
    rows = sorted(index.items(), key=lambda kv: (kv[1].text, kv[0]))
    tmp = INDEX.with_suffix(".tmp")               # 先寫到旁邊再換過去，中途被關掉也不會弄壞清單
    tmp.write_text(HEADER + "".join("%s\t%s\t%.2f\t%s\t%s\t%s\t%s\n" % ((k,) + tuple(c)) for k, c in rows),
                   encoding="utf-8", newline="\n")
    tmp.replace(INDEX)


def clip_path(cid):
    return AUDIO_DIR / (cid + ".mp3")


def stale(line, clip):
    """phrase 規則改過之後，這條錄音的重音已經不是現在該有的樣子"""
    said = clip.reading.split("｜")
    raw = clip.raw.split("｜") if clip.raw else said
    return any(not p.accent and retone(r) != s for p, r, s in zip(line.parts, raw, said))


def attach(lessons, articles):
    """把音檔編號寫進資料（_a、_wa、table._a）與文章長度（_sec）。
    回傳 {count, bytes, missing, stale, unread}；missing＝還沒錄的 Line（網站會先用裝置語音代唸），
    stale＝有錄、但重音規則後來改過的 Line，unread＝讀音不完整、沒辦法錄的單字或句子。"""
    index = load_index()
    used, missing, old, unread = set(), {}, {}, []
    for holder, slot, line in each(lessons, articles):
        if line is None:
            if isinstance(slot, str):                # 表格的格子本來就不一定唸，單字和句子一定要唸得出來
                unread.append(str(holder.get("jp") or holder.get("w") or holder.get("h")))
            continue
        clip = index.get(line.key)
        if clip and clip_path(clip.id).exists():
            holder[slot] = clip.id
            if clip.id not in used and stale(line, clip):
                old[line.key] = line
            used.add(clip.id)
        else:
            missing.setdefault(line.key, line)
    secs = {c.id: c.sec for c in index.values()}
    for a in articles:
        ids = [s.get("_a") for s in a.get("body") or []]
        if ids and all(ids):
            a["_sec"] = round(sum(secs[i] + 0.35 for i in ids))
    return {"count": len(used), "bytes": sum(clip_path(i).stat().st_size for i in used),
            "missing": list(missing.values()), "stale": list(old.values()), "unread": unread}
