// Utilitas nomor telepon Indonesia: ekstraksi, normalisasi ke format 62xxx, deteksi WhatsApp.

const PHONE_RE = /(?:\+?62|\(?0)\s?[\d\s().-]{7,17}\d/g;
const WA_LINK_RE = /(?:wa\.me\/|api\.whatsapp\.com\/send\/?\?phone=|whatsapp\.com\/send\?phone=|wa\.link\/)\+?(\d{8,15})/gi;

function normalize(raw) {
  if (!raw) return null;
  let d = String(raw).replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  if (d.startsWith('0062')) d = d.slice(2);
  if (d.startsWith('0')) d = '62' + d.slice(1);
  else if (d.startsWith('8') && d.length >= 9 && d.length <= 13) d = '62' + d;
  if (!d.startsWith('62')) return null;
  if (d.length < 10 || d.length > 15) return null;
  // Tolak pola jelas bukan nomor (angka berulang)
  if (/^62(\d)\1{7,}$/.test(d)) return null;
  return d;
}

// Nomor seluler Indonesia (08xx / 628xx) hampir selalu terdaftar WhatsApp.
function isMobile(n) {
  return !!n && /^628[1-9]\d{7,11}$/.test(n);
}

function pretty(n) {
  if (!n) return '';
  if (isMobile(n)) {
    const local = '0' + n.slice(2);
    return local.replace(/^(\d{4})(\d{4})(\d+)$/, '$1-$2-$3');
  }
  return '+' + n.slice(0, 2) + ' ' + n.slice(2);
}

function extractPhones(text) {
  if (!text) return [];
  const out = new Set();
  const matches = String(text).match(PHONE_RE) || [];
  for (const m of matches) {
    const digits = m.replace(/\D/g, '');
    if (digits.length < 9) continue;
    const n = normalize(m);
    if (n) out.add(n);
  }
  return [...out];
}

function extractWaLinks(text) {
  if (!text) return [];
  const out = new Set();
  let m;
  WA_LINK_RE.lastIndex = 0;
  while ((m = WA_LINK_RE.exec(text))) {
    const n = normalize(m[1]);
    if (n) out.add(n);
  }
  return [...out];
}

module.exports = { normalize, isMobile, pretty, extractPhones, extractWaLinks };
