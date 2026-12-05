// HTTP helper: timeout, batas ukuran, cek robots.txt, dan limiter konkurensi.

const UA = process.env.CRAWLER_UA || 'UpscaleLeadsBot/1.0 (+https://upscale.asia)';
const robotsCache = new Map();

async function fetchText(url, { timeout = 10000, maxBytes = 600_000, headers = {}, method = 'GET', body } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, {
      method,
      body,
      headers: { 'User-Agent': UA, 'Accept-Language': 'id,en;q=0.8', ...headers },
      signal: ctrl.signal,
      redirect: 'follow',
    });
    const reader = res.body?.getReader();
    if (!reader) return { ok: res.ok, status: res.status, text: '', url: res.url };
    const chunks = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      chunks.push(value);
      if (size > maxBytes) { ctrl.abort(); break; }
    }
    const text = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
    return { ok: res.ok, status: res.status, text, url: res.url, type: res.headers.get('content-type') || '' };
  } finally {
    clearTimeout(t);
  }
}

async function fetchJson(url, opts = {}) {
  const r = await fetchText(url, { maxBytes: 20_000_000, timeout: 60000, ...opts });
  if (!r.ok) {
    const err = new Error(`HTTP ${r.status} dari ${new URL(url).host}: ${r.text.slice(0, 200)}`);
    err.status = r.status;
    err.body = r.text.slice(0, 500);
    throw err;
  }
  return JSON.parse(r.text);
}

// Kepatuhan robots.txt sederhana (User-agent: * dan bot kita).
async function allowedByRobots(url) {
  try {
    const u = new URL(url);
    const key = u.origin;
    if (!robotsCache.has(key)) {
      let rules = [];
      try {
        const r = await fetchText(key + '/robots.txt', { timeout: 5000, maxBytes: 100_000 });
        if (r.ok) rules = parseRobots(r.text);
      } catch { /* tanpa robots.txt = diizinkan */ }
      robotsCache.set(key, rules);
    }
    const rules = robotsCache.get(key);
    const path = u.pathname + u.search;
    let verdict = true, longest = -1;
    for (const { allow, path: p } of rules) {
      if (p && path.startsWith(p) && p.length > longest) { longest = p.length; verdict = allow; }
    }
    return verdict;
  } catch {
    return true;
  }
}

function parseRobots(txt) {
  const rules = [];
  let applies = false;
  for (const line of txt.split(/\r?\n/)) {
    const [k, ...rest] = line.split(':');
    const v = rest.join(':').split('#')[0].trim();
    const key = (k || '').trim().toLowerCase();
    if (key === 'user-agent') applies = v === '*' || /upscaleleads/i.test(v);
    else if (applies && key === 'disallow') rules.push({ allow: false, path: v });
    else if (applies && key === 'allow') rules.push({ allow: true, path: v });
  }
  return rules;
}

function limiter(concurrency) {
  let active = 0;
  const queue = [];
  const next = () => {
    if (active >= concurrency || !queue.length) return;
    active++;
    const { fn, resolve, reject } = queue.shift();
    fn().then(resolve, reject).finally(() => { active--; next(); });
  };
  return (fn) => new Promise((resolve, reject) => { queue.push({ fn, resolve, reject }); next(); });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = { fetchText, fetchJson, allowedByRobots, limiter, sleep, UA };
