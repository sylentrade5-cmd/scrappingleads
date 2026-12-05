// Kumpulan API key dengan rotasi otomatis (dipakai Firecrawl maks. 20 key, Apify maks. 10 key).
// Key dipakai berurutan: tetap di key aktif sampai key itu gagal (kredit habis,
// ditolak, atau terkena batas kecepatan), lalu pindah ke key berikutnya.
//
// Sumber key:  1) disimpan admin lewat aplikasi → DATA_DIR/<nama>-keys.json
//              2) variabel lingkungan, mis. FIRECRAWL_API_KEYS / FIRECRAWL_API_KEY (dipisah koma)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const RATE_COOLDOWN_MS = 60 * 1000;          // kena batas kecepatan (429): istirahat 1 menit
const ERROR_COOLDOWN_MS = 5 * 60 * 1000;      // gangguan server/jaringan: istirahat 5 menit
const EXHAUSTED_RECHECK_MS = 6 * 60 * 60e3;   // kredit habis tanpa info periode: cek lagi tiap 6 jam

function createPool({ name, label = name, max = 20, envVars = [], unit = 'credits', minRemaining = 0, classify }) {
  const MAX_KEYS = max;
  const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', '..', 'data');
  const FILE = path.join(DATA_DIR, `${name}-keys.json`);
  let state = null; // { current, keys: [{ id, key, label, source, status, ... }] }

  const id = (key) => crypto.createHash('sha1').update(key).digest('hex').slice(0, 10);
  const mask = (key) => (key.length > 10 ? `${key.slice(0, 3)}…${key.slice(-4)}` : '••••');

  function envKeys() {
    return envVars.map((v) => process.env[v])
      .filter(Boolean).join(',').split(/[\s,;]+/).map((k) => k.trim()).filter((k) => k.length >= 8);
  }

  function load() {
    if (state) return state;
    let saved = { current: 0, keys: [] };
    try { saved = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { /* belum ada */ }
    const keys = (saved.keys || []).map((k) => ({ ...k, source: 'app' }));
    for (const k of envKeys()) {
      if (!keys.some((x) => x.key === k)) keys.push({ id: id(k), key: k, label: '', source: 'env', status: 'unknown' });
    }
    state = { current: saved.current || 0, keys: keys.slice(0, MAX_KEYS) };
    return state;
  }

  function persist() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const data = { current: state.current, keys: state.keys.filter((k) => k.source === 'app').map(({ source, ...k }) => k) };
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, FILE);
  }

  // Key bisa dipakai bila aktif/belum dicek, atau masa istirahat/periode kreditnya sudah lewat.
  function usable(k, now = Date.now()) {
    if (k.disabled) return false;
    if (k.status === 'invalid') return false;
    if (k.retryAt && now < Date.parse(k.retryAt)) return false;
    return true;
  }

  function count() { return load().keys.length; }
  function anyUsable() { return load().keys.some((k) => usable(k)); }

  // Urutan key yang dicoba untuk satu permintaan: mulai dari key aktif saat ini.
  function order() {
    const s = load();
    const n = s.keys.length;
    const out = [];
    for (let i = 0; i < n; i++) {
      const idx = (s.current + i) % n;
      if (usable(s.keys[idx])) out.push(idx);
    }
    return out;
  }

  function keyAt(idx) { return load().keys[idx]; }

  function markOk(idx, credits) {
    const s = load();
    const k = s.keys[idx];
    if (!k) return;
    const changed = k.status !== 'active' || s.current !== idx;
    k.status = 'active';
    k.lastError = null;
    k.retryAt = null;
    k.lastUsed = new Date().toISOString();
    k.creditsUsed = (k.creditsUsed || 0) + (credits || 0);
    if (typeof k.remaining === 'number' && credits) k.remaining = Math.max(0, k.remaining - credits);
    s.current = idx;
    if (changed || Math.random() < 0.2) persist(); // hemat tulis disk
  }

  // Klasifikasi kegagalan → apakah pindah ke key berikutnya.
  function markFail(idx, err) {
    const s = load();
    const k = s.keys[idx];
    if (!k) return { rotate: false };
    const status = err.status || 0;
    const body = String(err.body || err.message || '').toLowerCase();
    const now = Date.now();
    let rotate = true;
    const kind = classify(status, body);
    if (kind === 'exhausted') {
      k.status = 'exhausted';
      k.remaining = 0;
      k.retryAt = new Date(k.periodEnd && Date.parse(k.periodEnd) > now ? Date.parse(k.periodEnd) + 60e3 : now + EXHAUSTED_RECHECK_MS).toISOString();
    } else if (kind === 'invalid') {
      k.status = 'invalid';
      k.retryAt = null;
    } else if (kind === 'limited') {
      k.status = 'limited';
      k.retryAt = new Date(now + RATE_COOLDOWN_MS).toISOString();
    } else if (kind === 'error') {
      k.status = 'error';
      k.retryAt = new Date(now + ERROR_COOLDOWN_MS).toISOString();
    } else {
      rotate = false; // masalah permintaan, bukan key
    }
    let msg = String(err.body || err.message || '');
    try { const j = JSON.parse(msg); msg = j.error?.message || j.error || j.message || msg; } catch { /* bukan JSON */ }
    k.lastError = `${status ? 'HTTP ' + status + ': ' : ''}${String(msg).replace(/\s+/g, ' ').slice(0, 160)}`;
    k.lastErrorAt = new Date(now).toISOString();
    if (rotate) {
      const next = order().find((i) => i !== idx);
      if (next != null) s.current = next;
    }
    persist();
    return { rotate, reason: k.status };
  }

  function updateUsage(idx, data) {
    const k = load().keys[idx];
    if (!k || !data) return;
    // data: { remaining, plan, periodEnd } (sudah dinormalkan oleh klien layanan)
    k.remaining = typeof data.remaining === 'number' ? data.remaining : k.remaining;
    k.planCredits = typeof data.plan === 'number' ? data.plan : k.planCredits;
    k.periodEnd = data.periodEnd || k.periodEnd || null;
    k.checkedAt = new Date().toISOString();
    if (typeof k.remaining === 'number' && k.remaining <= minRemaining) {
      k.status = 'exhausted';
      k.retryAt = new Date(k.periodEnd && Date.parse(k.periodEnd) > Date.now() ? Date.parse(k.periodEnd) + 60e3 : Date.now() + EXHAUSTED_RECHECK_MS).toISOString();
    } else if (typeof k.remaining === 'number') {
      k.status = 'active'; k.retryAt = null; k.lastError = null;
    }
    persist();
  }

  function markInvalid(idx, msg) {
    const k = load().keys[idx];
    if (!k) return;
    k.status = 'invalid'; k.lastError = msg; k.retryAt = null; k.checkedAt = new Date().toISOString();
    persist();
  }

  // Tampilan aman untuk admin (key tidak pernah dikirim utuh ke browser).
  function list() {
    const s = load();
    return s.keys.map((k, i) => ({
      id: k.id, masked: mask(k.key), unit, label: k.label || '', source: k.source, status: k.status || 'unknown', disabled: !!k.disabled,
      current: i === s.current && usable(k), usable: usable(k),
      remaining: k.remaining ?? null, planCredits: k.planCredits ?? null, periodEnd: k.periodEnd || null,
      creditsUsed: k.creditsUsed || 0, lastUsed: k.lastUsed || null, lastError: k.lastError || null, retryAt: k.retryAt || null, checkedAt: k.checkedAt || null,
    }));
  }

  // Simpan daftar dari panel admin. rows: [{ id?, key?, label?, disabled? }] sesuai urutan prioritas.
  function save(rows) {
    const s = load();
    const old = new Map(s.keys.map((k) => [k.id, k]));
    const next = [];
    const seen = new Set();
    for (const r of rows || []) {
      const raw = String(r.key || '').trim();
      let k;
      if (raw) {
        if (raw.length < 8 || /\s/.test(raw)) throw new Error(`API key ${label} ke-${next.length + 1} tidak valid`);
        const kid = id(raw);
        k = old.get(kid) || { id: kid, key: raw, status: 'unknown' };
      } else if (r.id && old.has(r.id)) {
        k = old.get(r.id);
      } else continue;
      if (seen.has(k.id)) continue;
      seen.add(k.id);
      next.push({ ...k, label: String(r.label ?? k.label ?? '').slice(0, 40), disabled: !!r.disabled, source: k.source === 'env' ? 'env' : 'app' });
      if (next.length >= MAX_KEYS) break;
    }
    // Key dari variabel lingkungan tidak bisa dihapus dari aplikasi; tetap disertakan di akhir.
    for (const k of s.keys) if (k.source === 'env' && !seen.has(k.id) && next.length < MAX_KEYS) next.push(k);
    const curId = s.keys[s.current]?.id;
    state = { current: Math.max(0, next.findIndex((k) => k.id === curId)), keys: next };
    persist();
    return list();
  }

  function resetStatus() {
    const s = load();
    for (const k of s.keys) if (k.status !== 'invalid') { k.status = 'unknown'; k.retryAt = null; k.lastError = null; }
    s.current = Math.max(0, s.keys.findIndex((k) => usable(k)));
    persist();
  }

  function _reset() { state = null; } // untuk pengujian

  return { name, MAX_KEYS, count, anyUsable, order, keyAt, markOk, markFail, updateUsage, markInvalid, list, save, resetStatus, _reset };
}

