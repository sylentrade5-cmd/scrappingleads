"""Membuat notebook Google Colab untuk demo Upscale Leads via ngrok."""
import json, pathlib

def md(text): return {"cell_type": "markdown", "metadata": {}, "source": text.strip("\n").splitlines(True)}
def code(text, title=None):
    meta = {"cellView": "form"} if title else {}
    return {"cell_type": "code", "metadata": meta, "execution_count": None, "outputs": [], "source": text.strip("\n").splitlines(True)}

cells = [
md("""
# 🚀 Upscale Leads — Demo di Google Colab (ngrok)

Notebook ini menjalankan **Upscale Leads** (PWA + server scraper) di Colab lalu membukanya ke internet lewat **ngrok** (HTTPS), sehingga tim bisa mencoba dari browser/HP. Akses tetap dibatasi **login karyawan @upscale.asia**.

**Langkah singkat**
1. Daftar gratis di [ngrok.com](https://dashboard.ngrok.com/signup) → salin **Authtoken** dari [halaman ini](https://dashboard.ngrok.com/get-started/your-authtoken).
2. Simpan token di **Colab Secrets** (ikon 🔑 di sidebar kiri) dengan nama `NGROK_AUTHTOKEN` dan aktifkan *Notebook access*. (Bisa juga ditempel saat diminta.)
3. Jalankan sel 1 → 5 berurutan (**Runtime → Run all** juga bisa). Di sel 3 Anda diminta mengunggah `upscale-leads.zip`.
4. Buka link `https://….ngrok-free.app` yang muncul, login dengan akun admin yang Anda isi di sel 1.

> ⚠️ Colab adalah lingkungan **demo**: sesi berhenti jika tab ditutup lama / maksimal ±12 jam, dan URL ngrok gratis berubah tiap kali dijalankan (kecuali memakai *static domain* gratis dari ngrok). Untuk produksi, deploy ke VPS/Docker (lihat README).
"""),
md("## 1 · Konfigurasi"),
code("""
#@title 1 · Isi konfigurasi { display-mode: "form" }
ADMIN_EMAIL = "admin@upscale.asia"  #@param {type:"string"}
#@markdown Password admin akan diminta saat sel dijalankan (tidak disimpan di notebook).
NGROK_DOMAIN = ""  #@param {type:"string"}
#@markdown ↑ Opsional: static domain gratis dari ngrok (mis. `nama-anda.ngrok-free.app`) agar URL tetap.
SIMPAN_AKUN_DI_DRIVE = False  #@param {type:"boolean"}
#@markdown ↑ Opsional: simpan akun karyawan di Google Drive agar tidak hilang saat runtime di-reset. Butuh izin akses Drive (bisa diblokir admin Workspace).
SUMBER_KODE = "upload_zip"  #@param ["upload_zip", "github", "google_drive_zip"]
GITHUB_REPO = ""  #@param {type:"string"}
#@markdown ↑ Jika `github`: URL repo, mis. `https://github.com/upscaleasia/upscale-leads.git` (repo privat: sertakan token di URL).
DRIVE_ZIP_PATH = "/content/drive/MyDrive/upscale-leads.zip"  #@param {type:"string"}

#@markdown ---
#@markdown **Opsi GRATIS (open source)** — Playwright + BeautifulSoup + playwright-extra stealth: Maps Gratis, Browser Stealth (Calon Buyer), pencarian web gratis (DuckDuckGo), render situs JavaScript. Butuh ±1–2 menit tambahan saat instalasi.
PASANG_OPSI_GRATIS = True  #@param {type:"boolean"}
#@markdown ---
#@markdown **API key opsional** (kosongkan bila belum punya — OpenStreetMap, Dinas Pariwisata & opsi gratis tetap jalan).
APIFY_API_TOKENS = ""  #@param {type:"string"}
#@markdown ↑ Token Apify untuk **Maps by Apify** & **Sosmed Apify**. Boleh 5–10 token dipisah koma (rotasi otomatis bila kuota habis). Token juga bisa ditambah di aplikasi: **Sumber & Pengaturan → API token Apify**.
FIRECRAWL_API_KEY = ""  #@param {type:"string"}
#@markdown ↑ Boleh lebih dari satu key (maks. 20), pisahkan dengan koma — otomatis pindah ke key berikutnya bila kredit habis. Key juga bisa ditambah lewat aplikasi: **Sumber & Pengaturan → API key Firecrawl** (admin).
FIRECRAWL_AI = False  #@param {type:"boolean"}
#@markdown ↑ Ekstraksi AI Firecrawl (lebih akurat untuk halaman direktori/dinas, kredit lebih banyak).
GOOGLE_PLACES_API_KEY = ""  #@param {type:"string"}
#@markdown ↑ Sangat disarankan untuk menu **Import Link Maps** (data telepon, rating & link hasil pencarian Maps).
SERPER_API_KEY = ""  #@param {type:"string"}
BRAVE_API_KEY = ""  #@param {type:"string"}

import getpass, os
def secret(name):
    try:
        from google.colab import userdata
        return userdata.get(name)
    except Exception:
        return None

NGROK_AUTHTOKEN = secret("NGROK_AUTHTOKEN") or getpass.getpass("Tempel NGROK_AUTHTOKEN: ").strip()
ADMIN_PASSWORD = secret("UPSCALE_ADMIN_PASSWORD") or getpass.getpass(f"Password untuk {ADMIN_EMAIL} (min. 8 karakter): ")
assert ADMIN_EMAIL.lower().endswith("@upscale.asia"), "ADMIN_EMAIL harus email @upscale.asia"
assert len(ADMIN_PASSWORD) >= 8, "Password minimal 8 karakter"
assert NGROK_AUTHTOKEN, "NGROK_AUTHTOKEN wajib diisi"
print("✓ Konfigurasi siap")
""", title=True),
md("## 2 · Pasang Node.js 22 & pyngrok"),
code("""
#@title 2 · Pasang Node.js & pyngrok { display-mode: "form" }
import subprocess, re
def node_major():
    try:
        out = subprocess.run(["node", "-v"], capture_output=True, text=True).stdout
        return int(re.findall(r"v(\\d+)", out)[0])
    except Exception:
        return 0

if node_major() < 18:
    print("Memasang Node.js 22…")
    !curl -fsSL https://deb.nodesource.com/setup_22.x | bash - > /dev/null 2>&1
    !apt-get install -y nodejs > /dev/null 2>&1
!node -v && npm -v
!pip -q install pyngrok
if PASANG_OPSI_GRATIS:
    print("Memasang opsi gratis: Playwright, BeautifulSoup & Chromium…")
    !pip -q install "playwright>=1.44" "beautifulsoup4>=4.12" "lxml>=5.0" "requests>=2.31"
    !python -m playwright install --with-deps chromium > /dev/null 2>&1 && echo "✓ Chromium (Python) siap" || echo "⚠ Chromium gagal dipasang — Maps Gratis tidak aktif"

print("✓ Siap")
""", title=True),
md("## 3 · Ambil kode aplikasi"),
code("""
#@title 3 · Ambil kode Upscale Leads { display-mode: "form" }
import os, shutil, zipfile, glob
APP_DIR = "/content/upscale-leads"
# Google Drive opsional: jika izin gagal (popup ditutup / dibatasi admin Workspace),
# notebook tetap lanjut dan akun disimpan lokal di runtime.
DRIVE_OK = os.path.isdir("/content/drive/MyDrive")
if (SIMPAN_AKUN_DI_DRIVE or SUMBER_KODE == "google_drive_zip") and not DRIVE_OK:
    try:
        from google.colab import drive
        drive.mount("/content/drive")
        DRIVE_OK = os.path.isdir("/content/drive/MyDrive")
    except Exception as e:
        print(f"⚠ Google Drive tidak bisa di-mount ({e}).")
        print("  Lanjut tanpa Drive: akun karyawan disimpan di runtime dan hilang saat runtime di-reset.")
        DRIVE_OK = False
if SUMBER_KODE == "google_drive_zip" and not DRIVE_OK:
    raise RuntimeError("Sumber 'google_drive_zip' butuh Google Drive. Ganti SUMBER_KODE ke 'upload_zip' di sel 1, jalankan sel 1 lalu sel ini lagi.")

# Pindah ke /content dulu: jika sel ini dijalankan ulang, folder kerja lama
# (/content/upscale-leads) akan dihapus dan upload tidak boleh disimpan di sana.
os.chdir("/content")
%cd /content
if os.path.exists(APP_DIR):
    shutil.rmtree(APP_DIR)
UPLOAD_DIR = "/content/_ul_upload"
shutil.rmtree(UPLOAD_DIR, ignore_errors=True)
os.makedirs(UPLOAD_DIR, exist_ok=True)

def extract(zpath):
    tmp = "/content/_ul_extract"
    shutil.rmtree(tmp, ignore_errors=True)
    with zipfile.ZipFile(zpath) as z:
        z.extractall(tmp)
    # cari folder yang berisi package.json
    pkg = sorted(glob.glob(f"{tmp}/**/package.json", recursive=True), key=len)
    pkg = [p for p in pkg if "node_modules" not in p]
    assert pkg, "package.json tidak ditemukan di dalam zip"
    shutil.move(os.path.dirname(pkg[0]), APP_DIR)

if SUMBER_KODE == "upload_zip":
    from google.colab import files
    print("Pilih file upscale-leads.zip …")
    try:
        up = files.upload(target_dir=UPLOAD_DIR)
        zips = [os.path.join(UPLOAD_DIR, os.path.basename(n)) for n in up]
    except TypeError:  # versi google.colab lama tanpa target_dir
        os.chdir(UPLOAD_DIR)
        up = files.upload()
        zips = [os.path.join(UPLOAD_DIR, n) for n in up]
        os.chdir("/content")
    zips = [z for z in zips if z.lower().endswith(".zip") and os.path.exists(z)]
    assert zips, "Tidak ada file .zip yang terunggah"
    extract(zips[0])
elif SUMBER_KODE == "google_drive_zip":
    extract(DRIVE_ZIP_PATH)
else:
    assert GITHUB_REPO, "Isi GITHUB_REPO di sel 1"
    !git clone -q --depth 1 "$GITHUB_REPO" "$APP_DIR"

%cd $APP_DIR
!npm install --omit=dev --no-audit --no-fund --loglevel=error
if PASANG_OPSI_GRATIS:
    print("Memasang Chromium untuk Browser Stealth (playwright-extra)…")
    !npx playwright install --with-deps chromium > /dev/null 2>&1 && echo "✓ Browser Stealth siap" || echo "⚠ Browser Stealth gagal dipasang"
print("✓ Kode siap di", APP_DIR)
""", title=True),
md("## 4 · Jalankan server"),
code("""
#@title 4 · Tulis .env & jalankan server { display-mode: "form" }
import os, subprocess, time, urllib.request, secrets
PORT = 3000
DATA_DIR = "/content/drive/MyDrive/upscale-leads-data" if (SIMPAN_AKUN_DI_DRIVE and globals().get("DRIVE_OK")) else "/content/upscale-leads-data"
os.makedirs(DATA_DIR, exist_ok=True)

# Konfigurasi dikirim lewat environment proses (password tidak ditulis ke file)
server_env = dict(os.environ)
server_env.update({k: str(v) for k, v in {
    "PORT": PORT,
    "ADMIN_EMAIL": ADMIN_EMAIL,
    "ADMIN_PASSWORD": ADMIN_PASSWORD,
    "ALLOWED_EMAIL_DOMAINS": "upscale.asia",
    "DATA_DIR": DATA_DIR,
    "APIFY_API_TOKENS": APIFY_API_TOKENS,
    "FREE_SCRAPER": "" if PASANG_OPSI_GRATIS else "0",
    "PYTHON_BIN": "python3",
    "FIRECRAWL_API_KEY": FIRECRAWL_API_KEY,
    "FIRECRAWL_AI": "1" if FIRECRAWL_AI else "",
    "GOOGLE_PLACES_API_KEY": GOOGLE_PLACES_API_KEY,
    "SERPER_API_KEY": SERPER_API_KEY,
    "BRAVE_API_KEY": BRAVE_API_KEY,
}.items() if str(v)})

# Hentikan server lama bila sel dijalankan ulang
try:
    server_proc.terminate(); server_proc.wait(5)
except Exception:
    pass
!fuser -k {PORT}/tcp > /dev/null 2>&1

log = open("/content/upscale-leads.log", "w")
server_proc = subprocess.Popen(["node", "server/index.js"], cwd=APP_DIR, env=server_env, stdout=log, stderr=subprocess.STDOUT)

for _ in range(40):
    try:
        urllib.request.urlopen(f"http://127.0.0.1:{PORT}/api/health", timeout=1)
        break
    except Exception:
        time.sleep(0.5)
else:
    print(open("/content/upscale-leads.log").read())
    raise RuntimeError("Server gagal start — lihat log di atas")
print(open("/content/upscale-leads.log").read())
print(f"✓ Server berjalan di port {PORT} (PID {server_proc.pid})")
print(f"  Akun karyawan disimpan di {DATA_DIR}/users.json")
if os.path.exists(f"{DATA_DIR}/users.json") and "Akun admin dibuat" not in open("/content/upscale-leads.log").read():
    print("  ℹ Akun sudah ada dari sesi sebelumnya — login dengan password lama (atau pakai sel 'Reset password admin').")
""", title=True),
md("## 5 · Buka tunnel ngrok"),
code("""
#@title 5 · Buka tunnel ngrok { display-mode: "form" }
from pyngrok import ngrok, conf
from IPython.display import display, HTML
conf.get_default().auth_token = NGROK_AUTHTOKEN
for t in ngrok.get_tunnels():
    ngrok.disconnect(t.public_url)
# ngrok agent v3 terbaru sudah HTTPS secara default; opsi lama `bind_tls`
# (diterjemahkan pyngrok menjadi `schemes`) ditolak, jadi tidak dipakai.
dom = NGROK_DOMAIN.strip().replace("https://", "").replace("http://", "").strip("/")
variants = ([{"url": f"https://{dom}"}, {"domain": dom}, {"hostname": dom}] if dom else []) + [{}]
tunnel, last_err = None, None
for opts in variants:
    try:
        tunnel = ngrok.connect(addr=str(PORT), proto="http", **opts)
        break
    except Exception as e:
        last_err = e
        if opts:
            print(f"⚠ Opsi {list(opts)[0]} ditolak ngrok, mencoba cara lain…")
if tunnel is None:
    raise RuntimeError(f"Gagal membuka tunnel ngrok: {last_err}\\n"
                       "Periksa NGROK_AUTHTOKEN, dan pastikan tidak ada sesi ngrok lain yang aktif "
                       "(akun gratis hanya boleh 1 agent; tutup di dashboard.ngrok.com → Agents).")
if dom and dom not in tunnel.public_url:
    print(f"⚠ Static domain {dom} tidak bisa dipakai — memakai URL acak.")
PUBLIC_URL = tunnel.public_url.replace("http://", "https://")
display(HTML(f'''
<div style="font-family:Inter,system-ui,sans-serif;background:#081428;color:#eef3fb;padding:20px 22px;border-radius:14px;border:1px solid #1c3158;max-width:640px">
  <div style="font:600 26px Inter,sans-serif;letter-spacing:-.03em">upscale<span style="color:#4c8dff">.</span> <span style="font:500 11px monospace;letter-spacing:.14em;border:1px solid #27406d;padding:2px 8px;border-radius:99px;color:#8ea0bf;vertical-align:middle">LEADS</span></div>
  <p style="color:#8ea0bf;margin:10px 0 14px">Aplikasi online — bagikan link ini hanya ke karyawan UPSCALE.</p>
  <a href="{PUBLIC_URL}" target="_blank" style="display:inline-block;background:#4c8dff;color:#fff;padding:11px 18px;border-radius:10px;text-decoration:none;font-weight:600">Buka {PUBLIC_URL}</a>
  <p style="color:#5e7397;font-size:12.5px;margin:14px 0 0">Login: <b style="color:#eef3fb">{ADMIN_EMAIL}</b> · Kunjungan pertama ngrok gratis menampilkan halaman peringatan — klik <i>Visit Site</i>.</p>
</div>'''))
print(PUBLIC_URL)
""", title=True),
md("""
## 6 · Utilitas (opsional)
Jalankan sel di bawah sesuai kebutuhan.
"""),
code("""
#@title Lihat log server { display-mode: "form" }
!tail -n 60 /content/upscale-leads.log
""", title=True),
code("""
#@title Jaga sesi tetap aktif (biarkan berjalan selama demo) { display-mode: "form" }
#@markdown Menampilkan status server setiap menit. Hentikan dengan tombol ■.
import time, datetime, urllib.request
try:
    while True:
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{PORT}/api/health", timeout=3)
            state = "online"
        except Exception:
            state = "OFFLINE — jalankan ulang sel 4"
        print(f"{datetime.datetime.now():%H:%M:%S} · server {state} · {PUBLIC_URL}", flush=True)
        time.sleep(60)
except KeyboardInterrupt:
    print("Berhenti memantau (server tetap berjalan).")
""", title=True),
code("""
#@title Reset password admin (jika lupa) { display-mode: "form" }
import json, getpass, subprocess
new_pw = getpass.getpass(f"Password baru untuk {ADMIN_EMAIL}: ")
assert len(new_pw) >= 8
js = '''
const fs=require('fs'),c=require('crypto');const f=process.argv[1],e=process.argv[2],p=process.argv[3];
const u=JSON.parse(fs.readFileSync(f));const x=u.find(v=>v.email===e);if(!x){console.log('akun tidak ada');process.exit(1)}
const s=c.randomBytes(16);x.password='scrypt$'+s.toString('hex')+'$'+c.scryptSync(p,s,64).toString('hex');
x.active=true;x.role='admin';x.sessionVersion=(x.sessionVersion||0)+1;fs.writeFileSync(f,JSON.stringify(u,null,2));console.log('✓ password direset');
'''
print(subprocess.run(["node", "-e", js, f"{DATA_DIR}/users.json", ADMIN_EMAIL.lower(), new_pw], capture_output=True, text=True).stdout)
""", title=True),
code("""
#@title Matikan server & tunnel { display-mode: "form" }
from pyngrok import ngrok
ngrok.kill()
try:
    server_proc.terminate()
except Exception:
    pass
print("✓ Server dan tunnel dimatikan")
""", title=True),
]

nb = {
    "nbformat": 4, "nbformat_minor": 0,
    "metadata": {"colab": {"provenance": [], "name": "Upscale_Leads_Colab_Demo.ipynb"}, "kernelspec": {"name": "python3", "display_name": "Python 3"}, "language_info": {"name": "python"}},
    "cells": cells,
}
out = pathlib.Path(__file__).parent / "Upscale_Leads_Colab_Demo.ipynb"
out.write_text(json.dumps(nb, indent=1, ensure_ascii=False))
print("wrote", out)
