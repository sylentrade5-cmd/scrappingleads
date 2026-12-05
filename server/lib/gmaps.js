// Import dari link Google Maps: ekstrak link dari teks bebas, buka link pendek,
// baca nama/koordinat/ID tempat dari URL, lalu ambil detail bisnis.
//
// Urutan sumber detail:
//   1. Google Places API (New)  — paling lengkap & resmi (butuh GOOGLE_PLACES_API_KEY)
//   2. Firecrawl                — membaca halaman Maps bila tidak ada key Places
//   3. OpenStreetMap + Nominatim — pencocokan tempat di sekitar koordinat (gratis)
// Setelah itu, website bisnis dibaca untuk mencari link WhatsApp, email & sosial media.
const { fetchText, fetchJson, sleep } = require('./http');
const { makeLead, confirmWa, finalize, extractEmails, extractSocials } = require('./lead');
const { normalize, extractPhones, extractWaLinks } = require('./phone');
const firecrawl = require('./firecrawl');

const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const NOMINATIM = process.env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org';
const OVERPASS = (process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter').split(',')[0];

// ── 1. Ekstrak link dari teks tempelan (chat WA, spreadsheet, dll.) ──
const LINK_RE = /https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs|g\.page|(?:www\.|maps\.)?google\.[a-z.]{2,8}\/maps|maps\.google\.[a-z.]{2,8}|(?:www\.)?google\.[a-z.]{2,8}\/(?:search|url)\?)[^\s<>"'`)\]]*/gi;

function extractLinks(text) {
  const out = [];
  for (const m of String(text || '').match(LINK_RE) || []) {
    const u = m.replace(/[.,;!?]+$/, '');
    if (!out.includes(u)) out.push(u);
  }
  return out;
}

// ── 2. Buka link pendek (maps.app.goo.gl, goo.gl/maps, g.page) ──
async function resolveLink(url) {
  let current = url;
  for (let hop = 0; hop < 6; hop++) {
    if (isFullMapsUrl(current)) return current;
    let res;
    try {
      res = await fetch(current, { redirect: 'manual', headers: { 'User-Agent': BROWSER_UA, 'Accept-Language': 'id,en;q=0.8' }, signal: AbortSignal.timeout(12000) });
    } catch (e) { throw new Error(`Link tidak bisa dibuka (${e.message})`); }
    const loc = res.headers.get('location');
    if (loc) {
      let next = new URL(loc, current).href;
      // Halaman persetujuan cookie Google (server di Eropa/AS): ambil tujuan aslinya
      const u = new URL(next);
      if (/consent\.google/.test(u.host) && u.searchParams.get('continue')) next = u.searchParams.get('continue');
      current = next;
      continue;
    }
    if (res.status === 200) {
      const html = await res.text();
      const m = html.match(/https:\/\/www\.google\.[a-z.]+\/maps\/[^"'\s\\<]+/);
      if (m) return m[0].replace(/\\u0026/g, '&').replace(/&amp;/g, '&');
    }
    break;
  }
  if (isFullMapsUrl(current)) return current;
  throw new Error('Link pendek tidak mengarah ke Google Maps');
}

// Link ?cid= tanpa nama: ikuti redirect Google untuk mendapatkan URL /maps/place/Nama/...
async function followCid(cid) {
  let current = `https://www.google.com/maps?cid=${cid}&hl=id`;
  for (let hop = 0; hop < 5; hop++) {
    const res = await fetch(current, { redirect: 'manual', headers: { 'User-Agent': BROWSER_UA }, signal: AbortSignal.timeout(12000) });
    const loc = res.headers.get('location');
    if (!loc) {
      if (res.status === 200) {
        const html = await res.text();
        const m = html.match(/https:\/\/www\.google\.[a-z.]+\/maps\/place\/[^"'\s\\<]+/) || html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/);
        if (m) return m[0].startsWith('http') ? m[0] : `https://www.google.com/maps/place/${encodeURIComponent(m[1].split(' · ')[0])}`;
      }
      break;
    }
    current = new URL(loc, current).href;
    const u = new URL(current);
    if (/consent\.google/.test(u.host) && u.searchParams.get('continue')) current = u.searchParams.get('continue');
    if (/\/maps\/place\//.test(current)) return current;
  }
  return null;
}

function isFullMapsUrl(u) {
  try {
    const x = new URL(u);
    return /(^|\.)google\.[a-z.]+$/.test(x.hostname) && (x.pathname.startsWith('/maps') || x.searchParams.has('cid') || x.searchParams.has('q')) || /^maps\.google\./.test(x.hostname);
  } catch { return false; }
}

// ── 3. Baca informasi yang ada di dalam URL ──
function parseMapsUrl(url) {
  const out = { url, type: 'place', name: null, query: null, lat: null, lon: null, zoom: null, placeId: null, cid: null, ftid: null };
  let u;
  try { u = new URL(url); } catch { return { ...out, type: 'invalid' }; }
  const path = decodeURIComponent(u.pathname.replace(/\+/g, ' '));
  const full = decodeURIComponent(url);

  const place = path.match(/\/maps\/place\/([^/@]+)/);
  if (place) out.name = place[1].trim();
  const search = path.match(/\/maps\/search\/([^/@]+)/);
  if (search) { out.type = 'search'; out.query = search[1].trim(); }
  if (/\/maps\/dir\//.test(path)) out.type = 'directions';

  const view = full.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)(?:,(\d+(?:\.\d+)?)z)?/);
  if (view) { out.lat = +view[1]; out.lon = +view[2]; out.zoom = view[3] ? +view[3] : null; }
  const pin = full.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
  if (pin) { out.lat = +pin[1]; out.lon = +pin[2]; out.precise = true; }

  const ftid = full.match(/(0x[0-9a-f]+):(0x[0-9a-f]+)/i);
  if (ftid) { out.ftid = `${ftid[1]}:${ftid[2]}`; try { out.cid = BigInt(ftid[2]).toString(); } catch { /* abaikan */ } }
  const pid = full.match(/(?:query_place_id=|place_id:|!19s)(ChIJ[\w-]+|Gh[\w-]{10,})/);
  if (pid) out.placeId = pid[1];

  const q = u.searchParams.get('q') || u.searchParams.get('query');
  if (u.searchParams.get('cid')) out.cid = u.searchParams.get('cid');
  if (q) {
    const ll = q.match(/^(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)$/);
    if (ll) { out.lat = +ll[1]; out.lon = +ll[2]; out.precise = true; }
    else if (!out.name) {
      if (u.searchParams.get('query_place_id') || out.cid) out.name = q.replace(/\+/g, ' ');
      else if (out.type !== 'search') { out.type = /\b(hotel|homestay|restoran|resto|cafe|kafe|coffee|travel|tour|villa|penginapan)s?\b.*\b(di|in|near|dekat)\b/i.test(q) ? 'search' : 'place'; out[out.type === 'search' ? 'query' : 'name'] = q.replace(/\+/g, ' '); }
    }
  }
  if (out.type === 'place' && !out.name && !out.placeId && !out.cid && out.lat == null) out.type = 'invalid';
  return out;
}

// ── 4. Kategori otomatis dari tipe Google / tag OSM / nama ──
const TYPE_MAP = [
  ['homestay', /^(guest_house|bed_and_breakfast|hostel|cottage|farmstay|private_guest_room|inn|campground|camping_cabin|extended_stay_hotel)$/],
  ['hotel', /^(hotel|resort_hotel|motel|budget_japanese_inn|japanese_inn|lodging)$/],
  ['cafe', /^(cafe|coffee_shop|tea_house|cafeteria|dessert_shop|juice_shop|bakery|cat_cafe|dog_cafe)$/],
  ['restoran', /(restaurant|meal_takeaway|meal_delivery|food_court|diner|steak_house|bar_and_grill|buffet|^food$|^bar$)/],
  ['tour', /^(travel_agency|tour_agency|tourist_information_center|car_rental)$/],
];
const NAME_MAP = [
  ['homestay', /\b(home ?stay|guest ?house|losmen|pondok|wisma|villa|penginapan|hostel|cottage|bungalow|kost harian)\b/i],
  ['hotel', /\b(hotel|resort|inn|suites?|motel)\b/i],
  ['cafe', /\b(caf[eé]|kafe|coffee|kopi|kedai|roastery|tea)\b/i],
  ['restoran', /\b(resto|restoran|restaurant|rumah makan|rm\.?|warung|bakmi|sate|soto|seafood|ayam|bebek|gudeg|grill|dapur|kitchen|eatery)\b/i],
  ['tour', /\b(tour|travel|trip|wisata|rent(al)?|sewa mobil|transport|adventure|jeep)\b/i],
];
function categorize(types = [], name = '', osmTags = {}) {
  for (const [cat, re] of TYPE_MAP) if (types.some((t) => re.test(t))) return cat;
  const osm = osmTags.tourism || osmTags.amenity || osmTags.office || osmTags.shop || '';
  if (/guest_house|hostel|chalet|apartment|camp/.test(osm)) return 'homestay';
  if (/hotel|motel|resort/.test(osm)) return 'hotel';
  if (/cafe|coffee/.test(osm)) return 'cafe';
  if (/restaurant|fast_food|food_court/.test(osm)) return 'restoran';
  if (/travel_agent|travel_agency/.test(osm)) return 'tour';
  for (const [cat, re] of NAME_MAP) if (re.test(name)) return cat;
  return null;
}

// Samakan nama wilayah dengan daftar provinsi aplikasi.
const PROV_ALIAS = [
  [/istimewa yogyakarta|special region of yogyakarta|^yogyakarta$/i, 'DI Yogyakarta'],
  [/khusus (ibukota )?jakarta|^jakarta$/i, 'DKI Jakarta'], [/^aceh|nanggroe/i, 'Aceh'],
  [/^bangka belitung|kep(ulauan|\.)? bangka/i, 'Kepulauan Bangka Belitung'], [/^kep(ulauan|\.)? riau|^riau islands/i, 'Kepulauan Riau'],
  [/^nusa tenggara bar|^west nusa tenggara/i, 'Nusa Tenggara Barat'], [/^nusa tenggara tim|^east nusa tenggara/i, 'Nusa Tenggara Timur'],
  [/^west java/i, 'Jawa Barat'], [/^central java/i, 'Jawa Tengah'], [/^east java/i, 'Jawa Timur'],
];
function normProvince(p) {
  const v = String(p || '').replace(/^provinsi\s+/i, '').trim();
  for (const [re, name] of PROV_ALIAS) if (re.test(v)) return name;
  return v;
}
const normCity = (c) => String(c || '').replace(/^(kabupaten|kab\.)\s+/i, '').replace(/\s+regency$/i, '').trim();

// ── 5. Google Places API (New) ──
const PLACE_FIELDS = ['id', 'displayName', 'formattedAddress', 'shortFormattedAddress', 'addressComponents', 'nationalPhoneNumber', 'internationalPhoneNumber',
  'websiteUri', 'rating', 'userRatingCount', 'googleMapsUri', 'location', 'priceLevel', 'businessStatus', 'types', 'primaryType', 'primaryTypeDisplayName',
  'editorialSummary', 'regularOpeningHours.weekdayDescriptions'];
const PRICE = { PRICE_LEVEL_FREE: 'Gratis', PRICE_LEVEL_INEXPENSIVE: '$', PRICE_LEVEL_MODERATE: '$$', PRICE_LEVEL_EXPENSIVE: '$$$', PRICE_LEVEL_VERY_EXPENSIVE: '$$$$' };
const placesEnabled = () => !!process.env.GOOGLE_PLACES_API_KEY;
const pHeaders = (mask) => ({ 'Content-Type': 'application/json', 'X-Goog-Api-Key': process.env.GOOGLE_PLACES_API_KEY, 'X-Goog-FieldMask': mask });

async function placeDetails(placeId) {
  return fetchJson(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=id&regionCode=ID`, { headers: pHeaders(PLACE_FIELDS.join(',')) });
}
async function textSearch(textQuery, { lat, lon, radius = 500, pageToken, pageSize = 20 } = {}) {
  const body = { textQuery, languageCode: 'id', regionCode: 'ID', pageSize };
  if (lat != null) body.locationBias = { circle: { center: { latitude: lat, longitude: lon }, radius: Math.min(50000, Math.max(50, radius)) } };
  if (pageToken) body.pageToken = pageToken;
  return fetchJson('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST', headers: pHeaders(PLACE_FIELDS.map((f) => 'places.' + f).join(',') + ',nextPageToken'), body: JSON.stringify(body),
  });
}

function addrPart(comps = [], ...types) {
  for (const t of types) { const c = comps.find((x) => (x.types || []).includes(t)); if (c) return c.longText; }
  return '';
}
function leadFromPlace(p, ctx) {
  const comps = p.addressComponents || [];
  const name = p.displayName?.text || ctx.parsed?.name || '';
  const lead = makeLead({
    name,
    category: ctx.category !== 'auto' ? ctx.category : (categorize(p.types, name) || ctx.fallbackCategory),
    phones: [p.internationalPhoneNumber, p.nationalPhoneNumber].filter(Boolean),
    website: p.websiteUri || null,
    address: p.formattedAddress || '',
    city: normCity(addrPart(comps, 'administrative_area_level_2', 'locality')),
    province: normProvince(addrPart(comps, 'administrative_area_level_1')),
    lat: p.location?.latitude ?? null, lon: p.location?.longitude ?? null,
    rating: p.rating ?? null, reviews: p.userRatingCount ?? null,
    priceLevel: PRICE[p.priceLevel] || null,
    openingHours: p.regularOpeningHours?.weekdayDescriptions?.join('; ') || null,
    description: [p.primaryTypeDisplayName?.text, p.editorialSummary?.text].filter(Boolean).join(' · '),
    mapsUrl: p.googleMapsUri || ctx.link,
    businessStatus: p.businessStatus || null,
    googleTypes: (p.types || []).slice(0, 6),
    placeId: p.id || null,
    sources: ['Google Maps'], sourceUrls: [ctx.link],
  });
  return lead;
}

// Kemiripan nama (token overlap) + jarak, untuk memilih kandidat yang tepat.
const tokens = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter((t) => t.length > 1);
function nameSim(a, b) {
  const A = new Set(tokens(a)), B = new Set(tokens(b));
  if (!A.size || !B.size) return 0;
  let hit = 0; for (const t of A) if (B.has(t)) hit++;
  return hit / Math.min(A.size, B.size);
}
function distM(lat1, lon1, lat2, lon2) {
  if ([lat1, lon1, lat2, lon2].some((v) => v == null)) return null;
  const R = 6371000, r = Math.PI / 180;
  const a = Math.sin((lat2 - lat1) * r / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin((lon2 - lon1) * r / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
function pickBest(cands, parsed) {
  let best = null, bestScore = -1;
  for (const c of cands) {
    const sim = nameSim(parsed.name, c.displayName?.text);
    const d = distM(parsed.lat, parsed.lon, c.location?.latitude, c.location?.longitude);
    const score = sim * 2 + (d == null ? 0.5 : d < 80 ? 1.5 : d < 300 ? 1 : d < 1500 ? 0.4 : 0);
    if (score > bestScore) { best = c; bestScore = score; }
  }
  return bestScore >= 1 ? best : null;
}

async function nearby(lat, lon) {
  const r = await fetchJson('https://places.googleapis.com/v1/places:searchNearby', {
    method: 'POST', headers: pHeaders(PLACE_FIELDS.map((f) => 'places.' + f).join(',')),
    body: JSON.stringify({ locationRestriction: { circle: { center: { latitude: lat, longitude: lon }, radius: 60 } }, maxResultCount: 5, rankPreference: 'DISTANCE', languageCode: 'id', regionCode: 'ID' }),
  });
  return r.places || [];
}

async function viaPlaces(parsed, ctx) {
  if (parsed.placeId) {
    try { return [await placeDetails(parsed.placeId)]; } catch { /* lanjut cari dengan nama */ }
  }
  if (parsed.type === 'search') {
    const radius = parsed.zoom ? Math.round(40000000 / 2 ** parsed.zoom) : 5000;
    const out = [];
    let token;
    for (let page = 0; page < 3 && out.length < ctx.maxPerSearch; page++) {
      const r = await textSearch(parsed.query, { lat: parsed.lat, lon: parsed.lon, radius, pageToken: token });
      out.push(...(r.places || []));
      token = r.nextPageToken;
      if (!token) break;
      await sleep(1200);
    }
    return out.slice(0, ctx.maxPerSearch);
  }
  if (!parsed.name) {
    if (parsed.lat == null) return [];
    const near = await nearby(parsed.lat, parsed.lon); // link berisi koordinat saja
    return near.length ? [near[0]] : [];
  }
  const r = await textSearch(parsed.name, { lat: parsed.lat, lon: parsed.lon, radius: parsed.precise ? 300 : 3000, pageSize: 5 });
  const best = pickBest(r.places || [], parsed) || (parsed.lat == null ? (r.places || [])[0] : null);
  return best ? [best] : [];
}

// ── 6. Cadangan tanpa Places API: Firecrawl / OpenStreetMap / Nominatim ──
async function reverseGeocode(lat, lon) {
  try {
    const r = await fetchJson(`${NOMINATIM}/reverse?format=json&zoom=18&addressdetails=1&accept-language=id&lat=${lat}&lon=${lon}`, { timeout: 15000 });
    const a = r.address || {};
    return {
      address: r.display_name ? r.display_name.split(', ').slice(0, -2).join(', ') : '',
      city: normCity(a.city || a.county || a.regency || a.town || a.municipality || ''),
      province: normProvince(a.state || a.province || ''),
      osmName: r.name || '',
    };
  } catch { return {}; }
}
async function osmNearby(parsed) {
  if (parsed.lat == null) return null;
  const nameRe = tokens(parsed.name).filter((t) => t.length > 2).slice(0, 3).join('|');
  if (!nameRe) return null;
  const q = `[out:json][timeout:25];nwr(around:250,${parsed.lat},${parsed.lon})["name"~"${nameRe.replace(/["\\]/g, '')}",i];out center tags 10;`;
  try {
    const r = await fetchJson(OVERPASS, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 30000 });
    let best = null, bestSim = 0;
    for (const el of r.elements || []) { const s = nameSim(parsed.name, el.tags?.name); if (s > bestSim) { best = el; bestSim = s; } }
    return bestSim >= 0.5 ? best.tags : null;
  } catch { return null; }
}

async function viaFallback(parsed, ctx, emit) {
  if (parsed.type === 'search') throw new Error('Link hasil pencarian Maps butuh GOOGLE_PLACES_API_KEY. Tempel link per tempat, atau aktifkan Places API.');
  const lead = makeLead({
    name: parsed.name || '', category: ctx.category !== 'auto' ? ctx.category : (categorize([], parsed.name) || ctx.fallbackCategory),
    lat: parsed.lat, lon: parsed.lon, mapsUrl: ctx.link, sources: ['Google Maps (link)'], sourceUrls: [ctx.link],
  });
  // a) Firecrawl membaca halaman Maps (render JavaScript)
  if (firecrawl.enabled()) {
    try {
      emit({ type: 'progress', message: `Firecrawl membaca halaman Maps: ${parsed.name || 'tempat'}` });
      const f = await firecrawl.scrape(ctx.resolved, {});
      const text = f.markdown || '';
      const ext = (f.links || []).filter((l) => /^https?:/.test(l) && !/google\.|gstatic|goo\.gl|youtube|schema\.org/.test(l));
      if (!lead.name && f.title) lead.name = f.title.replace(/\s*-\s*Google Maps.*$/i, '').trim();
      lead.phones.push(...extractWaLinks(ext.join(' ')), ...extractPhones(text).slice(0, 3));
      if (!lead.website) lead.website = ext.find((l) => !/(facebook|instagram|tiktok|wa\.me|whatsapp)/.test(l)) || null;
      Object.assign(lead, Object.fromEntries(Object.entries(extractSocials(ext.join(' '))).filter(([k]) => !lead[k])));
      const rating = text.match(/\b([1-5][.,]\d)\s*(?:\(|bintang|stars?)/i);
      if (rating) lead.rating = parseFloat(rating[1].replace(',', '.'));
      const rev = text.match(/\(([\d.,]+)\)\s*(?:ulasan|reviews?)?/i);
      if (rev) lead.reviews = parseInt(rev[1].replace(/[.,]/g, ''), 10) || null;
      lead.sources.push('Firecrawl');
    } catch (e) { emit({ type: 'warn', message: `Firecrawl: ${e.message}` }); }
  }
  // b) OpenStreetMap di sekitar titik untuk telepon/website/kategori
  const tags = await osmNearby(parsed);
  if (tags) {
    lead.phones.push(...[tags.phone, tags['contact:phone'], tags.mobile, tags['contact:mobile'], tags['contact:whatsapp']].filter(Boolean).flatMap((p) => String(p).split(/[;,/]/)));
    if (!lead.website) lead.website = tags.website || tags['contact:website'] || null;
    if (!lead.email) lead.emails.push(...[tags.email, tags['contact:email']].filter(Boolean));
    if (tags['contact:whatsapp']) confirmWa(lead, normalize(tags['contact:whatsapp']));
    if (ctx.category === 'auto') lead.category = categorize([], lead.name, tags) || lead.category;
    if (!lead.openingHours) lead.openingHours = tags.opening_hours || null;
    lead.sources.push('OpenStreetMap');
  }
  // c) Alamat, kota & provinsi dari koordinat
  if (parsed.lat != null) {
    const g = await reverseGeocode(parsed.lat, parsed.lon);
    lead.address = lead.address || g.address || '';
    lead.city = g.city || ''; lead.province = g.province || '';
    if (!lead.name && g.osmName) lead.name = g.osmName;
    await sleep(1000); // kebijakan Nominatim: maks. 1 permintaan/detik
  }
  if (!lead.name) throw new Error('Nama tempat tidak terbaca dari link');
  lead.partial = true;
  return [finalize(lead)];
}

// ── 7. Proses satu link ──
async function processLink(link, ctx, emit) {
  const resolved = /goo\.gl|g\.page|g\.co\//.test(link) ? await resolveLink(link) : link;
  let parsed = parseMapsUrl(resolved);
  if (parsed.cid && !parsed.name && parsed.lat == null && !parsed.placeId) {
    try { const u = await followCid(parsed.cid); if (u) parsed = { ...parseMapsUrl(u), cid: parsed.cid }; } catch { /* lanjut */ }
  }
  if (parsed.type === 'invalid') throw new Error('Bukan link tempat Google Maps');
  if (parsed.type === 'directions') throw new Error('Link rute (directions) tidak didukung — buka tempatnya lalu salin link "Bagikan"');
  const c = { ...ctx, link, resolved, parsed };
  if (placesEnabled() && !ctx.noPlaces) {
    try {
      const places = await viaPlaces(parsed, c);
      const ok = places.filter((p) => !p.businessStatus || p.businessStatus !== 'CLOSED_PERMANENTLY');
      if (ok.length) return { parsed, leads: ok.map((p) => leadFromPlace(p, c)), closed: places.length - ok.length };
      if (places.length) throw new Error('Tempat sudah tutup permanen');
    } catch (e) {
      if (/tutup permanen/.test(e.message)) throw e;
      emit({ type: 'warn', message: `Places API: ${e.message.slice(0, 140)} — mencoba cara lain` });
    }
  }
  return { parsed, leads: await viaFallback(parsed, c, emit) };
}

module.exports = { normProvince, extractLinks, resolveLink, parseMapsUrl, categorize, processLink, placesEnabled, nameSim };
