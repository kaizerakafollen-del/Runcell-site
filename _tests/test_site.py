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
# Тот же сайт с merch_open: true.
OPEN = Path(os.environ.get("OPEN_DIR", "_site_open"))
REPO = Path(__file__).resolve().parent.parent
APP_ID = "6789668249"
APP_URL = f"https://apps.apple.com/app/id{APP_ID}"
LEGAL = {"privacy-policy.en.html", "privacy-policy.ru.html",
         "terms-of-service.en.html", "terms-of-service.ru.html"}

NOINDEX = {"404.html", "merch.html", "ru/merch.html"}


def pages(root=SITE):
    for p in sorted(root.rglob("*.html")):
        if p.name == "investors.html":  # отдельная страница со своим шаблоном
            continue
        yield p.relative_to(root).as_posix(), p.read_text(encoding="utf-8")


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


class MerchClosed(unittest.TestCase):
    """merch_open: false — раздел виден в меню, но недоступен."""

    def test_menu_shows_soon_without_link(self):
        for name, html in pages():
            with self.subTest(page=name):
                self.assertRegex(html, r'<span class="nav-soon">(Мерч|Merch) <small>soon</small></span>')
                # Переключатель языка на самой /merch не в счёт.
                self.assertNotRegex(html, r'href="(/ru)?/merch"(?! hreflang)')

    def test_direct_page_has_no_products_or_form(self):
        for path in ("merch.html", "ru/merch.html"):
            with self.subTest(page=path):
                html = (SITE / path).read_text(encoding="utf-8")
                self.assertIn('content="noindex"', html)
                self.assertNotRegex(html, r"<form|assets/merch/|merch\.js")
        self.assertNotIn("/merch<", (SITE / "sitemap.xml").read_text(encoding="utf-8"))

    def test_privacy_policy_without_requests(self):
        for lang, word in (("ru", "заявк"), ("en", "merch request")):
            html = (SITE / f"privacy-policy.{lang}.html").read_text(encoding="utf-8").lower()
            self.assertNotIn(word, html)
            opened = (OPEN / f"privacy-policy.{lang}.html").read_text(encoding="utf-8").lower()
            self.assertIn(word, opened)


class MerchPage(unittest.TestCase):
    """merch_open: true — футболки и форма."""
    CASES = {
        "merch.html": ("en", "Runcell running tees"),
        "ru/merch.html": ("ru", "Беговые футболки Runcell"),
    }

    def test_products_with_photos(self):
        for path, (_, headline) in self.CASES.items():
            with self.subTest(page=path):
                html = (OPEN / path).read_text(encoding="utf-8")
                self.assertIn(headline, html)
                self.assertNotIn("COMING SOON", html)
                self.assertEqual(html.count('<article class="tee"'), 2)
                photos = set(re.findall(r'"(/assets/merch/tee-[^"]+)"', html))
                self.assertEqual(len(photos), 6)
                for photo in photos:
                    self.assertTrue((OPEN / photo.lstrip("/")).exists(), photo)
                # Корзины и оплаты нет.
                self.assertNotRegex(html.lower(), r"cart|checkout|корзин")

    def test_request_form(self):
        for path, (lang, _) in self.CASES.items():
            with self.subTest(page=path):
                html = (OPEN / path).read_text(encoding="utf-8")
                form = re.search(r'<form class="request-form".*?</form>', html, re.S).group(0)
                # Без JS форма открывает письмо на поддержку.
                self.assertIn('action="mailto:', form)
                self.assertIn('data-api="https://', form)
                self.assertIn(f'data-lang="{lang}"', form)
                for name in ("product", "size", "quantity", "name", "contact", "consent"):
                    self.assertRegex(form, rf'<input[^>]*name="{name}"[^>]*required')
                self.assertIn(f'href="/privacy-policy.{lang}"', form)
                # Согласие покупатель ставит сам.
                self.assertNotRegex(form, r'name="consent"[^>]*checked')
                for label in re.findall(r'<label for="([^"]+)"', form):
                    self.assertIn(f'id="{label}"', form)

    def test_menu_and_footer_link_to_merch(self):
        for name, html in pages(OPEN):
            with self.subTest(page=name):
                prefix = "/ru" if name.startswith("ru/") or name.endswith(".ru.html") else ""
                self.assertGreaterEqual(html.count(f'href="{prefix}/merch"'), 2)

    def test_menu_highlights_merch(self):
        html = (OPEN / "merch.html").read_text(encoding="utf-8")
        self.assertIn('href="/merch" aria-current="page"', html)


