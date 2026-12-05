// Sumber: Browser Stealth (Playwright) untuk Calon Buyer — GRATIS, tanpa API key.
// 1) Membuka mesin pencari (Bing / DuckDuckGo / Google) di Chromium + playwright-extra stealth,
//    dengan filter situs & waktu yang sama seperti sumber "Postingan sosmed, forum & iklan".
// 2) Membuka halaman hasil yang publik (forum, situs iklan, web) untuk membaca isi postingan
//    lengkap — termasuk nomor yang sering terpotong di cuplikan pencarian.
// Halaman yang butuh login (Facebook, Instagram, TikTok, Threads, X) TIDAK dibuka;
// datanya diambil dari cuplikan hasil pencarian saja.
// Tidak ada pemecah CAPTCHA: bila mesin pencari meminta verifikasi, mesin itu dilewati.
const stealth = require('../lib/stealth');
const { makeLead, confirmWa, finalize, extractEmails } = require('../lib/lead');
const { extractPhones, extractWaLinks } = require('../lib/phone');
const { BUYERS, isBuyerPost, intentScore, queriesFor } = require('../data/buyers');
const { SITES } = require('./buyer_web');

const LOGIN_WALL = /(facebook\.com|instagram\.com|tiktok\.com|threads\.(net|com)|twitter\.com|x\.com|linkedin\.com)/i;
const CAPTCHA = /(\/sorry\/|captcha|unusual traffic|lalu lintas yang tidak biasa|verify you are human|are you a robot|challenge-form|cf-chl|anomaly)/i;
const PLATFORM_FIELD = { facebook: 'facebook', instagram: 'instagram', tiktok: 'tiktok', threads: 'threads' };

// Mesin pencari di browser: URL + cara membaca hasil
const ENGINES = {
  bing: {
    label: 'Bing',
    url: (q, rec) => `https://www.bing.com/search?q=${encodeURIComponent(q)}&setlang=id&cc=ID&count=30${{ w: '&filters=ex1%3a%22ez2%22', m: '&filters=ex1%3a%22ez3%22' }[rec] || ''}`,
    parse: () => [...document.querySelectorAll('li.b_algo')].map((li) => ({
      title: li.querySelector('h2')?.innerText || '', url: li.querySelector('h2 a')?.href || '',
      snippet: (li.querySelector('.b_caption p, .b_lineclamp2, .b_lineclamp3, .b_lineclamp4, .b_paractl') || li).innerText || '',
    })),
  },
  duckduckgo: {
    label: 'DuckDuckGo',
    url: (q, rec) => `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}&kl=id-id${rec ? `&df=${rec}` : ''}`,
    parse: () => [...document.querySelectorAll('div.result')].map((r) => {
      const a = r.querySelector('a.result__a');
      let url = a?.href || '';
      const m = url.match(/[?&]uddg=([^&]+)/); if (m) url = decodeURIComponent(m[1]);
      return { title: a?.innerText || '', url, snippet: r.querySelector('.result__snippet')?.innerText || '' };
    }),
  },
  google: {
    label: 'Google',
    url: (q, rec) => `https://www.google.com/search?q=${encodeURIComponent(q)}&hl=id&gl=id&num=20${{ w: '&tbs=qdr:w', m: '&tbs=qdr:m', y: '&tbs=qdr:y' }[rec] || ''}`,
    parse: () => [...document.querySelectorAll('a h3')].map((h3) => {
      const a = h3.closest('a'); const box = h3.closest('div.g, div.MjjYud, div[data-hveid]') || a.parentElement;
      return { title: h3.innerText, url: a.href, snippet: (box?.innerText || '').replace(h3.innerText, '').slice(0, 400) };
    }),
  },
};

function siteOf(url) {
  try {
    const h = new URL(url).hostname.replace(/^www\.|^m\.|^web\./, '');
    if (/facebook\.com/.test(h)) return 'facebook';
    if (/instagram\.com/.test(h)) return 'instagram';
    if (/tiktok\.com/.test(h)) return 'tiktok';
    if (/threads\.(net|com)/.test(h)) return 'threads';
    if (/twitter\.com|x\.com/.test(h)) return 'x';
    if (/kaskus|olx|jualo|lamudi|rumah123|99\.co|carousell|mobil123|oto\.com/.test(h)) return 'forum';
  } catch { /* abaikan */ }
  return 'web';
}
const cleanTitle = (t) => String(t || '').replace(/\s*[|•·–-]\s*(Facebook|Instagram|TikTok|Threads|X|Twitter|Kaskus|OLX.*)$/i, '').replace(/\s*on (Instagram|Threads|TikTok|X)\s*:.*/i, '').trim();

