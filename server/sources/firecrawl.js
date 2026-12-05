// Sumber: Firecrawl — cari halaman bisnis, direktori & situs dinas pariwisata, lalu baca isinya
// (termasuk situs yang dirender JavaScript) dalam satu langkah. Mode AI (FIRECRAWL_AI=1)
// mengekstrak daftar bisnis terstruktur dari halaman direktori berisi banyak usaha.
const fc = require('../lib/firecrawl');
const { confirmWa, makeLead, extractEmails, extractSocials } = require('../lib/lead');
const { extractPhones, extractWaLinks, normalize } = require('../lib/phone');
const CATEGORIES = require('../data/categories');

const SOCIAL_HOST = /(instagram|facebook|tiktok|threads|twitter|x\.com|youtube|linkedin)\./i;
const OTA_HOST = /(booking\.com|agoda|traveloka|tiket\.com|airbnb|expedia|trip\.com|pegipegi|hotels\.com)/i;

function queriesFor(cat, kw, where) {
  return [
    `${kw} ${where} kontak whatsapp`,
    `${kw} di ${where} reservasi telepon alamat`,
    `daftar ${kw} ${where} alamat telepon`,
    `site:go.id daftar ${kw} ${where}`,
  ];
}

function cleanName(title) {
  return String(title || '')
    .split(/\s[|–—-]\s|\s·\s/)[0]
    .replace(/^(home|beranda|welcome to|selamat datang di)\s*[:|-]?\s*/i, '')
    .replace(/\s*(official (website|site)|situs resmi)$/i, '')
    .trim();
}

function fromJson(json, ctx, url) {
  const list = Array.isArray(json?.businesses) ? json.businesses : [];
  return list.filter((b) => b && b.name && b.name.length >= 3).map((b) => {
    const wa = normalize(b.whatsapp);
    const lead = makeLead({
      name: b.name, category: ctx.category,
      phones: [b.whatsapp, ...String(b.phone || '').split(/[,/;]| atau /)].filter(Boolean),
      email: b.email || null, website: b.website || null, address: b.address || '',
      city: ctx.city || b.city || '', province: ctx.province,
      instagram: b.instagram ? (b.instagram.startsWith('http') ? b.instagram : `https://www.instagram.com/${b.instagram.replace(/^@/, '')}`) : null,
      facebook: b.facebook && b.facebook.startsWith('http') ? b.facebook : null,
      tiktok: b.tiktok ? (b.tiktok.startsWith('http') ? b.tiktok : `https://www.tiktok.com/@${b.tiktok.replace(/^@/, '')}`) : null,
      description: (b.description || '').slice(0, 280),
      sources: ['Firecrawl'], sourceUrls: [url],
    });
    if (wa) confirmWa(lead, wa);
    return lead;
  });
}

// Halaman satu bisnis (website resmi): ambil kontak dari markdown + daftar link.
function fromPage(r, ctx) {
  const linkText = (r.links || []).join(' ');
  const text = `${r.title}\n${r.snippet}\n${r.markdown}`;
  const wa = extractWaLinks(linkText + ' ' + text);
  const tel = (r.links || []).filter((l) => /^tel:/i.test(l)).map((l) => l.slice(4));
  const phones = [...wa, ...tel, ...extractPhones(text)].slice(0, 6);
  const emails = [...(r.links || []).filter((l) => /^mailto:/i.test(l)).map((l) => l.slice(7).split('?')[0]), ...extractEmails(text)].slice(0, 4);
  if (!phones.length && !emails.length) return [];
  const name = cleanName(r.title);
  if (!name || name.length < 3) return [];
  const lead = makeLead({
    name, category: ctx.category, phones, emails,
    website: SOCIAL_HOST.test(r.url) || OTA_HOST.test(r.url) ? null : new URL(r.url).origin,
    city: ctx.city, province: ctx.province,
    ...extractSocials(linkText),
    description: (r.snippet || '').slice(0, 280),
    sources: ['Firecrawl'], sourceUrls: [r.url],
  });
  if (wa.length) confirmWa(lead, wa[0]);
  return [lead];
}

async function search({ category, province, city, keyword, limit = 200 }, emit) {
  const cat = CATEGORIES[category];
  const where = city ? `${city} ${province}` : province;
  const kw = keyword ? `${keyword} ${cat.keywords[0]}` : cat.keywords[0];
  const ai = process.env.FIRECRAWL_AI === '1';
  const perQuery = Math.min(20, Math.max(5, Number(process.env.FIRECRAWL_RESULTS_PER_QUERY) || 10));
  const ctx = { category, province, city };
  const leads = [];
  const startCredits = fc.credits();
  for (const q of queriesFor(cat, kw, where)) {
    if (leads.length >= limit) break;
    emit({ type: 'progress', source: 'firecrawl', message: `Firecrawl: mencari & membaca "${q}"${ai ? ' (AI)' : ''}` });
    let results = [];
    try {
      results = await fc.search(q, { limit: perQuery, scrape: true, ai, emit: (m) => emit({ type: 'warn', source: 'firecrawl', message: m }) });
    } catch (e) {
      emit({ type: 'warn', source: 'firecrawl', message: e.message });
      if (/semua (API )?key|belum ada API key/i.test(e.message)) break;
      continue;
    }
    for (const r of results) {
      if (!r.url || OTA_HOST.test(r.url)) continue;
      const found = r.json?.businesses?.length ? fromJson(r.json, ctx, r.url) : fromPage(r, ctx);
      leads.push(...found);
    }
    emit({ type: 'progress', source: 'firecrawl', message: `Firecrawl: ${leads.length} usaha sejauh ini` });
  }
  const used = fc.credits() - startCredits;
  emit({ type: 'progress', source: 'firecrawl', message: `Firecrawl: ${leads.length} usaha ditemukan${used ? ` · ${used} kredit terpakai` : ''}` });
  return leads;
}

module.exports = { search, fromPage, fromJson, id: 'firecrawl', label: 'Firecrawl', enabled: fc.enabled };
