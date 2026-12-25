"""資料處理的自動測試：注音、內容檢查、語音清單。執行：python tests/test_data.py（全部用假資料，不需要語音引擎）"""
import sys
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import build
import speech
from lint import lint


def lesson(**k):
    """一課格式正確的假資料"""
    return dict({"_code": "T", "_file": "t.yaml", "_group": "会話", "title": "t", "topic": "t", "label": "t", "intro": "i",
                 "goals": ["g"], "grammar": [], "vocab": [], "exercises": [{"q": "q", "a": "a"}] * 6}, **k)


def example(**k):
    return dict({"jp": "学校へ行きます。", "kana": "がっこうへ いきます。", "zh": "去學校。"}, **k)


class Ruby(unittest.TestCase):
    def test_align(self):
        self.assertEqual(build.ruby_markup("学校へ行きます。", "がっこうへ いきます。"), ("{{学校|がっこう}}へ{{行|い}}きます。", "ok"))
        self.assertEqual(build.ruby_markup("A：日本人です。", "にほんじんです。"), ("A：{{日本人|にほんじん}}です。", "ok"))

    def test_never_guess(self):
        """切法不只一種就不標；假名寫錯要報對不齊"""
        self.assertEqual(build.ruby_markup("人と人", "ひとと ひと"), (None, "ambiguous"))
        self.assertEqual(build.ruby_markup("学校へ行きます。", "がっこうに いきます。")[1], "nomatch")

    def test_annotate(self):
        """沒有 kana 的欄位：整段漢字查得到才標；手寫的優先；括號裡的中文、設成空值的字不標"""
        lex = {"ctx": {("食", "べる"): "た"}, "plain": {"学校": "がっこう"}}
        with mock.patch.object(build, "TEXT_LEX", lex), mock.patch.object(build, "EXTRA_READINGS", {"#時": "じ", "打|": ""}):
            tag = lambda s: build.annotate_text(s)[0]
            self.assertEqual(tag("学校で食べる"), "{{学校|がっこう}}で{{食|た}}べる")
            self.assertEqual(tag("前面用辭書形還是"), "前面用辭書形還是")
            self.assertEqual(tag("3時"), "3{{時|じ}}")
            self.assertEqual(tag("{{今日|きょう}}、学校"), "{{今日|きょう}}、{{学校|がっこう}}")
            self.assertEqual(tag("スクール（学校）"), "スクール（学校）")
            self.assertEqual(tag("打、学校"), "打、{{学校|がっこう}}")

    def test_reading_quiz(self):
        self.assertTrue(build.is_reading_quiz("「1本」的唸法？", "いっぽん"))
        self.assertTrue(build.is_reading_quiz("3階", "さんがい"))
        self.assertFalse(build.is_reading_quiz("学校へ＿＿", "いきます"))


class Lint(unittest.TestCase):
    def bad(self, word, *lessons, articles=()):
        out = lint(list(lessons), list(articles))
        self.assertTrue(any(word in x for x in out), "應該要抓到「%s」，實際：%s" % (word, out))

    def test_clean(self):
        ok = example(zh="去學校。（「会話」、来る、ディベート大会）")
        self.assertEqual(lint([lesson(grammar=[{"point": "p", "examples": [ok]}])], []), [])

    def test_rules(self):
        g = lambda **k: lesson(grammar=[dict({"point": "p"}, **k)])
        self.bad("只能寫假名", g(examples=[example(kana="学校へ いきます。")]))
        self.bad("缺 zh", g(examples=[example(zh="")]))
        self.bad("練習題沒有", g(practice=[{"q": "題", "a": "答", 'note:"少空格"': None}]))
        self.bad("例句沒有", g(examples=[example(ch="去學校。")]))
        self.bad("不是繁體", g(examples=[example(zh="去学校。")]))
        self.bad("唸法不同", g(examples=[example(), example(kana="がこうへ いきます。")]))
        self.bad("沒有成對", g(explain="（少一半"))
        self.bad("沒有成對", g(explain="**粗體"))
        self.bad("注音記號", g(explain="{{漢字}}"))
        self.bad("2 個空格", g(practice=[{"q": "＿＿と＿＿", "a": "本"}]))
        self.bad("表頭是 2 格", g(table={"headers": ["a", "b"], "rows": [["1"]]}))
        self.bad("至少要 6 題", lesson(exercises=[]))
        self.bad("YYYY-MM-DD", lesson(date="2026/9/18"))
        self.bad("課代碼重複", lesson(), lesson(_file="u.yaml"))
        self.bad("voice", articles=[{"_file": "a", "title": "t", "body": [example()], "voice": "x"}])
        word = {"jp": "食べます", "kana": "たべます", "zh": "吃"}
        self.bad("不可能是第 I 類", lesson(vocab=[dict(word, _vgroup="I")]))
        self.bad("單字重複", lesson(vocab=[word, word]))

    def test_templates(self):
        """docs/templates 的範本照抄就要能過"""
        build_items = list(build.RUBY_ITEMS)
        try:
            l = build._load_one(ROOT / "docs/templates/lesson.yaml", "文法")
            a = dict(build._safe_yaml(ROOT / "docs/templates/article.yaml"), _file="template.yaml")
            for d, _src in build.RUBY_ITEMS[len(build_items):]:
                self.assertIn(build.ruby_markup(d["jp"], d["kana"])[1], ("ok", "none"), d["jp"])
        finally:
            build.RUBY_ITEMS[:] = build_items
        self.assertEqual(lint([l], [a]), [])


