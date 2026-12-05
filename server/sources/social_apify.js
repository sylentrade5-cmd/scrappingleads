// Sumber: Sosmed Apify — menjalankan actor Apify untuk Instagram, TikTok & Facebook.
//   Mode bisnis : mencari akun/halaman bisnis (bio berisi WA/telepon/email/website).
//   Mode buyer  : mencari postingan niat beli ("dicari tanah …") beserta kontak di postingan.
// Actor & input diatur di server/data/apify-actors.json.
const apify = require('../lib/apify');
const { parseItem } = require('../lib/social-parse');
const { makeLead, confirmWa, finalize } = require('../lib/lead');
const CATEGORIES = require('../data/categories');
const { BUYERS, isBuyerPost, intentScore } = require('../data/buyers');

const PLATFORMS = { instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook' };
const SINCE = { w: 7, m: 30, y: 365 };

function toLead(p, platform, ctx, buyer) {
  const contact = p.phones.length || p.emails.length || p.website;
  if (!buyer && !contact && !p.profileUrl) return null;
  const name = (p.name || p.handle || '').slice(0, 80);
  if (!name) return null;
  const lead = makeLead({
    name: buyer ? `${name}` : name,
    category: ctx.category,
    phones: p.phones, emails: p.emails, website: buyer ? null : p.website,
    city: ctx.city, province: ctx.province,
    description: p.text.replace(/\s+/g, ' ').slice(0, 400),
    [platform]: p.profileUrl || p.postUrl,
    sources: [`${PLATFORMS[platform]} (Apify)`],
    sourceUrls: [p.postUrl || p.profileUrl].filter(Boolean),
    ...(buyer ? { leadType: 'buyer', postedAt: p.postedAt, postUrl: p.postUrl, intent: intentScore(p.text) } : {}),
  });
  if (p.wa.length) confirmWa(lead, p.wa[0]);
  else if (/whatsapp|\bwa\b/i.test(p.text) && lead.whatsapp) confirmWa(lead, lead.whatsapp);
  return finalize(lead);
}

async function search(opts, emit) {
  const { mode, category, province, city, keyword, platforms, limit = 100, recency } = opts;
  const buyer = mode === 'buyer';
  const where = city || province;
  const list = (platforms && platforms.length ? platforms : Object.keys(PLATFORMS)).filter((p) => PLATFORMS[p]);
  const perRun = Math.max(10, Math.min(100, Math.ceil(limit / Math.max(1, list.length))));
  const since = SINCE[recency] ? new Date(Date.now() - SINCE[recency] * 864e5).toISOString().slice(0, 10) : '';
  const leads = [];
  const say = (m, t = 'progress') => emit({ type: t, source: 'social_apify', message: m });

  for (const platform of list) {
    const cfgName = `${platform}_${buyer ? 'buyer' : 'business'}`;
    let query, hashtag;
    if (buyer) {
      const b = BUYERS[category];
      const obj = b.object || keyword;
      query = `${b.phrases[0].replace(/^"|"$/g, '')} ${b.object ? keyword || '' : keyword} ${where}`.replace(/\s+/g, ' ').trim();
      hashtag = (b.hashtags[0] || `dicari${String(obj).replace(/\W+/g, '')}`).toLowerCase();
    } else {
      const cat = CATEGORIES[category];
      query = `${keyword || cat.keywords[0]} ${where}`.trim();
    }
    say(`Sosmed Apify · ${PLATFORMS[platform]}: "${buyer && platform === 'instagram' ? '#' + hashtag : query}"`);
    try {
      const items = await apify.runConfigured(cfgName, { query, hashtag, limit: perRun, location: where, since }, { emit: (m) => say(m) });
      let kept = 0;
      for (const it of items) {
        const p = parseItem(it, platform);
        if (buyer) {
          if (!isBuyerPost(p.text, category, keyword)) continue;
          if (since && p.postedAt && p.postedAt.slice(0, 10) < since) continue;
          if (opts.onlyContact !== false && !p.phones.length) continue;
          // Hashtag Instagram mencakup seluruh Indonesia: wajib menyebut lokasi yang dicari
          if (platform === 'instagram' && where && !new RegExp(where.replace(/^(kota|kabupaten)\s+/i, '').split(/\s+/)[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(p.text)) continue;
        }
        const l = toLead(p, platform, { category, city, province }, buyer);
        if (l) { leads.push(l); kept++; }
      }
      say(`Sosmed Apify · ${PLATFORMS[platform]}: ${kept} dari ${items.length} hasil dipakai`);
    } catch (e) {
      say(`Sosmed Apify · ${PLATFORMS[platform]}: ${e.message}`, 'warn');
      if (/semua (API )?token|belum ada API token/i.test(e.message)) break;
    }
  }
  return leads;
}

module.exports = { search, PLATFORMS, id: 'social_apify', label: 'Sosmed Apify', modes: ['business', 'buyer'], enabled: apify.enabled };
