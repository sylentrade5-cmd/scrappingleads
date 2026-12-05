// Sumber: Sosial media (Instagram, Threads, Facebook, TikTok) + direktori (Tripadvisor, Traveloka, dll.)
// Ditemukan lewat API pencarian web (indeks publik). Nomor WA diambil dari bio/snippet yang
// terindeks, tanpa login atau scraping langsung platform (yang dilarang ToS platform).
const { webSearch, provider } = require('../lib/websearch');
const { confirmWa, makeLead, extractEmails } = require('../lib/lead');
const { extractPhones, extractWaLinks } = require('../lib/phone');
const CATEGORIES = require('../data/categories');

const PLATFORMS = {
  instagram: { site: 'instagram.com', label: 'Instagram' },
  threads: { site: 'threads.net', label: 'Threads' },
  facebook: { site: 'facebook.com', label: 'Facebook' },
  tiktok: { site: 'tiktok.com', label: 'TikTok' },
  tripadvisor: { site: 'tripadvisor.co.id', label: 'Tripadvisor' },
};

function cleanTitle(title, platform) {
  let t = String(title || '');
  t = t.replace(/\s*[•|·–-]\s*(Instagram|Threads|Facebook|TikTok).*$/i, '')
    .replace(/\s*on (Instagram|Threads|TikTok).*$/i, '')
    .replace(/\(@[^)]+\)/, '')
    .replace(/^@\S+\s*/, '')
    .replace(/\s*\|\s*Facebook$/i, '')
    .replace(/\s*-\s*Ulasan.*$/i, '')
    .replace(/\s*\(.*?Ulasan.*?\)/i, '')
    .replace(/'s profile.*$/i, '')
    .trim();
  return t;
}

function handleFrom(url, platform) {
  try {
    const u = new URL(url);
    const seg = u.pathname.split('/').filter(Boolean);
    if (platform === 'instagram' && seg[0] && !['p', 'reel', 'explore', 'stories'].includes(seg[0])) return `https://www.instagram.com/${seg[0]}`;
    if (platform === 'threads' && seg[0]?.startsWith('@')) return `https://www.threads.net/${seg[0]}`;
    if (platform === 'tiktok' && seg[0]?.startsWith('@')) return `https://www.tiktok.com/${seg[0]}`;
    if (platform === 'facebook' && seg[0]) return `https://www.facebook.com/${seg[0]}`;
    if (platform === 'tripadvisor') return url;
  } catch { /* abaikan */ }
  return null;
}

async function search({ category, province, city, keyword, platforms }, emit) {
  const cat = CATEGORIES[category];
  const where = city || province;
  const kw = keyword || cat.keywords[0];
  const list = (platforms && platforms.length ? platforms : Object.keys(PLATFORMS)).filter((p) => PLATFORMS[p]);
  const leads = [];
  for (const p of list) {
    const { site, label } = PLATFORMS[p];
    const queries = p === 'tripadvisor'
      ? [`site:${site} ${kw} ${where}`]
      : [`site:${site} ${kw} ${where} whatsapp`, `site:${site} ${kw} ${where} "wa.me" OR "08"`, `site:${site} ${kw} ${where} reservasi`];
    for (const q of queries) {
      emit({ type: 'progress', source: 'social', message: `${label}: ${q}` });
      let results = [];
      try { results = await webSearch(q, 20); } catch (e) { emit({ type: 'warn', source: 'social', message: `${label}: ${e.message}` }); break; }
      for (const r of results) {
        const text = `${r.title} ${r.snippet}`;
        const wa = extractWaLinks(text);
        const phones = [...wa, ...extractPhones(text)];
        // Platform sebenarnya dari URL hasil (mesin pencari kadang mengembalikan situs lain)
        const host = (() => { try { return new URL(r.url).hostname; } catch { return ''; } })();
        const actual = Object.keys(PLATFORMS).find((k) => host.includes(PLATFORMS[k].site.split('.')[0])) || null;
        const profile = actual ? handleFrom(r.url, actual) : null;
        const name = cleanTitle(r.title, actual || p);
        if (!name || name.length < 3) continue;
        if (!phones.length && !profile) continue;
        const lead = makeLead({
          name,
          category,
          phones,
          emails: extractEmails(text),
          city, province,
          description: r.snippet?.slice(0, 280) || '',
          ...(actual ? { [actual]: profile || r.url } : { website: r.url }),
          sources: [actual ? PLATFORMS[actual].label : label],
          sourceUrls: [r.url],
        });
        if (wa.length) confirmWa(lead, wa[0]);
        else if (/whatsapp|\bwa\b|wa\.me/i.test(text) && lead.whatsapp) confirmWa(lead, lead.whatsapp);
        leads.push(lead);
      }
    }
  }
  emit({ type: 'progress', source: 'social', message: `Sosial media: ${leads.length} profil ditemukan` });
  return leads;
}

module.exports = { search, id: 'social', label: 'Sosial Media', enabled: () => !!provider(), PLATFORMS };
