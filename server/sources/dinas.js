// Sumber: Website Dinas Pariwisata / portal pemerintah daerah (*.go.id) & portal wisata resmi.
// URL bisa diisi manual di aplikasi, dan/atau ditemukan otomatis lewat API pencarian.
// Crawler menghormati robots.txt, membaca tabel/daftar yang memuat nomor telepon.
const cheerio = require('cheerio');
const { fetchText, allowedByRobots, limiter, sleep } = require('../lib/http');
const { webSearch, provider } = require('../lib/websearch');
const firecrawl = require('../lib/firecrawl');
const { fromJson } = require('./firecrawl');
const { confirmWa, makeLead, extractEmails, extractSocials } = require('../lib/lead');
const { extractPhones, extractWaLinks } = require('../lib/phone');
const CATEGORIES = require('../data/categories');

const RELEVANT_LINK = /(daftar|direktori|directory|akomodasi|hotel|homestay|penginapan|kuliner|restoran|rumah-makan|cafe|biro|travel|usaha|pelaku|data-|industri|pondok|wisata)/i;
const ADDRESS_HINT = /\b(jl\.?|jln\.?|jalan|gg\.?|gang|dusun|dsn\.?|desa|kel\.?|kec\.?|rt\s?\d|rw\s?\d|no\.?\s?\d)/i;

function cellText($, el) { return $(el).text().replace(/\s+/g, ' ').trim(); }

function guessName(cells) {
  for (const c of cells) {
    if (!c || c.length < 3 || c.length > 90) continue;
    if (/^\d+\.?$/.test(c)) continue;               // kolom nomor urut
    if (extractPhones(c).length && c.replace(/[\d\s()+.-]/g, '').length < 4) continue;
    if (ADDRESS_HINT.test(c) && c.length > 25) continue;
    if (/@/.test(c)) continue;
    return c.replace(/^\d+[.)]\s*/, '');
  }
  return null;
}

// Ekstrak lead dari satu halaman HTML (diekspor untuk pengujian).
function parsePage(html, url, ctx) {
  const $ = cheerio.load(html);
  $('script,style,noscript,nav,footer,header').remove();
  const leads = [];
  const push = (cells, rawHtml) => {
    const text = cells.join(' | ');
    const wa = extractWaLinks(rawHtml || '');
    const phones = [...wa, ...extractPhones(text)];
    if (!phones.length) return;
    const name = guessName(cells);
    if (!name) return;
    const address = cells.find((c) => ADDRESS_HINT.test(c) && c !== name && c.length > 8) || '';
    const socials = extractSocials(rawHtml || '');
    const lead = makeLead({
      name, category: ctx.category, phones, emails: extractEmails(text),
      address: address.replace(/\s*(telp|telepon|hp|wa)[^|]*$/i, '').slice(0, 200),
      city: ctx.city, province: ctx.province, ...socials,
      sources: ['Dinas Pariwisata'], sourceUrls: [url],
    });
    if (wa.length) confirmWa(lead, wa[0]);
    leads.push(lead);
  };
  // 1) Tabel
  $('table tr').each((_, tr) => {
    const cells = $(tr).find('td,th').map((__, td) => cellText($, td)).get();
    if (cells.length >= 2) push(cells, $.html(tr));
  });
  // 2) Kartu/daftar (li, article, div blok kecil, paragraf)
  if (leads.length < 3) {
    $('li, article, .card, .item, .listing, .entry, p').each((_, el) => {
      const t = cellText($, el);
      if (t.length < 12 || t.length > 600) return;
      if (!extractPhones(t).length) return;
      const title = cellText($, $(el).find('h1,h2,h3,h4,h5,strong,b').first()) || '';
      const parts = [title, ...t.split(/\s*(?:\n|\||;|•|·| - )\s*/)].filter(Boolean);
      push(parts, $.html(el));
    });
  }
  // Link relevan untuk crawl lanjutan
  const links = new Set();
  const origin = new URL(url).origin;
  $('a[href]').each((_, a) => {
    try {
      const href = new URL($(a).attr('href'), url);
      if (href.origin !== origin || /\.(pdf|jpg|png|zip|docx?|xlsx?)$/i.test(href.pathname)) return;
      if (RELEVANT_LINK.test(href.pathname + ' ' + $(a).text())) links.add(href.href.split('#')[0]);
    } catch { /* abaikan */ }
  });
  return { leads, links: [...links] };
}

