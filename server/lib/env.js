// Pemuat .env minimalis (tanpa dependensi).
const fs = require('fs');
const path = require('path');

module.exports = function loadEnv() {
  const file = path.join(__dirname, '..', '..', '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    let v = m[2];
    if (/^["']/.test(v)) v = v.replace(/^(["'])(.*)\1.*$/, '$2');
    else v = v.replace(/\s+#.*$/, '').trim();
    if (v === '') continue;
    if (!(m[1] in process.env)) process.env[m[1]] = v;
  }
};
