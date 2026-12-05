// Sumber: Maps Gratis — scraper Google Maps open source (Playwright + BeautifulSoup) di scrapers/.
// Tanpa API key, tetapi lebih lambat dan bisa terkena CAPTCHA bila dipakai berlebihan.
const py = require('../lib/py');
const { makeLead, finalize } = require('../lib/lead');
const CATEGORIES = require('../data/categories');

let gm;
const gmaps = () => gm || (gm = require('../lib/gmaps'));

function itemToLead(d, ctx) {
  if (!d || !d.name || d.closed === 'permanent') return null;
  const g = gmaps();
  const category = ctx.category && ctx.category !== 'auto' ? ctx.category : (g.categorize([], `${d.category || ''} ${d.name}`) || ctx.fallbackCategory || 'lainnya');
  // Kota & provinsi dari alamat Google ("…, Kabupaten Sleman, Daerah Istimewa Yogyakarta 55581")
  const parts = String(d.address || '').split(',').map((x) => x.trim());
  const provRaw = (parts[parts.length - 1] || '').replace(/\s*\d{5}$/, '');
  const cityRaw = parts.length > 1 ? parts[parts.length - 2] : '';
  return finalize(makeLead({
    name: d.name, category,
    phones: [d.phone].filter(Boolean),
    website: d.website || null, address: d.address || '',
    city: ctx.city || cityRaw.replace(/^(kabupaten|kab\.|kota)\s+/i, ''),
    province: g.normProvince(ctx.province || provRaw),
    lat: d.lat, lon: d.lon, rating: d.rating, reviews: d.reviews, openingHours: d.hours || null,
    description: d.category || '', mapsUrl: d.url,
    businessStatus: d.closed === 'temporary' ? 'CLOSED_TEMPORARILY' : 'OPERATIONAL',
    googleTypes: d.category ? [d.category] : [],
    sources: ['Maps Gratis'], sourceUrls: [d.url],
  }));
}

async function search({ category, province, city, keyword, limit = 60 }, emit) {
  const cat = CATEGORIES[category];
  const q = keyword ? `${keyword} ${cat.keywords[0]}` : cat.keywords[0];
  const location = [city, province].filter(Boolean).join(', ');
  const max = Math.min(limit, Number(process.env.FREE_MAPS_MAX) || 60);
  emit({ type: 'progress', source: 'maps_free', message: `Maps Gratis (Playwright): "${q}" di ${location}, maks. ${max} tempat — ±3–6 dtk per tempat` });
  const leads = [];
  await py.mapsSearch(q, location, max, (ev) => {
    if (ev.type === 'item') { const l = itemToLead(ev.item, { category, province, city }); if (l) leads.push(l); }
    else if (ev.message) emit({ type: ev.type === 'warn' ? 'warn' : 'progress', source: 'maps_free', message: `Maps Gratis: ${ev.message}` });
  });
  emit({ type: 'progress', source: 'maps_free', message: `Maps Gratis: ${leads.length} tempat` });
  return leads;
}

module.exports = { search, itemToLead, id: 'maps_free', label: 'Maps Gratis (Playwright)', enabled: py.browserReady };
