// Abstraksi mesin pencari web. Urutan otomatis: Serper → Brave → Google CSE → Firecrawl → Gratis.
// "Gratis" = skrip Python open source (DuckDuckGo HTML / SearXNG + BeautifulSoup), tanpa API key.
// Dipakai untuk sosial media, situs Dinas Pariwisata, dan postingan Calon Buyer.
const { fetchJson } = require('./http');
const firecrawl = require('./firecrawl');
const py = require('./py');

// recency: 'w' (7 hari) | 'm' (30 hari) | 'y' (1 tahun) | '' (semua)
const TBS = { w: 'qdr:w', m: 'qdr:m', y: 'qdr:y' };
const BRAVE = { w: 'pw', m: 'pm', y: 'py' };

function available() {
  const out = [];
  if (process.env.SERPER_API_KEY) out.push('serper');
  if (process.env.BRAVE_API_KEY) out.push('brave');
  if (process.env.GOOGLE_CSE_KEY && process.env.GOOGLE_CSE_CX) out.push('gcse');
  if (firecrawl.enabled()) out.push('firecrawl');
  if (py.freeReady()) out.push('free');
  return out;
}
function provider(prefer) {
  const av = available();
  if (prefer && prefer !== 'auto' && av.includes(prefer)) return prefer;
  return av[0] || null;
}

async function webSearch(q, num = 20, { recency = '', prefer } = {}) {
  const p = provider(prefer);
  if (p === 'serper') {
    const r = await fetchJson('https://google.serper.dev/search', {
      method: 'POST',
      headers: { 'X-API-KEY': process.env.SERPER_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ q, gl: 'id', hl: 'id', num, ...(TBS[recency] ? { tbs: TBS[recency] } : {}) }),
    });
    return (r.organic || []).map((o) => ({ title: o.title, url: o.link, date: o.date || null, snippet: [o.snippet, ...(o.sitelinks || []).map((s) => s.title)].join(' ') }));
  }
  if (p === 'brave') {
    const r = await fetchJson(`https://api.search.brave.com/res/v1/web/search?country=id&search_lang=id&count=${Math.min(num, 20)}${BRAVE[recency] ? `&freshness=${BRAVE[recency]}` : ''}&q=${encodeURIComponent(q)}`, {
      headers: { 'X-Subscription-Token': process.env.BRAVE_API_KEY, Accept: 'application/json' },
    });
    return (r.web?.results || []).map((o) => ({ title: o.title, url: o.url, date: o.page_age || o.age || null, snippet: [o.description, ...(o.extra_snippets || [])].join(' ').replace(/<[^>]+>/g, '') }));
  }
  if (p === 'gcse') {
    const out = [];
    const dr = { w: 'd7', m: 'm1', y: 'y1' }[recency];
    for (let start = 1; start <= Math.min(num, 30); start += 10) {
      const r = await fetchJson(`https://www.googleapis.com/customsearch/v1?gl=id&lr=lang_id&key=${process.env.GOOGLE_CSE_KEY}&cx=${process.env.GOOGLE_CSE_CX}&start=${start}${dr ? `&dateRestrict=${dr}` : ''}&q=${encodeURIComponent(q)}`);
      out.push(...(r.items || []).map((o) => ({ title: o.title, url: o.link, snippet: o.snippet })));
      if (!r.queries?.nextPage) break;
    }
    return out;
  }
  if (p === 'firecrawl') {
    const r = await firecrawl.search(q, { limit: Math.min(num, 20), tbs: TBS[recency] });
    return r.map((o) => ({ title: o.title, url: o.url, snippet: o.snippet }));
  }
  if (p === 'free') return py.freeSearch(q, { num, recency });
  throw new Error('Belum ada mesin pencari: isi SERPER_API_KEY / BRAVE_API_KEY / Firecrawl, atau pasang opsi gratis (pip install -r scrapers/requirements.txt).');
}

module.exports = { webSearch, provider, available };
