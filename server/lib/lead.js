// Model lead, ekstraksi kontak dari teks/HTML, skor, dan deduplikasi.
const crypto = require('crypto');
const { normalize, isMobile, extractPhones, extractWaLinks } = require('./phone');

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,10}/gi;
const BAD_EMAIL = /(example\.|sentry|wixpress|\.png|\.jpg|\.jpeg|\.gif|\.webp|\.svg|@2x|domain\.com|email\.com|yourmail)/i;

const SOCIAL_PATTERNS = {
  instagram: /https?:\/\/(?:www\.)?instagram\.com\/(?!p\/|reel\/|explore\/|accounts\/|stories\/)([A-Za-z0-9_.]{2,30})/i,
  facebook: /https?:\/\/(?:www\.|m\.|web\.)?facebook\.com\/(?!sharer|share|dialog|plugins|tr\b)([A-Za-z0-9_.\-/?=]{2,80})/i,
  tiktok: /https?:\/\/(?:www\.)?tiktok\.com\/@([A-Za-z0-9_.]{2,30})/i,
  threads: /https?:\/\/(?:www\.)?threads\.(?:net|com)\/@([A-Za-z0-9_.]{2,30})/i,
  tripadvisor: /https?:\/\/(?:www\.)?tripadvisor\.[a-z.]+\/[^\s"'<>]+/i,
  youtube: /https?:\/\/(?:www\.)?youtube\.com\/(?:@|channel\/|c\/)[^\s"'<>]+/i,
};

function extractEmails(text) {
  const out = new Set();
  for (const e of String(text || '').match(EMAIL_RE) || []) {
    const v = e.toLowerCase().replace(/\.$/, '');
    if (!BAD_EMAIL.test(v)) out.add(v);
  }
  return [...out];
}

function extractSocials(text) {
  const out = {};
  for (const [k, re] of Object.entries(SOCIAL_PATTERNS)) {
    const m = String(text || '').match(re);
    if (m) out[k] = m[0].replace(/["'<>)]+$/, '').split('?')[0].replace(/\/$/, '');
  }
  return out;
}

function makeLead(partial) {
  const lead = {
    id: '',
    name: '',
    category: '',
    phone: null,         // nomor utama (62xxx)
    phones: [],          // semua nomor ditemukan
    whatsapp: null,      // nomor yang terindikasi WA
    waConfirmed: false,  // true jika berasal dari link wa.me
    email: null,
    emails: [],
    website: null,
    address: '',
    city: '',
    province: '',
    lat: null,
    lon: null,
    rating: null,
    reviews: null,
    stars: null,
    priceLevel: null,
    openingHours: null,
    description: '',
    instagram: null, facebook: null, tiktok: null, threads: null, tripadvisor: null, youtube: null,
    mapsUrl: null,
    sources: [],
    sourceUrls: [],
    score: 0,
    scrapedAt: new Date().toISOString(),
    ...partial,
  };
  return finalize(lead);
}

function addPhones(lead, list, { fromWa = false } = {}) {
  for (const raw of list || []) {
    const n = normalize(raw);
    if (!n) continue;
    if (!lead.phones.includes(n)) lead.phones.push(n);
    if (fromWa) { lead.whatsapp = n; lead.waConfirmed = true; }
  }
}

function confirmWa(lead, n) {
  if (!n) return lead;
  lead.whatsapp = n; lead.waConfirmed = true;
  if (!lead.phones.includes(n)) lead.phones.push(n);
  return finalize(lead);
}

function finalize(lead) {
  lead.phones = [...new Set((lead.phones || []).map(normalize).filter(Boolean))];
  if (lead.phone) {
    const n = normalize(lead.phone);
    lead.phone = n;
    if (n && !lead.phones.includes(n)) lead.phones.unshift(n);
  }
  if (!lead.phone && lead.phones.length) lead.phone = lead.phones[0];
  if (!lead.whatsapp) lead.whatsapp = lead.phones.find(isMobile) || null;
  lead.emails = [...new Set([...(lead.emails || []), lead.email].filter(Boolean).map((e) => e.toLowerCase()))];
  lead.email = lead.emails[0] || null;
  if (lead.website && !/^https?:\/\//i.test(lead.website)) lead.website = 'https://' + lead.website;
  lead.name = String(lead.name || '').replace(/\s+/g, ' ').trim();
  lead.sources = [...new Set(lead.sources)];
  lead.sourceUrls = [...new Set(lead.sourceUrls)].slice(0, 10);
  lead.score = score(lead);
  lead.id = lead.id || hashId(lead);
  return lead;
}

// Skor 0-100: seberapa siap lead dihubungi untuk pemasaran.
function score(l) {
  let s = 0;
  if (l.whatsapp) s += l.waConfirmed ? 35 : 28;
  else if (l.phone) s += 15;
  if (l.email) s += 15;
  if (l.website) s += 10;
  if (l.instagram || l.facebook || l.tiktok || l.threads) s += 10;
  if (l.address) s += 5;
  if (l.rating) s += Math.min(10, Math.round(l.rating * 2));
  if (l.reviews) s += Math.min(10, Math.round(Math.log10(l.reviews + 1) * 4));
  if (l.sources.length > 1) s += 5;
  return Math.min(100, s);
}

function hashId(l) {
  const key = (normName(l.name) + '|' + (l.city || '').toLowerCase()) || l.phone || Math.random().toString();
  return crypto.createHash('sha1').update(key).digest('hex').slice(0, 16);
}

function normName(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/\b(hotel|homestay|home stay|guest ?house|resto|restoran|restaurant|rumah makan|cafe|café|kafe|coffee|kopi|tour|travel|and|&|the|pt|cv)\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

// Gabungkan lead duplikat (nomor sama, atau nama mirip di kota sama).
function mergeInto(a, b) {
  for (const k of Object.keys(b)) {
    if (['id', 'sources', 'sourceUrls', 'phones', 'emails', 'score'].includes(k)) continue;
    if ((a[k] === null || a[k] === '' || a[k] === undefined) && b[k] !== null && b[k] !== '') a[k] = b[k];
  }
  if (b.waConfirmed && b.whatsapp) { a.whatsapp = b.whatsapp; a.waConfirmed = true; }
  if (b.description && b.description.length > (a.description || '').length) a.description = b.description;
  a.phones = [...new Set([...(a.phones || []), ...(b.phones || [])])];
  a.emails = [...new Set([...(a.emails || []), ...(b.emails || [])])];
  a.sources = [...new Set([...(a.sources || []), ...(b.sources || [])])];
  a.sourceUrls = [...new Set([...(a.sourceUrls || []), ...(b.sourceUrls || [])])];
  return finalize(a);
}

class LeadStore {
  constructor() { this.byId = new Map(); this.byPhone = new Map(); this.byName = new Map(); this.byPlace = new Map(); }
  // Mengembalikan { lead, isNew }
  upsert(lead) {
    const keyName = normName(lead.name) + '|' + (lead.city || '').toLowerCase();
    let existing = null;
    // Tempat Google dengan ID berbeda = bisnis/cabang berbeda, walau nomor teleponnya sama.
    const samePlace = (x) => x && (!x.placeId || !lead.placeId || x.placeId === lead.placeId);
    if (lead.placeId && this.byPlace.has(lead.placeId)) existing = this.byPlace.get(lead.placeId);
    for (const p of lead.phones) if (!existing && samePlace(this.byPhone.get(p))) existing = this.byPhone.get(p);
    if (!existing && normName(lead.name).length >= 4 && samePlace(this.byName.get(keyName))) existing = this.byName.get(keyName) || null;
    if (existing) {
      mergeInto(existing, lead);
      this.index(existing);
      return { lead: existing, isNew: false };
    }
    this.byId.set(lead.id, lead);
    this.index(lead);
    return { lead, isNew: true };
  }
  index(l) {
    if (l.placeId) this.byPlace.set(l.placeId, l);
    for (const p of l.phones) this.byPhone.set(p, l);
    if (normName(l.name).length >= 4) this.byName.set(normName(l.name) + '|' + (l.city || '').toLowerCase(), l);
  }
  all() { return [...this.byId.values()]; }
}

module.exports = { confirmWa, makeLead, addPhones, finalize, extractEmails, extractSocials, extractPhones, extractWaLinks, LeadStore, mergeInto };
