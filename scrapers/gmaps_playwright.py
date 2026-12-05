"""Scraper Google Maps GRATIS dengan Playwright (Chromium tanpa layar) + BeautifulSoup.

Perintah:
  search  --q "hotel" --location "Sleman, DI Yogyakarta" --limit 40
  place   --url <link Google Maps> [--url ...]          (link pendek maps.app.goo.gl juga bisa)

Catatan:
- Gratis, tanpa API key, tetapi lebih lambat (±3–6 detik per tempat) dan bisa diminta CAPTCHA
  oleh Google bila dipakai terlalu sering. Gunakan jumlah wajar dan beri jeda antar-pencarian.
- Struktur halaman Google Maps bisa berubah sewaktu-waktu; parser memakai beberapa cara cadangan
  (atribut data-item-id & label aria) agar tetap bekerja.
"""
import argparse
import os
import re
import sys
import time
from urllib.parse import quote_plus

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bs4 import BeautifulSoup  # noqa: E402

from common import UA, emit, fail, polite_pause, progress, warn  # noqa: E402

END_OF_LIST = re.compile(r"(akhir daftar|end of the list)", re.I)
CLOSED_PERM = re.compile(r"(tutup permanen|permanently closed)", re.I)
CLOSED_TEMP = re.compile(r"(tutup sementara|temporarily closed)", re.I)


def to_float(s):
    try:
        return float(str(s).replace(",", ".").strip())
    except (TypeError, ValueError):
        return None


def to_int(s):
    d = re.sub(r"[^\d]", "", str(s or ""))
    return int(d) if d else None


def latlon(url):
    m = re.search(r"!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)", url) or re.search(r"@(-?\d+\.\d+),(-?\d+\.\d+)", url)
    return (float(m.group(1)), float(m.group(2))) if m else (None, None)


def aria_value(soup, prefixes):
    """Cari tombol/link dengan aria-label diawali 'Alamat:' / 'Telepon:' dsb."""
    for el in soup.select("[aria-label]"):
        lab = el.get("aria-label", "").strip()
        for p in prefixes:
            if lab.lower().startswith(p.lower()):
                return lab[len(p):].strip(" :")
    return None


def parse_place(html, url):
    soup = BeautifulSoup(html, "lxml")
    h1 = soup.select_one("h1.DUwDvf") or next((h for h in soup.select("h1") if h.get_text(strip=True) not in ("Hasil", "Results")), None)
    name = h1.get_text(" ", strip=True) if h1 else None

    cat_el = soup.select_one("button.DkEaL") or soup.select_one('button[jsaction*="category"]')
    category = cat_el.get_text(" ", strip=True) if cat_el else None

    addr_el = soup.select_one('[data-item-id="address"]')
    address = (addr_el.get("aria-label") if addr_el else None) or aria_value(soup, ["Alamat:", "Address:"])
    if address:
        address = re.sub(r"^(Alamat|Address):\s*", "", address).strip()

    phone = None
    ph_el = soup.select_one('[data-item-id^="phone:tel:"]')
    if ph_el:
        phone = ph_el.get("data-item-id", "").split("phone:tel:", 1)[-1]
    phone = phone or aria_value(soup, ["Telepon:", "Phone:"])

    web_el = soup.select_one('a[data-item-id="authority"]')
    website = web_el.get("href") if web_el else None
    if not website:
        w = aria_value(soup, ["Situs Web:", "Website:"])
        website = ("https://" + w) if w and not w.startswith("http") else w

    rating = reviews = None
    r_el = soup.select_one('div.F7nice span[aria-hidden="true"]')
    if r_el:
        rating = to_float(r_el.get_text(strip=True))
    rv_el = soup.select_one('div.F7nice span[aria-label]')
    if rv_el:
        reviews = to_int(rv_el.get("aria-label"))
    if rating is None:
        m = re.search(r"([1-5][.,]\d)\s*bintang|([1-5][.,]\d)\s*stars", html, re.I)
        if m:
            rating = to_float(m.group(1) or m.group(2))

    hours = []
    for tr in soup.select("table tr"):
        tds = tr.find_all("td")
        if len(tds) >= 2:
            day = tds[0].get_text(" ", strip=True)
            val = tds[1].get("aria-label") or tds[1].get_text(" ", strip=True)
            if day and val and len(day) < 20:
                hours.append(f"{day}: {val}")

    plus = soup.select_one('[data-item-id="oloc"]')
    text = soup.get_text(" ", strip=True)[:20000]
    lat, lon = latlon(url)
    return {
        "name": name, "category": category, "address": address, "phone": phone, "website": website,
        "rating": rating, "reviews": reviews, "lat": lat, "lon": lon, "url": url,
        "plusCode": plus.get("aria-label") if plus else None,
        "hours": "; ".join(hours[:7]) or None,
        "closed": "permanent" if CLOSED_PERM.search(text) else ("temporary" if CLOSED_TEMP.search(text) else None),
    }


