"""Проверки собранного сайта: ссылки на приложение и страница /merch.

Запуск: _tests/run.sh (соберёт сайт в /tmp и прогонит проверки) или
    SITE_DIR=_site python3 -m unittest discover -s _tests

Папка начинается с «_», поэтому Jekyll её не публикует.
"""
import os
import json
import re
import unittest
from pathlib import Path

SITE = Path(os.environ.get("SITE_DIR", "_site"))
REPO = Path(__file__).resolve().parent.parent
APP_ID = "6789668249"
APP_URL = f"https://apps.apple.com/app/id{APP_ID}"
LEGAL = {"privacy-policy.en.html", "privacy-policy.ru.html",
         "terms-of-service.en.html", "terms-of-service.ru.html"}


def pages():
    for p in sorted(SITE.rglob("*.html")):
        if p.name == "investors.html":  # отдельная страница со своим шаблоном
            continue
        yield p.relative_to(SITE).as_posix(), p.read_text(encoding="utf-8")


class AppLinks(unittest.TestCase):
    def test_site_is_built(self):
        self.assertTrue((SITE / "index.html").exists(), f"нет сборки в {SITE}")

    def test_every_page_links_to_app_store(self):
        for name, html in pages():
            with self.subTest(page=name):
                self.assertIn(f'href="{APP_URL}"', html)
                self.assertIn(f'content="app-id={APP_ID}"', html)  # умный баннер Safari

    def test_only_known_store_links(self):
        for name, html in pages():
            with self.subTest(page=name):
                links = set(re.findall(r'href="(https://apps\.apple\.com[^"]*)"', html))
                self.assertEqual(links, {APP_URL})
                # В Google Play приложения нет — ссылки быть не должно.
                self.assertNotIn("play.google.com", html)

    def test_mobile_bar_on_inner_pages_not_on_legal(self):
        for name, html in pages():
            with self.subTest(page=name):
                has_bar = "sticky-cta" in html
                self.assertEqual(has_bar, name not in LEGAL)

    def test_events_js_uses_same_link(self):
        js = (REPO / "assets/js/site.js").read_text(encoding="utf-8")
        self.assertIn(APP_URL, js)


class MerchPage(unittest.TestCase):
    CASES = {
        "merch.html": ("en", "https://runcell.online/merch", "Our merchandise is coming soon."),
        "ru/merch.html": ("ru", "https://runcell.online/ru/merch", "Наш мерч скоро появится."),
    }

    def test_pages_exist_with_seo(self):
        for path, (lang, canonical, headline) in self.CASES.items():
            with self.subTest(page=path):
                html = (SITE / path).read_text(encoding="utf-8")
                self.assertIn(f'<html lang="{lang}">', html)
                self.assertRegex(html, r"<title>[^<]*Runcell</title>")
                self.assertRegex(html, r'<meta name="description" content="[^"]{50,}">')
                self.assertIn(f'<link rel="canonical" href="{canonical}">', html)
                self.assertIn('hreflang="en" href="https://runcell.online/merch"', html)
                self.assertIn('hreflang="ru" href="https://runcell.online/ru/merch"', html)
                self.assertIn("COMING SOON", html)
                self.assertIn(headline, html)
                self.assertEqual(html.count('class="card merch-card merch-card--soon"'), 4)
                # Корзины и оплаты пока нет.
                self.assertNotRegex(html.lower(), r"cart|checkout|корзин")

    def test_menu_and_footer_link_to_merch(self):
        for name, html in pages():
            with self.subTest(page=name):
                prefix = "/ru" if name.startswith("ru/") or name.endswith(".ru.html") else ""
                self.assertGreaterEqual(html.count(f'href="{prefix}/merch"'), 2)

    def test_menu_highlights_merch(self):
        html = (SITE / "merch.html").read_text(encoding="utf-8")
        self.assertIn('href="/merch" aria-current="page"', html)


