// Autentikasi karyawan UPSCALE: akun dikelola admin, password di-hash scrypt,
// sesi via cookie HttpOnly yang ditandatangani HMAC. Tanpa dependensi eksternal.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', '..', 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SECRET_FILE = path.join(DATA_DIR, '.session-secret');
const COOKIE = 'ul_session';
const SESSION_DAYS = Number(process.env.SESSION_DAYS) || 7;
const DOMAINS = (process.env.ALLOWED_EMAIL_DOMAINS || 'upscale.asia').split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);

fs.mkdirSync(DATA_DIR, { recursive: true });

function secret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (!fs.existsSync(SECRET_FILE)) fs.writeFileSync(SECRET_FILE, crypto.randomBytes(48).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(SECRET_FILE, 'utf8').trim();
}
const SECRET = secret();

// ── Penyimpanan pengguna ──
function load() {
  try { return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8')); } catch { return []; }
}
function save(users) {
  const tmp = USERS_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(users, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, USERS_FILE);
}
const publicUser = (u) => ({ email: u.email, name: u.name, role: u.role, active: u.active, createdAt: u.createdAt, lastLogin: u.lastLogin || null });

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}
function verifyPassword(pw, stored) {
  const [, saltHex, hashHex] = String(stored || '').split('$');
  if (!saltHex || !hashHex) return false;
  const hash = crypto.scryptSync(pw, Buffer.from(saltHex, 'hex'), 64);
  return crypto.timingSafeEqual(hash, Buffer.from(hashHex, 'hex'));
}

function validEmail(email) {
  const e = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return { ok: false, error: 'Format email tidak valid.' };
  const domain = e.split('@')[1];
  if (DOMAINS.length && !DOMAINS.includes(domain)) return { ok: false, error: `Hanya email karyawan @${DOMAINS.join(', @')} yang diizinkan.` };
  return { ok: true, email: e };
}
function validPassword(pw) {
  if (String(pw || '').length < 8) return 'Password minimal 8 karakter.';
  return null;
}

// Admin pertama dibuat dari ADMIN_EMAIL / ADMIN_PASSWORD bila belum ada pengguna.
function bootstrap() {
  const users = load();
  if (users.length) return;
  const email = process.env.ADMIN_EMAIL;
  const pw = process.env.ADMIN_PASSWORD;
  if (!email || !pw) {
    console.warn('⚠  Belum ada akun. Set ADMIN_EMAIL dan ADMIN_PASSWORD di .env lalu jalankan ulang server.');
    return;
  }
  const v = validEmail(email);
  if (!v.ok) { console.warn('⚠  ADMIN_EMAIL ditolak: ' + v.error); return; }
  if (validPassword(pw)) { console.warn('⚠  ADMIN_PASSWORD minimal 8 karakter.'); return; }
  save([{ email: v.email, name: 'Administrator', role: 'admin', active: true, password: hashPassword(pw), createdAt: new Date().toISOString() }]);
  console.log(`✓ Akun admin dibuat: ${v.email}`);
}

// ── Sesi ──
const b64 = (s) => Buffer.from(s).toString('base64url');
const sign = (payload) => crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');

