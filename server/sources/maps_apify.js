// Sumber: Maps by Apify — Google Maps Scraper (compass/crawler-google-places) lewat Apify.
// Data: nama, kategori, telepon, website, alamat, kota, provinsi, rating, ulasan, jam buka, koordinat,
// dan (opsional, APIFY_MAPS_CONTACTS=1, berbiaya tambahan) email & sosmed dari website bisnis.
const apify = require('../lib/apify');
const { makeLead, confirmWa, finalize } = require('../lib/lead');
const { normalize } = require('../lib/phone');
const CATEGORIES = require('../data/categories');

let gm; // dimuat saat dibutuhkan (hindari require melingkar)
const gmaps = () => gm || (gm = require('../lib/gmaps'));

const first = (v) => (Array.isArray(v) ? v[0] : v) || null;

function itemToLead(it, ctx) {
  if (!it || !(it.title || it.name)) return null;
  if (it.permanentlyClosed) return null;
  const name = it.title || it.name;
  const catText = [it.categoryName, ...(it.categories || [])].filter(Boolean).join(' ');
  const g = gmaps();
  const category = ctx.category && ctx.category !== 'auto' ? ctx.category : (g.categorize([], `${catText} ${name}`) || ctx.fallbackCategory || 'lainnya');
  const hours = Array.isArray(it.openingHours) ? it.openingHours.map((h) => (typeof h === 'string' ? h : `${h.day}: ${h.hours}`)).join('; ') : null;
  const lead = makeLead({
    name, category,
    phones: [it.phoneUnformatted, it.phone, ...(it.phones || [])].filter(Boolean),
    emails: (it.emails || []).filter(Boolean),
    website: it.website || null,
    address: it.address || [it.street, it.neighborhood, it.city].filter(Boolean).join(', '),
    city: (it.city || ctx.city || '').replace(/^(kabupaten|kab\.)\s+/i, ''),
    province: g.normProvince(it.state || ctx.province || ''),
    lat: it.location?.lat ?? null, lon: it.location?.lng ?? null,
    rating: it.totalScore ?? null, reviews: it.reviewsCount ?? null,
    priceLevel: it.price || null,
    openingHours: hours,
    description: [it.categoryName, it.description].filter(Boolean).join(' · ').slice(0, 300),
    instagram: first(it.instagrams), facebook: first(it.facebooks), tiktok: first(it.tiktoks),
    mapsUrl: it.url || null,
    placeId: it.placeId || null,
    businessStatus: it.temporarilyClosed ? 'CLOSED_TEMPORARILY' : 'OPERATIONAL',
    googleTypes: (it.categories || [it.categoryName]).filter(Boolean).slice(0, 6),
    sources: ['Maps by Apify'], sourceUrls: [it.url].filter(Boolean),
  });
  const wa = (it.whatsapps || it.whatsApps || []).map(normalize).find(Boolean);
  if (wa) confirmWa(lead, wa);
  return finalize(lead);
}

async function search({ category, province, city, keyword, limit = 200 }, emit) {
  const cat = CATEGORIES[category];
  const base = keyword ? [`${keyword} ${cat.keywords[0]}`] : cat.keywords.slice(0, 2);
  const location = [city, province, 'Indonesia'].filter(Boolean).join(', ');
  const perQuery = Math.max(10, Math.min(500, Math.ceil(limit / base.length)));
  emit({ type: 'progress', source: 'maps_apify', message: `Maps by Apify: "${base.join('", "')}" di ${location} (maks. ${perQuery}/kata kunci)` });
  const items = await apify.runConfigured('maps', {
    queries: base, location, perQuery, limit: perQuery * base.length,
    scrapeContacts: process.env.APIFY_MAPS_CONTACTS === '1',
  }, { emit: (m) => emit({ type: 'progress', source: 'maps_apify', message: m }) });
  const leads = items.map((it) => itemToLead(it, { category, province, city })).filter(Boolean);
  emit({ type: 'progress', source: 'maps_apify', message: `Maps by Apify: ${leads.length} tempat` });
  return leads;
}

// Untuk Import Link Maps: satu run untuk banyak link sekaligus.
async function fromUrls(urls, ctx, emit) {
  const items = await apify.runConfigured('maps_urls', {
    startUrls: urls.map((url) => ({ url })), perQuery: ctx.maxPerSearch || 60, limit: urls.length * (ctx.maxPerSearch || 60),
    scrapeContacts: process.env.APIFY_MAPS_CONTACTS === '1',
  }, { emit });
  return items.map((it) => itemToLead(it, ctx)).filter(Boolean);
}

module.exports = { search, fromUrls, itemToLead, id: 'maps_apify', label: 'Maps by Apify', enabled: apify.enabled };
