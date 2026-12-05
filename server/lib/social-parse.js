// Pembaca hasil actor sosial media (Instagram, TikTok, Facebook, dll.) yang bentuknya berbeda-beda.
// Mengambil nama, profil, teks (bio/caption), link, waktu, lalu nomor WA/telepon/email dari teks itu.
const { extractPhones, extractWaLinks } = require('./phone');
const { extractEmails } = require('./lead');

const pick = (o, paths) => {
  for (const p of paths) {
    const v = p.split('.').reduce((x, k) => (x == null ? x : x[k]), o);
    if (v != null && v !== '') return v;
  }
  return null;
};

function parseItem(it, platform) {
  const name = pick(it, ['fullName', 'full_name', 'title', 'name', 'pageName', 'authorMeta.nickName', 'author.name', 'user.name', 'ownerFullName', 'owner.full_name', 'authorName', 'username', 'authorMeta.name', 'ownerUsername']);
  const handle = pick(it, ['username', 'authorMeta.name', 'ownerUsername', 'user.username', 'author.username', 'pageHandle']);
  const profileUrl = pick(it, ['profileUrl', 'authorMeta.profileUrl', 'author.url', 'user.url', 'pageUrl', 'facebookUrl', 'inputUrl'])
    || (handle && platform === 'instagram' ? `https://www.instagram.com/${handle}` : null)
    || (handle && platform === 'tiktok' ? `https://www.tiktok.com/@${handle}` : null)
    || (platform !== 'facebook' || !it.postUrl ? pick(it, ['url']) : null);
  const postUrl = pick(it, ['postUrl', 'webVideoUrl', 'url', 'link', 'topLevelUrl']);
  const text = [pick(it, ['biography', 'bio', 'signature', 'authorMeta.signature', 'intro', 'about', 'info']), pick(it, ['caption', 'text', 'postText', 'message', 'description', 'content'])]
    .filter((x) => typeof x === 'string').join('\n');
  const linkVals = [pick(it, ['externalUrl', 'external_url', 'bioLink', 'authorMeta.bioLink.link', 'website', 'websites']), it.links, it.externalUrls, it.bioLinks]
    .flat(3).map((x) => (typeof x === 'string' ? x : x?.url || x?.link || '')).filter(Boolean);
  const links = linkVals.join(' ');
  const postedAt = pick(it, ['timestamp', 'createTimeISO', 'time', 'date', 'publishedAt', 'creation_time', 'createdAt']);
  const wa = extractWaLinks(`${links} ${text}`);
  const phones = [...wa, ...extractPhones(`${text} ${pick(it, ['businessPhoneNumber', 'public_phone_number', 'phone', 'contactPhoneNumber']) || ''}`)];
  const emails = extractEmails(`${text} ${pick(it, ['businessEmail', 'public_email', 'email']) || ''}`);
  const website = linkVals.find((l) => /^https?:/.test(l) && !/(instagram|facebook|tiktok|threads|wa\.me|whatsapp|linktr|bit\.ly)/i.test(l)) || null;
  const tsNum = typeof postedAt === 'number' ? (postedAt > 1e12 ? postedAt : postedAt * 1000) : Date.parse(postedAt);
  return {
    name: typeof name === 'string' ? name.trim() : null, handle, profileUrl, postUrl, text: text.trim(), links: linkVals,
    postedAt: Number.isFinite(tsNum) ? new Date(tsNum).toISOString() : null,
    wa, phones: [...new Set(phones)], emails, website,
    category: pick(it, ['businessCategoryName', 'category', 'categoryName']),
    followers: pick(it, ['followersCount', 'authorMeta.fans', 'followers', 'likes']),
  };
}

module.exports = { parseItem };
