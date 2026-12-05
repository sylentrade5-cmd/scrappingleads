// Penghubung ke skrip Python gratis (Playwright + BeautifulSoup) di folder scrapers/.
// Skrip menulis satu objek JSON per baris; baris progress/warn diteruskan ke log pencarian.
const { spawn, execFile } = require('child_process');
const path = require('path');

const PYTHON = process.env.PYTHON_BIN || 'python3';
const DIR = path.join(__dirname, '..', '..', 'scrapers');
const status = { search: false, browser: false, checked: false, detail: '' };

// Cek sekali saat server mulai (tidak memblokir): apakah requests+bs4 dan Playwright+Chromium siap.
function check() {
  if (process.env.FREE_SCRAPER === '0') { status.checked = true; status.detail = 'dimatikan (FREE_SCRAPER=0)'; return Promise.resolve(status); }
  const probe = (code, timeout) => new Promise((res) => execFile(PYTHON, ['-c', code], { timeout }, (err) => res(!err)));
  return Promise.all([
    probe('import requests, bs4, lxml', 15000),
    probe('from playwright.sync_api import sync_playwright\np=sync_playwright().start()\nb=p.chromium.launch(args=["--no-sandbox"])\nb.close()\np.stop()', 60000),
  ]).then(([s, b]) => {
    Object.assign(status, { search: s, browser: b && s, checked: true });
    status.detail = s ? (b ? 'siap (pencarian + Playwright)' : 'pencarian siap; Playwright/Chromium belum terpasang') : 'belum terpasang: pip install -r scrapers/requirements.txt';
    return status;
  });
}
const freeReady = () => status.search;
const browserReady = () => status.browser;

function run(script, args, { onLine, timeoutMs = 10 * 60e3, signal } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(PYTHON, ['-u', path.join(DIR, script), ...args], { cwd: DIR, env: process.env });
    const items = [];
    let buf = '', err = '', fatal = null;
    const timer = setTimeout(() => { child.kill('SIGKILL'); fatal = fatal || `waktu habis (${Math.round(timeoutMs / 1000)} dtk)`; }, timeoutMs);
    if (signal) signal.addEventListener('abort', () => child.kill('SIGKILL'), { once: true });
    child.stdout.on('data', (d) => {
      buf += d;
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
        if (!line) continue;
        let ev; try { ev = JSON.parse(line); } catch { continue; }
        if (ev.type === 'item') { delete ev.type; items.push(ev); onLine?.({ type: 'item', item: ev }); }
        else if (ev.type === 'error') fatal = ev.message;
        else onLine?.(ev);
      }
    });
    child.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    child.on('error', (e) => { clearTimeout(timer); reject(new Error(`Python tidak bisa dijalankan (${PYTHON}): ${e.message}`)); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (fatal) return reject(new Error(fatal));
      if (code !== 0 && !items.length) return reject(new Error(`Skrip ${script} gagal: ${err.split('\n').filter(Boolean).slice(-2).join(' ').slice(0, 300) || 'kode ' + code}`));
      resolve(items);
    });
  });
}

const freeSearch = (q, { num = 20, recency = '' } = {}) => run('free_search.py', ['search', '--q', q, '--n', String(num), '--recency', recency || ''], { timeoutMs: 60e3 });
const mapsSearch = (q, location, limit, onLine) => run('gmaps_playwright.py', ['search', '--q', q, '--location', location, '--limit', String(limit)], { onLine, timeoutMs: Math.max(5, limit) * 15e3 });
const mapsPlaces = (urls, onLine) => run('gmaps_playwright.py', ['place', ...urls.flatMap((u) => ['--url', u])], { onLine, timeoutMs: Math.max(3, urls.length) * 30e3 });
const render = async (url) => (await run('free_render.py', ['render', '--url', url], { timeoutMs: 60e3 }))[0] || null;

module.exports = { check, status, freeReady, browserReady, run, freeSearch, mapsSearch, mapsPlaces, render };
