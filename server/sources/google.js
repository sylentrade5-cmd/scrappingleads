// Sumber: Google Places API (New) — data Google Maps resmi. Butuh GOOGLE_PLACES_API_KEY.
const { fetchJson, sleep } = require('../lib/http');
const { makeLead } = require('../lib/lead');
const CATEGORIES = require('../data/categories');

const FIELDS = [
  'places.id', 'places.displayName', 'places.formattedAddress', 'places.nationalPhoneNumber',
  'places.internationalPhoneNumber', 'places.websiteUri', 'places.rating', 'places.userRatingCount',
  'places.googleMapsUri', 'places.location', 'places.priceLevel', 'places.businessStatus',
  'places.editorialSummary', 'places.regularOpeningHours.weekdayDescriptions', 'nextPageToken',
].join(',');

const PRICE = { PRICE_LEVEL_INEXPENSIVE: '$', PRICE_LEVEL_MODERATE: '$$', PRICE_LEVEL_EXPENSIVE: '$$$', PRICE_LEVEL_VERY_EXPENSIVE: '$$$$' };

async function search({ category, province, city, keyword, limit = 60 }, emit) {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  const cat = CATEGORIES[category];
  const where = [city, province].filter(Boolean).join(', ');
  const queries = keyword ? [`${keyword} ${cat.google} di ${where}`] : [`${cat.google} di ${where}`, ...cat.keywords.slice(1, 3).map((k) => `${k} di ${where}`)];
  const leads = [];
  for (const textQuery of queries) {
    let pageToken;
    for (let page = 0; page < 3 && leads.length < limit; page++) {
      emit({ type: 'progress', source: 'google', message: `Google Maps: "${textQuery}" halaman ${page + 1}` });
      const body = { textQuery, languageCode: 'id', regionCode: 'ID', pageSize: 20, ...(pageToken ? { pageToken } : {}) };
      const res = await fetchJson('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': FIELDS },
        body: JSON.stringify(body),
      });
      for (const p of res.places || []) {
        if (p.businessStatus && p.businessStatus !== 'OPERATIONAL') continue;
        leads.push(makeLead({
          name: p.displayName?.text,
          category,
          phones: [p.internationalPhoneNumber, p.nationalPhoneNumber].filter(Boolean),
          website: p.websiteUri || null,
          address: p.formattedAddress || '',
          city, province,
          lat: p.location?.latitude, lon: p.location?.longitude,
          rating: p.rating ?? null,
          reviews: p.userRatingCount ?? null,
          priceLevel: PRICE[p.priceLevel] || null,
          openingHours: p.regularOpeningHours?.weekdayDescriptions?.join('; ') || null,
          description: p.editorialSummary?.text || '',
          mapsUrl: p.googleMapsUri || null,
          sources: ['Google Maps'],
          sourceUrls: [p.googleMapsUri].filter(Boolean),
        }));
      }
      pageToken = res.nextPageToken;
      if (!pageToken) break;
      await sleep(1500);
    }
  }
  emit({ type: 'progress', source: 'google', message: `Google Maps: ${leads.length} tempat ditemukan` });
  return leads;
}

module.exports = { search, id: 'google', label: 'Google Maps', enabled: () => !!process.env.GOOGLE_PLACES_API_KEY };
