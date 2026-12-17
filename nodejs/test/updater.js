'use strict';
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const { Updater } = require('../lib/updater');

const body = Buffer.alloc(300000, 7), sha = crypto.createHash('sha256').update(body).digest('hex');
const mkFetch = (opts = {}) => async (url) => ({
  ok: opts.status ? opts.status < 400 : true, status: opts.status || 200, url: opts.finalUrl || url, headers: { get: () => String(body.length) },
  body: Readable.from((async function* gen() { for (let i = 0; i < body.length; i += 50000) { if (opts.slow) await opts.slow(); yield body.subarray(i, i + 50000); } })()),
});
const info = (over = {}) => async () => ({ newer: true, latest: { build: 9, size: body.length, apk: 'https://github.com/x/y/releases/download/build-9/a.apk', digest: 'sha256:' + sha, ...over } });
const wait = async (u, phases, ms = 4000) => { const t0 = Date.now(); while (!phases.includes(u.status().phase)) { if (Date.now() - t0 > ms) throw new Error('timeout: ' + JSON.stringify(u.status())); await new Promise((r) => setTimeout(r, 10)); } return u.status(); };
const mk = (over = {}) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-')); return { dir, u: new Updater({ dir, check: info(), fetchImpl: mkFetch(), post: async () => ({ ok: true }), ...over }) }; };

(async () => {
  let { dir, u } = mk();
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'lama.apk'), 'x');
  await u.start(); let s = await wait(u, ['ready', 'error']);
  assert.strictEqual(s.phase, 'ready', JSON.stringify(s)); assert.strictEqual(s.received, body.length); assert.strictEqual(s.build, 9);
  assert.strictEqual(fs.statSync(path.join(dir, 'StikerCuy-9.apk')).size, body.length); assert.deepStrictEqual(fs.readdirSync(dir), ['StikerCuy-9.apk'], 'file lama dibersihkan');
  console.log('OK  unduh: progres, ukuran & sha256 cocok, file lama dibersihkan');

  ({ u } = mk({ check: info({ digest: 'sha256:' + '0'.repeat(64) }) })); await u.start(); s = await wait(u, ['ready', 'error']);
  assert.strictEqual(s.phase, 'error'); assert.ok(/keutuhan/.test(s.error)); console.log('OK  sha256 tidak cocok: ditolak');
  ({ u } = mk({ check: info({ size: body.length + 5 }) })); await u.start(); s = await wait(u, ['ready', 'error']); assert.ok(/Ukuran/.test(s.error)); console.log('OK  ukuran tidak cocok: ditolak');
  ({ u } = mk({ check: info({ apk: 'https://evil.example/a.apk' }) })); await u.start(); s = await wait(u, ['error']); assert.ok(/tidak diizinkan/.test(s.error));
  ({ u } = mk({ check: info({ apk: 'http://github.com/a.apk' }) })); await u.start(); s = await wait(u, ['error']); assert.ok(/tidak diizinkan/.test(s.error));
  ({ u } = mk({ fetchImpl: mkFetch({ finalUrl: 'https://evil.example/a.apk' }) })); await u.start(); s = await wait(u, ['error']); assert.ok(/Pengalihan/.test(s.error));
  ({ u } = mk({ fetchImpl: mkFetch({ status: 404 }) })); await u.start(); s = await wait(u, ['error']); assert.ok(/404/.test(s.error));
  ({ u } = mk({ check: async () => ({ newer: false }) })); await u.start(); s = await wait(u, ['error']); assert.ok(/Tidak ada pembaruan/.test(s.error));
  console.log('OK  alamat di luar GitHub, http, pengalihan asing, 404, dan tanpa pembaruan: ditolak dengan pesan jelas');

  // batal di tengah unduhan
  let release; const gate = new Promise((r) => { release = r; }); let n = 0;
  ({ dir, u } = mk({ fetchImpl: mkFetch({ slow: async () => { if (++n === 2) await gate; } }) })); await u.start(); await new Promise((r) => setTimeout(r, 60));
  s = u.cancel(); assert.strictEqual(s.phase, 'idle'); release(); await new Promise((r) => setTimeout(r, 80));
  assert.strictEqual(u.status().phase, 'idle'); assert.deepStrictEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.apk')), []); console.log('OK  dibatalkan di tengah unduhan: kembali idle, tanpa file APK');

  // pemasangan lewat layanan Android
  const calls = []; let reply = { ok: false, needPermission: true };
  ({ u } = mk({ post: async (p, b) => { calls.push([p, b.action, b.path && path.basename(b.path)]); return reply; } }));
  assert.strictEqual((await u.install()).ok, false); await u.start(); await wait(u, ['ready']);
  let r = await u.install(); assert.ok(!r.ok && r.needPermission); reply = { ok: false, code: 'signer_mismatch' }; r = await u.install(); assert.ok(/Tanda tangan/.test(r.error)); assert.strictEqual(u.status().phase, 'ready');
  reply = { ok: true }; r = await u.install(); assert.ok(r.ok); assert.strictEqual(u.status().phase, 'installing'); assert.deepStrictEqual(calls[calls.length - 1], ['/install', 'install', 'StikerCuy-9.apk']);
  await u.openSettings(); assert.strictEqual(calls[calls.length - 1][1], 'settings'); console.log('OK  pemasangan: izin belum ada, tanda tangan beda, berhasil membuka pemasang');

  const off = new Updater({ dir: null, check: info() }); assert.strictEqual(off.status().phase, 'unsupported'); assert.strictEqual((await off.start()).phase, 'unsupported'); console.log('OK  di luar Android (Termux): pemasangan otomatis tidak aktif');
  console.log('Semua tes updater lolos.');
})().catch((e) => { console.error(e); process.exit(1); });
