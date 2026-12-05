# Upscale Leads

PWA lead generation untuk mencari **hotel, homestay, restoran, cafe, dan tour agent di 38 provinsi Indonesia** — lengkap dengan nomor WhatsApp, telepon, alamat, email, website, akun sosial media, rating, dan koordinat. Tampilan mengikuti identitas [upscale.asia](https://upscale.asia).

## Akses: hanya karyawan UPSCALE

- Semua halaman dan API wajib **login**. Pengunjung tanpa sesi diarahkan ke `/login`.
- Hanya email domain **@upscale.asia** yang bisa didaftarkan (ubah lewat `ALLOWED_EMAIL_DOMAINS`). Tidak ada pendaftaran publik: akun dibuat oleh admin.
- Akun admin pertama dibuat otomatis dari `ADMIN_EMAIL` + `ADMIN_PASSWORD` saat server pertama kali jalan.
- Admin mengelola karyawan di **Sumber & Pengaturan → Karyawan yang punya akses**: tambah akun, ubah peran (Admin/Staff), reset password, nonaktifkan (sesi langsung dikeluarkan), hapus.
- Setiap karyawan bisa ganti password sendiri; password di-hash **scrypt**, sesi memakai cookie HttpOnly bertanda tangan HMAC, percobaan login dibatasi 5×/15 menit.
- Database lead di browser dipisah per akun, jadi karyawan yang berbagi perangkat tidak melihat data satu sama lain.
- Data akun tersimpan di `data/users.json` (backup folder `data/` dan jangan di-commit).

## Demo di Google Colab (ngrok)

1. Buka [colab.research.google.com](https://colab.research.google.com) → **File → Upload notebook** → pilih `colab/Upscale_Leads_Colab_Demo.ipynb`.
2. Buat akun gratis di [ngrok](https://dashboard.ngrok.com/signup), salin authtoken, simpan di Colab **Secrets** (ikon 🔑) bernama `NGROK_AUTHTOKEN`.
3. Jalankan sel 1–5. Sel 1 meminta password admin, sel 3 meminta file `upscale-leads.zip`.
4. Klik link `https://….ngrok-free.app` yang muncul, lalu login.

Opsi "Simpan akun di Drive" menyimpan `users.json` di Google Drive sehingga akun karyawan tetap ada saat notebook dijalankan ulang. Untuk URL tetap, isi `NGROK_DOMAIN` dengan static domain gratis dari dashboard ngrok.

## Fitur

| Menu | Isi |
|---|---|
| **Dashboard** | Total leads, cakupan WhatsApp, kontak & deal, grafik per kategori/provinsi/status, follow-up jatuh tempo, riwayat pencarian |
| **Import Link Maps** | Tempel satu/banyak link Google Maps (link tempat, `maps.app.goo.gl`, `?cid=`, link hasil pencarian Maps, link koordinat). Diambil: nama bisnis, WhatsApp, telepon, alamat, kota/provinsi, website, email & sosmed (dari website), rating, jumlah ulasan, jam buka, status buka/tutup, kategori otomatis. Urutkan (WA dulu, skor, rating, ulasan, nama, kategori, kota) & saring (ada WA, WA terverifikasi, website, email, sosmed, rating ≥ 4,5), salin semua nomor WA, simpan, ekspor CSV |
| **Cari Leads** | Dua tab. **Bisnis**: hotel, homestay, restoran, cafe, tour agent. **Calon Buyer**: buyer tanah, buyer hotel, buyer mobil, buyer kost, buyer lainnya (wajib kata kunci). Pilih provinsi + kab/kota + kata kunci + sumber; hasil tampil *live*, filter WA/email, simpan ke database, ekspor CSV |
| **Database** | Semua lead tersimpan di perangkat (IndexedDB, bisa offline). Cari, filter, urut skor, ubah status massal, ekspor **Excel/CSV** dan **vCard** (impor langsung ke kontak HP / WhatsApp Business) |
| **Pipeline CRM** | Kanban Baru → Dihubungi → Tertarik → Deal / Tidak cocok (drag & drop), catatan, tag, tanggal follow-up |
| **Kampanye WA** | Antrean pesan, template dengan variabel `{nama} {kota} {kategori} {pengirim} {waktu}`, buka WhatsApp satu per satu (click-to-chat), status otomatis jadi "Dihubungi", batas kirim harian |
| **Sumber & Pengaturan** | Status sumber data & opsi gratis, panel rotasi **token Apify (maks. 10)** & **key Firecrawl (maks. 20)**, kelola karyawan, URL Dinas Pariwisata, backup/pulihkan JSON |

Setiap lead mendapat **skor 0–100** (kesiapan untuk dihubungi): WA terverifikasi, email, website, sosmed, rating, jumlah ulasan, dan jumlah sumber yang mengonfirmasi.

## Sumber data

| Sumber | Yang diambil | Kebutuhan |
|---|---|---|
| **OpenStreetMap** | Nama, alamat, telepon, WA (`contact:whatsapp`), website, email, IG/FB, jam buka, bintang, koordinat | Gratis, tanpa key |
| **Google Places** | Telepon, website, alamat, rating, jumlah ulasan, harga, jam buka, link Maps | `GOOGLE_PLACES_API_KEY` |
| **Sosial Media** | Profil **Instagram, Threads, Facebook, TikTok**, dan **Tripadvisor**; nomor WA/telepon & email dari bio yang terindeks | `SERPER_API_KEY` atau `BRAVE_API_KEY` atau Google CSE |
| **Firecrawl** | Mencari lalu membaca halaman bisnis, direktori, dan situs dinas sekaligus (termasuk situs JavaScript/anti-bot). Mode AI (`FIRECRAWL_AI=1`) mengekstrak daftar usaha terstruktur dari halaman direktori | `FIRECRAWL_API_KEY` |
| **Dinas Pariwisata** | Daftar usaha (tabel/daftar) di situs dinas/portal wisata `*.go.id`, termasuk halaman terkait 1 tingkat | URL manual di aplikasi, dan/atau API pencarian (ditemukan otomatis) |
| **Enrichment website** | Mengunjungi website bisnis + halaman kontak: link `wa.me`, `tel:`, email, IG/FB/TikTok/Threads, deskripsi | Otomatis (centang "Perkaya dari website") |
| **Maps by Apify** | Google Maps Scraper (`compass/crawler-google-places`): telepon, website, alamat, kota/provinsi, rating, ulasan, jam buka, koordinat; email & sosmed bila `APIFY_MAPS_CONTACTS=1`. Juga dipakai Import Link Maps | Token Apify (rotasi hingga 10) |
| **Sosmed Apify** | Actor Apify untuk **Instagram, TikTok, Facebook**: akun bisnis (mode Bisnis) atau postingan niat beli (mode Calon Buyer); WA/telepon/email dari bio & caption | Token Apify |
| **Maps Gratis (Playwright)** | Scraper Google Maps open source di `scrapers/` (Playwright + BeautifulSoup): nama, kategori, alamat, telepon, website, rating, ulasan, jam buka, status tutup | **Gratis**, cukup Python + Chromium |
| **Postingan sosmed, forum & iklan** (Calon Buyer) | Postingan "dicari / butuh / mau beli / WTB" di Facebook, Instagram, TikTok, Threads, X, Kaskus, OLX & web, dengan filter waktu (7 hari / 30 hari / 1 tahun). Iklan penjual dibuang otomatis | Mesin pencari: Serper/Brave/Firecrawl atau **gratis** (DuckDuckGo/SearXNG) |

Nomor dinormalisasi ke format `62…`, nomor seluler (08xx) ditandai sebagai WhatsApp, dan yang berasal dari link `wa.me`/tag WhatsApp diberi lencana **✓ WA**. Duplikat dari berbagai sumber digabung otomatis (berdasarkan nomor atau nama + kota).

### Calon Buyer

Tab **Calon Buyer** di Cari Leads mencari orang/perusahaan yang **memasang postingan niat beli** beserta kontak yang mereka cantumkan sendiri:

| Jenis | Contoh frasa yang dicari |
|---|---|
| Buyer Tanah | "dicari tanah", "butuh tanah", "mau beli tanah", "WTB tanah", #dicaritanah |
| Buyer Hotel | "dicari hotel", "investor cari hotel", "WTB hotel" |
| Buyer Mobil | "dicari mobil", "cari mobil bekas", "WTB mobil" |
| Buyer Kost | "dicari rumah kost", "butuh kos kosan", "mau beli kost" |
| Buyer Lainnya | frasa yang sama + **kata kunci wajib** (mis. "kayu jati", "alat berat") |

Penyaring niat beli memberi nilai pada kata seperti *dicari, butuh, mau beli, WTB, budget, cash* dan membuang postingan dengan sinyal penjual (*dijual, for sale, disewakan, harga nego, promo*…). Opsi "hanya yang mencantumkan nomor" aktif secara bawaan. Untuk menjaga privasi, mode ini **tidak** melakukan enrichment: yang disimpan hanya isi postingan publik (nama/akun, nomor yang dicantumkan, teks, link, waktu). Template WA **Calon buyer** tersedia di Kampanye WA.

Frasa, hashtag, dan pola penyaring bisa diubah di `server/data/buyers.js`.

### Apify (Maps by Apify & Sosmed Apify)

- Token diisi admin di **Sumber & Pengaturan → API token Apify** (5 baris tampil, bisa ditambah sampai 10) atau `APIFY_API_TOKENS=t1,t2,…`.
- Rotasi otomatis: kuota bulanan habis / `platform-feature-disabled` → pindah ke token cadangan berikutnya; token ditolak (401) → dilewati; 429 → istirahat 1 menit. Token yang habis aktif lagi setelah siklus bulanannya berganti. **Cek sisa kuota** memakai `GET /v2/users/me/limits` (tidak berbiaya).
- Actor & input diatur di `server/data/apify-actors.json`. Default: `compass/crawler-google-places` (Maps), `apify/instagram-scraper`, `clockworks/tiktok-scraper`, `apify/facebook-search-scraper` (halaman FB), `scrapio/facebook-posts-search-scraper` (postingan FB). Hasil actor dibaca secara fleksibel, jadi actor lain dengan nama kolom berbeda umumnya tetap terbaca; bila tidak, cukup sesuaikan `input`-nya.
- Biaya mengikuti harga actor di Apify Store; akun gratis mendapat kredit bulanan kecil, jadi atur jumlah hasil secukupnya.

### Opsi gratis (open source)

Tanpa API key sama sekali, cukup Python:

```bash
pip install -r scrapers/requirements.txt
python -m playwright install --with-deps chromium
```

| Skrip | Fungsi | Dipakai oleh |
|---|---|---|
| `scrapers/gmaps_playwright.py` | Membuka Google Maps di Chromium tanpa layar, menggulir daftar hasil, lalu membaca tiap tempat dengan BeautifulSoup | Sumber **Maps Gratis**, Import Link Maps (mesin *Gratis*) |
| `scrapers/free_search.py` | Pencarian web via DuckDuckGo HTML (atau SearXNG milik sendiri bila `SEARXNG_URL` diisi) + BeautifulSoup | Sosial Media, Dinas Pariwisata, Calon Buyer bila tidak ada Serper/Brave/Firecrawl |
| `scrapers/free_render.py` | Me-render website berbasis JavaScript | Enrichment website bila `FREE_RENDER=1` |

Server memeriksa ketersediaan Python/Playwright saat mulai dan menampilkan statusnya di **Sumber & Pengaturan**. Catatan: opsi gratis lebih lambat (±3–6 detik per tempat Maps), DuckDuckGo membatasi permintaan beruntun, dan Google dapat meminta CAPTCHA bila Maps Gratis dipakai berlebihan. Struktur halaman Google Maps juga bisa berubah sewaktu-waktu sehingga selektor perlu diperbarui. Scraping langsung halaman Google Maps tidak sesuai Ketentuan Layanan Google; untuk pemakaian rutin/skala besar gunakan Places API atau Apify.

### Browser Stealth (Calon Buyer)

Sumber **Browser Stealth (Playwright)** di tab Calon Buyer memakai Chromium dengan **`playwright-extra` + `puppeteer-extra-plugin-stealth`** (`server/lib/stealth.js`, `server/sources/buyer_browser.js`). Gratis, tanpa API key.

1. Membuka mesin pencari di browser (urutan bawaan **Bing → DuckDuckGo → Google**, atur di `STEALTH_ENGINES`) dengan filter situs & waktu postingan.
2. Postingan di Facebook/Instagram/TikTok/Threads/X diambil dari **cuplikan hasil pencarian**; halaman yang butuh login tidak dibuka.
3. Halaman publik (Kaskus, OLX, forum, web) yang tampak berisi niat beli **dibuka dan dibaca isinya**, dipecah per postingan/komentar, lalu hanya postingan niat beli yang mencantumkan nomor yang diambil (komentar penjual dibuang).

Stealth menyamarkan tanda browser otomatis (`navigator.webdriver`, "HeadlessChrome", plugin, WebGL), memakai user-agent & ukuran layar acak, zona waktu Asia/Jakarta, gerakan mouse/gulir, dan jeda acak 2,5–5 detik antar-pencarian. **Tidak ada pemecah CAPTCHA**: bila mesin pencari tetap meminta verifikasi, mesin itu dilewati dan pencarian pindah ke mesin berikutnya; bila semua meminta verifikasi, pencarian berhenti dengan saran menunggu 15–30 menit. Batas per pencarian: `STEALTH_MAX_QUERIES` (12) & `STEALTH_MAX_VISITS` (15).

Pemasangan: `npm install` lalu `npx playwright install --with-deps chromium` (sudah otomatis di Colab dengan *PASANG_OPSI_GRATIS* dan di Dockerfile). Status tampil di **Sumber & Pengaturan**.

### Import link Google Maps

- **Dengan `GOOGLE_PLACES_API_KEY` (disarankan):** setiap link dicocokkan ke Google Places API (New) memakai ID tempat / nama + koordinat di link, jadi datanya lengkap: telepon, website, rating, ulasan, jam buka, status, kategori. Link hasil pencarian (`/maps/search/hotel+sleman/...`) menghasilkan hingga 60 tempat di area peta tersebut. Tempat yang tutup permanen dibuang otomatis.
- **Tanpa API key:** nama & koordinat dibaca dari link, alamat/kota/provinsi dari Nominatim, telepon/website dari OpenStreetMap di sekitar titik, dan Firecrawl membaca halaman Maps bila aktif. Hasilnya lebih sedikit (sering tanpa telepon/rating) dan link hasil pencarian tidak didukung.
- Nomor seluler dari Google ditandai sebagai WhatsApp; link `wa.me` di website bisnis memberi lencana **✓ WA**.
- Cabang dengan ID tempat Google berbeda tidak digabung walau nomor teleponnya sama.
- Link rute (`/maps/dir/`) ditolak dengan pesan jelas; maksimal 200 link per proses.

Mesin bisa dipilih di halaman Import: **Otomatis** (Places → Apify → Gratis → OpenStreetMap), **Google Places API**, **Maps by Apify** (semua link dikirim dalam satu run), **Gratis (Playwright)**, atau **OpenStreetMap**.

### Firecrawl

Dengan `FIRECRAWL_API_KEY`, Firecrawl dipakai di tiga tempat:

1. **Sumber "Firecrawl"**: 4 kueri per pencarian (kontak WA, reservasi, daftar usaha, `site:go.id`), dan setiap hasil langsung dibaca isinya. Situs OTA (Booking, Agoda, Traveloka, dll.) dilewati.
2. **API pencarian cadangan**: bila Serper/Brave/Google CSE kosong, sumber Sosial Media dan penemuan situs Dinas Pariwisata otomatis memakai Firecrawl.
3. **Crawler cadangan**: halaman dinas atau website bisnis yang memblokir bot atau hanya berisi JavaScript dibaca ulang lewat Firecrawl. Hanya dipicu bila pengambilan biasa gagal, agar hemat kredit (`FIRECRAWL_ENRICH=0` untuk mematikan).

**Banyak API key (rotasi otomatis):** admin bisa mengisi hingga 20 key Firecrawl di **Sumber & Pengaturan → API key Firecrawl** (atau `FIRECRAWL_API_KEYS=key1,key2,…` di `.env` / kolom Colab). Aplikasi memakai key teratas yang masih bisa dipakai dan langsung pindah ke key berikutnya bila:

| Respons Firecrawl | Status | Kapan dicoba lagi |
|---|---|---|
| 402 / kredit tidak cukup | kredit habis | setelah periode kredit key itu berganti (dari tombol *Cek sisa kredit*), atau dicek ulang tiap 6 jam |
| 401 / 403 | ditolak | tidak dicoba lagi sampai key diganti / *Reset status* |
| 429 | batas kecepatan | 1 menit |
| 5xx / jaringan | gangguan | 5 menit |

Tombol *Cek sisa kredit* memanggil `GET /v2/team/credit-usage` (tidak memakai kredit) untuk menampilkan sisa kredit & tanggal reset tiap key. Key disimpan di server (`data/firecrawl-keys.json`, izin 600) dan tidak pernah dikirim utuh ke browser. Pergantian key tampil di log pencarian.

Perkiraan kredit: sekitar 1 kredit per halaman yang dibaca, jadi satu pencarian ±40 kredit pada pengaturan bawaan (`FIRECRAWL_RESULTS_PER_QUERY=10`). Mode AI memakai kredit tambahan per halaman. Jumlah kredit terpakai tampil di log pencarian.

> **Catatan soal sosial media:** Instagram, Threads, Facebook, dan TikTok melarang scraping langsung dan memblokir bot. Aplikasi ini menemukan profil dan nomor WA lewat **indeks mesin pencari** (data publik), bukan login atau bypass, sehingga aman dan stabil. Jika ingin cakupan lebih dalam, sambungkan layanan berlisensi (mis. Apify) sebagai sumber tambahan di `server/sources/`.

## Menjalankan

```bash
npm install
cp .env.example .env      # isi ADMIN_EMAIL & ADMIN_PASSWORD, plus API key (opsional)
npm start                 # http://localhost:3000
```

Buka di Chrome/Edge/Safari → tombol **Pasang aplikasi** (atau "Add to Home Screen") untuk memasang sebagai PWA. PWA butuh HTTPS saat di-deploy (localhost dikecualikan).

### Deploy

- **Docker:** `docker build -t upscale-leads . && docker run -p 3000:3000 -v $(pwd)/data:/app/data --env-file .env upscale-leads`
- **VPS / Railway / Render / Fly.io:** jalankan `npm start`, set variabel dari `.env.example`, pasang domain HTTPS (mis. `leads.upscale.asia`).
- Simpan folder `data/` di volume persisten (Docker: `-v ./data:/app/data`) agar akun tidak hilang.

## Struktur

```
server/
  index.js            API (SSE streaming) + penyaji PWA
  lib/auth.js         Login karyawan, sesi, kelola akun
  sources/osm.js      OpenStreetMap (Nominatim + Overpass)
  sources/google.js   Google Places API (New)
  sources/social.js   Instagram, Threads, Facebook, TikTok, Tripadvisor via API pencarian
  sources/dinas.js    Crawler situs Dinas Pariwisata (*.go.id)
  sources/maps_apify.js   Maps by Apify
  sources/social_apify.js Sosmed Apify (bisnis & calon buyer)
  sources/maps_free.js    Maps Gratis (Playwright)
  sources/buyer_web.js    Postingan calon buyer (sosmed, forum, iklan)
  sources/buyer_browser.js Calon buyer lewat Browser Stealth (playwright-extra)
  lib/stealth.js      Chromium + playwright-extra stealth
  lib/apify.js        Klien Apify (run actor, rotasi token, cek kuota)
  lib/py.js           Penghubung ke skrip Python gratis
  data/buyers.js      Kategori & penyaring niat beli Calon Buyer
  data/apify-actors.json  Actor & input Apify
scrapers/             Skrip gratis Python (Playwright + BeautifulSoup)
  lib/enrich.js       Enrichment dari website bisnis
  lib/keypool.js      Rotasi API key (Firecrawl maks. 20, Apify maks. 10)
  lib/gmaps.js        Import link Google Maps (parse link, Places API, cadangan OSM/Nominatim/Firecrawl)
  lib/lead.js         Model lead, ekstraksi kontak, skor, dedup
  lib/phone.js        Normalisasi nomor Indonesia & deteksi WA
public/               PWA (index.html, login.html, styles.css, js/, sw.js, manifest, ikon)
colab/                Notebook demo Google Colab + ngrok
```

Menambah sumber baru: buat file di `server/sources/` yang mengekspor `{ id, label, enabled(), search(opts, emit) }` dan daftarkan di `server/index.js`.

## Etika & kepatuhan

- Crawler memakai User-Agent yang jelas, jeda antar-permintaan, dan menghormati `robots.txt`.
- Data yang dikumpulkan adalah kontak **bisnis** yang dipublikasikan sendiri oleh pemiliknya.
- Kampanye WA dikirim manual satu per satu (bukan blast otomatis) sesuai kebijakan WhatsApp; atur batas harian agar nomor tidak diblokir.
- Patuhi UU PDP No. 27/2022: sebutkan identitas, kirim penawaran relevan, hentikan kontak bila diminta, dan jangan menjual ulang data.
