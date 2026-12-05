// Enrichment: kunjungi website bisnis untuk menemukan nomor WhatsApp (wa.me), email,
// akun sosial media, dan deskripsi. Hanya halaman publik, menghormati robots.txt.
const cheerio = require('cheerio');
const { fetchText, allowedByRobots } = require('./http');
const firecrawl = require('./firecrawl');
const py = require('./py');
const { extractEmails, extractSocials, finalize } = require('./lead');
const { extractPhones, extractWaLinks } = require('./phone');

const SKIP_HOSTS = /(facebook|instagram|tiktok|threads|twitter|x\.com|youtube|linktr\.ee|booking\.com|traveloka|tiket\.com|agoda|airbnb|tripadvisor|google\.)/i;
const CONTACT_LINK = /(kontak|contact|hubungi|reservasi|reservation|booking|about|tentang)/i;

function scrapeHtml(html, baseUrl) {
  const $ = cheerio.load(html);
  const hrefs = $('a[href]').map((_, a) => $(a).attr('href')).get().join(' ');
  const text = $('body').text().replace(/\s+/g, ' ');
  const meta = $('meta[name="description"]').attr('content') || $('meta[property="og:description"]').attr('content') || '';
  const tel = $('a[href^="tel:"]').map((_, a) => $(a).attr('href').slice(4)).get();
  const mail = $('a[href^="mailto:"]').map((_, a) => $(a).attr('href').slice(7).split('?')[0]).get();
  const contactLinks = [];
  $('a[href]').each((_, a) => {
    try {
      const u = new URL($(a).attr('href'), baseUrl);
      if (u.origin === new URL(baseUrl).origin && CONTACT_LINK.test(u.pathname + ' ' + $(a).text())) contactLinks.push(u.href.split('#')[0]);
    } catch { /* abaikan */ }
  });
  return {
    wa: extractWaLinks(hrefs + ' ' + html.slice(0, 400000)),
    phones: [...tel, ...extractPhones(text)],
    emails: [...mail, ...extractEmails(text)],
    socials: extractSocials(hrefs),
    meta: meta.trim(),
    contactLinks: [...new Set(contactLinks)].slice(0, 2),
  };
}

async function enrichLead(lead) {
  if (!lead.website || SKIP_HOSTS.test(lead.website)) return { lead, changed: false };
  const before = JSON.stringify([lead.whatsapp, lead.email, lead.instagram, lead.facebook, lead.phones.length]);
  const pages = [lead.website];
  const seen = new Set();
  for (let i = 0; i < pages.length && i < 3; i++) {
    const url = pages[i];
    if (seen.has(url)) continue;
    seen.add(url);
    try {
      if (!(await allowedByRobots(url))) continue;
      let html = '', finalUrl = url;
      try {
        const r = await fetchText(url, { timeout: 9000 });
        if (r.ok && /html/i.test(r.type)) { html = r.text; finalUrl = r.url || url; }
      } catch { /* diblokir / timeout: coba Firecrawl */ }
      // Situs yang memblokir bot atau hanya berisi JavaScript: render lewat Firecrawl (hemat kredit: hanya halaman utama)
      if (i === 0 && firecrawl.enabled() && process.env.FIRECRAWL_ENRICH !== '0' && (!html || html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, '').trim().length < 400)) {
        try { const f = await firecrawl.scrape(url, { html: true }); if (f.html) { html = f.html + ' ' + (f.links || []).map((l) => `<a href="${l}"></a>`).join(''); finalUrl = f.url || url; } } catch { /* abaikan */ }
      }
      // Tanpa Firecrawl: render gratis dengan Playwright (bila FREE_RENDER=1, karena lebih lambat)
      else if (i === 0 && process.env.FREE_RENDER === '1' && py.browserReady() && (!html || html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, '').trim().length < 400)) {
        try { const f = await py.render(url); if (f?.html) { html = f.html + ' ' + (f.links || []).map((l) => `<a href="${l}"></a>`).join(''); finalUrl = f.url || url; } } catch { /* abaikan */ }
      }
      if (!html) continue;
      const d = scrapeHtml(html, finalUrl);
      if (d.wa.length) { lead.whatsapp = d.wa[0]; lead.waConfirmed = true; }
      lead.phones.push(...d.wa, ...d.phones.slice(0, 5));
      lead.emails.push(...d.emails.slice(0, 5));
      for (const [k, v] of Object.entries(d.socials)) if (!lead[k]) lead[k] = v;
      if (!lead.description && d.meta) lead.description = d.meta.slice(0, 300);
      if (i === 0) pages.push(...d.contactLinks);
    } catch { /* situs tidak bisa diakses: lanjut */ }
  }
  if (!lead.sources.includes('Website')) lead.sources.push('Website');
  finalize(lead);
  const after = JSON.stringify([lead.whatsapp, lead.email, lead.instagram, lead.facebook, lead.phones.length]);
  return { lead, changed: before !== after };
}

module.exports = { enrichLead, scrapeHtml };
