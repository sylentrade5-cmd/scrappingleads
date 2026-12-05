// Klien Apify API v2 dengan rotasi hingga 10 API token (lihat keypool.js).
// Menjalankan actor secara asinkron: mulai run → tunggu selesai → ambil isi dataset.
// Bila token habis kuota / ditolak / dibatasi, run dimulai ulang dengan token berikutnya.
const fs = require('fs');
const path = require('path');
const { fetchJson, sleep } = require('./http');
const pool = require('./keypool').apify;

const BASE = 'https://api.apify.com/v2';
const enabled = () => pool.count() > 0;
const auth = (token) => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });
const LABEL = { exhausted: 'kuota bulanan habis', invalid: 'token ditolak', limited: 'kena batas kecepatan', error: 'server/jaringan bermasalah' };
let notify = (msg) => console.log('[apify]', msg);

// Konfigurasi actor (bisa diubah tanpa menyentuh kode): server/data/apify-actors.json
// atau file di APIFY_ACTORS_FILE. Placeholder {{query}}, {{limit}}, {{location}}, {{since}} diganti saat dijalankan.
function actorsConfig() {
  const file = process.env.APIFY_ACTORS_FILE || path.join(__dirname, '..', 'data', 'apify-actors.json');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function fillTemplate(tpl, vars) {
  if (typeof tpl === 'string') {
    const whole = tpl.match(/^\{\{(\w+)\}\}$/);
    if (whole) return vars[whole[1]]; // pertahankan tipe (angka/array)
    return tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => (vars[k] ?? ''));
  }
  if (Array.isArray(tpl)) return tpl.map((x) => fillTemplate(x, vars));
  if (tpl && typeof tpl === 'object') return Object.fromEntries(Object.entries(tpl).map(([k, v]) => [k, fillTemplate(v, vars)]).filter(([, v]) => v !== undefined && v !== ''));
  return tpl;
}

// Jalankan actor dan kembalikan item dataset. opts: { maxItems, timeoutSecs, emit, label }
async function runActor(actorId, input, { maxItems = 100, timeoutSecs = 300, emit, label = actorId } = {}) {
  const say = (m) => (emit || notify)(m);
  const tryOrder = pool.order();
  if (!tryOrder.length) {
    throw new Error(pool.count() ? 'Apify: semua API token sedang tidak bisa dipakai (kuota habis / ditolak / istirahat). Tambah atau cek token di Sumber & Pengaturan.' : 'Apify: belum ada API token');
  }
  const actorPath = encodeURIComponent(actorId.replace('/', '~'));
  let lastErr;
  for (const idx of tryOrder) {
    const k = pool.keyAt(idx);
    try {
      // 1) mulai run
      const qs = new URLSearchParams({ timeout: String(timeoutSecs), maxItems: String(maxItems) });
      const start = await fetchJson(`${BASE}/acts/${actorPath}/runs?${qs}`, { method: 'POST', headers: auth(k.key), body: JSON.stringify(input), timeout: 60000 });
      const run = start.data;
      say(`Apify ${label}: run dimulai (token #${idx + 1})`);
      // 2) tunggu selesai (long-poll maks. 60 dtk per panggilan)
      let info = run;
      const deadline = Date.now() + (timeoutSecs + 120) * 1000;
      let lastCount = -1;
      while (!['SUCCEEDED', 'FAILED', 'ABORTED', 'TIMED-OUT'].includes(info.status) && Date.now() < deadline) {
        const r = await fetchJson(`${BASE}/actor-runs/${run.id}?waitForFinish=50`, { headers: auth(k.key), timeout: 70000 });
        info = r.data;
        const n = info.stats?.itemCount ?? info.usage?.DATASET_WRITES;
        if (n != null && n !== lastCount) { lastCount = n; say(`Apify ${label}: ${info.status.toLowerCase()} · ${n} data`); }
      }
      if (info.status === 'FAILED' || info.status === 'ABORTED') {
        const msg = `${info.statusMessage || info.status}`;
        const e = new Error(msg); e.body = msg; e.runFailed = true;
        throw e;
      }
      // 3) ambil dataset (juga untuk TIMED-OUT: hasil parsial tetap dipakai)
      const items = await fetchJson(`${BASE}/datasets/${info.defaultDatasetId}/items?clean=true&format=json&limit=${maxItems}`, { headers: auth(k.key), timeout: 120000 });
      pool.markOk(idx, info.usageTotalUsd || 0);
      if (info.status === 'TIMED-OUT') say(`Apify ${label}: batas waktu tercapai, memakai ${items.length} hasil parsial`);
      return Array.isArray(items) ? items : [];
    } catch (e) {
      lastErr = e;
      // Run gagal karena actor/inputnya (bukan token) → jangan ganti token
      if (e.runFailed && !/usage|limit|credit|payment|memory|exceed/i.test(e.body || '')) throw new Error(`Apify ${label}: run gagal — ${e.body}`.slice(0, 300));
      const { rotate, reason } = pool.markFail(idx, e);
      if (!rotate) throw new Error(`Apify ${label}: ${String(e.body || e.message).slice(0, 240)}`);
      const n = pool.order()[0];
      say(`Apify token #${idx + 1} ${LABEL[reason] || 'gagal'}${n != null && n !== idx ? ` → pindah ke token #${n + 1}` : ''}`);
    }
  }
  throw new Error(`Apify: semua token gagal (${String(lastErr?.body || lastErr?.message || '').slice(0, 160)})`);
}

// Jalankan actor berdasarkan nama di konfigurasi (mis. "maps", "instagram_business").
async function runConfigured(name, vars, opts = {}) {
  const cfg = actorsConfig()[name];
  if (!cfg || !cfg.actor) throw new Error(`Actor "${name}" belum diatur di apify-actors.json`);
  const input = fillTemplate(cfg.input || {}, vars);
  return runActor(cfg.actor, input, { maxItems: vars.limit || 100, timeoutSecs: cfg.timeoutSecs || 300, label: cfg.label || name, ...opts });
}

// Cek sisa kuota bulanan tiap token (GET /v2/users/me/limits, gratis).
async function checkLimits() {
  for (let idx = 0; idx < pool.count(); idx++) {
    const k = pool.keyAt(idx);
    if (k.disabled) continue;
    try {
      const r = await fetchJson(`${BASE}/users/me/limits`, { headers: auth(k.key), timeout: 20000 });
      const d = r.data || {};
      const max = d.limits?.maxMonthlyUsageUsd;
      const used = d.current?.monthlyUsageUsd;
      pool.updateUsage(idx, {
        remaining: typeof max === 'number' && typeof used === 'number' ? Math.round((max - used) * 100) / 100 : undefined,
        plan: max, periodEnd: d.monthlyUsageCycle?.endAt,
      });
    } catch (e) {
      if (e.status === 401 || e.status === 403) pool.markInvalid(idx, `HTTP ${e.status}: token ditolak`);
    }
  }
}

module.exports = { enabled, runActor, runConfigured, actorsConfig, fillTemplate, checkLimits, pool, onNotice: (fn) => { notify = fn; } };