function createToken(user) {
  const payload = b64(JSON.stringify({ e: user.email, v: user.sessionVersion || 0, x: Date.now() + SESSION_DAYS * 864e5 }));
  return `${payload}.${sign(payload)}`;
}
function readToken(token) {
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig) return null;
  const expected = sign(payload);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (d.x < Date.now()) return null;
    const user = load().find((u) => u.email === d.e);
    if (!user || !user.active || (user.sessionVersion || 0) !== d.v) return null;
    return user;
  } catch { return null; }
}
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function setSessionCookie(req, res, token, maxAgeSec) {
  const secure = req.secure || req.get('x-forwarded-proto') === 'https';
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure ? '; Secure' : ''}`);
}
function currentUser(req) {
  return readToken(parseCookies(req)[COOKIE]);
}

// ── Pembatas percobaan login (per IP + email) ──
const attempts = new Map();
function tooMany(key) {
  const a = attempts.get(key);
  if (!a) return false;
  if (Date.now() > a.until) { attempts.delete(key); return false; }
  return a.count >= 5;
}
function fail(key) {
  const a = attempts.get(key) || { count: 0, until: Date.now() + 15 * 60e3 };
  a.count++;
  attempts.set(key, a);
}

// ── Middleware ──
const PUBLIC_PATHS = [/^\/login(\.html)?$/, /^\/api\/auth\/login$/, /^\/api\/health$/, /^\/styles\.css$/, /^\/icons\//, /^\/manifest\.webmanifest$/, /^\/sw\.js$/, /^\/favicon/];

function guard(req, res, next) {
  const user = currentUser(req);
  req.user = user;
  if (user) return next();
  if (PUBLIC_PATHS.some((re) => re.test(req.path))) return next();
  if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Sesi berakhir, silakan login kembali.', auth: false });
  const next_ = encodeURIComponent(req.originalUrl || '/');
  return res.redirect(302, `/login?next=${next_}`);
}
function adminOnly(req, res, next) {
  if (req.user?.role === 'admin') return next();
  res.status(403).json({ error: 'Hanya admin yang dapat melakukan ini.' });
}

// ── Router ──
function router(express) {
  const r = express.Router();

  r.post('/login', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const pw = String(req.body?.password || '');
    const key = (req.ip || '') + '|' + email;
    if (tooMany(key)) return res.status(429).json({ error: 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.' });
    const v = validEmail(email);
    if (!v.ok) { fail(key); return res.status(400).json({ error: v.error }); }
    const users = load();
    const user = users.find((u) => u.email === v.email);
    if (!user || !verifyPassword(pw, user.password)) { fail(key); return res.status(401).json({ error: 'Email atau password salah.' }); }
    if (!user.active) return res.status(403).json({ error: 'Akun dinonaktifkan. Hubungi admin.' });
    attempts.delete(key);
    user.lastLogin = new Date().toISOString();
    save(users);
    const remember = req.body?.remember !== false;
    setSessionCookie(req, res, createToken(user), remember ? SESSION_DAYS * 86400 : 12 * 3600);
    res.json({ ok: true, user: publicUser(user) });
  });

  r.post('/logout', (req, res) => {
    setSessionCookie(req, res, '', 0);
    res.json({ ok: true });
  });

  r.get('/me', (req, res) => {
    if (!req.user) return res.status(401).json({ auth: false });
    res.json({ user: publicUser(req.user), domains: DOMAINS });
  });

  r.post('/password', (req, res) => {
    const users = load();
    const user = users.find((u) => u.email === req.user.email);
    if (!verifyPassword(String(req.body?.current || ''), user.password)) return res.status(400).json({ error: 'Password lama salah.' });
    const err = validPassword(req.body?.next);
    if (err) return res.status(400).json({ error: err });
    user.password = hashPassword(req.body.next);
    user.sessionVersion = (user.sessionVersion || 0) + 1; // keluarkan sesi di perangkat lain
    save(users);
    setSessionCookie(req, res, createToken(user), SESSION_DAYS * 86400);
    res.json({ ok: true });
  });

  // Kelola karyawan (admin)
  r.get('/users', adminOnly, (req, res) => res.json({ users: load().map(publicUser), domains: DOMAINS }));

  r.post('/users', adminOnly, (req, res) => {
    const v = validEmail(req.body?.email);
    if (!v.ok) return res.status(400).json({ error: v.error });
    const err = validPassword(req.body?.password);
    if (err) return res.status(400).json({ error: err });
    const users = load();
    if (users.some((u) => u.email === v.email)) return res.status(409).json({ error: 'Email sudah terdaftar.' });
    const u = { email: v.email, name: String(req.body?.name || v.email.split('@')[0]).slice(0, 80), role: req.body?.role === 'admin' ? 'admin' : 'staff', active: true, password: hashPassword(req.body.password), createdAt: new Date().toISOString() };
    users.push(u);
    save(users);
    res.json({ user: publicUser(u) });
  });

  r.patch('/users/:email', adminOnly, (req, res) => {
    const users = load();
    const u = users.find((x) => x.email === req.params.email.toLowerCase());
    if (!u) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    const isSelf = u.email === req.user.email;
    const admins = users.filter((x) => x.role === 'admin' && x.active);
    if ('active' in req.body) {
      if (isSelf && !req.body.active) return res.status(400).json({ error: 'Tidak bisa menonaktifkan akun sendiri.' });
      u.active = !!req.body.active;
      if (!u.active) u.sessionVersion = (u.sessionVersion || 0) + 1;
    }
    if ('role' in req.body) {
      const role = req.body.role === 'admin' ? 'admin' : 'staff';
      if (u.role === 'admin' && role !== 'admin' && admins.length <= 1) return res.status(400).json({ error: 'Minimal harus ada satu admin.' });
      u.role = role;
    }
    if (req.body.name) u.name = String(req.body.name).slice(0, 80);
    if (req.body.password) {
      const err = validPassword(req.body.password);
      if (err) return res.status(400).json({ error: err });
      u.password = hashPassword(req.body.password);
      u.sessionVersion = (u.sessionVersion || 0) + 1;
    }
    save(users);
    res.json({ user: publicUser(u) });
  });

  r.delete('/users/:email', adminOnly, (req, res) => {
    const email = req.params.email.toLowerCase();
    if (email === req.user.email) return res.status(400).json({ error: 'Tidak bisa menghapus akun sendiri.' });
    const users = load();
    const u = users.find((x) => x.email === email);
    if (!u) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    save(users.filter((x) => x.email !== email));
    res.json({ ok: true });
  });

  return r;
}

module.exports = { bootstrap, guard, router, currentUser, DOMAINS };