// Klasifikasi kegagalan Firecrawl
function classifyFirecrawl(status, body) {
  if (status === 402 || /insufficient credits|payment required|credits? (are )?(exhausted|exceeded)|upgrade your plan|out of credits/.test(body)) return 'exhausted';
  if (status === 401 || status === 403 || /unauthorized|invalid (api )?(key|token)/.test(body)) return 'invalid';
  if (status === 429 || /rate limit|too many requests/.test(body)) return 'limited';
  if (status >= 500 || !status) return 'error';
  return 'request';
}

// Klasifikasi kegagalan Apify (kuota bulanan habis, token salah, dibatasi)
function classifyApify(status, body) {
  if (status === 402 || /monthly usage|usage (hard )?limit|exceed(ed)? .*limit|not enough (usage|credit)|platform-feature-disabled|payment|insufficient/.test(body)) return 'exhausted';
  if (status === 401 || /token[- ]?(is )?(not valid|invalid)|user-or-token-not-found|unauthori[sz]ed|authentication/.test(body)) return 'invalid';
  if (status === 429 || /rate[- ]limit|too many requests/.test(body)) return 'limited';
  if (status === 403) return 'invalid';
  if (status >= 500 || !status) return 'error';
  return 'request';
}

const firecrawl = createPool({ name: 'firecrawl', label: 'Firecrawl', max: 20, envVars: ['FIRECRAWL_API_KEYS', 'FIRECRAWL_API_KEY'], unit: 'credits', classify: classifyFirecrawl });
// Apify: anggap habis bila sisa kuota < $0,05 (tidak cukup untuk menjalankan actor)
const apify = createPool({ name: 'apify', label: 'Apify', max: 10, envVars: ['APIFY_API_TOKENS', 'APIFY_API_TOKEN'], unit: 'usd', minRemaining: 0.05, classify: classifyApify });

module.exports = { createPool, firecrawl, apify };
