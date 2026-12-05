"""Render halaman web yang butuh JavaScript dengan Playwright (pengganti gratis Firecrawl
untuk website bisnis / situs dinas yang isinya baru muncul setelah JavaScript berjalan).

  python scrapers/free_render.py render --url https://contoh.id [--url ...]
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import UA, emit, fail, warn  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["render"])
    ap.add_argument("--url", action="append", required=True)
    ap.add_argument("--timeout", type=int, default=25)
    a = ap.parse_args()
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        fail("Playwright belum terpasang")
    with sync_playwright() as pw:
        b = pw.chromium.launch(headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
        ctx = b.new_context(locale="id-ID", user_agent=UA)
        page = ctx.new_page()
        page.route("**/*", lambda r: r.abort() if r.request.resource_type in ("image", "media", "font") else r.continue_())
        for u in a.url[:10]:
            try:
                page.goto(u, wait_until="domcontentloaded", timeout=a.timeout * 1000)
                try:
                    page.wait_for_load_state("networkidle", timeout=8000)
                except Exception:  # noqa: BLE001
                    pass
                links = page.eval_on_selector_all("a[href]", "els => els.map(e => e.href)")
                emit("item", url=page.url, title=page.title(), html=page.content()[:3_000_000], links=links[:500])
            except Exception as e:  # noqa: BLE001
                warn(f"{u}: {e}")
        b.close()


if __name__ == "__main__":
    main()
