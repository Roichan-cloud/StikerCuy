'use strict';
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { checkUpdate, readVersion } = require('../lib/update');
const vf = path.join(__dirname, '..', 'version.json');
const had = fs.existsSync(vf) ? fs.readFileSync(vf) : null;
const ok = (body, status = 200) => async () => ({ status, ok: status < 400, json: async () => body });
(async () => {
  try {
    fs.rmSync(vf, { force: true });
    assert.strictEqual(readVersion().version, 'dev'); assert.ok((await checkUpdate(ok({}))).error, 'tanpa repo harus ada pesan'); console.log('OK  tanpa version.json: pesan jelas');
    fs.writeFileSync(vf, JSON.stringify({ version: '0.2.0', build: 5, repo: 'Roichan-cloud/stikercuy' }));
    const rel = (n) => ({ tag_name: 'build-' + n, name: 'StikerCuy 0.2.0 (build ' + n + ')', body: 'Catatan', html_url: 'https://github.com/x/releases/tag/build-' + n, assets: [{ name: 'notes.txt' }, { name: 'StikerCuy-0.2.0-build' + n + '.apk', browser_download_url: 'https://github.com/x/a.apk', size: 4e7 }] });
    let r = await checkUpdate(ok(rel(8))); assert.strictEqual(r.newer, true); assert.strictEqual(r.latest.build, 8); assert.strictEqual(r.latest.apk, 'https://github.com/x/a.apk'); console.log('OK  rilis lebih baru terdeteksi');
    r = await checkUpdate(ok(rel(8))); assert.strictEqual(r.mandatory, true, 'bawaan: wajib');
    r = await checkUpdate(ok({ ...rel(8), body: 'Perbaikan kecil [opsional]' })); assert.strictEqual(r.newer, true); assert.strictEqual(r.mandatory, false); r = await checkUpdate(ok({ ...rel(8), body: 'Wajib. [Optional]' })); assert.strictEqual(r.mandatory, false);
    r = await checkUpdate(ok({ ...rel(8), assets: [{ name: 'a.apk', browser_download_url: 'https://github.com/x/a.apk', size: 10, digest: 'sha256:abc' }] })); assert.strictEqual(r.latest.digest, 'sha256:abc'); console.log('OK  pembaruan wajib kecuali ada [opsional]; digest sha256 dibawa');
    r = await checkUpdate(ok(rel(5))); assert.strictEqual(r.newer, false); console.log('OK  build sama: bukan pembaruan');
    r = await checkUpdate(ok({ ...rel(9), assets: [] })); assert.strictEqual(r.newer, false); console.log('OK  rilis tanpa APK diabaikan');
    r = await checkUpdate(ok({}, 404)); assert.ok(/privat|Belum ada rilis/.test(r.error)); console.log('OK  404 (privat/belum ada rilis): pesan jelas');
    r = await checkUpdate(ok({}, 403)); assert.ok(/403/.test(r.error));
    r = await checkUpdate(async () => { throw new Error('offline'); }); assert.ok(/internet/.test(r.error)); console.log('OK  offline: pesan jelas');
    console.log('Semua tes update lolos.');
  } catch (e) { console.error(e); process.exitCode = 1; } finally { if (had) fs.writeFileSync(vf, had); else fs.rmSync(vf, { force: true }); }
})();