class Maps:
    def __init__(self, pw):
        self.browser = pw.chromium.launch(headless=True, args=["--no-sandbox", "--disable-dev-shm-usage", "--lang=id-ID"])
        self.ctx = self.browser.new_context(locale="id-ID", user_agent=UA, viewport={"width": 1280, "height": 900},
                                            timezone_id="Asia/Jakarta")
        self.page = self.ctx.new_page()
        self.page.set_default_timeout(25000)
        # Hemat bandwidth: lewati gambar, video & font
        self.page.route("**/*", lambda r: r.abort() if r.request.resource_type in ("image", "media", "font") else r.continue_())

    def close(self):
        self.browser.close()

    def guard(self):
        p = self.page
        if "consent.google" in p.url:
            for label in ("Terima semua", "Accept all", "Setuju", "I agree"):
                btn = p.get_by_role("button", name=label)
                if btn.count():
                    btn.first.click()
                    p.wait_for_load_state("domcontentloaded")
                    break
        if "/sorry/" in p.url:
            fail("Google meminta verifikasi CAPTCHA (terlalu banyak permintaan). Tunggu beberapa saat atau kurangi jumlah tempat.", 3)

    def place(self, url):
        p = self.page
        p.goto(url, wait_until="domcontentloaded")
        self.guard()
        try:
            p.wait_for_selector("h1", timeout=20000)
        except Exception:  # noqa: BLE001
            raise RuntimeError("halaman tempat tidak termuat")
        # tunggu panel detail (alamat/telepon) muncul, maks. ±4 dtk
        for _ in range(8):
            if p.locator('[data-item-id="address"], [data-item-id^="phone:tel:"]').count():
                break
            time.sleep(0.5)
        return parse_place(p.content(), p.url)

    def search(self, query, limit):
        p = self.page
        base = os.environ.get("GMAPS_SEARCH_URL", "https://www.google.com/maps/search/{q}?hl=id")  # dapat diganti untuk pengujian
        p.goto(base.replace("{q}", quote_plus(query)), wait_until="domcontentloaded")
        self.guard()
        try:
            p.wait_for_selector('div[role="feed"]', timeout=20000)
        except Exception:  # noqa: BLE001
            if "/maps/place/" in p.url:  # langsung membuka satu tempat
                return [p.url]
            fail("Tidak ada hasil di Google Maps untuk pencarian ini.", 2)
        links, stale = [], 0
        feed = p.locator('div[role="feed"]').first
        while len(links) < limit and stale < 6:
            hrefs = p.eval_on_selector_all('div[role="feed"] a[href*="/maps/place/"]', "els => els.map(e => e.href)")
            before = len(links)
            for h in hrefs:
                if h not in links:
                    links.append(h)
            stale = stale + 1 if len(links) == before else 0
            if END_OF_LIST.search(feed.inner_text()[-400:] if feed.count() else ""):
                break
            feed.evaluate("el => el.scrollBy(0, el.scrollHeight)")
            time.sleep(1.6)
            progress(f"Memuat daftar Google Maps… {len(links)} tempat")
        return links[:limit]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["search", "place"])
    ap.add_argument("--q", default="")
    ap.add_argument("--location", default="")
    ap.add_argument("--limit", type=int, default=40)
    ap.add_argument("--url", action="append", default=[])
    a = ap.parse_args()
    limit = max(1, min(a.limit, 120))

    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        fail("Playwright belum terpasang: pip install -r scrapers/requirements.txt && python -m playwright install --with-deps chromium")

    with sync_playwright() as pw:
        try:
            m = Maps(pw)
        except Exception as e:  # noqa: BLE001
            fail(f"Chromium tidak bisa dijalankan: {e}. Jalankan: python -m playwright install --with-deps chromium")
        try:
            urls = a.url if a.cmd == "place" else m.search(f"{a.q} {a.location}".strip(), limit)
            progress(f"{len(urls)} tempat akan dibaca detailnya")
            for i, u in enumerate(urls, 1):
                try:
                    d = m.place(u)
                    if d.get("name"):
                        emit("item", **d, index=i - 1)
                    else:
                        warn(f"Tempat {i}: nama tidak terbaca")
                except SystemExit:
                    raise
                except Exception as e:  # noqa: BLE001
                    warn(f"Tempat {i}: {e}")
                if i % 5 == 0:
                    progress(f"Detail {i}/{len(urls)} tempat")
                polite_pause(0.8, 2.0)
        finally:
            m.close()


if __name__ == "__main__":
    main()
