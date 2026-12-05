// Sumber: Postingan Calon Buyer di sosial media, forum & situs iklan — lewat mesin pencari web
// (Serper/Brave/Firecrawl, atau GRATIS via DuckDuckGo/SearXNG). Hanya postingan niat beli yang
// mencantumkan kontak yang dipakai; data yang disimpan terbatas pada isi postingan publik itu.
const { webSearch, provider } = require('../lib/websearch');
const { makeLead, confirmWa, finalize, extractEmails } = require('../lib/lead');
const { extractPhones, extractWaLinks } = require('../lib/phone');
const { BUYERS, isBuyerPost, intentScore, queriesFor } = require('../data/buyers');

// Platform yang bisa dipilih di mode buyer → filter situs
const SITES = {
  facebook: { label: 'Facebook', q: 'site:facebook.com' },
  instagram: { label: 'Instagram', q: 'site:instagram.com' },
  tiktok: { label: 'TikTok', q: 'site:tiktok.com' },
  threads: { label: 'Threads', q: 'site:threads.net' },
  x: { label: 'X / Twitter', q: 'site:x.com' },
  forum: { label: 'Forum & iklan', q: '(site:kaskus.co.id OR site:olx.co.id OR site:jualo.com OR site:lamudi.co.id OR site:rumah123.com)' },
  web: { label: 'Web umum', q: '' },
};
const PLATFORM_FIELD = { facebook: 'facebook', instagram: 'instagram', tiktok: 'tiktok', threads: 'threads' };

function siteOf(url) {
  try {
    const h = new URL(url).hostname;
    for (const [k, v] of Object.entries(SITES)) if (v.q && v.q.includes(h.replace(/^www\.|^m\.|^web\./, ''))) return k;
    if (/twitter\.com|x\.com/.test(h)) return 'x';
  } catch { /* abaikan */ }
  return 'web';
}

function cleanTitle(t) {
  return String(t || '')
    .replace(/\s*[|•·–-]\s*(Facebook|Instagram|TikTok|Threads|X|Twitter|Kaskus|OLX.*)$/i, '')
    .replace(/\s*on (Instagram|Threads|TikTok|X)\s*:.*/i, '')
    .replace(/^"|"$/g, '')
    .trim();
}

async function search(opts, emit) {
  const { category, province, city, keyword, platforms, recency, limit = 200, searchProvider } = opts;
  const b = BUYERS[category];
  if (!b) throw new Error('Kategori buyer tidak dikenal');
  if (!b.object && !keyword) throw new Error('Kategori "Buyer Lainnya" wajib diisi kata kunci (mis. "kayu jati", "alat berat").');
  const where = city ? `${city}` : province;
  const prov = provider(searchProvider);
  if (!prov) throw new Error('Belum ada mesin pencari (isi Serper/Firecrawl, atau pasang opsi gratis).');
  const sel = (platforms && platforms.length ? platforms : ['facebook', 'instagram', 'forum', 'web']).filter((p) => SITES[p]);
  const base = queriesFor(category, { keyword, where });
  const leads = [];
  const seen = new Set();
  let scanned = 0;
  emit({ type: 'progress', source: 'buyer_web', message: `Calon ${b.label}: mencari postingan niat beli via ${prov}${recency ? ` (${{ w: '7 hari', m: '30 hari', y: '1 tahun' }[recency]} terakhir)` : ''}` });

  for (const site of sel) {
    const qs = site === 'web' ? base : base.slice(0, 3);
    for (const q0 of qs) {
      if (leads.length >= limit) break;
      const q = `${q0} ${SITES[site].q}`.trim();
      emit({ type: 'progress', source: 'buyer_web', message: `${SITES[site].label}: ${q0}` });
      let results = [];
      try { results = await webSearch(q, 20, { recency, prefer: searchProvider }); } catch (e) {
        emit({ type: 'warn', source: 'buyer_web', message: `${SITES[site].label}: ${e.message}` });
        continue;
      }
      for (const r of results) {
        scanned++;
        if (!r.url || seen.has(r.url)) continue;
        seen.add(r.url);
        const text = `${r.title}\n${r.snippet}`;
        if (!isBuyerPost(text, category, keyword)) continue;
        const wa = extractWaLinks(text);
        const phones = [...wa, ...extractPhones(text)];
        if (opts.onlyContact !== false && !phones.length) continue;
        const s = siteOf(r.url);
        const title = cleanTitle(r.title) || `Calon ${b.label}`;
        const lead = makeLead({
          name: title.slice(0, 90), category, leadType: 'buyer',
          phones, emails: extractEmails(text),
          city, province,
          description: r.snippet ? r.snippet.replace(/\s+/g, ' ').slice(0, 400) : '',
          ...(PLATFORM_FIELD[s] ? { [PLATFORM_FIELD[s]]: r.url } : {}),
          postUrl: r.url, postedAt: r.date || null, intent: intentScore(text),
          sources: [`Postingan ${SITES[s]?.label || 'web'}`], sourceUrls: [r.url],
        });
        if (wa.length) confirmWa(lead, wa[0]);
        else if (/whatsapp|\bwa\b/i.test(text) && lead.whatsapp) confirmWa(lead, lead.whatsapp);
        leads.push(finalize(lead));
      }
    }
  }
  emit({ type: 'progress', source: 'buyer_web', message: `Calon ${b.label}: ${leads.length} postingan niat beli dari ${scanned} hasil pencarian` });
  return leads;
}

module.exports = { search, SITES, id: 'buyer_web', label: 'Postingan sosmed, forum & iklan', modes: ['buyer'], enabled: () => !!provider() };
