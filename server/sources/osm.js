// Sumber: OpenStreetMap (Nominatim + Overpass API). Gratis, tanpa API key.
const { fetchJson } = require('../lib/http');
const { confirmWa, makeLead } = require('../lib/lead');
const { normalize } = require('../lib/phone');
const CATEGORIES = require('../data/categories');

const OVERPASS = (process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter,https://overpass.kumi.systems/api/interpreter').split(',');
const NOMINATIM = process.env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org';
const areaCache = new Map();

async function resolveArea(province, city) {
  const q = [city, province, 'Indonesia'].filter(Boolean).join(', ');
  if (areaCache.has(q)) return areaCache.get(q);
  const url = `${NOMINATIM}/search?format=json&limit=5&countrycodes=id&q=${encodeURIComponent(q)}`;
  const res = await fetchJson(url, { timeout: 20000 });
  const rel = res.find((r) => r.osm_type === 'relation') || res[0];
  if (!rel) throw new Error(`Wilayah "${q}" tidak ditemukan di OpenStreetMap`);
  const area = rel.osm_type === 'relation'
    ? { type: 'area', id: 3600000000 + Number(rel.osm_id), name: rel.display_name }
    : { type: 'bbox', bbox: rel.boundingbox, name: rel.display_name };
  areaCache.set(q, area);
  return area;
}

function buildQuery(area, filters, limit) {
  const scope = area.type === 'area' ? '(area.a)' : `(${area.bbox[0]},${area.bbox[2]},${area.bbox[1]},${area.bbox[3]})`;
  const head = area.type === 'area' ? `area(id:${area.id})->.a;` : '';
  const body = filters.map((f) => `nwr${f}${scope};`).join('');
  return `[out:json][timeout:120];${head}(${body});out center tags ${limit};`;
}

async function search({ category, province, city, keyword, limit = 200 }, emit) {
  const cat = CATEGORIES[category];
  emit({ type: 'progress', source: 'osm', message: `OpenStreetMap: mencari wilayah ${city || province}…` });
  const area = await resolveArea(province, city);
  let filters = cat.osm;
  if (keyword) filters = filters.map((f) => `${f}["name"~"${keyword.replace(/["\\]/g, '')}",i]`);
  const q = buildQuery(area, filters, limit);
  let data, lastErr;
  for (const ep of OVERPASS) {
    try {
      emit({ type: 'progress', source: 'osm', message: `OpenStreetMap: query ${new URL(ep).host}…` });
      data = await fetchJson(ep, {
        method: 'POST',
        body: 'data=' + encodeURIComponent(q),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        timeout: 130000,
      });
      break;
    } catch (e) { lastErr = e; }
  }
  if (!data) throw lastErr || new Error('Overpass tidak merespons');
  const leads = [];
  for (const el of data.elements || []) {
    const t = el.tags || {};
    if (!t.name) continue;
    const addr = [t['addr:street'] && (t['addr:housenumber'] ? `${t['addr:street']} No. ${t['addr:housenumber']}` : t['addr:street']),
      t['addr:village'] || t['addr:suburb'], t['addr:district'] || t['addr:subdistrict'], t['addr:city'], t['addr:postcode']]
      .filter(Boolean).join(', ') || t['addr:full'] || '';
    const phones = [t.phone, t['contact:phone'], t.mobile, t['contact:mobile'], t['contact:whatsapp'], t.whatsapp]
      .filter(Boolean).flatMap((p) => String(p).split(/[;,/]/));
    const wa = t['contact:whatsapp'] || t.whatsapp;
    const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
    const lead = makeLead({
      name: t.name,
      category,
      phones,
      email: t.email || t['contact:email'] || null,
      website: t.website || t['contact:website'] || t.url || null,
      address: addr,
      city: city || t['addr:city'] || '',
      province,
      lat, lon,
      stars: t.stars ? Number(t.stars) || null : null,
      openingHours: t.opening_hours || null,
      description: [t.cuisine && `Kuliner: ${t.cuisine.replace(/;/g, ', ')}`, t.rooms && `${t.rooms} kamar`, t.description].filter(Boolean).join(' · '),
      instagram: t['contact:instagram'] ? toUrl('instagram.com', t['contact:instagram']) : null,
      facebook: t['contact:facebook'] ? toUrl('facebook.com', t['contact:facebook']) : null,
      tiktok: t['contact:tiktok'] ? toUrl('tiktok.com/@', t['contact:tiktok']) : null,
      mapsUrl: lat ? `https://www.google.com/maps/search/?api=1&query=${lat},${lon}` : null,
      sources: ['OpenStreetMap'],
      sourceUrls: [`https://www.openstreetmap.org/${el.type}/${el.id}`],
    });
    if (wa) confirmWa(lead, normalize(wa));
    leads.push(lead);
  }
  emit({ type: 'progress', source: 'osm', message: `OpenStreetMap: ${leads.length} tempat ditemukan` });
  return leads;
}

function toUrl(host, v) {
  if (/^https?:\/\//.test(v)) return v;
  return `https://${host.replace(/\/@$/, '/@')}${host.endsWith('@') ? '' : '/'}${String(v).replace(/^@/, '')}`;
}

module.exports = { search, id: 'osm', label: 'OpenStreetMap', enabled: () => true };
