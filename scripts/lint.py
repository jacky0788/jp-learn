"""課程內容的自動檢查（build.py 和 check.py 共用）。

這裡只放「機器就能確定有問題」的規則，現有資料要一直維持 0 個提醒，後面的人才不會看習慣就略過。
加新規則前先跑一次，會誤報的規則不要放進來。文法對不對要靠人看，清單在 docs/MAINTENANCE.md。
"""
import re

_KANA_OK = re.compile(r"[一-鿿々〆ヶ0-9０-９A-Za-zＡ-Ｚａ-ｚ]")
_SPEAKER = re.compile(r"(?:^|(?<=[\s　]))[A-DＡ-Ｄ][：:]")
_BLANK = re.compile(r"＿+|_{2,}")
_I = set("いきしちにひみりぎじびぴ")               # 第 I 類動詞 ます 前面一定是い段
_E = set("えけせてねへめれげぜでべぺ")              # 第 II 類是い段或え段
# 繁體中文不會用的字：日文新字體，以及常見的簡體字
_NOT_ZH = set("会学気対発読売続験歩毎黒楽薬来帰図団国円択沢駅訳釈単戦弾断継数楼労営栄厳両満荘蔵臓様権歓観覚実写変恋蛮湾総応挙拝仏払広拡鉱専伝転囲医区欧殴処拠経軽茎径県頼"
              "们这个为时说过还问题长开关头马鸟鱼车东买卖书话语请谁让认识课师简听见观欢乐难虽谢岁钱铁银饭馆现运动电脑网络从无习乡产亲价众优传伤体决况冻净减凤划创别剧务劳势协压县双变号叹员响")


_SENTENCE = "jp kana zh"
_FIELDS = {k: set(v.split()) for k, v in {         # 每一層可以用的欄位；寫錯字、冒號後面少一個空格都會變成多出來的欄位
    "課": "book lesson track topic order date label title intro goals notes grammar vocab exercises kana_chart",
    "文法點": "point source key setsuzoku explain table examples practice_note practice",
    "表格": "caption headers rows", "例句": _SENTENCE, "練習題": "q a alt note", "題目": "type q a alt explain",
    "單字": _SENTENCE + " pos source key note was ex", "單字例句": _SENTENCE,
    "文章": "title level order voice intro body", "句子": _SENTENCE}.items()}


def _unknown(lessons, articles):
    """欄位名稱寫錯"""
    def look(name, kind, o):
        if isinstance(o, dict):
            for k in o:
                if not str(k).startswith("_") and k not in _FIELDS[kind]:
                    yield "[%s] %s沒有「%s」這個欄位（冒號後面要空一格）" % (name, kind, str(k)[:30])
    for l in lessons:
        name = l["_code"]
        yield from look(name, "課", l)
        for g in l.get("grammar") or []:
            yield from look(name, "文法點", g)
            yield from look(name, "表格", g.get("table"))
            for p in g.get("practice") or []:
                yield from look(name, "練習題", p)
        for e in l.get("exercises") or []:
            yield from look(name, "題目", e)
    for a in articles:
        yield from look("文章 " + a["_file"], "文章", a)
    for name, kind, d in _spoken(lessons, articles):
        yield from look(name, kind, d)


def quiz_count(lz):
    """這一課的測驗總共幾題"""
    n = sum(1 for v in lz.get("vocab") or [] if isinstance(v, dict) and v.get("zh") and v.get("jp"))
    n += sum(1 for g in lz.get("grammar") or [] for p in g.get("practice") or [] if p.get("q") and p.get("a"))
    return n + sum(1 for e in lz.get("exercises") or [] if isinstance(e, dict) and e.get("q") and e.get("a"))


def _strings(o):
    """這一課裡所有作者寫的文字（跳過 build 自己加的 _ 開頭欄位）"""
    if isinstance(o, dict):
        for k, v in o.items():
            if not str(k).startswith("_"):
                yield from _strings(v)
    elif isinstance(o, list):
        for v in o:
            yield from _strings(v)
    elif isinstance(o, str):
        yield o


def _spoken(lessons, articles):
    """(課名, 種類, 物件)：所有有 jp／kana／zh 的單字與句子"""
    for l in lessons:
        for v in l.get("vocab") or []:
            if isinstance(v, dict):
                yield l["_code"], "單字", v
                if isinstance(v.get("ex"), dict):
                    yield l["_code"], "單字例句", v["ex"]
        for g in l.get("grammar") or []:
            for e in g.get("examples") or []:
                yield l["_code"], "例句", e
    for a in articles:
        for s in a.get("body") or []:
            yield "文章 " + a["_file"], "句子", s