class Seo(unittest.TestCase):
    """Поиск: у каждой страницы свои заголовок и описание, верные адреса."""
    BASE = "https://runcell.online"

    def url(self, name):
        if name.endswith("index.html"):
            return f"{self.BASE}/{name[:-len('index.html')]}"
        return f"{self.BASE}/{name[:-len('.html')]}"

    def test_head_of_every_page(self):
        titles, descriptions = set(), set()
        for name, html in pages():
            with self.subTest(page=name):
                self.assertEqual(html.count("<h1"), 1)
                title = re.search(r"<title>([^<]+)</title>", html).group(1)
                description = re.search(r'<meta name="description" content="([^"]+)">', html).group(1)
                self.assertIn("Runcell", title)
                self.assertNotIn(title, titles)
                self.assertNotIn(description, descriptions)
                titles.add(title)
                descriptions.add(description)
                if name in NOINDEX:
                    self.assertIn('<meta name="robots" content="noindex">', html)
                    self.assertNotIn('rel="canonical"', html)
                    continue
                self.assertTrue(20 <= len(title) <= 66, title)
                self.assertTrue(60 <= len(description) <= 170, description)
                self.assertIn(f'<link rel="canonical" href="{self.url(name)}">', html)
                for lang in ("en", "ru", "x-default"):
                    self.assertIn(f'hreflang="{lang}" href="{self.BASE}/', html)

    def test_preview_images_exist(self):
        for name, html in pages():
            with self.subTest(page=name):
                image = re.search(r'property="og:image" content="([^"]+)"', html).group(1)
                self.assertTrue((SITE / image.removeprefix(self.BASE + "/")).exists(), image)

    def test_structured_data_is_valid_json(self):
        types = {}
        for name, html in pages():
            for raw in re.findall(r'<script type="application/ld\+json">(.*?)</script>', html, re.S):
                with self.subTest(page=name):
                    data = json.loads(raw)
                    types.setdefault(name, []).extend(x["@type"] for x in data.get("@graph", [data]))
        self.assertIn("MobileApplication", types["index.html"])
        self.assertIn("FAQPage", types["ru/help.html"])
        self.assertIn("BreadcrumbList", types["events.html"])

    def test_sitemap_lists_every_indexed_page(self):
        import xml.etree.ElementTree as ET
        ns = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
        root = ET.fromstring((SITE / "sitemap.xml").read_text(encoding="utf-8"))
        listed = [u.find(f"{ns}loc").text for u in root]
        expected = {self.url(name) for name, _ in pages() if name not in NOINDEX}
        self.assertEqual(len(listed), len(set(listed)))
        self.assertEqual(set(listed), expected)
        self.assertIn(f"Sitemap: {self.BASE}/sitemap.xml", (SITE / "robots.txt").read_text())

    def test_images_have_alt(self):
        for name, html in pages():
            with self.subTest(page=name):
                for tag in re.findall(r"<img\b[^>]*>", html):
                    self.assertIn(" alt=", tag)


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


class EventsVideo(unittest.TestCase):
    def test_video_and_links(self):
        for name in ("index.html", "ru/index.html"):
            with self.subTest(page=name):
                html = (SITE / name).read_text(encoding="utf-8")
                events = html[html.index('id="events"'):]
                events = events[:events.index("</section>")]
                self.assertIn("/help#events", events)
                files = re.findall(r'(?:poster|data-wide|data-phone)="/([^"]+)"', events)
                self.assertEqual(len(files), 3)
                for path in files:
                    self.assertTrue((SITE / path).exists(), path)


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
                self.assertEqual(sync.count('class="sync-item'), len(models))
                self.assertIn('class="sync-heart"', sync)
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