class FilmRun(unittest.TestCase):
    def test_run_on_home_with_fallback(self):
        for name, h1 in (("index.html", "Your city is a board"), ("ru/index.html", "Твой город — игровое поле")):
            with self.subTest(page=name):
                html = (SITE / name).read_text(encoding="utf-8")
                self.assertEqual(html.count("<h1"), 1)
                self.assertIn(h1, html)
                self.assertEqual(html.count('<article class="run-chapter'), 4)
                # Блок оживает только с JS, иначе остаётся обычным текстом.
                self.assertIn('<section class="run" id="run"', html)
                self.assertIn("/assets/js/film.js", html)

    def test_css_files_exist(self):
        css = (REPO / "assets/css/runcell.css").read_text(encoding="utf-8")
        for path in re.findall(r'url\("(/[^"]+)"\)', css):
            self.assertTrue((SITE / path.lstrip("/")).exists(), path)


class PhoneDemo(unittest.TestCase):
    def test_every_frame_exists(self):
        for name, lang in (("index.html", "en"), ("ru/index.html", "ru")):
            html = (SITE / name).read_text(encoding="utf-8")
            data = re.search(r'id="phone-data">(.*?)</script>', html, re.S).group(1)
            scenes = json.loads(data)
            self.assertEqual(html.count("data-step="), len(scenes))
            for frame in (f for scene in scenes for f in scene):
                with self.subTest(page=name, frame=frame["src"]):
                    self.assertIn(lang, frame["src"])
                    self.assertTrue((SITE / "shots" / (frame["src"] + ".webp")).exists())


class ClansScene(unittest.TestCase):
    def test_scene_in_events_block(self):
        for name in ("index.html", "ru/index.html"):
            with self.subTest(page=name):
                html = (SITE / name).read_text(encoding="utf-8")
                events = html[html.index('id="events"'):]
                events = events[:events.index("</section>")]
                self.assertLess(events.index("/help#events"), events.index('class="clans"'))
                self.assertIn("openstreetmap.org/copyright", events)
                text = json.loads(re.search(r'id="clans-text">(.*?)</script>', events, re.S).group(1))
                self.assertEqual(len(text["steps"]), 5)
                self.assertTrue(all(text.values()))

    def test_city_data(self):
        city = json.loads((SITE / "assets/clans/city.json").read_text())
        self.assertGreater(len(city["buildings"]), 5000)
        for cell, top, low, color, *_ in city["buildings"]:
            self.assertTrue(0 <= cell < 46 and 0 <= low < top <= 5000 and color < len(city["colors"]))
        self.assertTrue((SITE / "assets/clans/map.webp").exists())


class WatchModels(unittest.TestCase):
    def test_every_watch_has_model_and_card(self):
        scene = (SITE / "assets/js/watches-scene.js").read_text(encoding="utf-8")
        for name in ("index.html", "ru/index.html"):
            with self.subTest(page=name):
                html = (SITE / name).read_text(encoding="utf-8")
                sync = html[html.index('id="sync"'):]
                sync = sync[:sync.index("</section>")]
                models = json.loads(re.search(r'id="sync-data">(.*?)</script>', sync, re.S).group(1))["models"]
                self.assertEqual(models, ["apple", "garmin", "coros", "suunto", "polar", "samsung"])
                self.assertEqual(sync.count('class="sync-dot"'), len(models))
                self.assertEqual(sync.count('class="sync-item'), len(models) + 1)
                self.assertEqual(sync.count("is-soon"), 4)
                for model in models:
                    self.assertIn(f"  {model}: {{ box", scene)


class HelpAndCompare(unittest.TestCase):
    def test_faq_and_community_on_help(self):
        for path in ("help.html", "ru/help.html"):
            with self.subTest(page=path):
                html = (SITE / path).read_text(encoding="utf-8")
                self.assertIn('id="faq"', html)
                self.assertEqual(html.count("<summary>"), html.count("</summary>"))
                self.assertGreaterEqual(html.count('class="card"><summary>'), 7)
                self.assertIn('id="community"', html)
                self.assertIn("mailto:runcell.support@gmail.com", html)
                for url in ("t.me/Runcell", "tiktok.com/@runcell_official", "instagram.com/runcell_official", "youtube.com/@runcell_official"):
                    self.assertIn(url, html)


if __name__ == "__main__":
    unittest.main()
