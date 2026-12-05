// Upscale Leads — server API + penyaji PWA.
require('./lib/env')();
const path = require('path');
const express = require('express');
const CATEGORIES = require('./data/categories');
const { LeadStore } = require('./lib/lead');
const { enrichLead } = require('./lib/enrich');
const { limiter } = require('./lib/http');
const { provider, available: searchProviders } = require('./lib/websearch');
const auth = require('./lib/auth');
const py = require('./lib/py');
const keypool = require('./lib/keypool');
const { BUYERS } = require('./data/buyers');

auth.bootstrap();
py.check().then((st) => console.log(`Opsi gratis (Python): ${st.detail}`));
const stealth = require('./lib/stealth');
stealth.check().then((st) => console.log(`Browser Stealth (playwright-extra): ${st.detail}`));

// Sumber data. modes: 'business' (Bisnis) dan/atau 'buyer' (Calon Buyer).
const SOURCES = {
  osm: require('./sources/osm'),
  google: require('./sources/google'),
  maps_apify: require('./sources/maps_apify'),
  maps_free: require('./sources/maps_free'),
  firecrawl: require('./sources/firecrawl'),
  social: require('./sources/social'),
  social_apify: require('./sources/social_apify'),
  dinas: require('./sources/dinas'),
  buyer_web: require('./sources/buyer_web'),
  buyer_browser: require('./sources/buyer_browser'),
};
const modesOf = (s) => s.modes || ['business'];

const app = express();
app.set('trust proxy', 1); // di belakang ngrok / reverse proxy
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => {
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

// Hanya karyawan UPSCALE yang login yang bisa mengakses aplikasi & API.
app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use(auth.guard);
app.use('/api/auth', auth.router(express));
app.get('/login', (req, res) => {
  if (req.user) return res.redirect(302, '/');
  res.sendFile(path.join(__dirname, '..', 'public', 'login.html'));
});

app.get('/api/status', (req, res) => {
  res.json({
    ok: true,
    version: '1.0.0',
    user: { email: req.user.email, name: req.user.name, role: req.user.role },
    searchProvider: provider(),
    searchProviders: searchProviders(),
    free: { search: py.status.search, browser: py.status.browser, checked: py.status.checked, detail: py.status.detail },
    stealth: { ready: stealth.status.ready, detail: stealth.status.detail },
    keys: Object.fromEntries(['firecrawl', 'apify'].map((n) => [n, { total: keypool[n].count(), usable: keypool[n].order().length, max: keypool[n].MAX_KEYS }])),
    categories: Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [k, v.label])),
    buyerCategories: Object.fromEntries(Object.entries(BUYERS).map(([k, v]) => [k, { label: v.label, needsKeyword: !v.object }])),
    sources: Object.fromEntries(Object.entries(SOURCES).map(([k, s]) => [k, { label: s.label, enabled: !!s.enabled(), modes: modesOf(s) }])),
  });
});

