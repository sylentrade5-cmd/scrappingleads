// Klien Firecrawl API v2 (https://firecrawl.dev). Mendukung hingga 20 API key dengan
// rotasi otomatis (lihat keypool.js): bila satu key habis kredit/ditolak/dibatasi, pindah ke key berikutnya.
// Dipakai untuk: pencarian web (+ isi halaman sekaligus), scrape halaman yang dirender
// JavaScript / dilindungi anti-bot, dan ekstraksi data terstruktur berbasis AI.
const { fetchJson } = require('./http');

const BASE = (process.env.FIRECRAWL_API_URL || 'https://api.firecrawl.dev').replace(/\/$/, '');
const pool = require('./keypool').firecrawl;
// Aktif bila ada minimal satu key (meski sedang istirahat; permintaan akan memberi pesan yang jelas).
const enabled = () => pool.count() > 0;
const headers = (key) => ({ Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' });
let notify = (msg) => console.log('[firecrawl]', msg);
function onNotice(fn) { const prev = notify; notify = fn; return () => { notify = prev; }; }

let creditsUsed = 0;

// Skema AI: daftar bisnis yang ada di sebuah halaman (satu bisnis atau direktori banyak bisnis).
const BUSINESS_SCHEMA = {
  type: 'object',
  properties: {
    businesses: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          category: { type: 'string', description: 'hotel, homestay, guest house, villa, restoran, cafe, tour/travel agent, dll.' },
          whatsapp: { type: 'string', description: 'Nomor WhatsApp jika disebutkan (wa.me, "WA", "WhatsApp")' },
          phone: { type: 'string' },
          email: { type: 'string' },
          address: { type: 'string' },
          city: { type: 'string' },
          website: { type: 'string' },
          instagram: { type: 'string' },
          facebook: { type: 'string' },
          tiktok: { type: 'string' },
          description: { type: 'string', description: 'Ringkasan singkat maks. 200 karakter' },
        },
        required: ['name'],
      },
    },
  },
  required: ['businesses'],
};
const BUSINESS_PROMPT = 'Ambil semua usaha pariwisata/kuliner (hotel, homestay, villa, restoran, cafe, tour & travel) yang tercantum di halaman ini beserta kontaknya. Jangan mengarang data; kosongkan kolom yang tidak ada di halaman.';

const LABEL = { exhausted: 'kredit habis', invalid: 'key ditolak', limited: 'kena batas kecepatan', error: 'server/jaringan bermasalah' };

async function call(path, body, timeout = 90000, { emit } = {}) {
  const tryOrder = pool.order();
  if (!tryOrder.length) {
    throw new Error(pool.count() ? 'Firecrawl: semua API key sedang tidak bisa dipakai (kredit habis / ditolak / istirahat). Tambah atau cek key di Sumber & Pengaturan.' : 'Firecrawl: belum ada API key');
  }
  let lastErr;
  for (const idx of tryOrder) {
    const k = pool.keyAt(idx);
    try {
      const res = await fetchJson(`${BASE}${path}`, { method: 'POST', headers: headers(k.key), body: JSON.stringify(body), timeout });
      if (res.success === false) { const e = new Error(res.error || 'permintaan gagal'); e.body = res.error; throw e; }
      const used = typeof res.creditsUsed === 'number' ? res.creditsUsed : 0;
      creditsUsed += used;
      pool.markOk(idx, used);
      return res;
    } catch (e) {
      lastErr = e;
      const { rotate, reason } = pool.markFail(idx, e);
      if (!rotate) throw new Error(`Firecrawl: ${e.body || e.message}`.slice(0, 300));
      const n = pool.order()[0];
      const msg = `Firecrawl key #${idx + 1} ${LABEL[reason] || 'gagal'}${n != null && n !== idx ? ` → pindah ke key #${n + 1}` : ''}`;
      (emit || notify)(msg);
    }
  }
  throw new Error(`Firecrawl: semua key gagal (${String(lastErr?.body || lastErr?.message || '').slice(0, 160)})`);
}

// Cek sisa kredit setiap key (GET /v2/team/credit-usage). Tidak memakai kredit.
async function checkCredits() {
  const out = [];
  for (let idx = 0; idx < pool.count(); idx++) {
    const k = pool.keyAt(idx);
    if (k.disabled) continue;
    try {
      const r = await fetchJson(`${BASE}/v2/team/credit-usage`, { headers: headers(k.key), timeout: 20000 });
      const d = r.data || {};
      pool.updateUsage(idx, { remaining: d.remainingCredits, plan: d.planCredits, periodEnd: d.billingPeriodEnd });
      out.push({ idx, ok: true, remaining: r.data?.remainingCredits });
    } catch (e) {
      if (e.status === 401 || e.status === 403) pool.markInvalid(idx, `HTTP ${e.status}: key ditolak`);
      out.push({ idx, ok: false, error: e.message.slice(0, 160) });
    }
  }
  return out;
}

// Pencarian web. Dengan scrape=true, isi halaman (markdown + link, atau JSON AI) ikut dikembalikan.
async function search(query, { limit = 10, scrape = false, ai = false, tbs, emit } = {}) {
  const body = { query: query.slice(0, 500), limit: Math.min(100, Math.max(1, limit)), sources: [{ type: 'web' }], country: 'ID', location: 'Indonesia', ignoreInvalidURLs: true };
  if (tbs) body.tbs = tbs;
  if (scrape) body.scrapeOptions = scrapeOptions(ai);
  const res = await call('/v2/search', body, scrape ? 180000 : 60000, { emit });
  const web = res.data?.web || (Array.isArray(res.data) ? res.data : []);
  return web.map((r) => ({
    title: r.title || r.metadata?.title || '',
    url: r.url || r.metadata?.sourceURL || r.metadata?.url || '',
    snippet: r.description || r.snippet || '',
    markdown: r.markdown || '',
    links: r.links || [],
    json: r.json || r.extract || null,
  }));
}

async function scrape(url, { ai = false, html = false, emit } = {}) {
  const res = await call('/v2/scrape', { url, ...scrapeOptions(ai, html) }, 120000, { emit });
  const d = res.data || {};
  return { url: d.metadata?.sourceURL || url, title: d.metadata?.title || '', markdown: d.markdown || '', html: d.rawHtml || d.html || '', links: d.links || [], json: d.json || d.extract || null, status: d.metadata?.statusCode };
}

function scrapeOptions(ai, html = false) {
  const formats = html ? ['rawHtml', 'links'] : ['markdown', 'links'];
  if (ai) formats.push({ type: 'json', schema: BUSINESS_SCHEMA, prompt: BUSINESS_PROMPT });
  return { formats, onlyMainContent: false, timeout: 45000 };
}

module.exports = { enabled, search, scrape, checkCredits, onNotice, pool, BUSINESS_SCHEMA, credits: () => creditsUsed };
