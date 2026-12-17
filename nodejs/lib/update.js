'use strict';
/** Versi aplikasi (ditulis saat build) dan pengecekan rilis terbaru di GitHub Releases. */
const fs = require('node:fs');
const path = require('node:path');

function readVersion() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'version.json'), 'utf8')); } catch { return { version: 'dev', build: 0, repo: '' }; }
}

async function checkUpdate(fetchImpl = globalThis.fetch) {
  const current = readVersion();
  if (!current.repo) return { current, error: 'Alamat repo belum diketahui. Pengecekan hanya bekerja di APK hasil build GitHub Actions.' };
  let res;
  try {
    res = await fetchImpl(`https://api.github.com/repos/${current.repo}/releases/latest`, { headers: { 'User-Agent': 'StikerCuy', Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(10000) });
  } catch { return { current, error: 'Tidak bisa terhubung ke GitHub. Periksa koneksi internet.' }; }
  if (res.status === 404) return { current, error: 'Belum ada rilis, atau repo bersifat privat. Pengecekan di dalam aplikasi hanya bekerja untuk repo publik; kamu tetap bisa mengunduh dari halaman Releases di GitHub.' };
  if (!res.ok) return { current, error: `GitHub menjawab kode ${res.status}. Coba lagi nanti.` };
  const j = await res.json();
  const m = /(\d+)\s*$/.exec(j.tag_name || '');
  const build = m ? Number(m[1]) : 0;
  const asset = (j.assets || []).find((a) => /\.apk$/i.test(a.name));
  return {
    current,
    latest: { build, name: j.name || j.tag_name || '', notes: String(j.body || '').slice(0, 800), published: j.published_at || '', page: j.html_url || '', apk: asset ? asset.browser_download_url : null, size: asset ? asset.size : 0, digest: asset && asset.digest ? asset.digest : '' },
    newer: build > Number(current.build || 0) && !!asset,
    // Pembaruan WAJIB kecuali catatan rilis memuat [opsional] / [optional]
    mandatory: !/\[(opsional|optional)\]/i.test(String(j.body || '')),
  };
}

module.exports = { readVersion, checkUpdate };