def _fields(lessons, articles):
    """該有的欄位有沒有寫"""
    seen = {}
    for lz in lessons:
        name = lz["_code"]
        seen.setdefault(name, []).append(lz["_file"])
        need = ["title", "intro", "goals"] + (["lesson"] if lz["_group"] == "文法" else ["topic", "label"])
        for k in need:
            if not lz.get(k):
                yield "[%s] 缺 %s" % (name, k)
        if lz.get("date") and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(lz["date"])):
            yield "[%s] date 要寫成 \"YYYY-MM-DD\"：%s" % (name, lz["date"])
        for i, g in enumerate(lz.get("grammar") or []):
            gp = g.get("point") or "第%d個文法點" % (i + 1)
            if not g.get("point"):
                yield "[%s] 第%d個文法點缺 point" % (name, i + 1)
            for p in g.get("practice") or []:
                if not p.get("q") or not p.get("a"):
                    yield "[%s／%s] 練習題缺 q 或 a" % (name, gp)
            tb = g.get("table")
            if tb:
                cols, rows = len(tb.get("headers") or []), tb.get("rows") or []
                if not rows:
                    yield "[%s／%s] 表格沒有內容" % (name, gp)
                for ri, row in enumerate(rows):
                    if cols and len(row) != cols:
                        yield "[%s／%s] 表格第%d列有 %d 格，表頭是 %d 格" % (name, gp, ri + 1, len(row), cols)
        n = quiz_count(lz)
        if n < 6:
            yield "[%s] 測驗只有 %d 題，至少要 6 題（補 practice 或 vocab）" % (name, n)
    for code, files in seen.items():
        if len(files) > 1:
            yield "課代碼重複 %s：%s（熟練度會混在一起）" % (code, "、".join(files))
    for a in articles:
        if not a.get("title") or not a.get("body"):
            yield "[文章 %s] 缺 title 或 body" % a["_file"]
        if a.get("voice") not in (None, "f", "m"):
            yield "[文章 %s] voice 只能是 f（女聲）或 m（男聲）" % a["_file"]
    for name, kind, d in _spoken(lessons, articles):
        for k in ("jp", "kana", "zh"):
            if not d.get(k):
                yield "[%s] %s缺 %s：%s" % (name, kind, k, d.get("jp") or d.get("zh") or "?")


def _readings(lessons, articles):
    """假名寫錯、同一個字前後不一致、動詞類別不可能"""
    words, says = {}, {}
    for name, kind, d in _spoken(lessons, articles):
        jp, kana = str(d.get("jp") or ""), str(d.get("kana") or "")
        if _KANA_OK.search(_SPEAKER.sub("", kana)):
            yield "[%s] kana 只能寫假名：%s ／ %s" % (name, jp, kana)
        flat = re.sub(r"[\s　。、？！?!「」・]", "", kana)
        flat = "".join(chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in flat)
        first = says.setdefault((kind == "單字", re.sub(r"[\s　]", "", jp)), (flat, name))
        if first[0] != flat:
            yield "[%s] 和 %s 的唸法不同：%s ／ %s" % (name, first[1], jp, kana)
        if kind != "單字":
            continue
        if (name, jp) in words:
            yield "[%s] 單字重複：%s（熟練度會共用同一格）" % (name, jp)
        words[(name, jp)] = 1
        m, group = re.search(r"(.)ます$", flat), d.get("_vgroup")
        if m and group and m.group(1) not in {"I": _I, "II": _I | _E, "III": set("しき")}.get(group, set()):
            yield "[%s] 動詞類別不對：%s 不可能是第 %s 類" % (name, jp, group)


def _marks(lessons, articles):
    """括號、粗體、注音記號沒有成對；空格數和答案數不同"""
    for o in list(lessons) + list(articles):
        name = o.get("_code") or "文章 " + o["_file"]
        for s in _strings(o):
            for a, b in ("「」", "『』", "（）", "【】"):
                if s.count(a) != s.count(b):
                    yield "[%s] %s%s 沒有成對：%s" % (name, a, b, s.strip()[:40])
            if s.count("**") % 2:
                yield "[%s] ** 沒有成對：%s" % (name, s.strip()[:40])
            if re.search(r"\{\{(?![^|{}]+\|[^{}]+\}\})", s):
                yield "[%s] 注音記號要寫成 {{漢字|假名}}：%s" % (name, s.strip()[:40])
        for g in o.get("grammar") or []:
            for p in g.get("practice") or []:
                n, a = len(_BLANK.findall(str(p.get("q")))), re.sub(r"（[^）]*）", "", str(p.get("a")))
                if n > 1 and n not in (len(re.split(x, a)) for x in ("、", "[／/]", "，")):
                    yield "[%s] 題目有 %d 個空格，答案要用 ／ 分成 %d 段：%s → %s" % (name, n, n, p.get("q"), p.get("a"))


def _chinese(lessons, articles):
    """中文欄混到日文漢字或簡體字（「」裡和假名旁邊的是在講日文，不算）"""
    for name, _kind, d in _spoken(lessons, articles):
        zh = re.sub(r"「[^」]*」|『[^』]*』", "", str(d.get("zh") or ""))
        runs = re.findall(r"(?<![ぁ-ヺー一-鿿])[一-鿿]+(?![ぁ-ヺ一-鿿])", zh)          # 前後都沒有接假名的才是中文
        bad = [c for c in "".join(runs) if c in _NOT_ZH]
        if bad:
            yield "[%s] 中文裡有不是繁體的字「%s」：%s" % (name, "".join(dict.fromkeys(bad)), d["zh"])


def lint(lessons, articles):
    """回傳所有提醒；空清單＝全部通過"""
    return [w for rule in (_unknown, _fields, _readings, _marks, _chinese) for w in rule(lessons, articles)]
