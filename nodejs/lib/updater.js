'use strict';
/** Mengunduh APK pembaruan dari GitHub Releases ke folder cache aplikasi, memeriksa keutuhannya, lalu meminta Android membuka pemasang. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const native = require('./native');

const allowedHost = (h) => h === 'github.com' || h.endsWith('.github.com') || h.endsWith('.githubusercontent.com');
const CODE = {
  signer_mismatch: 'Tanda tangan pembaruan berbeda dengan aplikasi yang terpasang, jadi tidak bisa diperbarui langsung. Hapus aplikasi sekali, lalu pasang APK terbaru.',
  not_newer: 'File yang diunduh bukan versi yang lebih baru dari yang terpasang.',
  bad_package: 'File yang diunduh bukan pembaruan StikerCuy yang valid.',
  no_file: 'File pembaruan tidak ditemukan. Unduh ulang.',
};
const msg = (e) => String((e && e.message) || e);

class Updater {
  constructor({ dir = process.env.APP_CACHE_DIR ? path.join(process.env.APP_CACHE_DIR, 'updates') : null, check, fetchImpl = globalThis.fetch, post = native.post } = {}) {
    this.dir = dir; this.check = check; this.fetch = fetchImpl; this.post = post;
    this.s = { phase: dir ? 'idle' : 'unsupported', received: 0, total: 0, error: '', build: 0 };
    this.abort = null; this.file = null; this.run_ = 0;
  }

  status() { return { ...this.s }; }

  async start() {
    if (!this.dir || ['downloading', 'verifying'].includes(this.s.phase)) return this.status();
    const id = ++this.run_;
    this.s = { phase: 'downloading', received: 0, total: 0, error: '', build: 0 };
    this.download(id).catch((e) => { if (id === this.run_ && this.s.phase !== 'idle') this.s = { ...this.s, phase: 'error', error: msg(e) }; });
    return this.status();
  }

  cancel() {
    this.run_++;
    if (this.abort) this.abort.abort();
    if (this.dir) { try { for (const f of fs.readdirSync(this.dir)) fs.rmSync(path.join(this.dir, f), { force: true }); } catch { /* belum ada */ } }
    this.s = { phase: this.dir ? 'idle' : 'unsupported', received: 0, total: 0, error: '', build: 0 };
    return this.status();
  }

  async download(id) {
    const info = await this.check();
    if (!info || !info.newer || !info.latest || !info.latest.apk) throw new Error('Tidak ada pembaruan yang bisa diunduh.');
    const L = info.latest;
    this.s.build = L.build; this.s.total = L.size || 0;
    const u = new URL(L.apk);
    if (u.protocol !== 'https:' || !allowedHost(u.hostname)) throw new Error('Alamat unduhan tidak diizinkan.');
    fs.mkdirSync(this.dir, { recursive: true });
    for (const f of fs.readdirSync(this.dir)) fs.rmSync(path.join(this.dir, f), { force: true });
    const part = path.join(this.dir, `StikerCuy-${L.build}.apk.part`), final = path.join(this.dir, `StikerCuy-${L.build}.apk`);
    this.abort = new AbortController();
    const res = await this.fetch(L.apk, { headers: { 'User-Agent': 'StikerCuy' }, signal: this.abort.signal });
    if (!res.ok) throw new Error(`Unduhan ditolak (kode ${res.status}).`);
    if (!allowedHost(new URL(res.url || L.apk).hostname)) throw new Error('Pengalihan unduhan ke alamat yang tidak diizinkan.');
    this.s.total = Number(res.headers.get('content-length')) || this.s.total;
    const out = fs.createWriteStream(part), hash = crypto.createHash('sha256');
    try {
      for await (const chunk of res.body) {
        if (id !== this.run_) return;
        hash.update(chunk);
        if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
        this.s.received += chunk.length;
      }
    } finally { await new Promise((r) => out.end(r)); }
    if (id !== this.run_) return;
    this.s.phase = 'verifying';
    if (L.size && this.s.received !== L.size) throw new Error('Ukuran file unduhan tidak sesuai. Coba lagi.');
    const digest = String(L.digest || '').replace(/^sha256:/i, '').toLowerCase();
    if (digest && hash.digest('hex') !== digest) throw new Error('Pemeriksaan keutuhan file gagal. Coba lagi.');
    fs.renameSync(part, final);
    this.file = final; this.s.phase = 'ready';
  }

  async install() {
    if (!['ready', 'installing'].includes(this.s.phase)) return { ok: false, error: 'File pembaruan belum siap.' };
    const r = await this.post('/install', { action: 'install', path: this.file });
    if (r && r.ok) { this.s.phase = 'installing'; return { ok: true }; }
    return { ok: false, needPermission: !!(r && r.needPermission), error: (r && (CODE[r.code] || r.error)) || (r && r.needPermission ? '' : 'Gagal membuka pemasangan.') };
  }

  openSettings() { return this.post('/install', { action: 'settings' }); }
}

module.exports = { Updater, allowedHost };
