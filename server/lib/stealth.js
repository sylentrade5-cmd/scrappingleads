// Browser Chromium dengan playwright-extra + puppeteer-extra-plugin-stealth.
// Stealth menyamarkan tanda-tanda browser otomatis (navigator.webdriver, "HeadlessChrome",
// plugin, WebGL, dll.) sehingga halaman tampil seperti untuk pengunjung biasa.
//
// Kebijakan: TIDAK ada pemecah CAPTCHA. Bila situs tetap menampilkan CAPTCHA / halaman
// verifikasi, pencarian di situs itu dihentikan dan diberi jeda, bukan diakali.
let chromium = null;
let loadError = null;
try {
  chromium = require('playwright-extra').chromium;
  chromium.use(require('puppeteer-extra-plugin-stealth')());
} catch (e) { loadError = e.message; }

const status = { ready: false, checked: false, detail: 'memeriksa…' };

const UAS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36 Edg/137.0.0.0',
];
const pickUa = () => UAS[Math.floor(Math.random() * UAS.length)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jitter = (lo, hi) => sleep(lo + Math.random() * (hi - lo));

async function launch() {
  if (!chromium) throw new Error(`playwright-extra belum terpasang (${loadError || 'npm install'})`);
  const browser = await chromium.launch({
    headless: process.env.STEALTH_HEADLESS !== '0',
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-blink-features=AutomationControlled', '--lang=id-ID'],
  });
  const context = await browser.newContext({
    locale: 'id-ID',
    timezoneId: 'Asia/Jakarta',
    userAgent: pickUa(),
    viewport: { width: 1280 + Math.floor(Math.random() * 160), height: 800 + Math.floor(Math.random() * 120) },
    extraHTTPHeaders: { 'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.7,en;q=0.6' },
  });
  // Hemat bandwidth: lewati gambar, video & font
  await context.route('**/*', (r) => (['image', 'media', 'font'].includes(r.request().resourceType()) ? r.abort() : r.continue()));
  return { browser, context, close: () => browser.close().catch(() => {}) };
}

// Gerakan & gulir ringan seperti pengunjung biasa (juga memicu konten yang dimuat malas)
async function humanize(page) {
  try {
    const { width, height } = page.viewportSize() || { width: 1280, height: 800 };
    for (let i = 0; i < 3; i++) {
      await page.mouse.move(100 + Math.random() * (width - 200), 100 + Math.random() * (height - 200), { steps: 8 });
      await page.mouse.wheel(0, 300 + Math.random() * 500);
      await jitter(250, 700);
    }
  } catch { /* abaikan */ }
}

// Cek sekali saat server mulai: apakah Chromium bisa dijalankan dengan stealth.
async function check() {
  if (process.env.STEALTH_BROWSER === '0') { Object.assign(status, { ready: false, checked: true, detail: 'dimatikan (STEALTH_BROWSER=0)' }); return status; }
  try {
    const b = await launch();
    const page = await b.context.newPage();
    await page.setContent('<p>ok</p>');
    const wd = await page.evaluate(() => navigator.webdriver);
    await b.close();
    Object.assign(status, { ready: true, checked: true, detail: `siap (stealth aktif, webdriver=${wd})` });
  } catch (e) {
    Object.assign(status, { ready: false, checked: true, detail: `belum siap: ${e.message.split('\n')[0].slice(0, 160)} — jalankan: npx playwright install --with-deps chromium` });
  }
  return status;
}

module.exports = { launch, humanize, check, status, ready: () => status.ready, jitter, sleep };
