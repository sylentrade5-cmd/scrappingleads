"""Pencarian web GRATIS tanpa API key: SearXNG (bila SEARXNG_URL diisi) atau DuckDuckGo HTML,
diparsing dengan BeautifulSoup.

Contoh:
  python scrapers/free_search.py search --q '"dicari tanah" Sleman' --n 20 --recency m
"""
import argparse
import os
import sys
from urllib.parse import parse_qs, unquote, urlparse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import requests  # noqa: E402
from bs4 import BeautifulSoup  # noqa: E402

from common import UA, emit, fail, polite_pause, warn  # noqa: E402

DDG_DF = {"w": "w", "m": "m", "y": "y"}
SX_RANGE = {"w": "week", "m": "month", "y": "year"}


def clean_ddg_href(href):
    if not href:
        return ""
    if href.startswith("//"):
        href = "https:" + href
    u = urlparse(href)
    if "duckduckgo.com" in u.netloc and u.path.startswith("/l/"):
        q = parse_qs(u.query).get("uddg")
        if q:
            return unquote(q[0])
    return href


def search_searxng(base, q, n, recency):
    params = {"q": q, "format": "json", "language": "id-ID", "safesearch": 0}
    if SX_RANGE.get(recency):
        params["time_range"] = SX_RANGE[recency]
    r = requests.get(base.rstrip("/") + "/search", params=params, headers={"User-Agent": UA}, timeout=25)
    r.raise_for_status()
    out = []
    for it in r.json().get("results", [])[:n]:
        out.append({"title": it.get("title", ""), "url": it.get("url", ""), "snippet": it.get("content", ""),
                    "date": it.get("publishedDate")})
    return out


def search_ddg_html(q, n, recency):
    data = {"q": q, "kl": "id-id"}
    if DDG_DF.get(recency):
        data["df"] = DDG_DF[recency]
    r = requests.post("https://html.duckduckgo.com/html/", data=data,
                      headers={"User-Agent": UA, "Accept-Language": "id,en;q=0.8"}, timeout=25)
    if r.status_code != 200:
        raise RuntimeError(f"DuckDuckGo HTTP {r.status_code}")
    soup = BeautifulSoup(r.text, "lxml")
    out = []
    for res in soup.select("div.result"):
        a = res.select_one("a.result__a")
        if not a:
            continue
        snip = res.select_one(".result__snippet")
        url = clean_ddg_href(a.get("href"))
        if not url or "duckduckgo.com/y.js" in url:  # iklan
            continue
        out.append({"title": a.get_text(" ", strip=True), "url": url,
                    "snippet": snip.get_text(" ", strip=True) if snip else ""})
        if len(out) >= n:
            break
    return out


def search_ddg_lite(q, n, recency):
    data = {"q": q, "kl": "id-id"}
    if DDG_DF.get(recency):
        data["df"] = DDG_DF[recency]
    r = requests.post("https://lite.duckduckgo.com/lite/", data=data, headers={"User-Agent": UA}, timeout=25)
    soup = BeautifulSoup(r.text, "lxml")
    out = []
    links = soup.select("a.result-link")
    snippets = soup.select("td.result-snippet")
    for i, a in enumerate(links[:n]):
        out.append({"title": a.get_text(" ", strip=True), "url": clean_ddg_href(a.get("href")),
                    "snippet": snippets[i].get_text(" ", strip=True) if i < len(snippets) else ""})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["search"])
    ap.add_argument("--q", required=True)
    ap.add_argument("--n", type=int, default=20)
    ap.add_argument("--recency", default="")
    a = ap.parse_args()

    base = os.environ.get("SEARXNG_URL", "").strip()
    results = []
    try:
        if base:
            results = search_searxng(base, a.q, a.n, a.recency)
        else:
            polite_pause(0.8, 1.8)
            results = search_ddg_html(a.q, a.n, a.recency)
            if not results:
                polite_pause(1.0, 2.0)
                results = search_ddg_lite(a.q, a.n, a.recency)
    except Exception as e:  # noqa: BLE001
        fail(f"Pencarian gratis gagal: {e}")
    if not results:
        warn("Pencarian gratis tidak mengembalikan hasil (mungkin dibatasi sementara). Coba lagi nanti atau pasang SearXNG.")
    for r in results:
        emit("item", **r)


if __name__ == "__main__":
    main()