// Pencarian lead secara streaming (Server-Sent Events).
app.get('/api/search', async (req, res) => {
  const q = req.query;
  const mode = q.mode === 'buyer' ? 'buyer' : 'business';
  const category = String(q.category || '');
  const province = String(q.province || '').trim();
  const city = String(q.city || '').trim();
  const keyword = String(q.keyword || '').trim().slice(0, 60);
  const validCat = mode === 'buyer' ? BUYERS[category] : CATEGORIES[category];
  if (!validCat || !province) return res.status(400).json({ error: 'Kategori dan provinsi wajib diisi.' });
  if (mode === 'buyer' && !BUYERS[category].object && !keyword) return res.status(400).json({ error: 'Buyer Lainnya wajib diisi kata kunci.' });
  const sources = String(q.sources || '').split(',').filter((s) => SOURCES[s] && modesOf(SOURCES[s]).includes(mode));
  if (!sources.length) return res.status(400).json({ error: 'Pilih minimal satu sumber data untuk mode ini.' });
  const opts = {
    mode, category, province, city, keyword,
    recency: ['w', 'm', 'y'].includes(q.recency) ? q.recency : '',
    onlyContact: q.onlyContact !== '0',
    searchProvider: String(q.searchProvider || 'auto'),
    limit: Math.min(Number(q.limit) || 200, 1000),
    platforms: String(q.platforms || '').split(',').filter(Boolean),
    dinasUrls: String(q.dinasUrls || '').split(/[\n,\s]+/).filter((u) => /^https?:\/\//.test(u)).slice(0, 20),
  };
  // Mode buyer: tidak ada enrichment (data dibatasi pada isi postingan publik)
  const enrich = q.enrich === '1' && mode === 'business';

  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  let closed = false;
  req.on('close', () => { closed = true; });
  const send = (ev) => { if (!closed) res.write(`data: ${JSON.stringify(ev)}\n\n`); };
  const ping = setInterval(() => send({ type: 'ping' }), 15000);

  const store = new LeadStore();
  const emitLead = (lead) => {
    const { lead: l, isNew } = store.upsert(lead);
    send({ type: isNew ? 'lead' : 'update', lead: l });
  };

  try {
    send({ type: 'start', sources, total: 0 });
    await Promise.all(sources.map(async (sid) => {
      const src = SOURCES[sid];
      if (!src.enabled()) { send({ type: 'warn', source: sid, message: `${src.label} belum dikonfigurasi (lihat Pengaturan → Sumber Data).` }); return; }
      try {
        const leads = await src.search(opts, send);
        if (closed) return;
        leads.forEach(emitLead);
        send({ type: 'source-done', source: sid, count: leads.length });
      } catch (e) {
        send({ type: 'warn', source: sid, message: `${src.label}: ${e.message}` });
      }
    }));

    if (enrich && !closed) {
      const targets = store.all().filter((l) => l.website);
      send({ type: 'progress', source: 'enrich', message: `Enrichment: memeriksa ${targets.length} website bisnis…` });
      const run = limiter(6);
      let done = 0;
      await Promise.all(targets.map((l) => run(async () => {
        if (closed) return;
        const { lead, changed } = await enrichLead(l);
        done++;
        if (changed) { store.index(lead); send({ type: 'update', lead }); }
        if (done % 5 === 0 || done === targets.length) send({ type: 'progress', source: 'enrich', message: `Enrichment: ${done}/${targets.length} website` });
      })));
    }
    send({ type: 'done', total: store.all().length });
  } catch (e) {
    send({ type: 'error', message: e.message });
  } finally {
    clearInterval(ping);
    res.end();
  }
});

// Enrichment manual untuk satu lead (dari halaman detail).
app.post('/api/enrich', async (req, res) => {
  try {
    const { finalize } = require('./lib/lead');
    const lead = finalize({ phones: [], emails: [], sources: [], sourceUrls: [], ...req.body });
    const { lead: out } = await enrichLead(lead);
    res.json(out);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Kelola API key dengan rotasi otomatis — khusus admin. :pool = firecrawl (maks. 20) | apify (maks. 10)
const firecrawlLib = require('./lib/firecrawl');
const apifyLib = require('./lib/apify');
const POOLS = { firecrawl: { pool: keypool.firecrawl, check: firecrawlLib.checkCredits }, apify: { pool: keypool.apify, check: apifyLib.checkLimits } };
const adminOnly = (req, res, next) => (req.user?.role === 'admin' ? next() : res.status(403).json({ error: 'Hanya admin yang dapat mengelola API key.' }));
const poolOf = (req, res, next) => { req.kp = POOLS[req.params.pool]; return req.kp ? next() : res.status(404).json({ error: 'Layanan tidak dikenal' }); };
const keysOut = (kp) => ({ max: kp.pool.MAX_KEYS, keys: kp.pool.list() });
app.get('/api/admin/keys/:pool', adminOnly, poolOf, (req, res) => res.json(keysOut(req.kp)));
app.put('/api/admin/keys/:pool', adminOnly, poolOf, (req, res) => {
  try { req.kp.pool.save(req.body?.keys); res.json(keysOut(req.kp)); } catch (e) { res.status(400).json({ error: e.message }); }
});
app.post('/api/admin/keys/:pool/check', adminOnly, poolOf, async (req, res) => {
  try { await req.kp.check(); res.json(keysOut(req.kp)); } catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/admin/keys/:pool/reset', adminOnly, poolOf, (req, res) => { req.kp.pool.resetStatus(); res.json(keysOut(req.kp)); });

// Import dari link Google Maps (tempel satu/banyak link). Respons streaming NDJSON.
const gmaps = require('./lib/gmaps');

// Import banyak link sekaligus lewat Apify (satu run) atau scraper gratis Playwright (satu browser).
async function importBatch(engine, links, ctx, send, emitLead, isClosed) {
  const prepared = [];
  for (let i = 0; i < links.length; i++) {
    try {
      const url = /goo\.gl|g\.page|g\.co\//.test(links[i]) ? await gmaps.resolveLink(links[i]) : links[i];
      const parsed = gmaps.parseMapsUrl(url);
      if (parsed.type === 'directions') throw new Error('Link rute (directions) tidak didukung — buka tempatnya lalu salin link "Bagikan"');
      if (parsed.type === 'invalid') throw new Error('Bukan link tempat Google Maps');
      prepared.push({ i, link: links[i], url, parsed });
    } catch (e) { send({ type: 'link', index: i, link: links[i], ok: false, error: e.message }); }
  }
  if (!prepared.length || isClosed()) return;
  const say = (m) => send({ type: 'progress', message: m });

  if (engine === 'apify') {
    say(`Maps by Apify: mengirim ${prepared.length} link dalam satu run…`);
    const leads = await SOURCES.maps_apify.fromUrls(prepared.map((p) => p.url), ctx, say);
    leads.forEach(emitLead);
    for (const p of prepared) {
      const hit = leads.filter((l) => p.parsed.type === 'search' || (p.parsed.name && gmaps.nameSim(p.parsed.name, l.name) >= 0.5));
      send({ type: 'link', index: p.i, link: p.link, ok: true, kind: p.parsed.type, name: p.parsed.query || p.parsed.name || hit[0]?.name || '', count: p.parsed.type === 'search' ? hit.length : Math.min(1, hit.length) || undefined });
    }
    return;
  }

  // Gratis (Playwright): link tempat dibaca dalam satu sesi browser; link pencarian dijalankan terpisah.
  const places = prepared.filter((p) => p.parsed.type !== 'search');
  const searches = prepared.filter((p) => p.parsed.type === 'search');
  const toLead = (d) => SOURCES.maps_free.itemToLead(d, ctx);
  if (places.length) {
    say(`Maps Gratis (Playwright): membaca ${places.length} tempat — ±3–6 dtk per tempat`);
    const got = new Set();
    try {
      await py.mapsPlaces(places.map((p) => p.url), (ev) => {
        if (ev.type === 'item') {
          const p = places[ev.item.index];
          const l = toLead(ev.item);
          if (l) emitLead(l);
          if (p) { got.add(p.i); send({ type: 'link', index: p.i, link: p.link, ok: !!l, kind: 'place', name: ev.item.name, count: l ? 1 : 0, ...(l ? {} : { error: 'Tempat tutup permanen' }) }); }
        } else if (ev.message) send({ type: ev.type === 'warn' ? 'warn' : 'progress', message: `Maps Gratis: ${ev.message}` });
      });
    } catch (e) { send({ type: 'warn', message: `Maps Gratis: ${e.message}` }); }
    for (const p of places) if (!got.has(p.i)) send({ type: 'link', index: p.i, link: p.link, ok: false, error: 'Tidak terbaca oleh scraper gratis' });
  }
  for (const p of searches) {
    if (isClosed()) return;
    try {
      const items = await py.mapsSearch(p.parsed.query, '', ctx.maxPerSearch, (ev) => { if (ev.message) say(`Maps Gratis: ${ev.message}`); });
      const leads = items.map(toLead).filter(Boolean);
      leads.forEach(emitLead);
      send({ type: 'link', index: p.i, link: p.link, ok: true, kind: 'search', name: p.parsed.query, count: leads.length });
    } catch (e) { send({ type: 'link', index: p.i, link: p.link, ok: false, error: e.message }); }
  }
}
app.post('/api/maps/import', async (req, res) => {
  const links = gmaps.extractLinks(req.body?.text).slice(0, 200);
  if (!links.length) return res.status(400).json({ error: 'Tidak ada link Google Maps di teks yang ditempel.' });
  const cat = String(req.body?.category || 'auto');
  const ctx = {
    category: CATEGORIES[cat] ? cat : 'auto',
    fallbackCategory: CATEGORIES[req.body?.fallbackCategory] ? req.body.fallbackCategory : 'lainnya',
    maxPerSearch: Math.min(60, Math.max(5, Number(req.body?.maxPerSearch) || 60)),
  };
  const enrich = req.body?.enrich !== false;
  // Mesin: auto | places | apify | free | osm
  let engine = String(req.body?.engine || 'auto');
  if (engine === 'auto') engine = gmaps.placesEnabled() ? 'places' : apifyLib.enabled() ? 'apify' : py.browserReady() ? 'free' : 'osm';
  const engineOk = { places: gmaps.placesEnabled(), apify: apifyLib.enabled(), free: py.browserReady(), osm: true }[engine];
  if (!engineOk) return res.status(400).json({ error: { places: 'GOOGLE_PLACES_API_KEY belum diisi.', apify: 'Belum ada API token Apify.', free: 'Opsi gratis belum terpasang (pip install -r scrapers/requirements.txt && python -m playwright install --with-deps chromium).' }[engine] || 'Mesin tidak dikenal' });
  ctx.noPlaces = engine !== 'places';

  res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' });
  let closed = false;
  res.on('close', () => { closed = true; });
  const send = (ev) => { if (!closed) res.write(JSON.stringify(ev) + '\n'); };
  const ping = setInterval(() => send({ type: 'ping' }), 15000);
  const store = new LeadStore();
  const emitLead = (lead) => { const { lead: l, isNew } = store.upsert(lead); send({ type: isNew ? 'lead' : 'update', lead: l }); };

  send({ type: 'start', total: links.length, engine, places: gmaps.placesEnabled(), firecrawl: firecrawlLib.enabled() });
  const run = limiter(engine === 'places' ? 4 : 1);
  let done = 0;
  try {
    if (engine === 'apify' || engine === 'free') {
      await importBatch(engine, links, ctx, send, emitLead, () => closed);
    } else await Promise.all(links.map((link, i) => run(async () => {
      if (closed) return;
      try {
        const { parsed, leads } = await gmaps.processLink(link, ctx, (ev) => send({ ...ev, index: i }));
        leads.forEach(emitLead);
        send({ type: 'link', index: i, link, ok: true, kind: parsed.type, name: parsed.query || parsed.name || leads[0]?.name || '', count: leads.length });
      } catch (e) {
        send({ type: 'link', index: i, link, ok: false, error: e.message });
      }
      done++;
      send({ type: 'progress', message: `Link ${done}/${links.length} diproses` });
    })));

    if (enrich && !closed) {
      const targets = store.all().filter((l) => l.website);
      if (targets.length) send({ type: 'progress', message: `Enrichment: membaca ${targets.length} website untuk WhatsApp, email & sosmed…` });
      const run2 = limiter(5);
      await Promise.all(targets.map((l) => run2(async () => {
        if (closed) return;
        const { lead, changed } = await enrichLead(l);
        if (changed) { store.index(lead); send({ type: 'update', lead }); }
      })));
    }
    send({ type: 'done', total: store.all().length });
  } catch (e) {
    send({ type: 'error', message: e.message });
  } finally {
    clearInterval(ping);
    res.end();
  }
});

const pub = path.join(__dirname, '..', 'public');
app.use(express.static(pub, {
  index: false,
  setHeaders: (res, p) => {
    if (p.endsWith('sw.js')) res.setHeader('Cache-Control', 'no-cache');
    if (p.endsWith('.webmanifest')) res.setHeader('Content-Type', 'application/manifest+json');
  },
}));
app.get(['/', '/index.html'], (req, res) => res.sendFile(path.join(pub, 'index.html')));
app.get('*', (req, res) => (req.path.startsWith('/api/') ? res.status(404).json({ error: 'Tidak ditemukan' }) : res.sendFile(path.join(pub, 'index.html'))));

const PORT = Number(process.env.PORT) || 3000;
if (require.main === module) {
  app.listen(PORT, process.env.HOST || '0.0.0.0', () => console.log(`Upscale Leads berjalan di http://${process.env.HOST || 'localhost'}:${PORT}`));
}
module.exports = app;