// Pecah teks halaman jadi postingan/komentar per baris (innerText memisahkan elemen dengan baris baru),
// lalu ambil yang berisi niat beli + nomor. Baris pendek tanpa nomor digabung dengan baris berikutnya
// (nomor sering ditulis di baris terpisah).
function postsFromPage(text, category, keyword) {
  const lines = String(text || '').split(/\n+/).map((l) => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean);
  const out = [];
  const used = new Set();
  for (let i = 0; i < lines.length && out.length < 5; i++) {
    if (used.has(i) || lines[i].length < 20 || intentScore(lines[i]) < 2) continue; // blok harus dimulai dari baris niat beli
    let block = lines[i];
    let j = i;
    while (!extractPhones(block).length && !extractWaLinks(block).length && j + 1 < lines.length && j - i < 2 && block.length < 600) block += ' ' + lines[++j];
    if (block.length > 1500 || !isBuyerPost(block, category, keyword)) continue;
    const phones = [...extractWaLinks(block), ...extractPhones(block)];
    if (!phones.length) continue;
    for (let k = i; k <= j; k++) used.add(k);
    out.push({ text: block, phones });
  }
  return out;
}

async function search(opts, emit) {
  const { category, province, city, keyword, platforms, recency, limit = 200 } = opts;
  const b = BUYERS[category];
  if (!b.object && !keyword) throw new Error('Kategori "Buyer Lainnya" wajib diisi kata kunci.');
  const where = city || province;
  const sel = (platforms && platforms.length ? platforms : ['facebook', 'instagram', 'forum', 'web']).filter((p) => SITES[p]);
  const base = queriesFor(category, { keyword, where });
  const engineOrder = (process.env.STEALTH_ENGINES || 'bing,duckduckgo,google').split(',').map((s) => s.trim()).filter((e) => ENGINES[e]);
  const maxQueries = Number(process.env.STEALTH_MAX_QUERIES) || 12;
  const maxVisits = Number(process.env.STEALTH_MAX_VISITS) || 15;
  const say = (m, t = 'progress') => emit({ type: t, source: 'buyer_browser', message: m });

  const blocked = new Set();
  const leads = [];
  const seen = new Set();
  const toVisit = [];
  let queries = 0;
  const { context, close } = await stealth.launch();
  say(`Browser Stealth: Chromium + playwright-extra stealth dijalankan (mesin: ${engineOrder.map((e) => ENGINES[e].label).join(' → ')})`);
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(30000);

    const runQuery = async (q) => {
      for (const eng of engineOrder) {
        if (blocked.has(eng)) continue;
        const E = ENGINES[eng];
        try {
          await page.goto(E.url(q, recency), { waitUntil: 'domcontentloaded' });
          await stealth.jitter(900, 1800);
          // Persetujuan cookie (Google/Bing di beberapa negara)
          for (const label of ['Terima semua', 'Accept all', 'Setuju', 'Accept']) {
            const btn = page.getByRole('button', { name: label });
            if (await btn.count().catch(() => 0)) { await btn.first().click().catch(() => {}); await stealth.jitter(500, 1000); break; }
          }
          const html = (await page.content()).slice(0, 200000);
          if (CAPTCHA.test(page.url()) || (CAPTCHA.test(html) && !/li class="b_algo"|class="result__a"|<h3/.test(html))) {
            blocked.add(eng);
            say(`${E.label} meminta verifikasi (CAPTCHA) — ${E.label} dilewati untuk pencarian ini, tidak diakali.`, 'warn');
            continue;
          }
          await stealth.humanize(page);
          const rows = (await page.evaluate(E.parse)).filter((r) => r.url && /^https?:/.test(r.url));
          return { rows, engine: E.label };
        } catch (e) {
          say(`${E.label}: ${e.message.split('\n')[0].slice(0, 120)}`, 'warn');
        }
      }
      return { rows: [], engine: null };
    };

    const addLead = (text, phones, url, title, snippetOnly) => {
      const s = siteOf(url);
      const wa = extractWaLinks(text);
      const lead = makeLead({
        name: (cleanTitle(title) || `Calon ${b.label}`).slice(0, 90), category, leadType: 'buyer',
        phones, emails: extractEmails(text), city, province,
        description: text.replace(/\s+/g, ' ').slice(0, 400),
        ...(PLATFORM_FIELD[s] ? { [PLATFORM_FIELD[s]]: url } : {}),
        postUrl: url, intent: intentScore(text),
        sources: [`Browser Stealth · ${SITES[s]?.label || 'Web'}${snippetOnly ? '' : ' (halaman dibaca)'}`], sourceUrls: [url],
      });
      if (wa.length) confirmWa(lead, wa[0]);
      else if (/whatsapp|\bwa\b/i.test(text) && lead.whatsapp) confirmWa(lead, lead.whatsapp);
      leads.push(finalize(lead));
    };

    // 1) Pencarian
    outer: for (const site of sel) {
      for (const q0 of (site === 'web' ? base : base.slice(0, 3))) {
        if (queries >= maxQueries || leads.length >= limit) break outer;
        if (blocked.size >= engineOrder.length) { say('Semua mesin pencari meminta verifikasi. Pencarian dihentikan sementara — coba lagi 15–30 menit lagi atau kurangi jumlah kueri.', 'warn'); break outer; }
        const q = `${q0} ${SITES[site].q}`.trim();
        queries++;
        const { rows, engine } = await runQuery(q);
        say(`${SITES[site].label}: ${q0} → ${rows.length} hasil${engine ? ` (${engine})` : ''}`);
        for (const r of rows) {
          if (seen.has(r.url)) continue;
          seen.add(r.url);
          const text = `${r.title}\n${r.snippet}`;
          const buyerLike = isBuyerPost(text, category, keyword);
          const phones = [...extractWaLinks(text), ...extractPhones(text)];
          if (buyerLike && phones.length) addLead(text, phones, r.url, r.title, true);
          else if (!LOGIN_WALL.test(r.url) && (buyerLike || intentScore(text) >= 1)) toVisit.push(r); // nomor mungkin ada di halaman
          else if (buyerLike && opts.onlyContact === false) addLead(text, [], r.url, r.title, true);
        }
        await stealth.jitter(2500, 5000); // jeda antar-pencarian
      }
    }

    // 2) Buka halaman publik untuk membaca postingan lengkap
    const visits = toVisit.slice(0, maxVisits);
    if (visits.length) say(`Membaca ${visits.length} halaman publik (forum/iklan/web) untuk mencari nomor di isi postingan…`);
    let i = 0;
    for (const r of visits) {
      if (leads.length >= limit) break;
      i++;
      try {
        await page.goto(r.url, { waitUntil: 'domcontentloaded', timeout: 25000 });
        await stealth.jitter(1200, 2500);
        if (CAPTCHA.test(page.url()) || /cf-chl|captcha/i.test((await page.content()).slice(0, 50000))) { say(`Halaman ${i}: meminta verifikasi — dilewati`, 'warn'); continue; }
        await stealth.humanize(page);
        const text = await page.evaluate(() => document.body?.innerText?.slice(0, 40000) || '');
        const links = await page.evaluate(() => [...document.querySelectorAll('a[href*="wa.me"], a[href*="whatsapp.com/send"], a[href^="tel:"]')].map((a) => a.href).join(' '));
        const posts = postsFromPage(`${text}\n\n${links}`, category, keyword);
        for (const p of posts) addLead(p.text, p.phones, r.url, r.title, false);
        if (posts.length) say(`Halaman ${i}: ${posts.length} postingan niat beli dengan nomor`);
      } catch (e) {
        say(`Halaman ${i}: ${e.message.split('\n')[0].slice(0, 100)}`, 'warn');
      }
      await stealth.jitter(1500, 3500);
    }
  } finally {
    await close();
  }
  say(`Browser Stealth: ${leads.length} calon buyer dari ${queries} pencarian`);
  return leads;
}

module.exports = { search, postsFromPage, ENGINES, id: 'buyer_browser', label: 'Browser Stealth (Playwright)', modes: ['buyer'], enabled: stealth.ready };