async function search({ category, province, city, keyword, dinasUrls = [], maxPages = 25 }, emit) {
  const cat = CATEGORIES[category];
  const where = city || province;
  const seeds = new Set(dinasUrls.filter(Boolean));
  if (provider()) {
    const kw = keyword || cat.keywords[0];
    const qs = [
      `site:go.id daftar ${kw} ${where}`,
      `dinas pariwisata ${where} daftar ${kw} telepon`,
      `direktori ${kw} ${where} alamat telepon site:go.id`,
    ];
    for (const q of qs) {
      emit({ type: 'progress', source: 'dinas', message: `Dinas Pariwisata: mencari "${q}"` });
      try {
        const res = await webSearch(q, 10);
        res.filter((r) => !/\.pdf($|\?)/i.test(r.url)).slice(0, 6).forEach((r) => seeds.add(r.url));
      } catch (e) { emit({ type: 'warn', source: 'dinas', message: e.message }); break; }
    }
  }
  if (!seeds.size) {
    emit({ type: 'warn', source: 'dinas', message: 'Dinas Pariwisata: tambahkan URL situs dinas di menu Sumber Data, atau aktifkan API pencarian.' });
    return [];
  }
  const visited = new Set();
  const queue = [...seeds].map((u) => ({ url: u, depth: 0 }));
  const leads = [];
  const run = limiter(3);
  while (queue.length && visited.size < maxPages) {
    const batch = queue.splice(0, 3).filter((q) => !visited.has(q.url));
    await Promise.all(batch.map(({ url, depth }) => run(async () => {
      visited.add(url);
      if (!(await allowedByRobots(url))) { emit({ type: 'warn', source: 'dinas', message: `Dilewati (robots.txt): ${url}` }); return; }
      try {
        emit({ type: 'progress', source: 'dinas', message: `Membaca ${new URL(url).host}${new URL(url).pathname.slice(0, 50)}` });
        let html = '';
        try {
          const r = await fetchText(url, { timeout: 15000, maxBytes: 3_000_000 });
          if (r.ok && /html/i.test(r.type)) html = r.text;
        } catch { /* coba Firecrawl */ }
        let { leads: found, links } = html ? parsePage(html, url, { category, province, city }) : { leads: [], links: [] };
        // Halaman diblokir, dirender JavaScript, atau formatnya tidak terbaca: gunakan Firecrawl
        if (!found.length && firecrawl.enabled() && depth === 0) {
          try {
            const ai = process.env.FIRECRAWL_AI === '1';
            emit({ type: 'progress', source: 'dinas', message: `Firecrawl membaca ${new URL(url).host}${ai ? ' (AI)' : ''}…` });
            const f = await firecrawl.scrape(url, { html: !ai, ai });
            if (ai && f.json?.businesses?.length) found = fromJson(f.json, { category, province, city }, url).map((l) => { l.sources = ['Dinas Pariwisata', 'Firecrawl']; return l; });
            else if (f.html) ({ leads: found, links } = parsePage(f.html, url, { category, province, city }));
          } catch (e) { emit({ type: 'warn', source: 'dinas', message: `Firecrawl: ${e.message}` }); }
        }
        if (!html && !found.length) return;
        leads.push(...found);
        if (depth < 1) links.slice(0, 8).forEach((l) => { if (!visited.has(l)) queue.push({ url: l, depth: depth + 1 }); });
        await sleep(400);
      } catch (e) { emit({ type: 'warn', source: 'dinas', message: `${url}: ${e.message}` }); }
    })));
  }
  emit({ type: 'progress', source: 'dinas', message: `Dinas Pariwisata: ${leads.length} usaha dari ${visited.size} halaman` });
  return leads;
}

module.exports = { search, parsePage, id: 'dinas', label: 'Dinas Pariwisata', enabled: () => true };
