/* Upscale Leads — aplikasi PWA (vanilla JS, tanpa build step). */
(() => {
  'use strict';

  // ───────── Konstanta & state ─────────
  const CATS = {
    hotel: { label: 'Hotel', ico: '🏨', desc: 'Hotel, resort, motel' },
    homestay: { label: 'Homestay', ico: '🏡', desc: 'Homestay, guest house, villa' },
    restoran: { label: 'Restoran', ico: '🍽️', desc: 'Restoran & rumah makan' },
    cafe: { label: 'Cafe', ico: '☕', desc: 'Cafe & coffee shop' },
    tour: { label: 'Tour Agent', ico: '🧭', desc: 'Tour, travel & rental wisata' },
    lainnya: { label: 'Lainnya', ico: '📍', desc: 'Bisnis lain dari Google Maps' },
    buyer_tanah: { label: 'Buyer Tanah', ico: '🏞️', desc: 'Mencari tanah, kavling, lahan', buyer: true },
    buyer_hotel: { label: 'Buyer Hotel', ico: '🏨', desc: 'Investor / pembeli hotel & villa', buyer: true },
    buyer_mobil: { label: 'Buyer Mobil', ico: '🚗', desc: 'Mencari mobil baru / bekas', buyer: true },
    buyer_kost: { label: 'Buyer Kost', ico: '🏠', desc: 'Mencari rumah kost untuk dibeli', buyer: true },
    buyer_lainnya: { label: 'Buyer Lainnya', ico: '🛒', desc: 'Isi sendiri lewat kata kunci', buyer: true, needsKeyword: true },
  };
  const BUSINESS_KEYS = ['hotel', 'homestay', 'restoran', 'cafe', 'tour'];
  const BUYER_KEYS = ['buyer_tanah', 'buyer_hotel', 'buyer_mobil', 'buyer_kost', 'buyer_lainnya'];
  const STATUSES = {
    new: 'Baru', contacted: 'Dihubungi', interested: 'Tertarik', deal: 'Deal', lost: 'Tidak cocok',
  };
  const SOURCE_INFO = {
    osm: { label: 'OpenStreetMap', free: true, note: 'Gratis, tanpa API key. Nama, alamat, telepon, website, jam buka, koordinat.' },
    google: { label: 'Google Places', note: 'Google Places API resmi: rating, ulasan, telepon, website. Isi GOOGLE_PLACES_API_KEY di .env / Colab.' },
    maps_apify: { label: 'Maps by Apify', note: 'Google Maps Scraper di Apify: telepon, website, rating, ulasan, jam buka (+ email & sosmed bila APIFY_MAPS_CONTACTS=1). Isi token Apify di panel bawah (rotasi hingga 10 token).' },
    maps_free: { label: 'Maps Gratis (Playwright)', free: true, note: 'Scraper Google Maps open source (Playwright + BeautifulSoup). Gratis tanpa API key, ±3–6 dtk per tempat, bisa terkena CAPTCHA bila terlalu sering.' },
    firecrawl: { label: 'Firecrawl', note: 'Cari & baca website bisnis, direktori dan situs dinas (termasuk situs JavaScript/anti-bot). Isi key di panel bawah (rotasi hingga 20 key).' },
    social: { label: 'Sosial Media', note: 'Instagram, Threads, Facebook, TikTok, Tripadvisor lewat mesin pencari (Serper/Brave/Firecrawl, atau gratis via DuckDuckGo).' },
    social_apify: { label: 'Sosmed Apify', note: 'Actor Apify untuk Instagram, TikTok & Facebook: akun bisnis (mode Bisnis) atau postingan niat beli (mode Calon Buyer).' },
    dinas: { label: 'Dinas Pariwisata', note: 'Crawl daftar usaha di situs dinas/portal wisata (*.go.id). Tambahkan URL di bawah atau aktifkan mesin pencari.' },
    buyer_browser: { label: 'Browser Stealth (Playwright)', free: true, note: 'Chromium + playwright-extra stealth membuka Bing/DuckDuckGo/Google seperti pengunjung biasa, lalu membaca halaman forum/iklan publik untuk nomor di isi postingan. Gratis, tanpa API key. Tidak ada pemecah CAPTCHA: mesin yang meminta verifikasi dilewati.' },
    buyer_web: { label: 'Postingan sosmed, forum & iklan', note: 'Mencari postingan niat beli ("dicari tanah…", "WTB mobil…") di Facebook, Instagram, TikTok, Threads, X, Kaskus, OLX & web lewat mesin pencari. Iklan penjual otomatis dibuang.' },
  };
  const PLATFORMS = { instagram: 'Instagram', threads: 'Threads', facebook: 'Facebook', tiktok: 'TikTok', tripadvisor: 'Tripadvisor' };
  const BUSINESS_SOURCES = ['osm', 'google', 'maps_apify', 'maps_free', 'firecrawl', 'social', 'social_apify', 'dinas'];
  const BUYER_SOURCES = ['buyer_web', 'buyer_browser', 'social_apify'];
  const BUYER_PLATFORMS = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', threads: 'Threads', x: 'X / Twitter', forum: 'Forum & iklan (Kaskus, OLX…)', web: 'Web umum' };
  const PROVIDER_LABEL = { serper: 'Serper', brave: 'Brave', gcse: 'Google CSE', firecrawl: 'Firecrawl', free: 'Gratis (DuckDuckGo/SearXNG)' };
  const RECENCY = { w: '7 hari terakhir', m: '30 hari terakhir', y: '1 tahun terakhir', '': 'Semua waktu' };
  const DEFAULT_TEMPLATES = [
    { id: 't1', name: 'Audit gratis (akomodasi)', text: 'Halo {nama} 👋\n\nSaya {pengirim} dari UPSCALE, partner manajemen pendapatan hotel di Indonesia. Kami bantu properti di {kota} menaikkan RevPAR & booking langsung lewat distribusi dan pricing yang terhubung.\n\nBoleh kami kirimkan audit gratis untuk {nama}? Hasilnya dikirim ke inbox, tanpa kewajiban apa pun 🙏' },
    { id: 't2', name: 'Perkenalan singkat', text: 'Selamat {waktu}, {nama}.\n\nPerkenalkan saya {pengirim} dari UPSCALE. Kami ingin berdiskusi singkat soal peluang kerja sama untuk usaha {kategori} di {kota}. Kapan waktu yang nyaman untuk ngobrol 10 menit?' },
    { id: 't3', name: 'Follow-up', text: 'Halo {nama}, menindaklanjuti pesan saya sebelumnya. Apakah ada waktu minggu ini untuk diskusi singkat? Terima kasih 🙏' },
    { id: 't4', name: 'Calon buyer', text: 'Selamat {waktu} 🙏\n\nSaya {pengirim}. Saya lihat postingan Anda yang sedang mencari {kategori} di sekitar {kota}. Kebetulan kami punya beberapa pilihan yang mungkin cocok.\n\nBoleh saya kirimkan detail & fotonya? Bila sudah tidak mencari, mohon abaikan pesan ini.' },
  ];

  const LS = {
    get: (k, d) => { try { const v = localStorage.getItem('ul:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem('ul:' + k, JSON.stringify(v)); } catch { /* storage penuh/terblokir */ } },
  };

  const state = {
    leads: new Map(),
    status: null,
    search: { running: false, results: [], es: null, selected: new Set(), log: [], params: null, started: 0 },
    db: { q: '', cat: '', prov: '', status: '', wa: '', sort: 'score', selected: new Set(), limit: 200 },
    campaign: { index: 0 },
    maps: { running: false, results: [], links: [], log: [], selected: new Set(), sort: 'wa', filter: '', cat: '', text: '', ctrl: null },
  };
  const settings = () => ({
    sender: LS.get('sender', 'Tim UPSCALE'),
    dinasUrls: LS.get('dinasUrls', ''),
    dailyLimit: LS.get('dailyLimit', 40),
  });

  // ───────── Util ─────────
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => Number(n || 0).toLocaleString('id-ID');
  const isMobile = (n) => /^628[1-9]\d{7,11}$/.test(n || '');
  const pretty = (n) => {
    if (!n) return '';
    if (isMobile(n)) return ('0' + n.slice(2)).replace(/^(\d{4})(\d{4})(\d+)$/, '$1-$2-$3');
    return '+62 ' + n.slice(2);
  };
  const debounce = (fn, ms = 200) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const today = () => new Date().toISOString().slice(0, 10);
  const greeting = () => { const h = new Date().getHours(); return h < 11 ? 'pagi' : h < 15 ? 'siang' : h < 18 ? 'sore' : 'malam'; };
  const scoreCls = (s) => (s >= 60 ? 'hi' : s >= 35 ? 'mid' : 'lo');
  const ICON = {
    wa: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2m5.2 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-3.9-4.7-4.1s-1.1-1.5-1.1-2.9.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .5l-.3.5-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.4 2.4 1.5.3.2.5.1.6 0l.9-1c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.5.3.1.2.1.7-.1 1.3"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6z"/></svg>',
    dl: '<svg viewBox="0 0 24 24"><path d="M11 3h2v10l3.5-3.5 1.4 1.4L12 16.8l-5.9-5.9 1.4-1.4L11 13zM4 19h16v2H4z"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg>',
    stop: '<svg viewBox="0 0 24 24"><path d="M6 6h12v12H6z"/></svg>',
    save: '<svg viewBox="0 0 24 24"><path d="M5 3h11l3 3v15H5zm2 2v4h8V5zm5 8a3 3 0 1 0 0 6 3 3 0 0 0 0-6"/></svg>',
  };

  function toast(msg, kind = '') {
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.textContent = msg;
    $('#toasts').append(el);
    setTimeout(() => el.remove(), 3800);
  }

  function apiBase() { return ''; } // API selalu satu domain dengan aplikasi (sesi login via cookie)
  function toLogin() { location.replace('/login?next=' + encodeURIComponent(location.pathname + location.hash)); }
  async function api(path, opts = {}) {
    const res = await fetch(apiBase() + path, { credentials: 'same-origin', ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && data.auth === false) { toLogin(); throw new Error('Sesi berakhir'); }
    if (!res.ok) throw new Error(data.error || 'HTTP ' + res.status);
    return data;
  }

  function fillTemplate(text, lead) {
    return String(text || '')
      .replace(/\{nama\}/g, lead.name || '')
      .replace(/\{kota\}/g, lead.city || lead.province || 'kota Anda')
      .replace(/\{provinsi\}/g, lead.province || '')
      .replace(/\{kategori\}/g, (CATS[lead.category]?.label || '').replace(/^Buyer /, '').toLowerCase())
      .replace(/\{pengirim\}/g, settings().sender)
      .replace(/\{waktu\}/g, greeting());
  }
  const waUrl = (lead, text) => `https://wa.me/${lead.whatsapp || lead.phone}${text ? '?text=' + encodeURIComponent(fillTemplate(text, lead)) : ''}`;

  // ───────── Data ─────────
  async function loadLeads() {
    const all = await DB.all('leads');
    state.leads = new Map(all.map((l) => [l.id, l]));
    updateNavCount();
  }
  function updateNavCount() { $('#navCount').textContent = fmt(state.leads.size); }

  async function saveLeads(list) {
    const now = new Date().toISOString();
    let added = 0, merged = 0;
    const out = [];
    for (const l of list) {
      // Gabung bila lead sama: ID sama, ID tempat Google sama, atau nomor WA sama (kecuali beda ID tempat Google = cabang berbeda)
      const all = [...state.leads.values()];
      const ex = state.leads.get(l.id)
        || (l.placeId && all.find((x) => x.placeId === l.placeId))
        || all.find((x) => x.whatsapp && x.whatsapp === l.whatsapp && !(x.placeId && l.placeId && x.placeId !== l.placeId));
      if (ex) {
        const m = { ...l, ...ex };
        for (const k of Object.keys(l)) if (ex[k] == null || ex[k] === '') m[k] = l[k];
        m.sources = [...new Set([...(ex.sources || []), ...(l.sources || [])])];
        m.phones = [...new Set([...(ex.phones || []), ...(l.phones || [])])];
        m.updatedAt = now;
        out.push(m); merged++;
        state.leads.set(m.id, m);
      } else {
        const n = { ...l, status: 'new', notes: '', tags: [], savedAt: now, updatedAt: now };
        out.push(n); added++;
        state.leads.set(n.id, n);
      }
    }
    await DB.putMany('leads', out);
    updateNavCount();
    return { added, merged };
  }
  async function updateLead(id, patch) {
    const l = state.leads.get(id);
    if (!l) return;
    Object.assign(l, patch, { updatedAt: new Date().toISOString() });
    await DB.put('leads', l);
    return l;
  }
  async function logActivity(type, leadId, detail = '') {
    await DB.put('activity', { type, leadId, detail, at: new Date().toISOString() });
  }

  // ───────── Export ─────────
  const COLS = [
    ['name', 'Nama'], ['category', 'Kategori'], ['whatsapp', 'WhatsApp'], ['waConfirmed', 'WA Terverifikasi Link'], ['phones', 'Semua Telepon'],
    ['email', 'Email'], ['website', 'Website'], ['address', 'Alamat'], ['city', 'Kota/Kab'], ['province', 'Provinsi'],
    ['rating', 'Rating'], ['reviews', 'Ulasan'], ['stars', 'Bintang'], ['instagram', 'Instagram'], ['facebook', 'Facebook'],
    ['tiktok', 'TikTok'], ['threads', 'Threads'], ['tripadvisor', 'Tripadvisor'], ['mapsUrl', 'Google Maps'], ['lat', 'Lat'], ['lon', 'Lon'],
    ['openingHours', 'Jam Buka'], ['description', 'Deskripsi'], ['score', 'Skor'], ['status', 'Status'], ['notes', 'Catatan'], ['sources', 'Sumber'], ['sourceUrls', 'URL Sumber'],
  ];
  function toCsv(list) {
    const cell = (v) => {
      if (Array.isArray(v)) v = v.join('; ');
      if (typeof v === 'boolean') v = v ? 'Ya' : 'Tidak';
      v = String(v ?? '');
      return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    };
    const rows = [COLS.map((c) => c[1]).join(',')];
    for (const l of list) rows.push(COLS.map(([k]) => cell(k === 'category' ? CATS[l[k]]?.label : k === 'status' ? STATUSES[l[k]] || '' : k === 'phones' ? (l.phones || []).map(pretty) : l[k])).join(','));
    return '﻿' + rows.join('\r\n');
  }
  function toVcf(list) {
    return list.filter((l) => l.phone || l.whatsapp).map((l) => [
      'BEGIN:VCARD', 'VERSION:3.0', `FN:${l.name}`, `ORG:${l.name}`,
      ...(l.phones || [l.phone]).map((p) => `TEL;TYPE=${isMobile(p) ? 'CELL' : 'WORK'}:+${p}`),
      l.email ? `EMAIL:${l.email}` : '', l.website ? `URL:${l.website}` : '',
      l.address ? `ADR;TYPE=WORK:;;${l.address.replace(/[,;]/g, ' ')};${l.city || ''};${l.province || ''};;Indonesia` : '',
      `NOTE:${CATS[l.category]?.label || ''} · Upscale Leads`, 'END:VCARD',
    ].filter(Boolean).join('\r\n')).join('\r\n');
  }
  function download(name, content, type) {
    const blob = new Blob([content], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function exportLeads(list, fmtType, label = 'leads') {
    if (!list.length) return toast('Tidak ada lead untuk diekspor', 'bad');
    const stamp = today();
    if (fmtType === 'csv') download(`upscale-${label}-${stamp}.csv`, toCsv(list), 'text/csv;charset=utf-8');
    if (fmtType === 'vcf') download(`upscale-${label}-${stamp}.vcf`, toVcf(list), 'text/vcard');
    if (fmtType === 'json') download(`upscale-${label}-${stamp}.json`, JSON.stringify(list, null, 2), 'application/json');
    toast(`${fmt(list.length)} lead diekspor (${fmtType.toUpperCase()})`, 'ok');
  }

  // ───────── Komponen kecil ─────────
  function socialLinks(l) {
    const s = [['instagram', 'IG'], ['facebook', 'FB'], ['tiktok', 'TT'], ['threads', '@'], ['tripadvisor', 'TA'], ['website', 'WEB']];
    return `<div class="soc">${s.filter(([k]) => l[k]).map(([k, t]) => `<a href="${esc(l[k])}" target="_blank" rel="noopener" title="${k}">${t}</a>`).join('') || '<span class="muted">—</span>'}</div>`;
  }
  function waCell(l) {
    if (!l.whatsapp) return '<span class="muted">—</span>';
    return `<a class="wa-link" href="${waUrl(l)}" target="_blank" rel="noopener">${ICON.wa}${pretty(l.whatsapp)}</a>${l.waConfirmed ? ' <span class="badge wa" title="Ditemukan dari link wa.me / tag WhatsApp">✓ WA</span>' : ''}`;
  }
  function fmtPosted(d) {
    const t = Date.parse(d);
    if (!Number.isFinite(t)) return String(d);
    const days = Math.floor((Date.now() - t) / 864e5);
    return days <= 0 ? 'hari ini' : days === 1 ? 'kemarin' : days < 31 ? `${days} hari lalu` : new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function srcBadges(l) {
    return `<div class="srcs">${(l.sources || []).map((s) => `<span class="badge">${esc(s)}</span>`).join('')}</div>`;
  }
  function leadRow(l, { selectable = true, selectedSet, showStatus = false, isNew = false } = {}) {
    const extra = [l.phone && l.phone !== l.whatsapp ? `<div class="phone muted">☎ ${pretty(l.phone)}</div>` : '', l.email ? `<div class="muted" style="font-size:12px">${esc(l.email)}</div>` : ''].join('');
    return `<tr data-id="${l.id}" class="${isNew ? 'new' : ''}">
      ${selectable ? `<td class="ck"><input type="checkbox" data-ck="${l.id}" ${selectedSet?.has(l.id) ? 'checked' : ''} aria-label="Pilih ${esc(l.name)}"></td>` : ''}
      <td class="name"><b data-open="${l.id}">${esc(l.name)}</b><div class="addr">${l.leadType === 'buyer' ? `<span class="badge acc" style="margin-right:4px">calon buyer</span>${l.postedAt ? `<span class="muted">${esc(fmtPosted(l.postedAt))} · </span>` : ''}${esc(l.description || '')}` : esc(l.address || [l.city, l.province].filter(Boolean).join(', '))}</div></td>
      <td class="hide-sm"><span class="badge acc">${CATS[l.category]?.label || '-'}</span></td>
      <td>${waCell(l)}${extra}</td>
      <td class="hide-sm">${socialLinks(l)}</td>
      <td class="hide-sm">${l.rating ? `★ ${l.rating}<div class="muted" style="font-size:11.5px">${fmt(l.reviews)} ulasan</div>` : '<span class="muted">—</span>'}</td>
      <td><span class="score ${scoreCls(l.score)}">${l.score}</span></td>
      ${showStatus ? `<td><select class="status-pill st-${l.status}" data-status="${l.id}">${Object.entries(STATUSES).map(([k, v]) => `<option value="${k}" ${l.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select></td>` : `<td class="hide-sm">${srcBadges(l)}</td>`}
    </tr>`;
  }
  const tableHead = (showStatus) => `<thead><tr><th class="ck"><input type="checkbox" data-ckall aria-label="Pilih semua"></th><th data-sort="name">Bisnis</th><th class="hide-sm">Kategori</th><th>WhatsApp / Kontak</th><th class="hide-sm">Sosmed & Web</th><th class="hide-sm" data-sort="rating">Rating</th><th data-sort="score">Skor</th><th${showStatus ? '' : ' class="hide-sm"'}>${showStatus ? 'Status' : 'Sumber'}</th></tr></thead>`;

  // ───────── Router ─────────
  const routes = { dashboard: viewDashboard, search: viewSearch, maps: viewMaps, leads: viewLeads, pipeline: viewPipeline, campaign: viewCampaign, sources: viewSources };
  function route() {
    const r = (location.hash.replace(/^#\/?/, '').split('?')[0]) || 'dashboard';
    const fn = routes[r] || viewDashboard;
    $$('[data-route]').forEach((a) => a.classList.toggle('active', a.dataset.route === r));
    closeDrawer();
    fn($('#view'));
    $('#view').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  // ───────── Dashboard ─────────
  async function viewDashboard(v) {
    const leads = [...state.leads.values()];
    const withWa = leads.filter((l) => l.whatsapp).length;
    const confirmed = leads.filter((l) => l.waConfirmed).length;
    const deals = leads.filter((l) => l.status === 'deal').length;
    const contacted = leads.filter((l) => l.status && l.status !== 'new').length;
    const byCat = Object.keys(CATS).map((k) => [k, leads.filter((l) => l.category === k).length]).filter(([k, n]) => n || BUSINESS_KEYS.includes(k));
    const maxCat = Math.max(1, ...byCat.map((x) => x[1]));
    const provCount = {};
    leads.forEach((l) => { if (l.province) provCount[l.province] = (provCount[l.province] || 0) + 1; });
    const topProv = Object.entries(provCount).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const maxProv = Math.max(1, ...topProv.map((x) => x[1]));
    const searches = (await DB.all('searches')).slice(-6).reverse();
    const fu = leads.filter((l) => l.followUp && l.followUp <= today() && !['deal', 'lost'].includes(l.status)).sort((a, b) => a.followUp.localeCompare(b.followUp)).slice(0, 6);
    const sentToday = (await DB.all('activity')).filter((a) => a.type === 'wa' && a.at.slice(0, 10) === today()).length;

    v.innerHTML = `
      <div class="page-head"><div><div class="eyebrow">upscale-leads · dashboard</div><h1>Selamat ${greeting()} 👋</h1><p>Ringkasan database lead dan aktivitas pemasaran Anda.</p></div>
      <div class="actions"><a class="btn primary" href="#/search">${ICON.play} Cari leads baru</a></div></div>

      <div class="grid g-4">
        <div class="panel stat"><div class="label">Total leads</div><div class="value">${fmt(leads.length)}</div><div class="sub">tersimpan di perangkat ini</div></div>
        <div class="panel stat"><div class="label">Punya WhatsApp</div><div class="value wa">${fmt(withWa)}</div><div class="sub">${leads.length ? Math.round(withWa / leads.length * 100) : 0}% · ${fmt(confirmed)} terverifikasi link</div></div>
        <div class="panel stat"><div class="label">Sudah dihubungi</div><div class="value">${fmt(contacted)}</div><div class="sub">${fmt(sentToday)} pesan WA hari ini</div></div>
        <div class="panel stat"><div class="label">Deal</div><div class="value" style="color:var(--ok)">${fmt(deals)}</div><div class="sub">konversi ${contacted ? Math.round(deals / contacted * 100) : 0}%</div></div>
      </div>

      ${!leads.length ? `<div class="panel hero mt"><div class="glow"></div><div class="eyebrow">mulai di sini</div><h2>Temukan hotel, homestay, restoran, cafe & tour agent di 38 provinsi.</h2><p>Pilih kategori dan wilayah, lalu Upscale Leads mengumpulkan nomor WhatsApp, alamat, email, website dan akun sosial media dari OpenStreetMap, Google Maps, sosial media dan situs Dinas Pariwisata.</p><div class="actions mt"><a class="btn white" href="#/search">Cari leads pertama</a><a class="btn ghost" href="#/sources">Atur sumber data</a></div></div>` : ''}

      <div class="grid g-3 mt">
        <div class="panel"><div class="console-bar"><span>leads · per kategori</span><span class="tag">live</span></div><div class="bars">
          ${byCat.map(([k, n]) => `<div class="bar-row"><span>${CATS[k].ico} ${CATS[k].label}</span><div class="track"><i style="width:${n / maxCat * 100}%"></i></div><span class="n">${fmt(n)}</span></div>`).join('')}
        </div></div>
        <div class="panel"><div class="console-bar"><span>leads · provinsi teratas</span><span class="tag">live</span></div><div class="bars">
          ${topProv.length ? topProv.map(([p, n]) => `<div class="bar-row"><span title="${esc(p)}" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p)}</span><div class="track"><i style="width:${n / maxProv * 100}%;background:var(--ok)"></i></div><span class="n">${fmt(n)}</span></div>`).join('') : '<div class="muted">Belum ada data.</div>'}
        </div></div>
        <div class="panel"><div class="console-bar"><span>pipeline · status</span><a href="#/pipeline">buka →</a></div><div class="bars">
          ${Object.entries(STATUSES).map(([k, lbl]) => { const n = leads.filter((l) => (l.status || 'new') === k).length; return `<div class="bar-row"><span class="st-${k}">${lbl}</span><div class="track"><i style="width:${leads.length ? n / leads.length * 100 : 0}%;background:currentColor" class="st-${k}"></i></div><span class="n">${fmt(n)}</span></div>`; }).join('')}
        </div></div>
      </div>

      <div class="grid g-2 mt">
        <div class="panel"><div class="panel-head"><h2>Follow-up jatuh tempo</h2><span class="mono">${fmt(fu.length)}</span></div><div class="list">
          ${fu.length ? fu.map((l) => `<div class="list-item"><div><b data-open="${l.id}" style="cursor:pointer">${esc(l.name)}</b><br><small>${esc(l.city || '')} · ${l.followUp}</small></div>${l.whatsapp ? `<a class="btn wa xs" target="_blank" rel="noopener" href="${waUrl(l)}">WA</a>` : ''}</div>`).join('') : '<div class="muted">Tidak ada follow-up hari ini. Atur tanggal follow-up di detail lead.</div>'}
        </div></div>
        <div class="panel"><div class="panel-head"><h2>Riwayat pencarian</h2><a href="#/search" class="mono">baru →</a></div><div class="list">
          ${searches.length ? searches.map((s) => `<div class="list-item"><div>${CATS[s.category]?.ico || ''} <b>${CATS[s.category]?.label || s.category}</b> · ${esc(s.city || s.province)}<br><small>${new Date(s.at).toLocaleString('id-ID')} · ${(s.sources || []).join(', ')}</small></div><span class="badge">${fmt(s.count)} hasil</span></div>`).join('') : '<div class="muted">Belum ada pencarian.</div>'}
        </div></div>
      </div>`;
  }

  // ───────── Cari Leads ─────────
  function viewSearch(v) {
    const mode = state.search.mode || LS.get('searchMode', 'business');
    state.search.mode = mode;
    const buyer = mode === 'buyer';
    const defaults = buyer
      ? { category: 'buyer_tanah', province: 'DI Yogyakarta', city: '', keyword: '', sources: ['buyer_web'], platforms: ['facebook', 'instagram', 'forum', 'web'], recency: 'm', onlyContact: true, searchProvider: 'auto', limit: 300 }
      : { category: 'hotel', province: 'DI Yogyakarta', city: '', keyword: '', sources: ['osm'], platforms: Object.keys(PLATFORMS), enrich: true, searchProvider: 'auto', limit: 300 };
    const p = { ...defaults, ...((state.search.params?.mode || 'business') === mode ? state.search.params : LS.get('lastSearch_' + mode, {})) };
    const st = state.status?.sources || {};
    const keys = buyer ? BUYER_KEYS : BUSINESS_KEYS;
    if (!keys.includes(p.category)) p.category = keys[0];
    const srcList = buyer ? BUYER_SOURCES : BUSINESS_SOURCES;
    const platList = buyer ? BUYER_PLATFORMS : PLATFORMS;
    const provs = state.status?.searchProviders || [];
    v.innerHTML = `
      <div class="page-head"><div><div class="eyebrow">upscale-leads · scraper</div><h1>Cari Leads</h1><p>${buyer ? 'Temukan calon pembeli yang sedang memasang postingan "dicari / butuh / mau beli" di sosial media, forum & situs iklan, lengkap dengan kontak yang mereka cantumkan.' : 'Pilih kategori bisnis dan wilayah. Hasil muncul secara langsung dan bisa disimpan ke database.'}</p></div></div>
      <div class="seg" role="tablist" aria-label="Jenis leads">
        <button type="button" role="tab" class="${buyer ? '' : 'on'}" data-mode="business" aria-selected="${!buyer}">🏢 Bisnis</button>
        <button type="button" role="tab" class="${buyer ? 'on' : ''}" data-mode="buyer" aria-selected="${buyer}">🎯 Calon Buyer</button>
      </div>
      <form class="panel mt" id="searchForm" autocomplete="off">
        <div class="field"><span>${buyer ? 'Jenis calon buyer' : 'Kategori bisnis'}</span>
          <div class="cats">${keys.map((k) => { const c = CATS[k]; return `<button type="button" class="cat ${p.category === k ? 'on' : ''}" data-cat="${k}"><span class="ico">${c.ico}</span><b>${c.label}</b><small>${c.desc}</small></button>`; }).join('')}</div>
        </div>
        <div class="form-row mt">
          <label class="field"><span>Provinsi</span><select class="input" name="province" required>${Object.keys(REGIONS).map((pr) => `<option ${pr === p.province ? 'selected' : ''}>${pr}</option>`).join('')}</select></label>
          <label class="field"><span>Kota / Kabupaten</span><input class="input" name="city" list="cityList" placeholder="Semua (opsional)" value="${esc(p.city)}"><datalist id="cityList"></datalist></label>
          <label class="field"><span id="kwLabel">Kata kunci (opsional)</span><input class="input" name="keyword" id="kwInput" value="${esc(p.keyword)}"></label>
          ${buyer ? `<label class="field"><span>Waktu postingan</span><select class="input" name="recency">${Object.entries(RECENCY).map(([k, lbl]) => `<option value="${k}" ${p.recency === k ? 'selected' : ''}>${lbl}</option>`).join('')}</select></label>`
            : `<label class="field"><span>Batas per sumber</span><select class="input" name="limit">${[100, 300, 500, 1000].map((n) => `<option ${Number(p.limit) === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`}
        </div>
        <div class="field mt"><span>Sumber data</span><div class="toggles">
          ${srcList.map((k) => { const on = st[k]?.enabled !== false; const info = SOURCE_INFO[k]; return `<label class="toggle ${on ? '' : 'disabled'}" title="${esc(info.note)}"><input type="checkbox" name="src" value="${k}" ${p.sources.includes(k) && on ? 'checked' : ''} ${on ? '' : 'disabled'}><i class="dot"></i>${info.label}${info.free ? ' <span class="badge ok" style="padding:0 6px">gratis</span>' : ''}${on ? '' : ' (belum aktif)'}</label>`; }).join('')}
        </div></div>
        <div class="field mt" id="platformField"><span>${buyer ? 'Cari postingan di' : 'Platform sosial media'}</span><div class="toggles">
          ${Object.entries(platList).map(([k, lbl]) => `<label class="toggle"><input type="checkbox" name="plat" value="${k}" ${p.platforms.includes(k) ? 'checked' : ''}>${lbl}</label>`).join('')}
        </div><small class="hint" id="platHint"></small></div>
        <div class="form-row mt" id="providerRow">
          <label class="field"><span>Mesin pencari</span><select class="input" name="searchProvider"><option value="auto">Otomatis${provs[0] ? ` (${PROVIDER_LABEL[provs[0]]})` : ''}</option>${provs.map((k) => `<option value="${k}" ${p.searchProvider === k ? 'selected' : ''}>${PROVIDER_LABEL[k] || k}</option>`).join('')}</select></label>
        </div>
        ${buyer ? `<div class="notice info mt">Hanya postingan <b>niat beli</b> yang diambil (iklan "dijual" dibuang otomatis), dan data yang disimpan terbatas pada isi postingan publik itu. Hubungi dengan sopan, sebutkan dari mana Anda melihat postingannya, dan hentikan bila diminta (UU PDP).</div>` : ''}
        <div class="actions mt" style="justify-content:space-between">
          ${buyer ? `<label class="toggle"><input type="checkbox" name="onlyContact" ${p.onlyContact !== false ? 'checked' : ''}> Hanya postingan yang mencantumkan nomor WA / telepon</label>`
            : `<label class="toggle"><input type="checkbox" name="enrich" ${p.enrich ? 'checked' : ''}> Perkaya dari website bisnis (cari WA, email, sosmed)</label>`}
          <div class="actions">
            <button type="button" class="btn danger" id="stopBtn" ${state.search.running ? '' : 'hidden'}>${ICON.stop} Hentikan</button>
            <button class="btn primary" id="goBtn" ${state.search.running ? 'disabled' : ''}>${ICON.play} ${buyer ? 'Cari calon buyer' : 'Mulai scraping'}</button>
          </div>
        </div>
        ${!state.status ? '<div class="notice mt">Server API belum terhubung. Pastikan server (<code>npm start</code>) atau notebook Colab masih berjalan.</div>' : ''}
      </form>

      <div class="panel mt" id="runPanel" ${state.search.running || state.search.results.length ? '' : 'hidden'}>
        <div class="console-bar"><span id="runTitle">scraper · siap</span><span class="tag" id="runTag">idle</span></div>
        <div class="progress ${state.search.running ? 'indet' : ''}" id="prog"><i style="${state.search.running ? '' : 'width:100%'}"></i></div>
        <div class="log mt" id="log">${state.search.log.map((l) => `<div class="${l.kind}">${esc(l.msg)}</div>`).join('')}</div>
      </div>

      <div class="panel mt" id="resPanel" ${state.search.results.length ? '' : 'hidden'}>
        <div class="toolbar">
          <h2 style="font-size:15px;margin-right:auto">Hasil <span class="muted mono" id="resCount"></span></h2>
          <select class="input" id="resFilter"><option value="">Semua hasil</option><option value="wa">Hanya ada WhatsApp</option><option value="waok">WA terverifikasi link</option><option value="email">Ada email</option><option value="nocontact">Tanpa kontak</option></select>
          <button class="btn sm" data-export="csv">${ICON.dl} CSV</button>
          <button class="btn sm primary" id="saveSel">${ICON.save} Simpan ke database</button>
        </div>
        <div class="table-wrap"><table id="resTable">${tableHead(false)}<tbody></tbody></table></div>
      </div>`;

    $$('.seg [data-mode]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.mode === state.search.mode) return;
      if (state.search.running) return toast('Hentikan pencarian yang sedang berjalan dulu', 'bad');
      state.search.mode = b.dataset.mode; LS.set('searchMode', b.dataset.mode);
      state.search.results = []; state.search.log = []; state.search.selected.clear();
      viewSearch(v);
    }));
    const form = $('#searchForm');
    let cat = p.category;
    const fillCities = () => { $('#cityList').innerHTML = (REGIONS[form.province.value] || []).map((c) => `<option value="${esc(c)}">`).join(''); };
    fillCities();
    form.province.addEventListener('change', () => { form.city.value = ''; fillCities(); });
    const syncKw = () => {
      const need = !!CATS[cat]?.needsKeyword;
      $('#kwLabel').textContent = need ? 'Kata kunci (wajib)' : 'Kata kunci (opsional)';
      $('#kwInput').required = need;
      $('#kwInput').placeholder = buyer ? (need ? 'mis. kayu jati, alat berat, ruko' : 'mis. SHM, 500 m2, Avanza 2019') : 'mis. syariah, villa, seafood';
    };
    $$('.cat', form).forEach((b) => b.addEventListener('click', () => { cat = b.dataset.cat; $$('.cat', form).forEach((x) => x.classList.toggle('on', x === b)); syncKw(); }));
    syncKw();
    const syncFields = () => {
      const sel = (k) => form.querySelector(`input[name=src][value="${k}"]`)?.checked;
      const showPlat = buyer || sel('social') || sel('social_apify');
      $('#platformField').hidden = !showPlat;
      $('#platHint').textContent = buyer ? [sel('social_apify') ? 'Sosmed Apify memakai Instagram, TikTok & Facebook dari pilihan ini.' : '', sel('buyer_browser') ? 'Browser Stealth tidak membuka halaman yang butuh login (Facebook, Instagram, TikTok, Threads, X) — untuk situs itu dipakai cuplikan hasil pencarian.' : ''].filter(Boolean).join(' ') : (sel('social_apify') ? 'Sosmed Apify: Instagram, TikTok & Facebook. Threads & Tripadvisor hanya lewat "Sosial Media".' : '');
      $('#providerRow').hidden = !(buyer ? sel('buyer_web') : (sel('social') || sel('dinas')));
    };
    form.addEventListener('change', syncFields); syncFields();
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const params = {
        mode, category: cat, province: form.province.value, city: form.city.value.trim(), keyword: form.keyword.value.trim(),
        sources: $$('input[name=src]:checked', form).map((i) => i.value), platforms: $$('input[name=plat]:checked', form).map((i) => i.value),
        searchProvider: form.searchProvider?.value || 'auto',
        ...(buyer ? { recency: form.recency.value, onlyContact: form.onlyContact.checked, limit: 300 } : { enrich: form.enrich.checked, limit: Number(form.limit.value) }),
      };
      if (!params.sources.length) return toast('Pilih minimal satu sumber data', 'bad');
      if (CATS[cat]?.needsKeyword && !params.keyword) { $('#kwInput').focus(); return toast('Buyer Lainnya wajib diisi kata kunci', 'bad'); }
      LS.set('lastSearch_' + mode, params);
      startSearch(params);
    });
    $('#stopBtn').addEventListener('click', stopSearch);
    $('#resFilter').addEventListener('change', renderResults);
    $('[data-export="csv"]').addEventListener('click', () => exportLeads(filteredResults(), 'csv', buyer ? 'calon-buyer' : 'hasil'));
    $('#saveSel').addEventListener('click', async () => {
      const sel = state.search.selected.size ? state.search.results.filter((l) => state.search.selected.has(l.id)) : filteredResults();
      const { added, merged } = await saveLeads(sel);
      toast(`${fmt(added)} lead baru disimpan${merged ? `, ${fmt(merged)} digabung` : ''}`, 'ok');
      state.search.selected.clear(); renderResults();
    });
    bindTable($('#resTable'), state.search.selected, renderResults, () => filteredResults());
    renderResults();
  }

  function filteredResults() {
    const f = $('#resFilter')?.value || '';
    return state.search.results.filter((l) => !f || (f === 'wa' && l.whatsapp) || (f === 'waok' && l.waConfirmed) || (f === 'email' && l.email) || (f === 'nocontact' && !l.phone && !l.email)).sort((a, b) => b.score - a.score);
  }
  function renderResults(newIds) {
    const tb = $('#resTable tbody');
    if (!tb) return;
    const list = filteredResults();
    $('#resPanel').hidden = !state.search.results.length;
    const shown = list.slice(0, 500);
    tb.innerHTML = shown.length ? shown.map((l) => leadRow(l, { selectedSet: state.search.selected, isNew: newIds instanceof Set && newIds.has(l.id) })).join('') : '<tr><td colspan="8" class="empty"><b>Tidak ada hasil untuk filter ini</b></td></tr>';
    const wa = state.search.results.filter((l) => l.whatsapp).length;
    $('#resCount').textContent = `· ${fmt(state.search.results.length)} lead · ${fmt(wa)} WhatsApp${list.length > 500 ? ' · menampilkan 500 teratas (ekspor untuk semua)' : ''}`;
    $('#saveSel').innerHTML = `${ICON.save} ${state.search.selected.size ? `Simpan ${fmt(state.search.selected.size)} terpilih` : 'Simpan semua ke database'}`;
  }
  const renderResultsSoon = (() => { let pending = new Set(), t; return (id) => { if (id) pending.add(id); clearTimeout(t); t = setTimeout(() => { const s = pending; pending = new Set(); renderResults(s); }, 250); }; })();

  function addLog(msg, kind = '') {
    state.search.log.push({ msg, kind });
    if (state.search.log.length > 300) state.search.log.shift();
    const log = $('#log');
    if (log) { const d = document.createElement('div'); d.className = kind; d.textContent = msg; log.append(d); log.scrollTop = log.scrollHeight; }
  }
  function setRunUi(running, title, tag) {
    const prog = $('#prog');
    if (prog) { prog.classList.toggle('indet', running); prog.firstElementChild.style.width = running ? '' : '100%'; }
    if ($('#runTitle')) $('#runTitle').textContent = title;
    if ($('#runTag')) { $('#runTag').textContent = tag; $('#runTag').style.color = running ? 'var(--warn)' : 'var(--ok)'; }
    if ($('#goBtn')) $('#goBtn').disabled = running;
    if ($('#stopBtn')) $('#stopBtn').hidden = !running;
    if ($('#runPanel')) $('#runPanel').hidden = false;
  }

  function startSearch(params) {
    stopSearch(true);
    Object.assign(state.search, { running: true, results: [], selected: new Set(), log: [], params, started: Date.now() });
    $('#log').innerHTML = '';
    renderResults();
    const where = params.city ? `${params.city}, ${params.province}` : params.province;
    setRunUi(true, `scraper · ${CATS[params.category].label.toLowerCase()} · ${where.toLowerCase()}`, 'running');
    addLog(`Memulai: ${CATS[params.category].label}${params.keyword ? ` "${params.keyword}"` : ''} di ${where} (${params.sources.map((k) => SOURCE_INFO[k]?.label || k).join(', ')})`);
    const qs = new URLSearchParams({
      mode: params.mode || 'business', category: params.category, province: params.province, city: params.city, keyword: params.keyword, limit: params.limit,
      sources: params.sources.join(','), platforms: params.platforms.join(','), enrich: params.enrich ? '1' : '0',
      recency: params.recency || '', onlyContact: params.onlyContact === false ? '0' : '1', searchProvider: params.searchProvider || 'auto',
      dinasUrls: settings().dinasUrls,
    });
    const es = new EventSource(`${apiBase()}/api/search?${qs}`);
    state.search.es = es;
    const index = new Map();
    es.onmessage = (ev) => {
      gotEvent = true;
      const d = JSON.parse(ev.data);
      if (d.type === 'progress') addLog(d.message);
      else if (d.type === 'warn') addLog(d.message, 'warn');
      else if (d.type === 'lead' || d.type === 'update') {
        if (index.has(d.lead.id)) Object.assign(index.get(d.lead.id), d.lead);
        else { index.set(d.lead.id, d.lead); state.search.results.push(d.lead); }
        renderResultsSoon(d.lead.id);
      } else if (d.type === 'source-done') addLog(`${SOURCE_INFO[d.source]?.label || d.source}: selesai (${fmt(d.count)} data mentah)`, 'ok');
      else if (d.type === 'error') { addLog(d.message, 'warn'); finish(); }
      else if (d.type === 'done') finish(d.total);
    };
    let gotEvent = false;
    es.onerror = async () => {
      if (!state.search.running) return;
      if (!gotEvent) {
        // Server menolak permintaan (mis. kata kunci kosong): EventSource tidak membaca pesan error, jadi ambil lewat fetch
        es.close();
        try { const r = await fetch(es.url, { credentials: 'same-origin' }); const d = await r.json().catch(() => ({})); if (d.error) { addLog(d.error, 'warn'); toast(d.error, 'bad'); return finish(0); } } catch { /* abaikan */ }
      }
      addLog('Koneksi ke server terputus. Pastikan server berjalan.', 'warn');
      finish();
      try { await api('/api/auth/me'); } catch { /* api() mengarahkan ke login bila sesi habis */ }
    };
    async function finish(total) {
      es.close();
      state.search.running = false;
      const secs = Math.round((Date.now() - state.search.started) / 1000);
      const n = total ?? state.search.results.length;
      setRunUi(false, `scraper · selesai dalam ${secs} dtk`, 'done');
      addLog(`Selesai: ${fmt(n)} lead unik, ${fmt(state.search.results.filter((l) => l.whatsapp).length)} dengan WhatsApp.`, 'ok');
      renderResults();
      await DB.put('searches', { ...params, at: new Date().toISOString(), count: n });
      if (n) toast(`${fmt(n)} lead ditemukan`, 'ok');
    }
  }
  function stopSearch(silent) {
    if (state.search.es) { state.search.es.close(); state.search.es = null; }
    if (state.search.running && silent !== true) { state.search.running = false; addLog('Dihentikan oleh pengguna.', 'warn'); setRunUi(false, 'scraper · dihentikan', 'stopped'); renderResults(); }
    state.search.running = false;
  }

  // Event tabel bersama (checkbox, buka detail, ubah status)
  function bindTable(table, selected, rerender, getVisible, lookup = (id) => state.search.results.find((l) => l.id === id)) {
    table.addEventListener('change', async (e) => {
      const t = e.target;
      if (t.dataset.ck) { t.checked ? selected.add(t.dataset.ck) : selected.delete(t.dataset.ck); rerender(); }
      else if (t.hasAttribute('data-ckall')) { getVisible().slice(0, 500).forEach((l) => (t.checked ? selected.add(l.id) : selected.delete(l.id))); rerender(); }
      else if (t.dataset.status) { await updateLead(t.dataset.status, { status: t.value }); t.className = 'status-pill st-' + t.value; toast('Status diperbarui', 'ok'); }
    });
    table.addEventListener('click', (e) => {
      const o = e.target.closest('[data-open]');
      if (o) openDrawer(o.dataset.open, lookup(o.dataset.open));
      const th = e.target.closest('th[data-sort]');
      if (th && table.id === 'dbTable') { state.db.sort = th.dataset.sort; rerender(); }
    });
  }

  // ───────── Import link Google Maps ─────────
  const MAPS_SORTS = {
    score: ['Skor tertinggi', (a, b) => b.score - a.score],
    wa: ['WhatsApp dulu', (a, b) => (b.waConfirmed - a.waConfirmed) || (!!b.whatsapp - !!a.whatsapp) || b.score - a.score],
    rating: ['Rating tertinggi', (a, b) => (b.rating || 0) - (a.rating || 0) || (b.reviews || 0) - (a.reviews || 0)],
    reviews: ['Ulasan terbanyak', (a, b) => (b.reviews || 0) - (a.reviews || 0)],
    name: ['Nama A–Z', (a, b) => a.name.localeCompare(b.name, 'id')],
    category: ['Kategori', (a, b) => (a.category || '').localeCompare(b.category || '') || b.score - a.score],
    city: ['Kota', (a, b) => (a.city || '').localeCompare(b.city || '') || b.score - a.score],
    order: ['Urutan link', (a, b) => (a._order ?? 0) - (b._order ?? 0)],
  };
  const MAPS_FILTERS = {
    '': 'Semua hasil', wa: 'Ada WhatsApp', waok: 'WA terverifikasi link', phone: 'Ada telepon', web: 'Ada website',
    email: 'Ada email', social: 'Ada sosial media', nocontact: 'Tanpa kontak', top: 'Rating ≥ 4,5',
  };
  function mapsFiltered() {
    const m = state.maps;
    const pass = (l) => {
      if (m.cat && l.category !== m.cat) return false;
      switch (m.filter) {
        case 'wa': return !!l.whatsapp;
        case 'waok': return !!l.waConfirmed;
        case 'phone': return !!l.phone;
        case 'web': return !!l.website;
        case 'email': return !!l.email;
        case 'social': return !!(l.instagram || l.facebook || l.tiktok || l.threads);
        case 'nocontact': return !l.phone && !l.email;
        case 'top': return (l.rating || 0) >= 4.5;
        default: return true;
      }
    };
    return m.results.filter(pass).sort(MAPS_SORTS[m.sort]?.[1] || MAPS_SORTS.score[1]);
  }

  function viewMaps(v) {
    const m = state.maps;
    const st = state.status?.sources || {};
    const places = !!st.google?.enabled, fc = !!st.firecrawl?.enabled, apifyOn = !!st.maps_apify?.enabled, freeOn = !!st.maps_free?.enabled;
    const ENGINES = { auto: ['Otomatis', true], places: ['Google Places API', places], apify: ['Maps by Apify', apifyOn], free: ['Gratis (Playwright)', freeOn], osm: ['OpenStreetMap (data terbatas)', true] };
    const autoName = places ? 'Google Places API' : apifyOn ? 'Maps by Apify' : freeOn ? 'Gratis (Playwright)' : 'OpenStreetMap';
    const engine = ENGINES[m.engine]?.[1] ? (m.engine || 'auto') : 'auto';
    v.innerHTML = `
      <div class="page-head"><div><div class="eyebrow">upscale-leads · google maps</div><h1>Import Link Google Maps</h1><p>Tempel link tempat dari Google Maps (bisa banyak sekaligus, dari chat WhatsApp atau spreadsheet). Upscale Leads mengambil nama bisnis, WhatsApp, telepon, alamat, website, rating & sosial media, lalu mengurutkannya untuk tim marketing.</p></div></div>
      <form class="panel" id="mapsForm" autocomplete="off">
        <div class="field"><span>Link Google Maps</span>
          <textarea class="input mono" name="text" rows="7" placeholder="https://maps.app.goo.gl/AbCd1234&#10;https://www.google.com/maps/place/Nama+Hotel/@-7.79,110.36,17z/...&#10;https://www.google.com/maps/search/homestay+prawirotaman/@-7.81,110.36,16z&#10;&#10;Teks lain di sekitar link akan diabaikan.">${esc(m.text || '')}</textarea>
        </div>
        <div class="actions" style="justify-content:space-between;margin-top:8px"><span class="hint" id="linkCount">0 link terdeteksi</span><button type="button" class="btn xs ghost" id="pasteBtn">Tempel dari clipboard</button></div>
        <div class="form-row mt">
          <label class="field"><span>Mesin pengambil data</span><select class="input" name="engine">${Object.entries(ENGINES).map(([k, [lbl, on]]) => `<option value="${k}" ${engine === k ? 'selected' : ''} ${on ? '' : 'disabled'}>${lbl}${k === 'auto' ? ` → ${autoName}` : ''}${on ? '' : ' (belum aktif)'}</option>`).join('')}</select></label>
          <label class="field"><span>Kategori</span><select class="input" name="category"><option value="auto">Otomatis (dari data Google)</option>${BUSINESS_KEYS.map((k) => [k, CATS[k]]).map(([k, c]) => `<option value="${k}" ${m.category === k ? 'selected' : ''}>${c.ico} ${c.label}</option>`).join('')}</select></label>
          <label class="field"><span>Link pencarian: maks. tempat</span><select class="input" name="maxPerSearch">${[20, 40, 60].map((n) => `<option ${Number(m.maxPerSearch || 60) === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        </div>
        ${places || apifyOn || freeOn ? '' : `<div class="notice mt">Belum ada mesin lengkap: data diambil dari nama & koordinat di link lalu dicocokkan ke OpenStreetMap${fc ? ' dan Firecrawl' : ''}, sehingga telepon & rating bisa kosong. Aktifkan salah satu: <b>Google Places API</b>, <b>token Apify</b>, atau opsi <b>gratis</b> (Playwright).</div>`}
        <div class="actions mt" style="justify-content:space-between">
          <label class="toggle"><input type="checkbox" name="enrich" ${m.enrich !== false ? 'checked' : ''}> Baca website bisnis untuk cari link WhatsApp, email & sosmed</label>
          <div class="actions">
            <button type="button" class="btn danger" id="mapsStop" ${m.running ? '' : 'hidden'}>${ICON.stop} Hentikan</button>
            <button class="btn primary" id="mapsGo" ${m.running ? 'disabled' : ''}>${ICON.play} Ambil data bisnis</button>
          </div>
        </div>
      </form>

      <div class="panel mt" id="mapsRun" ${m.running || m.links.length ? '' : 'hidden'}>
        <div class="console-bar"><span id="mapsTitle">maps-import · siap</span><span class="tag" id="mapsTag">idle</span></div>
        <div class="progress" id="mapsProg"><i></i></div>
        <div class="grid g-2 mt">
          <div class="log" id="mapsLog">${m.log.map((l) => `<div class="${l.kind}">${esc(l.msg)}</div>`).join('')}</div>
          <div class="log" id="mapsLinks"></div>
        </div>
      </div>

      <div class="panel mt" id="mapsRes" ${m.results.length ? '' : 'hidden'}>
        <div class="toolbar" id="mapsStats"></div>
        <div class="toolbar">
          <select class="input" id="mapsSort" aria-label="Urutkan">${Object.entries(MAPS_SORTS).map(([k, [lbl]]) => `<option value="${k}" ${m.sort === k ? 'selected' : ''}>Urut: ${lbl}</option>`).join('')}</select>
          <select class="input" id="mapsFilter" aria-label="Saring">${Object.entries(MAPS_FILTERS).map(([k, lbl]) => `<option value="${k}" ${m.filter === k ? 'selected' : ''}>${lbl}</option>`).join('')}</select>
          <select class="input" id="mapsCat" aria-label="Kategori"><option value="">Semua kategori</option>${Object.entries(CATS).map(([k, c]) => `<option value="${k}" ${m.cat === k ? 'selected' : ''}>${c.label}</option>`).join('')}</select>
          <span style="flex:1"></span>
          <button class="btn sm" id="mapsCopyWa">Salin nomor WA</button>
          <button class="btn sm" id="mapsCsv">${ICON.dl} CSV</button>
          <button class="btn sm primary" id="mapsSave">${ICON.save} Simpan ke database</button>
        </div>
        <div class="table-wrap"><table id="mapsTable">${tableHead(false)}<tbody></tbody></table></div>
      </div>`;

    const form = $('#mapsForm');
    const countLinks = () => {
      const n = (form.text.value.match(/https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.page|g\.co\/kgs|(?:www\.|maps\.)?google\.[a-z.]{2,8}\/maps|maps\.google\.[a-z.]{2,8})[^\s<>"')\]]*/gi) || []).length;
      $('#linkCount').textContent = `${n} link Google Maps terdeteksi${n > 200 ? ' (maks. 200 per proses)' : ''}`;
      m.text = form.text.value;
    };
    form.text.addEventListener('input', countLinks); countLinks();
    $('#pasteBtn').addEventListener('click', async () => {
      try { const t = await navigator.clipboard.readText(); form.text.value = (form.text.value ? form.text.value + '\n' : '') + t; countLinks(); } catch { toast('Browser tidak mengizinkan akses clipboard — tempel manual (Ctrl/⌘+V)', 'bad'); }
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!/https?:\/\//.test(form.text.value)) return toast('Tempel minimal satu link Google Maps', 'bad');
      Object.assign(m, { engine: form.engine.value, category: form.category.value, maxPerSearch: Number(form.maxPerSearch.value), enrich: form.enrich.checked });
      startMapsImport(form.text.value);
    });
    $('#mapsStop').addEventListener('click', () => stopMapsImport());
    [['#mapsSort', 'sort'], ['#mapsFilter', 'filter'], ['#mapsCat', 'cat']].forEach(([s, k]) => $(s).addEventListener('change', (e) => { m[k] = e.target.value; renderMaps(); }));
    $('#mapsCsv').addEventListener('click', () => exportLeads(mapsSelectedOrVisible(), 'csv', 'google-maps'));
    $('#mapsCopyWa').addEventListener('click', () => {
      const nums = [...new Set(mapsSelectedOrVisible().filter((l) => l.whatsapp).map((l) => '+' + l.whatsapp))];
      if (!nums.length) return toast('Tidak ada nomor WhatsApp di daftar ini', 'bad');
      navigator.clipboard?.writeText(nums.join('\n')).then(() => toast(`${nums.length} nomor WA disalin`, 'ok'), () => toast('Gagal menyalin', 'bad'));
    });
    $('#mapsSave').addEventListener('click', async () => {
      const list = mapsSelectedOrVisible().map(({ _order, ...l }) => l);
      if (!list.length) return toast('Tidak ada lead untuk disimpan', 'bad');
      const { added, merged } = await saveLeads(list);
      toast(`${fmt(added)} lead baru disimpan${merged ? `, ${fmt(merged)} digabung` : ''}`, 'ok');
      m.selected.clear(); renderMaps();
    });
    bindTable($('#mapsTable'), m.selected, renderMaps, mapsFiltered, (id) => m.results.find((l) => l.id === id));
    renderMapsLinks(); renderMaps(); setMapsUi();
  }
  const mapsSelectedOrVisible = () => (state.maps.selected.size ? state.maps.results.filter((l) => state.maps.selected.has(l.id)) : mapsFiltered());

  function renderMaps(newIds) {
    const tb = $('#mapsTable tbody');
    if (!tb) return;
    const m = state.maps;
    const list = mapsFiltered();
    $('#mapsRes').hidden = !m.results.length;
    tb.innerHTML = list.length ? list.slice(0, 500).map((l) => leadRow(l, { selectedSet: m.selected, isNew: newIds instanceof Set && newIds.has(l.id) })).join('') : '<tr><td colspan="8" class="empty"><b>Tidak ada hasil untuk filter ini</b>Ubah urutan atau saringan.</td></tr>';
    const r = m.results, n = (f) => r.filter(f).length;
    $('#mapsStats').innerHTML = `<h2 style="font-size:15px;margin-right:6px">Hasil</h2>
      <span class="badge">${fmt(r.length)} bisnis</span><span class="badge wa">${fmt(n((l) => l.whatsapp))} WhatsApp</span><span class="badge ok">${fmt(n((l) => l.waConfirmed))} WA terverifikasi</span>
      <span class="badge">${fmt(n((l) => l.phone && !l.whatsapp))} telepon kantor</span><span class="badge">${fmt(n((l) => l.website))} website</span><span class="badge">${fmt(n((l) => l.email))} email</span>
      ${list.length !== r.length ? `<span class="badge acc">ditampilkan ${fmt(list.length)}</span>` : ''}`;
    $('#mapsSave').innerHTML = `${ICON.save} ${m.selected.size ? `Simpan ${fmt(m.selected.size)} terpilih` : 'Simpan ke database'}`;
  }
  const renderMapsSoon = (() => { let pending = new Set(), t; return (id) => { if (id) pending.add(id); clearTimeout(t); t = setTimeout(() => { const s = pending; pending = new Set(); renderMaps(s); }, 200); }; })();

  function renderMapsLinks() {
    const box = $('#mapsLinks');
    if (!box) return;
    const m = state.maps;
    box.innerHTML = m.links.length ? m.links.map((l, i) => {
      const short = l.link.replace(/^https?:\/\/(www\.)?/, '').slice(0, 52);
      if (l.ok == null) return `<div class="muted">${String(i + 1).padStart(2, '0')} ⋯ ${esc(short)}</div>`;
      return l.ok ? `<div class="ok">${String(i + 1).padStart(2, '0')} ✓ ${esc(l.name || short)}${l.kind === 'search' ? ` · ${l.count} tempat` : ''}</div>`
        : `<div class="warn" title="${esc(l.link)}">${String(i + 1).padStart(2, '0')} ${esc(short)} — ${esc(l.error)}</div>`;
    }).join('') : '<div class="muted">Status per link tampil di sini.</div>';
  }
  function setMapsUi() {
    const m = state.maps;
    const done = m.links.filter((l) => l.ok != null).length, total = m.links.length;
    if ($('#mapsProg')) $('#mapsProg').firstElementChild.style.width = total ? `${Math.round(done / total * 100)}%` : (m.running ? '5%' : '0');
    if ($('#mapsTitle')) $('#mapsTitle').textContent = m.running ? `maps-import · ${done}/${total} link` : total ? `maps-import · selesai · ${m.links.filter((l) => l.ok).length}/${total} link berhasil` : 'maps-import · siap';
    if ($('#mapsTag')) { $('#mapsTag').textContent = m.running ? 'running' : total ? 'done' : 'idle'; $('#mapsTag').style.color = m.running ? 'var(--warn)' : 'var(--ok)'; }
    if ($('#mapsGo')) $('#mapsGo').disabled = m.running;
    if ($('#mapsStop')) $('#mapsStop').hidden = !m.running;
    if ($('#mapsRun')) $('#mapsRun').hidden = !(m.running || total);
  }
  function mapsLog(msg, kind = '') {
    const m = state.maps;
    m.log.push({ msg, kind }); if (m.log.length > 200) m.log.shift();
    const log = $('#mapsLog');
    if (log) { const d = document.createElement('div'); d.className = kind; d.textContent = msg; log.append(d); log.scrollTop = log.scrollHeight; }
  }

  async function startMapsImport(text) {
    stopMapsImport(true);
    const m = state.maps;
    const ctrl = new AbortController();
    Object.assign(m, { running: true, results: [], selected: new Set(), links: [], log: [], ctrl });
    if ($('#mapsLog')) $('#mapsLog').innerHTML = '';
    renderMaps(); setMapsUi();
    mapsLog('Mengirim link ke server…');
    const index = new Map();
    let order = 0;
    try {
      const res = await fetch('/api/maps/import', {
        method: 'POST', credentials: 'same-origin', signal: ctrl.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, engine: m.engine || 'auto', category: m.category || 'auto', enrich: m.enrich !== false, maxPerSearch: m.maxPerSearch || 60 }),
      });
      if (res.status === 401) return toLogin();
      if (!res.ok || !res.body) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'HTTP ' + res.status); }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
          if (!line) continue;
          const d = JSON.parse(line);
          if (d.type === 'start') {
            m.links = Array.from({ length: d.total }, () => ({ link: '', ok: null }));
            mapsLog(`${d.total} link diterima · mesin: ${{ places: 'Google Places API', apify: 'Maps by Apify', free: 'Gratis (Playwright)', osm: 'OpenStreetMap' }[d.engine] || d.engine}`);
            renderMapsLinks(); setMapsUi();
          } else if (d.type === 'link') {
            m.links[d.index] = d; renderMapsLinks(); setMapsUi();
          } else if (d.type === 'lead' || d.type === 'update') {
            if (index.has(d.lead.id)) Object.assign(index.get(d.lead.id), d.lead);
            else { d.lead._order = order++; index.set(d.lead.id, d.lead); m.results.push(d.lead); }
            renderMapsSoon(d.lead.id);
          } else if (d.type === 'progress') mapsLog(d.message);
          else if (d.type === 'warn') mapsLog((d.index != null ? `#${d.index + 1} ` : '') + d.message, 'warn');
          else if (d.type === 'error') mapsLog(d.message, 'warn');
          else if (d.type === 'done') mapsLog(`Selesai: ${fmt(d.total)} bisnis unik, ${fmt(m.results.filter((l) => l.whatsapp).length)} dengan WhatsApp.`, 'ok');
        }
      }
      if (m.results.length) toast(`${fmt(m.results.length)} bisnis berhasil diambil dari Google Maps`, 'ok');
    } catch (e) {
      if (e.name !== 'AbortError') { mapsLog(e.message, 'warn'); toast(e.message, 'bad'); }
    } finally {
      m.running = false; m.ctrl = null;
      setMapsUi(); renderMaps(); renderMapsLinks();
    }
  }
  function stopMapsImport(silent) {
    const m = state.maps;
    if (m.ctrl) m.ctrl.abort();
    if (m.running && silent !== true) mapsLog('Dihentikan oleh pengguna.', 'warn');
    m.running = false;
    setMapsUi();
  }

  // ───────── Database leads ─────────
  function dbFiltered() {
    const f = state.db;
    const q = f.q.toLowerCase();
    let list = [...state.leads.values()].filter((l) =>
      (!q || [l.name, l.address, l.city, l.email, l.whatsapp, l.phone, (l.tags || []).join(' ')].join(' ').toLowerCase().includes(q)) &&
      (!f.cat || l.category === f.cat) && (!f.prov || l.province === f.prov) && (!f.status || (l.status || 'new') === f.status) &&
      (!f.wa || (f.wa === 'wa' && l.whatsapp) || (f.wa === 'waok' && l.waConfirmed) || (f.wa === 'nowa' && !l.whatsapp) || (f.wa === 'email' && l.email)));
    const s = f.sort;
    list.sort((a, b) => (s === 'name' ? a.name.localeCompare(b.name) : s === 'rating' ? (b.rating || 0) - (a.rating || 0) : s === 'new' ? (b.savedAt || '').localeCompare(a.savedAt || '') : b.score - a.score));
    return list;
  }
  function viewLeads(v) {
    const provs = [...new Set([...state.leads.values()].map((l) => l.province).filter(Boolean))].sort();
    const f = state.db;
    v.innerHTML = `
      <div class="page-head"><div><div class="eyebrow">upscale-leads · database</div><h1>Database Leads</h1><p>Semua lead tersimpan di perangkat Anda (IndexedDB). Filter, kelola status, dan ekspor.</p></div>
      <div class="actions"><button class="btn sm" data-ex="csv">${ICON.dl} Excel / CSV</button><button class="btn sm" data-ex="vcf">${ICON.dl} Kontak (vCard)</button></div></div>
      <div class="panel">
        <div class="toolbar">
          <input class="input search" id="dbQ" placeholder="Cari nama, alamat, nomor, tag…" value="${esc(f.q)}">
          <select class="input" id="dbCat"><option value="">Semua kategori</option>${Object.entries(CATS).map(([k, c]) => `<option value="${k}" ${f.cat === k ? 'selected' : ''}>${c.label}</option>`).join('')}</select>
          <select class="input" id="dbProv"><option value="">Semua provinsi</option>${provs.map((p) => `<option ${f.prov === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
          <select class="input" id="dbStatus"><option value="">Semua status</option>${Object.entries(STATUSES).map(([k, s]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${s}</option>`).join('')}</select>
          <select class="input" id="dbWa"><option value="">Semua kontak</option><option value="wa" ${f.wa === 'wa' ? 'selected' : ''}>Ada WhatsApp</option><option value="waok" ${f.wa === 'waok' ? 'selected' : ''}>WA terverifikasi link</option><option value="email" ${f.wa === 'email' ? 'selected' : ''}>Ada email</option><option value="nowa" ${f.wa === 'nowa' ? 'selected' : ''}>Tanpa WhatsApp</option></select>
          <select class="input" id="dbSort"><option value="score">Urut: skor</option><option value="new">Terbaru</option><option value="name">Nama A–Z</option><option value="rating">Rating</option></select>
        </div>
        <div class="table-wrap"><table id="dbTable">${tableHead(true)}<tbody></tbody></table></div>
        <div class="actions mt" style="justify-content:center"><button class="btn sm ghost" id="more" hidden>Tampilkan lebih banyak</button></div>
        <div class="sticky-bulk" id="bulk" hidden>
          <span><b id="bulkN">0</b> terpilih</span>
          <div class="actions">
            <select class="input" id="bulkStatus" style="width:auto;padding:6px 30px 6px 10px"><option value="">Ubah status…</option>${Object.entries(STATUSES).map(([k, s]) => `<option value="${k}">${s}</option>`).join('')}</select>
            <button class="btn sm wa" id="bulkCamp">${ICON.wa} Ke kampanye WA</button>
            <button class="btn sm" id="bulkCsv">${ICON.dl} CSV</button>
            <button class="btn sm danger" id="bulkDel">Hapus</button>
            <button class="btn sm ghost" id="bulkClear">Batal</button>
          </div>
        </div>
      </div>`;
    $('#dbSort').value = f.sort;
    const rerender = () => renderDb();
    $('#dbQ').addEventListener('input', debounce((e) => { f.q = e.target.value; f.limit = 200; rerender(); }));
    [['#dbCat', 'cat'], ['#dbProv', 'prov'], ['#dbStatus', 'status'], ['#dbWa', 'wa'], ['#dbSort', 'sort']].forEach(([s, k]) => $(s).addEventListener('change', (e) => { f[k] = e.target.value; f.limit = 200; rerender(); }));
    $('#more').addEventListener('click', () => { f.limit += 300; rerender(); });
    $$('[data-ex]').forEach((b) => b.addEventListener('click', () => exportLeads(f.selected.size ? dbFiltered().filter((l) => f.selected.has(l.id)) : dbFiltered(), b.dataset.ex)));
    $('#bulkStatus').addEventListener('change', async (e) => {
      if (!e.target.value) return;
      for (const id of f.selected) await updateLead(id, { status: e.target.value });
      toast(`${f.selected.size} lead → ${STATUSES[e.target.value]}`, 'ok'); f.selected.clear(); rerender();
    });
    $('#bulkCamp').addEventListener('click', () => {
      const ids = [...f.selected].filter((id) => state.leads.get(id)?.whatsapp);
      LS.set('campaignQueue', [...new Set([...LS.get('campaignQueue', []), ...ids])]);
      toast(`${ids.length} lead dengan WhatsApp masuk antrean kampanye`, 'ok'); f.selected.clear(); location.hash = '#/campaign';
    });
    $('#bulkCsv').addEventListener('click', () => exportLeads(dbFiltered().filter((l) => f.selected.has(l.id)), 'csv'));
    $('#bulkDel').addEventListener('click', async () => {
      if (!confirm(`Hapus ${f.selected.size} lead dari database?`)) return;
      await DB.delMany('leads', [...f.selected]); f.selected.forEach((id) => state.leads.delete(id));
      toast(`${f.selected.size} lead dihapus`); f.selected.clear(); updateNavCount(); rerender();
    });
    $('#bulkClear').addEventListener('click', () => { f.selected.clear(); rerender(); });
    bindTable($('#dbTable'), f.selected, rerender, dbFiltered);
    rerender();
  }
  function renderDb() {
    const tb = $('#dbTable tbody');
    if (!tb) return;
    const list = dbFiltered();
    const f = state.db;
    tb.innerHTML = list.length ? list.slice(0, f.limit).map((l) => leadRow(l, { selectedSet: f.selected, showStatus: true })).join('')
      : `<tr><td colspan="8" class="empty"><b>${state.leads.size ? 'Tidak ada lead yang cocok' : 'Database masih kosong'}</b>${state.leads.size ? 'Ubah filter pencarian.' : '<a href="#/search">Cari leads</a> lalu simpan hasilnya ke sini.'}</td></tr>`;
    $('#more').hidden = list.length <= f.limit;
    $('#bulk').hidden = !f.selected.size;
    $('#bulkN').textContent = f.selected.size;
  }

  // ───────── Pipeline ─────────
  function viewPipeline(v) {
    const leads = [...state.leads.values()];
    v.innerHTML = `
      <div class="page-head"><div><div class="eyebrow">upscale-leads · crm</div><h1>Pipeline CRM</h1><p>Seret kartu untuk memindahkan status. Klik kartu untuk catatan & follow-up.</p></div>
      <div class="actions"><select class="input" id="pipeCat" style="width:auto"><option value="">Semua kategori</option>${Object.entries(CATS).map(([k, c]) => `<option value="${k}">${c.label}</option>`).join('')}</select></div></div>
      <div class="kanban" id="kanban"></div>`;
    const render = () => {
      const cat = $('#pipeCat').value;
      $('#kanban').innerHTML = Object.entries(STATUSES).map(([k, lbl]) => {
        const items = leads.filter((l) => (l.status || 'new') === k && (!cat || l.category === cat)).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
        return `<section class="col" data-col="${k}"><div class="col-head"><span class="st-${k}">● ${lbl}</span><span class="badge">${fmt(items.length)}</span></div>
          <div class="col-body">${items.slice(0, 150).map((l) => `<article class="card" draggable="true" data-card="${l.id}"><b>${esc(l.name)}</b><div class="meta"><span>${CATS[l.category]?.ico || ''} ${esc(l.city || l.province || '')}</span>${l.whatsapp ? '<span class="badge wa">WA</span>' : ''}<span class="score ${scoreCls(l.score)}" style="height:18px;width:30px;font-size:11px">${l.score}</span>${l.followUp ? `<span class="fu">⏰ ${l.followUp}</span>` : ''}</div></article>`).join('')}${items.length > 150 ? `<div class="muted" style="font-size:12px;text-align:center">+${items.length - 150} lainnya</div>` : ''}</div></section>`;
      }).join('');
    };
    $('#pipeCat').addEventListener('change', render);
    const kb = $('#kanban');
    kb.addEventListener('dragstart', (e) => { const c = e.target.closest('[data-card]'); if (c) e.dataTransfer.setData('text/plain', c.dataset.card); });
    kb.addEventListener('dragover', (e) => { const col = e.target.closest('[data-col]'); if (col) { e.preventDefault(); $$('.col', kb).forEach((x) => x.classList.toggle('drag-over', x === col)); } });
    kb.addEventListener('dragleave', (e) => { if (!kb.contains(e.relatedTarget)) $$('.col', kb).forEach((x) => x.classList.remove('drag-over')); });
    kb.addEventListener('drop', async (e) => {
      e.preventDefault();
      const col = e.target.closest('[data-col]'); const id = e.dataTransfer.getData('text/plain');
      $$('.col', kb).forEach((x) => x.classList.remove('drag-over'));
      if (col && id) { await updateLead(id, { status: col.dataset.col }); await logActivity('status', id, col.dataset.col); render(); }
    });
    kb.addEventListener('click', (e) => { const c = e.target.closest('[data-card]'); if (c) openDrawer(c.dataset.card); });
    render();
  }

  // ───────── Kampanye WhatsApp ─────────
  async function viewCampaign(v) {
    let templates = LS.get('templates', DEFAULT_TEMPLATES);
    let tplId = LS.get('tplId', templates[0]?.id);
    let queueIds = LS.get('campaignQueue', []).filter((id) => state.leads.get(id)?.whatsapp);
    const acts = await DB.all('activity');
    const sentToday = acts.filter((a) => a.type === 'wa' && a.at.slice(0, 10) === today()).length;
    const limit = settings().dailyLimit;
    const sentIds = new Set(acts.filter((a) => a.type === 'wa').map((a) => a.leadId));

    v.innerHTML = `
      <div class="page-head"><div><div class="eyebrow">upscale-leads · whatsapp</div><h1>Kampanye WhatsApp</h1><p>Kirim pesan personal satu per satu lewat WhatsApp (click-to-chat). Variabel otomatis diisi untuk setiap lead.</p></div>
      <div class="actions"><span class="badge ${sentToday >= limit ? 'warn' : 'ok'}">${sentToday}/${limit} terkirim hari ini</span></div></div>
      <div class="grid g-side">
        <div class="panel">
          <div class="panel-head"><h2>Antrean <span class="muted mono" id="qCount"></span></h2>
            <div class="actions"><select class="input" id="qFill" style="width:auto;padding:6px 30px 6px 10px"><option value="">+ Isi antrean…</option><option value="new">Semua status "Baru" ber-WA</option><option value="new-hi">Status "Baru", skor ≥ 60</option><option value="interested">Status "Tertarik"</option><option value="contacted">Follow-up "Dihubungi"</option></select><button class="btn sm ghost" id="qClear">Kosongkan</button></div></div>
          <div class="queue" id="queue"></div>
        </div>
        <div class="panel">
          <div class="panel-head"><h2>Template pesan</h2><button class="btn xs ghost" id="tplNew">+ Baru</button></div>
          <div class="field"><select class="input" id="tplSel">${templates.map((t) => `<option value="${t.id}" ${t.id === tplId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>
          <div class="field mt"><input class="input" id="tplName" placeholder="Nama template"></div>
          <div class="field mt"><textarea class="input" id="tplText" rows="8"></textarea></div>
          <div class="vars mt">${['{nama}', '{kota}', '{kategori}', '{pengirim}', '{waktu}'].map((x) => `<button class="btn xs ghost" data-var="${x}">${x}</button>`).join('')}</div>
          <div class="actions mt"><button class="btn sm" id="tplSave">${ICON.save} Simpan template</button><button class="btn sm danger ghost" id="tplDel">Hapus</button></div>
          <div class="field mt"><span>Pratinjau</span><div class="preview" id="preview"></div></div>
          <div class="actions mt"><button class="btn wa" id="sendBtn" style="flex:1">${ICON.wa} Buka WhatsApp</button><button class="btn" id="nextBtn">Terkirim, lanjut →</button></div>
          <p class="hint">Tips: kirim bertahap (≤ ${limit}/hari), personalisasi pesan, dan hormati penolakan agar nomor WhatsApp Anda tidak diblokir.</p>
        </div>
      </div>`;

    const cur = () => state.leads.get(queueIds[state.campaign.index]);
    const tpl = () => templates.find((t) => t.id === tplId) || templates[0];
    const renderTpl = () => { const t = tpl(); $('#tplName').value = t?.name || ''; $('#tplText').value = t?.text || ''; renderPreview(); };
    const renderPreview = () => { const l = cur(); $('#preview').textContent = l ? fillTemplate($('#tplText').value, l) : 'Antrean kosong. Pilih lead di Database → "Ke kampanye WA", atau isi antrean otomatis.'; $('#sendBtn').disabled = !l; $('#nextBtn').disabled = !l; };
    const renderQueue = () => {
      if (state.campaign.index >= queueIds.length) state.campaign.index = Math.max(0, queueIds.length - 1);
      $('#qCount').textContent = `· ${queueIds.length} lead`;
      $('#queue').innerHTML = queueIds.length ? queueIds.map((id, i) => { const l = state.leads.get(id); return `<div class="q-item ${i === state.campaign.index ? 'current' : ''} ${sentIds.has(id) ? 'sent' : ''}" data-q="${i}"><span class="num">${String(i + 1).padStart(2, '0')}</span><div><b>${esc(l.name)}</b><div class="muted" style="font-size:12px">${pretty(l.whatsapp)} · ${esc(l.city || '')} · ${STATUSES[l.status || 'new']}</div></div><button class="icon-btn" data-rm="${id}" title="Keluarkan">${ICON.close}</button></div>`; }).join('') : '<div class="empty"><b>Antrean kosong</b>Tambahkan lead dari Database atau gunakan "Isi antrean".</div>';
      renderPreview();
    };
    const saveQueue = () => LS.set('campaignQueue', queueIds);

    $('#tplSel').addEventListener('change', (e) => { tplId = e.target.value; LS.set('tplId', tplId); renderTpl(); });
    $('#tplText').addEventListener('input', renderPreview);
    $$('[data-var]').forEach((b) => b.addEventListener('click', () => { const ta = $('#tplText'); const p = ta.selectionStart; ta.value = ta.value.slice(0, p) + b.dataset.var + ta.value.slice(ta.selectionEnd); ta.focus(); renderPreview(); }));
    $('#tplSave').addEventListener('click', () => { const t = tpl(); t.name = $('#tplName').value || 'Template'; t.text = $('#tplText').value; LS.set('templates', templates); $('#tplSel').selectedOptions[0].textContent = t.name; toast('Template disimpan', 'ok'); });
    $('#tplNew').addEventListener('click', () => { const t = { id: 't' + Date.now(), name: 'Template baru', text: 'Halo {nama}, ' }; templates.push(t); tplId = t.id; LS.set('templates', templates); LS.set('tplId', tplId); viewCampaign(v); });
    $('#tplDel').addEventListener('click', () => { if (templates.length < 2) return toast('Minimal satu template', 'bad'); templates = templates.filter((t) => t.id !== tplId); tplId = templates[0].id; LS.set('templates', templates); LS.set('tplId', tplId); viewCampaign(v); });
    $('#qFill').addEventListener('change', (e) => {
      const m = e.target.value; if (!m) return;
      const add = [...state.leads.values()].filter((l) => l.whatsapp && (m === 'new' ? (l.status || 'new') === 'new' : m === 'new-hi' ? (l.status || 'new') === 'new' && l.score >= 60 : l.status === m)).sort((a, b) => b.score - a.score).map((l) => l.id);
      queueIds = [...new Set([...queueIds, ...add])]; saveQueue(); renderQueue(); e.target.value = ''; toast(`${add.length} lead ditambahkan`, 'ok');
    });
    $('#qClear').addEventListener('click', () => { queueIds = []; state.campaign.index = 0; saveQueue(); renderQueue(); });
    $('#queue').addEventListener('click', (e) => {
      const rm = e.target.closest('[data-rm]');
      if (rm) { queueIds = queueIds.filter((id) => id !== rm.dataset.rm); saveQueue(); renderQueue(); return; }
      const q = e.target.closest('[data-q]'); if (q) { state.campaign.index = Number(q.dataset.q); renderQueue(); }
    });
    $('#sendBtn').addEventListener('click', () => { const l = cur(); if (l) window.open(waUrl(l, $('#tplText').value), '_blank', 'noopener'); });
    $('#nextBtn').addEventListener('click', async () => {
      const l = cur(); if (!l) return;
      await updateLead(l.id, { status: ['new'].includes(l.status || 'new') ? 'contacted' : l.status, lastContacted: new Date().toISOString() });
      await logActivity('wa', l.id, tpl()?.name);
      sentIds.add(l.id);
      state.campaign.index = Math.min(state.campaign.index + 1, queueIds.length - 1);
      const n = (await DB.all('activity')).filter((a) => a.type === 'wa' && a.at.slice(0, 10) === today()).length;
      if (n >= limit) toast(`Batas harian ${limit} pesan tercapai — lanjutkan besok agar aman.`, 'bad');
      renderQueue();
    });
    renderTpl(); renderQueue();
  }

  // ───────── Sumber & Pengaturan ─────────
  function viewSources(v) {
    const s = settings();
    const st = state.status;
    v.innerHTML = `
      <div class="page-head"><div><div class="eyebrow">upscale-leads · settings</div><h1>Sumber Data & Pengaturan</h1><p>Status sumber scraping di server, URL Dinas Pariwisata, dan pengelolaan data lokal.</p></div></div>
      <div class="grid g-2">
        <div class="panel">
          <div class="console-bar"><span>server · sumber data</span><span class="tag" style="color:${st ? 'var(--ok)' : 'var(--bad)'}">${st ? 'online' : 'offline'}</span></div>
          <div class="list">${Object.entries(SOURCE_INFO).map(([k, info]) => { const on = st?.sources?.[k]?.enabled; return `<div class="list-item"><div><b>${info.label}</b><br><small>${esc(info.note)}</small></div><span class="badge ${on ? 'ok' : 'warn'}">${on ? 'aktif' : 'belum aktif'}</span></div>`; }).join('')}</div>
          ${st ? `<div class="list-item"><div><b>Browser Stealth (playwright-extra)</b><br><small>${esc(st.stealth?.detail || 'memeriksa…')}</small></div><span class="badge ${st.stealth?.ready ? 'ok' : 'warn'}">${st.stealth?.ready ? 'siap' : 'belum'}</span></div>` : ''}
          ${st ? `<div class="list-item"><div><b>Opsi gratis (Python: Playwright + BeautifulSoup)</b><br><small>${esc(st.free?.detail || 'memeriksa…')}</small></div><span class="badge ${st.free?.browser ? 'ok' : st.free?.search ? '' : 'warn'}">${st.free?.browser ? 'siap' : st.free?.search ? 'sebagian' : 'belum'}</span></div>
          <p class="hint mt">Mesin pencari aktif: ${(st.searchProviders || []).map((k) => `<code>${PROVIDER_LABEL[k] || k}</code>`).join(' → ') || '<code>belum ada</code>'}. API key Google/Serper diatur di <code>.env</code> server / sel 1 Colab; token Apify & key Firecrawl di panel bawah.</p>` : ''}
        </div>
        <div class="panel">
          <div class="panel-head"><h2>Akun saya</h2><span class="badge ${state.user?.role === 'admin' ? 'acc' : ''}">${state.user?.role === 'admin' ? 'admin' : 'staff'}</span></div>
          <div class="list-item" style="padding-top:0"><div><b>${esc(state.user?.name || '')}</b><br><small>${esc(state.user?.email || '')}</small></div><button class="btn sm danger" id="setLogout">Keluar</button></div>
          <div class="form-row mt">
            <label class="field"><span>Nama pengirim ({pengirim})</span><input class="input" id="setSender" value="${esc(s.sender)}"></label>
            <label class="field"><span>Batas WA per hari</span><input class="input" id="setLimit" type="number" min="5" max="300" value="${s.dailyLimit}"></label>
          </div>
          <div class="actions mt"><button class="btn primary sm" id="setSave">${ICON.save} Simpan profil</button></div>
          <form id="pwForm" class="mt" autocomplete="off">
            <div class="form-row">
              <label class="field"><span>Password lama</span><input class="input" type="password" name="current" autocomplete="current-password" required></label>
              <label class="field"><span>Password baru</span><input class="input" type="password" name="next" minlength="8" autocomplete="new-password" required></label>
            </div>
            <div class="actions mt"><button class="btn sm">Ganti password</button></div>
          </form>
        </div>
      </div>
      ${state.user?.role === 'admin' ? `${keyPanelHtml('apify')}${keyPanelHtml('firecrawl')}
      <div class="panel mt">
        <div class="panel-head"><h2>Karyawan yang punya akses</h2><span class="mono" id="usrCount"></span></div>
        <form id="addUser" class="form-row" autocomplete="off">
          <label class="field"><span>Nama</span><input class="input" name="name" placeholder="Nama karyawan" required></label>
          <label class="field"><span>Email kantor</span><input class="input" name="email" type="email" placeholder="nama@upscale.asia" required></label>
          <label class="field"><span>Password awal</span><input class="input" name="password" type="text" minlength="8" placeholder="min. 8 karakter" required></label>
          <label class="field"><span>Peran</span><select class="input" name="role"><option value="staff">Staff</option><option value="admin">Admin</option></select></label>
          <div class="field" style="justify-content:flex-end"><button class="btn primary">+ Tambah akun</button></div>
        </form>
        <div class="table-wrap mt"><table><thead><tr><th>Karyawan</th><th>Peran</th><th class="hide-sm">Login terakhir</th><th>Status</th><th></th></tr></thead><tbody id="usrBody"><tr><td colspan="5" class="muted">Memuat…</td></tr></tbody></table></div>
        <p class="hint">Hanya email domain @${(state.domains || ['upscale.asia']).join(', @')} yang dapat didaftarkan. Menonaktifkan akun langsung mengeluarkan sesi aktifnya.</p>
      </div>` : ''}
      <div class="panel mt">
        <div class="panel-head"><h2>URL Dinas Pariwisata & portal wisata</h2><span class="mono">satu URL per baris</span></div>
        <textarea class="input" id="setDinas" rows="5" placeholder="https://dispar.namakota.go.id/daftar-hotel&#10;https://pariwisata.namaprovinsi.go.id/direktori-usaha">${esc(s.dinasUrls)}</textarea>
        <p class="hint">Halaman yang memuat tabel/daftar usaha (hotel, homestay, restoran, biro perjalanan) beserta nomor telepon. Crawler akan membaca halaman ini dan tautan terkait di domain yang sama (menghormati robots.txt).</p>
        <div class="actions"><button class="btn sm" id="dinasSave">${ICON.save} Simpan URL</button></div>
      </div>
      <div class="panel mt">
        <div class="panel-head"><h2>Data lokal</h2><span class="mono">${fmt(state.leads.size)} lead</span></div>
        <div class="actions"><button class="btn sm" id="bkExport">${ICON.dl} Backup (JSON)</button><label class="btn sm">Pulihkan backup<input type="file" id="bkImport" accept=".json,application/json" hidden></label><button class="btn sm danger" id="wipe">Hapus semua data</button></div>
        <p class="hint">Data tersimpan hanya di browser ini. Lakukan backup rutin, atau pulihkan di perangkat lain.</p>
      </div>
      <div class="notice info mt">Gunakan data lead secara bertanggung jawab: hubungi bisnis dengan penawaran yang relevan, sebutkan identitas Anda, dan hentikan kontak bila diminta (UU PDP No. 27/2022).</div>`;

    $('#setSave').addEventListener('click', () => {
      LS.set('sender', $('#setSender').value.trim() || 'Tim UPSCALE'); LS.set('dailyLimit', Math.max(5, Number($('#setLimit').value) || 40));
      toast('Profil disimpan', 'ok');
    });
    $('#setLogout').addEventListener('click', logout);
    $('#pwForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      try { await api('/api/auth/password', { method: 'POST', body: JSON.stringify({ current: f.current.value, next: f.next.value }) }); f.reset(); toast('Password diganti. Sesi di perangkat lain dikeluarkan.', 'ok'); } catch (err) { toast(err.message, 'bad'); }
    });
    if (state.user?.role === 'admin') { initUserAdmin(); initKeyPanel('apify'); initKeyPanel('firecrawl'); }
    $('#dinasSave').addEventListener('click', () => { LS.set('dinasUrls', $('#setDinas').value.trim()); toast('URL Dinas Pariwisata disimpan', 'ok'); });
    $('#bkExport').addEventListener('click', () => exportLeads([...state.leads.values()], 'json', 'backup'));
    $('#bkImport').addEventListener('change', async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try { const list = JSON.parse(await file.text()); if (!Array.isArray(list)) throw new Error(); await DB.putMany('leads', list.filter((l) => l.id)); await loadLeads(); toast(`${fmt(list.length)} lead dipulihkan`, 'ok'); viewSources(v); } catch { toast('File backup tidak valid', 'bad'); }
    });
    $('#wipe').addEventListener('click', async () => { if (!confirm('Hapus SEMUA lead, riwayat & aktivitas dari perangkat ini?')) return; await Promise.all(['leads', 'searches', 'activity'].map((s) => DB.clear(s))); LS.set('campaignQueue', []); await loadLeads(); toast('Semua data dihapus'); viewSources(v); });
  }

  async function initUserAdmin() {
    const body = $('#usrBody');
    const render = async () => {
      try {
        const { users } = await api('/api/auth/users');
        $('#usrCount').textContent = `${users.filter((u) => u.active).length} aktif`;
        body.innerHTML = users.map((u) => `<tr data-email="${esc(u.email)}">
          <td><b>${esc(u.name)}</b><div class="muted" style="font-size:12px">${esc(u.email)}${u.email === state.user.email ? ' · Anda' : ''}</div></td>
          <td><select class="status-pill" data-act="role" ${u.email === state.user.email ? 'disabled' : ''}><option value="staff" ${u.role === 'staff' ? 'selected' : ''}>Staff</option><option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Admin</option></select></td>
          <td class="hide-sm muted">${u.lastLogin ? new Date(u.lastLogin).toLocaleString('id-ID') : 'belum pernah'}</td>
          <td>${u.active ? '<span class="badge ok">aktif</span>' : '<span class="badge warn">nonaktif</span>'}</td>
          <td style="white-space:nowrap">${u.email === state.user.email ? '' : `<button class="btn xs" data-act="reset">Reset password</button> <button class="btn xs" data-act="toggle">${u.active ? 'Nonaktifkan' : 'Aktifkan'}</button> <button class="btn xs danger" data-act="del">Hapus</button>`}</td></tr>`).join('');
      } catch (err) { body.innerHTML = `<tr><td colspan="5" class="muted">${esc(err.message)}</td></tr>`; }
    };
    $('#addUser').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        await api('/api/auth/users', { method: 'POST', body: JSON.stringify({ name: f.name.value, email: f.email.value, password: f.password.value, role: f.role.value }) });
        toast(`Akun ${f.email.value} dibuat. Bagikan password awal secara pribadi.`, 'ok'); f.reset(); render();
      } catch (err) { toast(err.message, 'bad'); }
    });
    const patch = (email, data) => api('/api/auth/users/' + encodeURIComponent(email), { method: 'PATCH', body: JSON.stringify(data) });
    body.addEventListener('change', async (e) => {
      if (e.target.dataset.act !== 'role') return;
      const email = e.target.closest('tr').dataset.email;
      try { await patch(email, { role: e.target.value }); toast('Peran diperbarui', 'ok'); } catch (err) { toast(err.message, 'bad'); }
      render();
    });
    body.addEventListener('click', async (e) => {
      const act = e.target.dataset.act; if (!act || act === 'role') return;
      const tr = e.target.closest('tr'); const email = tr.dataset.email;
      try {
        if (act === 'reset') { const pw = prompt(`Password baru untuk ${email} (min. 8 karakter):`); if (!pw) return; await patch(email, { password: pw }); toast('Password direset', 'ok'); }
        if (act === 'toggle') { const active = e.target.textContent.trim() === 'Aktifkan'; await patch(email, { active }); toast(active ? 'Akun diaktifkan' : 'Akun dinonaktifkan', 'ok'); }
        if (act === 'del') { if (!confirm(`Hapus akun ${email}?`)) return; await api('/api/auth/users/' + encodeURIComponent(email), { method: 'DELETE' }); toast('Akun dihapus'); }
      } catch (err) { toast(err.message, 'bad'); }
      render();
    });
    render();
  }

  // Panel API key dengan rotasi otomatis (dipakai Apify & Firecrawl)
  const KEY_POOLS = {
    apify: { title: 'API token Apify · rotasi otomatis', unitLabel: 'Sisa kuota', visible: 5, placeholder: 'apify_api_…', check: 'Cek sisa kuota',
      desc: 'Isi 5–10 token Apify (Settings → API & Integrations di console.apify.com). Dipakai oleh Maps by Apify dan Sosmed Apify. Bila kuota bulanan satu token habis, ditolak, atau terkena batas kecepatan, aplikasi langsung pindah ke token cadangan berikutnya. Token yang kuotanya habis aktif lagi otomatis setelah siklus bulanannya berganti.' },
    firecrawl: { title: 'API key Firecrawl · rotasi otomatis', unitLabel: 'Sisa kredit', visible: 10, placeholder: 'fc-…', check: 'Cek sisa kredit',
      desc: 'Isi hingga 20 key. Aplikasi memakai key paling atas yang masih bisa dipakai; bila kreditnya habis, ditolak, atau terkena batas kecepatan, langsung pindah ke key berikutnya. Key yang kreditnya habis aktif lagi otomatis setelah periode kreditnya berganti.' },
  };
  const KEY_STATUS = {
    active: ['ok', 'aktif'], unknown: ['', 'belum dicek'], exhausted: ['warn', 'kuota/kredit habis'], invalid: ['warn', 'ditolak'],
    limited: ['warn', 'batas kecepatan'], error: ['warn', 'gangguan'],
  };
  function keyPanelHtml(pool) {
    const c = KEY_POOLS[pool];
    return `<div class="panel mt" id="${pool}-panel">
      <div class="panel-head"><h2>${c.title}</h2><span class="mono" id="${pool}-count"></span></div>
      <p class="hint" style="margin-top:-6px">${c.desc} Disimpan di server, tidak di browser.</p>
      <div class="table-wrap mt" style="max-height:none"><table><thead><tr><th style="width:44px">#</th><th>${pool === 'apify' ? 'API token' : 'API key'}</th><th class="hide-sm">Label</th><th>Status</th><th class="hide-sm">${c.unitLabel}</th><th></th></tr></thead><tbody id="${pool}-body"><tr><td colspan="6" class="muted">Memuat…</td></tr></tbody></table></div>
      <div class="actions mt" style="justify-content:space-between">
        <button type="button" class="btn sm ghost" id="${pool}-add">+ Tambah baris</button>
        <div class="actions"><button type="button" class="btn sm" id="${pool}-reset">Reset status</button><button type="button" class="btn sm" id="${pool}-check">${c.check}</button><button type="button" class="btn sm primary" id="${pool}-save">${ICON.save} Simpan</button></div>
      </div>
    </div>`;
  }
  async function initKeyPanel(pool) {
    const c = KEY_POOLS[pool];
    const body = $(`#${pool}-body`);
    if (!body) return;
    let rows = []; // { id?, masked?, key, label, disabled, info }
    let max = 10;
    const fmtDate = (d) => (d ? new Date(d).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
    const money = (k, v) => (k.unit === 'usd' ? `$${Number(v).toFixed(2)}` : fmt(v));
    const fromServer = (data) => {
      max = data.max || max;
      rows = data.keys.map((k) => ({ id: k.id, masked: k.masked, key: '', label: k.label, disabled: k.disabled, info: k }));
      while (rows.length < Math.min(c.visible, max)) rows.push({ key: '', label: '', disabled: false });
      render();
    };
    const render = () => {
      const saved = rows.filter((r) => r.id);
      $(`#${pool}-count`).textContent = `${saved.length}/${max} tersimpan · ${saved.filter((r) => r.info?.usable).length} siap pakai`;
      body.innerHTML = rows.map((r, i) => {
        const k = r.info;
        const [cls, lbl] = k ? (k.disabled ? ['', 'nonaktif'] : KEY_STATUS[k.status] || ['', k.status]) : ['', ''];
        const st = k ? `<span class="badge ${cls}" title="${esc(k.lastError || '')}">${lbl}</span>${k.current ? ' <span class="badge acc">sedang dipakai</span>' : ''}${i > 0 && !k.current && k.usable ? ' <span class="badge">cadangan</span>' : ''}${k.source === 'env' ? ' <span class="badge" title="Dari .env / Colab — ubah di sana">env</span>' : ''}${k.retryAt && !k.usable && k.status !== 'invalid' ? `<div class="muted" style="font-size:11.5px">aktif lagi ${fmtDate(k.retryAt)}</div>` : ''}${k.lastError && !k.usable ? `<div class="muted" style="font-size:11.5px;max-width:260px">${esc(k.lastError.slice(0, 90))}</div>` : ''}` : '<span class="muted">—</span>';
        const credit = k && k.remaining != null ? `${money(k, k.remaining)}${k.planCredits ? ` / ${money(k, k.planCredits)}` : ''}${k.periodEnd ? `<div class="muted" style="font-size:11.5px">reset ${fmtDate(k.periodEnd)}</div>` : ''}` : (k?.creditsUsed ? `${money(k, k.creditsUsed)} terpakai` : '<span class="muted">—</span>');
        return `<tr data-i="${i}">
          <td class="mono muted">${String(i + 1).padStart(2, '0')}</td>
          <td><input class="input mono" data-f="key" type="password" autocomplete="off" spellcheck="false" placeholder="${r.masked ? esc(r.masked) + (k?.source === 'env' ? ' · dari .env' : ' · tersimpan') : c.placeholder}" title="${r.masked ? 'Tersimpan. Ketik key baru untuk mengganti.' : ''}" value="${esc(r.key)}" ${k?.source === 'env' ? 'disabled' : ''} style="min-width:200px"></td>
          <td class="hide-sm"><input class="input" data-f="label" placeholder="mis. akun Budi" value="${esc(r.label)}" style="min-width:120px"></td>
          <td>${st}</td>
          <td class="hide-sm">${credit}</td>
          <td><div class="row-actions"><button type="button" class="icon-btn" data-a="up" title="Naikkan prioritas" ${i === 0 ? 'disabled' : ''}>↑</button> <button type="button" class="icon-btn" data-a="down" title="Turunkan prioritas" ${i === rows.length - 1 ? 'disabled' : ''}>↓</button> ${r.id ? `<button type="button" class="icon-btn" data-a="toggle" title="${r.disabled ? 'Aktifkan' : 'Nonaktifkan'}">${r.disabled ? '▶' : '⏸'}</button>` : ''} <button type="button" class="icon-btn" data-a="del" title="Hapus" ${k?.source === 'env' ? 'disabled' : ''}>${ICON.close}</button></div></td>
        </tr>`;
      }).join('');
      $(`#${pool}-add`).disabled = rows.length >= max;
    };
    const call = async (method, path, payload) => {
      const data = await api(`/api/admin/keys/${pool}${path}`, { method, body: payload ? JSON.stringify(payload) : undefined });
      fromServer(data);
      checkServer();
    };
    body.addEventListener('input', (e) => { const f = e.target.dataset.f; if (f) rows[Number(e.target.closest('tr').dataset.i)][f] = e.target.value.trim(); });
    body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const i = Number(b.closest('tr').dataset.i);
      if (b.dataset.a === 'up' && i > 0) [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]];
      if (b.dataset.a === 'down' && i < rows.length - 1) [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]];
      if (b.dataset.a === 'toggle') rows[i].disabled = !rows[i].disabled;
      if (b.dataset.a === 'del') { rows.splice(i, 1); if (!rows.length) rows.push({ key: '', label: '', disabled: false }); }
      render();
    });
    $(`#${pool}-add`).addEventListener('click', () => { if (rows.length < max) { rows.push({ key: '', label: '', disabled: false }); render(); body.querySelector(`tr[data-i="${rows.length - 1}"] input`)?.focus(); } });
    $(`#${pool}-save`).addEventListener('click', async (e) => {
      const payload = rows.filter((r) => r.key || r.id).map((r) => ({ id: r.id, key: r.key || undefined, label: r.label, disabled: r.disabled }));
      e.target.disabled = true;
      try { await call('PUT', '', { keys: payload }); toast(`${payload.length} ${pool === 'apify' ? 'token Apify' : 'API key Firecrawl'} disimpan`, 'ok'); } catch (err) { toast(err.message, 'bad'); }
      e.target.disabled = false;
    });
    $(`#${pool}-check`).addEventListener('click', async (e) => {
      e.target.disabled = true; e.target.textContent = 'Mengecek…';
      try { await call('POST', '/check'); toast(`${c.unitLabel} diperbarui`, 'ok'); } catch (err) { toast(err.message, 'bad'); }
      e.target.disabled = false; e.target.textContent = c.check;
    });
    $(`#${pool}-reset`).addEventListener('click', async () => { try { await call('POST', '/reset'); toast('Status direset — semua key dicoba lagi', 'ok'); } catch (err) { toast(err.message, 'bad'); } });
    try { fromServer(await api(`/api/admin/keys/${pool}`)); } catch (err) { body.innerHTML = `<tr><td colspan="6" class="muted">${esc(err.message)}</td></tr>`; }
  }

  async function logout() {
    try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }); } catch { /* tetap keluar */ }
    location.replace('/login');
  }

  // ───────── Drawer detail lead ─────────
  function openDrawer(id, fallback) {
    let l = state.leads.get(id);
    const saved = !!l;
    l = l || fallback;
    if (!l) return;
    const d = $('#drawer');
    const row = (k, v) => (v ? `<dt>${k}</dt><dd>${v}</dd>` : '');
    const link = (u, t) => (u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t || u.replace(/^https?:\/\/(www\.)?/, ''))}</a>` : '');
    d.innerHTML = `
      <div class="drawer-head"><div><div class="eyebrow">${CATS[l.category]?.ico || ''} ${CATS[l.category]?.label || ''} · skor ${l.score}</div><h2>${esc(l.name)}</h2><div class="muted" style="font-size:13px">${esc([l.city, l.province].filter(Boolean).join(', '))}</div></div><button class="icon-btn" id="dClose" aria-label="Tutup">${ICON.close}</button></div>
      <div class="drawer-body">
        <div class="actions">
          ${l.whatsapp ? `<a class="btn wa sm" target="_blank" rel="noopener" href="${waUrl(l, LS.get('templates', DEFAULT_TEMPLATES).find((t) => t.id === LS.get('tplId'))?.text || '')}">${ICON.wa} Chat WhatsApp</a>` : ''}
          ${l.phone ? `<a class="btn sm" href="tel:+${l.phone}">☎ Telepon</a>` : ''}
          ${l.email ? `<a class="btn sm" href="mailto:${esc(l.email)}">✉ Email</a>` : ''}
          ${l.mapsUrl || l.lat ? `<a class="btn sm" target="_blank" rel="noopener" href="${esc(l.mapsUrl || `https://www.google.com/maps/search/?api=1&query=${l.lat},${l.lon}`)}">📍 Peta</a>` : `<a class="btn sm" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(l.name + ' ' + (l.city || ''))}">📍 Cari di Maps</a>`}
          <button class="btn sm ghost" id="dCopy">Salin</button>
        </div>
        <dl class="kv">
          ${row('WhatsApp', l.whatsapp ? `<span class="mono">${pretty(l.whatsapp)}</span> ${l.waConfirmed ? '<span class="badge wa">✓ dari link WA</span>' : '<span class="badge">nomor seluler</span>'}` : '')}
          ${row('Telepon', (l.phones || []).map((p) => `<span class="mono">${pretty(p)}</span>`).join('<br>'))}
          ${row('Email', (l.emails || [l.email]).filter(Boolean).map((e) => `<a href="mailto:${esc(e)}">${esc(e)}</a>`).join('<br>'))}
          ${row('Website', link(l.website))}
          ${row('Alamat', esc(l.address))}
          ${row('Rating', l.rating ? `★ ${l.rating} · ${fmt(l.reviews)} ulasan` : '')}
          ${row('Bintang', l.stars ? '★'.repeat(Math.min(5, l.stars)) : '')}
          ${row('Harga', esc(l.priceLevel))}
          ${row('Status Google', l.businessStatus ? ({ OPERATIONAL: '<span class="badge ok">buka</span>', CLOSED_TEMPORARILY: '<span class="badge warn">tutup sementara</span>', CLOSED_PERMANENTLY: '<span class="badge warn">tutup permanen</span>' }[l.businessStatus] || esc(l.businessStatus)) : '')}
          ${row('Tipe Google', (l.googleTypes || []).map((t) => `<span class="badge">${esc(t.replace(/_/g, ' '))}</span>`).join(' '))}
          ${l.partial ? row('Catatan', '<span class="muted">Data dari link tanpa Places API: telepon/rating bisa belum lengkap.</span>') : ''}
          ${row('Jam buka', esc(l.openingHours))}
          ${row('Instagram', link(l.instagram))}${row('Facebook', link(l.facebook))}${row('TikTok', link(l.tiktok))}${row('Threads', link(l.threads))}${row('Tripadvisor', link(l.tripadvisor, 'Lihat di Tripadvisor'))}
          ${l.leadType === 'buyer' ? row('Postingan', `${l.postUrl ? link(l.postUrl, 'Buka postingan asli ↗') : ''}${l.postedAt ? `<div class="muted" style="font-size:12px">${esc(fmtPosted(l.postedAt))}</div>` : ''}`) : ''}
          ${row(l.leadType === 'buyer' ? 'Isi postingan' : 'Deskripsi', esc(l.description))}
          ${row('Sumber', srcBadges(l) + (l.sourceUrls || []).slice(0, 3).map((u) => `<div style="font-size:12px">${link(u)}</div>`).join(''))}
        </dl>
        ${saved ? `
        <div class="form-row">
          <label class="field"><span>Status</span><select class="input" id="dStatus">${Object.entries(STATUSES).map(([k, s]) => `<option value="${k}" ${(l.status || 'new') === k ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
          <label class="field"><span>Follow-up</span><input class="input" type="date" id="dFu" value="${esc(l.followUp || '')}"></label>
        </div>
        <label class="field"><span>Tag (pisahkan koma)</span><input class="input" id="dTags" value="${esc((l.tags || []).join(', '))}" placeholder="prioritas, bintang-3, ota-heavy"></label>
        <label class="field"><span>Catatan</span><textarea class="input" id="dNotes" rows="4" placeholder="Hasil telepon, nama PIC, kebutuhan…">${esc(l.notes || '')}</textarea></label>
        <div class="actions"><button class="btn primary sm" id="dSave">${ICON.save} Simpan</button>${l.website && l.leadType !== 'buyer' ? '<button class="btn sm" id="dEnrich">Perkaya dari website</button>' : ''}<button class="btn sm danger ghost" id="dDel" style="margin-left:auto">Hapus lead</button></div>`
        : `<div class="actions"><button class="btn primary sm" id="dAdd">${ICON.save} Simpan ke database</button></div>`}
      </div>`;
    d.classList.add('open'); d.setAttribute('aria-hidden', 'false'); $('#drawerBackdrop').hidden = false;
    $('#dClose').addEventListener('click', closeDrawer);
    $('#dCopy').addEventListener('click', () => {
      const txt = [l.name, l.whatsapp && 'WA: ' + pretty(l.whatsapp), l.phone && 'Telp: ' + pretty(l.phone), l.email, l.website, l.address, l.instagram].filter(Boolean).join('\n');
      navigator.clipboard?.writeText(txt).then(() => toast('Disalin', 'ok'), () => toast('Gagal menyalin', 'bad'));
    });
    if (!saved) { $('#dAdd').addEventListener('click', async () => { await saveLeads([l]); toast('Disimpan ke database', 'ok'); openDrawer(l.id); }); return; }
    $('#dSave').addEventListener('click', async () => {
      await updateLead(l.id, { status: $('#dStatus').value, followUp: $('#dFu').value || null, tags: $('#dTags').value.split(',').map((t) => t.trim()).filter(Boolean), notes: $('#dNotes').value });
      toast('Lead diperbarui', 'ok'); closeDrawer(); route();
    });
    $('#dDel').addEventListener('click', async () => { if (!confirm('Hapus lead ini?')) return; await DB.del('leads', l.id); state.leads.delete(l.id); updateNavCount(); closeDrawer(); route(); });
    $('#dEnrich')?.addEventListener('click', async (e) => {
      e.target.disabled = true; e.target.textContent = 'Memeriksa website…';
      try { const r = await api('/api/enrich', { method: 'POST', body: JSON.stringify(l) }); await updateLead(l.id, { ...r, status: l.status, notes: l.notes, tags: l.tags, followUp: l.followUp }); toast('Data diperkaya dari website', 'ok'); openDrawer(l.id); } catch (err) { toast(err.message, 'bad'); e.target.disabled = false; e.target.textContent = 'Perkaya dari website'; }
    });
  }
  function closeDrawer() { const d = $('#drawer'); d.classList.remove('open'); d.setAttribute('aria-hidden', 'true'); $('#drawerBackdrop').hidden = true; }
  $('#drawerBackdrop').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });
  document.addEventListener('click', (e) => { const o = e.target.closest('#view [data-open]'); if (o && !o.closest('table')) openDrawer(o.dataset.open); });

  // ───────── Server status, install, boot ─────────
  async function checkServer() {
    const el = $('#serverState').parentElement;
    try {
      state.status = await api('/api/status');
      const n = Object.values(state.status.sources).filter((s) => s.enabled).length;
      $('#serverState').textContent = `server online · ${n} sumber aktif`;
      el.className = 'live on';
    } catch {
      state.status = null;
      $('#serverState').textContent = 'server offline';
      el.className = 'live off';
    }
  }

  let deferredPrompt;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; $('#installBtn').hidden = false; });
  $('#installBtn').addEventListener('click', async () => { if (!deferredPrompt) return; deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; $('#installBtn').hidden = true; });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('/sw.js').catch(() => {});

  window.addEventListener('hashchange', route);
  (async () => {
    try {
      const me = await api('/api/auth/me');
      state.user = me.user; state.domains = me.domains;
      DB.setUser(me.user.email);
      $('#userBox').hidden = false;
      $('#userName').textContent = me.user.name;
      $('#userEmail').textContent = me.user.email;
      $('#userAvatar').textContent = (me.user.name || me.user.email).trim().charAt(0);
      $('#logoutBtn').addEventListener('click', logout);
    } catch { return; }
    await loadLeads();
    route();
    await checkServer();
    if (/^#\/(search|sources|maps)/.test(location.hash) && !state.maps.running && !state.search.running) route();
  })();
})();
