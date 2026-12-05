// Kategori "Calon Buyer": orang/perusahaan yang memasang postingan niat beli
// (mis. "dicari tanah di Sleman, hub. 08xx"). Frasa dipakai untuk pencarian; penyaring
// niat beli membuang iklan penjual ("dijual", "for sale", dll.).

const BUYERS = {
  buyer_tanah: {
    label: 'Buyer Tanah', ico: '🏞️', object: 'tanah',
    phrases: ['dicari tanah', 'cari tanah', 'butuh tanah', 'mau beli tanah', 'WTB tanah'],
    hashtags: ['dicaritanah', 'caritanah', 'butuhtanah'],
    words: /\b(tanah|kavling|kapling|lahan|sawah|pekarangan)\b/i,
  },
  buyer_hotel: {
    label: 'Buyer Hotel', ico: '🏨', object: 'hotel',
    phrases: ['dicari hotel', 'cari hotel dijual', 'butuh hotel untuk dibeli', 'investor cari hotel', 'WTB hotel'],
    hashtags: ['dicarihotel', 'carihoteldijual', 'investorhotel'],
    words: /\b(hotel|resort|villa|penginapan|guest ?house|homestay)\b/i,
  },
  buyer_mobil: {
    label: 'Buyer Mobil', ico: '🚗', object: 'mobil',
    phrases: ['dicari mobil', 'cari mobil bekas', 'butuh mobil', 'mau beli mobil', 'WTB mobil'],
    hashtags: ['dicarimobil', 'carimobilbekas', 'butuhmobil'],
    words: /\b(mobil|avanza|xenia|innova|brio|pajero|fortuner|ertiga|jazz|calya|ayla|sigra|xpander|hrv|crv|rush|terios|livina|car)\b/i,
  },
  buyer_kost: {
    label: 'Buyer Kost', ico: '🏠', object: 'kost',
    phrases: ['dicari rumah kost', 'cari kost dijual', 'butuh kos kosan', 'mau beli kost', 'WTB kost'],
    hashtags: ['dicarikost', 'carikostdijual', 'investorkost'],
    words: /\b(kost?|kos-?kosan|rumah kos|kontrakan|boarding ?house)\b/i,
  },
  buyer_lainnya: {
    label: 'Buyer Lainnya', ico: '🛒', object: null, // objek = kata kunci pengguna
    phrases: ['dicari', 'cari', 'butuh', 'mau beli', 'WTB'],
    hashtags: [],
    words: null,
  },
};

// Sinyal niat beli & sinyal penjual
const BUY = /\b(dicari|di ?cari|mencari|cari|butuh|membutuhkan|mau beli|ingin beli|ingin membeli|siap beli|minat beli|wtb|want to buy|looking for|req(uest)?|ready (cash|dana)|cash keras|tunai|budget|anggaran|dana)\b/i;
const SELL = /\b(dijual|di ?jual|jual( cepat| murah| butuh)?|for sale|disewakan|sewa(kan)?|over ?kredit|take ?over|harga (nego|net)|open (order|po)|ready stock|promo|diskon|siap huni|unit tersedia|stok)\b/i;

function intentScore(text) {
  const t = String(text || '');
  let s = 0;
  if (BUY.test(t)) s += 2;
  if (/\b(dicari|wtb|mau beli|ingin beli|siap beli|butuh)\b/i.test(t)) s += 1;
  if (/\b(budget|anggaran|dana|cash|tunai)\b/i.test(t)) s += 1;
  if (SELL.test(t)) s -= 3;
  return s;
}

// Apakah teks merupakan postingan niat beli untuk kategori ini?
function isBuyerPost(text, catKey, keyword) {
  const c = BUYERS[catKey];
  const t = String(text || '');
  const objectRe = c.words || (keyword ? new RegExp(`\\b${keyword.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\W+')}`, 'i') : null);
  if (objectRe && !objectRe.test(t)) return false;
  return intentScore(t) >= 2;
}

// Kueri pencarian untuk satu kategori + lokasi (+ kata kunci opsional)
function queriesFor(catKey, { keyword, where }) {
  const c = BUYERS[catKey];
  const obj = c.object;
  const kw = (keyword || '').trim();
  // Frasa inti diberi tanda kutip; kata kunci tambahan & lokasi dibiarkan bebas.
  return c.phrases.map((p) => (obj ? `"${p}" ${kw} ${where}` : `"${p} ${kw}" ${where}`).replace(/\s+/g, ' ').trim());
}

module.exports = { BUYERS, intentScore, isBuyerPost, queriesFor };