class Speech(unittest.TestCase):
    def line(self, markup, **k):
        return speech.make_line(markup, "sentence", "T 文法1", **k)

    def test_canon(self):
        """寫法不同、聲音一樣的假名要當成一樣"""
        for a, b in (("トウキョウ", "トオキョオ"), ("せんせい", "センセエ"), ("わたしは", "ワタシワ"), ("がっこうへ", "ガッコオエ"), ("ほんを", "ホンオ")):
            self.assertEqual(speech.canon(a), speech.canon(b))
        self.assertNotEqual(speech.canon("おばさん"), speech.canon("おばあさん"))

    def test_voices(self):
        """A 女聲、B 男聲；―換人；→ 前後分開；括號不唸"""
        parts = lambda s: [(p.voice, p.text) for p in self.line(s).parts]
        self.assertEqual(parts("A：はい。　B：いいえ。"), [("f", "はい。"), ("m", "いいえ。")])
        self.assertEqual(parts("いい？―うん。"), [("f", "いい？"), ("m", "うん。")])
        self.assertEqual(parts("{{書|か}}く→{{書|か}}いて（イ音便）"), [("f", "書く"), ("f", "書いて")])
        self.assertIsNone(self.line("漢字"))
        self.assertEqual([(p.text, p.gap) for p in self.line("のむ、かう・いく").parts], [("のむ", 0.0), ("かう", 0.35), ("いく", 0.35)], "列舉要一個一個分開唸")
        self.assertEqual(len(self.line("きのう、うちで、ほんを よみました。").parts), 1, "一般句子的頓號不切開")
        self.assertEqual(speech._item({"jp": "僕です。", "kana": "ぼくです。", "_ruby": "{{僕|ぼく}}です。"}, "sentence", "T").parts[0].voice, "m")

    def test_accent_order(self):
        """越明確的寫法越優先"""
        p = speech.Part("f", "{{日|ひ}}", 0, "")
        keys = ["日", "日|ひ", "T:日", "T:列首:日"]
        for i, k in enumerate(keys):
            with mock.patch.object(speech, "ACCENT", {x: x for x in keys[:i + 1]}):
                self.assertEqual(speech._accent(p, "T 文法1", "列首"), k)

    def test_phrase_rules(self):
        with mock.patch.object(speech, "PHRASE", {"r": speech._rule("*タイ'デス", "*タ'イデス")}):
            self.assertEqual(speech.retone("ミズ'オ/ノミタイ'デス。"), "ミズ'オ/ノミタ'イデス。")
            self.assertEqual(speech.retone("ノミタイ'デスカ"), "ノミタイ'デスカ", "只比對完整的一段")
        for bad in (("ハシ'", "ハナ'"), ("ハシ'", "ハ'シ'")):
            self.assertRaises(SystemExit, speech._rule, *bad)

    def test_rules_settle(self):
        """真正的規則：對錄過的每一句套兩次和套一次結果一樣（規則之間沒有互相打架）"""
        for c in speech.load_index().values():
            once = speech.retone(c.raw or c.reading)
            self.assertEqual(speech.retone(once), once, c.text)

    def test_rephrase(self):
        """改重音只動 ' 和 / 的位置"""
        try:
            import build_audio as ba
        except SystemExit:
            self.skipTest("沒有安裝 numpy")
        mora = lambda t: {"text": t, "vowel": "i" if t == "イ" else "a"}
        ph = [{"moras": [mora(c) for c in "センセイ"], "accent": 3, "pause_mora": None}]
        self.assertEqual(ba.notation(ba.rephrase(ph, "センセエ'")), "センセエ'")
        self.assertEqual(ba.notation(ba.rephrase(ph, "セ'ン/セ'イ")), "セ'ン/セ'イ")
        self.assertRaises(ValueError, ba.rephrase, ph, "ガクセエ'")


if __name__ == "__main__":
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8")
    unittest.main()
