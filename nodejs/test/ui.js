'use strict';
// Tes render UI: React palsu (hanya membangun pohon & menjalankan badan komponen) + DOM palsu.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const hooks = { stateInit: (v) => (typeof v === 'function' ? v() : v) };
const React = {
  createElement(type, props, ...children) {
    props = props || {};
    const kids = children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false);
    if (typeof type === 'function') return React.createElement.render(type, { ...props, children: kids }); // render langsung
    return { type, props, kids };
  },
  useState: (v) => [hooks.stateInit(v), () => {}], useRef: () => ({ current: null }), useEffect: () => {},
};
React.createElement.render = (fn, props) => fn(props);
const ctx = { React, ReactDOM: { createRoot: () => ({ render: () => {} }) }, __SC_TEST: {}, matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {},
  document: { getElementById: () => ({}), createElement: () => ({}), documentElement: { setAttribute() {} } }, localStorage: { getItem: () => null, setItem() {} }, history: {}, navigator: {},
  fetch: async () => ({ ok: true, json: async () => ({}) }), URL, setTimeout, clearTimeout, console };
ctx.window = ctx; const win = ctx;
vm.createContext(ctx);
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
// Pengganti 'return' tingkat atas di IIFE saat mode tes tetap valid karena kode dibungkus fungsi.
vm.runInContext(src, ctx);
const E = win.__SC_TEST.exp;
assert.ok(E && E.Home, 'ekspor komponen tidak ada');

const text = (n) => (n == null ? '' : typeof n === 'string' || typeof n === 'number' ? String(n) : [].concat(n.kids || []).map(text).join(' '));
const mk = (id, kind, extra = {}) => ({ id, file: { type: kind === 'video' ? 'video/mp4' : 'image/png', name: 'x' }, kind, url: 'blob:x', nw: 320, nh: 240, dur: kind === 'video' ? 12 : 0, start: 1, end: 7, crop: { x: 0.1, y: 0.1, w: 0.5, h: 0.6 }, audioMode: kind === 'video' ? 'video' : 'none', audio: null, selected: true, ...extra });
const items = [mk(1, 'video'), mk(2, 'image'), mk(3, 'image', { audioMode: 'file', audio: { name: 'lagu.mp3' }, audioDur: 30, audioStart: 12 })];
const base = {
  screen: 'home', go() {}, back() {}, link: { state: 'connected', me: '6281234567890:12@s.whatsapp.net' }, items, cur: 0, setCur() {}, focus: 0, setFocus() {}, upd() {}, remove() {}, start() {}, finishEdit() {},
  pack: 'Koleksi Lucu', author: 'Budi', setPack() {}, setAuthor() {}, packs: [{ id: 'p1', name: 'Koleksi Lucu', author: 'Budi', updatedAt: Date.now() - 864e5, dest: { id: '1@g.us', name: 'Keluarga Besar' }, thumbs: [], items: [{ kind: 'image', audioMode: 'none' }, { kind: 'video', audioMode: 'video' }] }],
  newPack() {}, pickFiles() {}, reuse() {}, editPack() {}, savePack() {}, backEdit() {}, deletePack() {}, replaceFile() {}, editMode: false, ready: true,
  goTab() {}, toast() {}, tutorialDone() {}, sheetMode: 'list', setSheetMode() {},
  est: {}, estBusy: null, estimateItem() {}, estimateAll() {}, moveItem() {}, dupItem() {}, duplicatePack() {},
  ver: { version: '0.2.0', build: 7 }, rel: null, updBusy: false, checkUpdate() {},
  theme: 'auto', cycleTheme() {}, haptic: true, toggleHaptic() {}, sheet: false, openSheet() {}, closeSheet() {}, q: '', setQ() {}, tab: 'all', setTab() {}, dest: { id: '1@g.us', name: 'Keluarga Besar' },
  chats: [{ id: '1@g.us', name: 'Keluarga Besar', type: 'group' }, { id: '2@s.whatsapp.net', name: 'Dina', type: 'chat' }], runSend() {}, cancelSend() {}, finish() {}, again() {}, logout() {}, welcomed() {},
  send: { rows: [{ kind: 'image', st: 'ok', sound: true, msg: '' }, { kind: 'video', st: 'run', msg: '' }, { kind: 'video', st: 'err', msg: 'ffmpeg gagal' }, { kind: 'image', st: 'wait', msg: '' }] },
};
const cases = [
  ['Splash', 'Splash', {}, 'Menyiapkan'], ['Splash nama', 'Splash', {}, 'Stiker bersuara untuk WhatsApp'],
  ['Tutorial 1', 'Tutorial', {}, 'Buka Perangkat tertaut'], ['Tutorial lewati', 'Tutorial', {}, 'Lewati'], ['Tutorial 2', 'Tutorial', { initStep: 1 }, 'Ketuk Tautkan Perangkat'], ['Tutorial 3', 'Tutorial', { initStep: 2 }, 'Mulai menautkan'], ['Tutorial contoh kode', 'Tutorial', { initStep: 2 }, 'K7QM-4X2P'],
  ['Link rekomendasi', 'Link', {}, 'Direkomendasikan'], ['Link QR 2 perangkat', 'Link', {}, 'Butuh 2 perangkat'], ['Link tutorial', 'Link', {}, 'Lihat tutorial lagi'], ['Link salin', 'Link', { link: { state: 'pairing', code: 'K7QM-4X2P', codeAt: Date.now() } }, 'Salin kode'],
  ['Sheet nomor sendiri', 'Sheet', { chats: base.chats }, 'Ketik nomor sendiri'], ['Sheet mode nomor', 'Sheet', { sheetMode: 'number' }, 'Kirim ke nomor lain'], ['Sheet nomor kolom', 'Sheet', { sheetMode: 'number' }, 'Nomor WhatsApp'], ['Settings tutorial', 'Settings', {}, 'Tutorial menautkan'], ['Welcome', 'WelcomeScreen', { screen: 'welcome' }, 'Sebelum mulai'], ['Risiko', 'WelcomeScreen', { screen: 'risk' }, 'Mengerti'],
  ['Link', 'Link', { link: { state: 'pairing', code: 'K7QM-4X2P' } }, 'K7QM-4X2P'], ['Link QR', 'Link', { link: { state: 'pairing', qr: 'data:x' } }, 'Tautkan WhatsApp'],
  ['Home', 'Home', {}, 'Pakai lagi'], ['Home edit', 'Home', {}, 'Edit'], ['Home sheet', 'Home', { sheet: true, chats: null }, 'Kirim ke'],
  ['PackEdit', 'PackEdit', { editMode: true }, 'Edit paket'], ['PackEdit duplikat', 'PackEdit', {}, 'Duplikat paket'],
  ['Editor efek', 'Editor', { initTool: 'fx' }, 'Putar balik'], ['Editor efek durasi', 'Editor', { initTool: 'fx', items: [{ ...items[0], speed: 2, repeat: 3, boomerang: true }] }, 'akan dipotong ke 8 dtk'],
  ['Editor durasi', 'Editor', { initTool: 'dur' }, 'Durasi'], ['Editor suara asli', 'Editor', { initTool: 'snd' }, 'Dengarkan suaranya'],
  ['Editor audio mp3', 'Editor', { cur: 2, initTool: 'snd' }, 'Mulai dari 00:12'], ['Editor audio rentang', 'Editor', { cur: 2, initTool: 'snd' }, '00:12 – 00:22 · 10.0 dtk'],
  ['Editor ukuran aman', 'Editor', { est: { 1: { status: 'ok', sizeKB: 312, limitKB: 498 } } }, '312 KB dari batas 498 KB · aman'],
  ['Editor ukuran gagal', 'Editor', { est: { 1: { status: 'fail', message: 'terlalu besar' } } }, 'Kemungkinan gagal: terlalu besar'],
  ['Preview ukuran', 'Preview', { est: { 1: { status: 'shortened', shortenedTo: 5.2, sizeKB: 400, limitKB: 498 } } }, 'dipersingkat ke 5.2 dtk'], ['Preview kartu ukuran', 'Preview', {}, 'Cek ukuran semua'],
  ['Preview duplikat', 'Preview', {}, 'Duplikat stiker'], ['Bantuan', 'Help', {}, 'Cara kerja stiker bersuara'], ['Bantuan tips', 'Help', { initOpen: 2 }, 'Pakai nomor cadangan'], ['Bantuan masalah', 'Help', { initOpen: 3 }, 'Pengiriman berhenti saat layar mati'],
  ['Settings bantuan', 'Settings', {}, 'Bantuan & tutorial'], ['Home bantuan', 'Home', {}, 'Butuh bantuan?'], ['PackEdit hapus', 'PackEdit', {}, 'Hapus paket'],
  ['Link putus', 'Link', { link: { state: 'pairing', code: 'K7QM-4X2P', codeAt: Date.now() - 45000, lastClose: { code: 401, label: 'Perangkat dikeluarkan dari WhatsApp', at: Date.now() } } }, 'Terputus terakhir: Perangkat dikeluarkan dari WhatsApp (kode 401)'],
  ['Link usia kode', 'Link', { link: { state: 'pairing', code: 'K7QM-4X2P', codeAt: Date.now() - 45000 } }, 'Dibuat 00:45 lalu'], ['Home kosong', 'Home', { packs: [], link: { state: 'idle' } }, 'Belum ada paket'],
  ['Editor video', 'Editor', {}, 'Stiker 1 dari 3'], ['Editor foto', 'Editor', { cur: 1 }, 'Foto'], ['Editor foto+mp3', 'Editor', { cur: 2 }, 'Stiker 3 dari 3'],
  ['Preview', 'Preview', {}, 'Pilih tujuan (3)'], ['Preview nama kosong', 'Preview', { pack: '', author: '' }, 'opsional'], ['Done nama kosong', 'Done', { pack: '', author: '' }, 'Tanpa nama'], ['Preview+sheet', 'Preview', { sheet: true, chats: base.chats }, 'Keluarga Besar'], ['Sheet memuat', 'Sheet', { chats: null }, 'Kirim ke'],
  ['Sending', 'Sending', {}, 'Mengirim'], ['Done', 'Done', {}, 'Selesai sebagian'], ['Settings', 'Settings', {}, 'Pengaturan'], ['Settings update', 'Settings', { rel: { newer: true, latest: { build: 9 } } }, 'Tersedia'],
  ['Home banner', 'Home', { rel: { newer: true, latest: { build: 9 } } }, 'Pembaruan tersedia'],
  ['Pembaruan wajib', 'ForceUpdate', { rel: { newer: true, mandatory: true, latest: { build: 9, name: 'StikerCuy 0.5.0 (build 9)', size: 41943040, notes: 'Perbaikan', apk: 'https://github.com/x/a.apk', page: 'https://x' } } }, 'Pembaruan wajib'],
  ['Wajib tombol', 'ForceUpdate', { rel: { newer: true, mandatory: true, latest: { build: 9, name: 'b9', apk: 'https://github.com/x/a.apk' } } }, 'Perbarui sekarang'], ['Wajib versi sekarang', 'ForceUpdate', { rel: { newer: true, mandatory: true, latest: { build: 9, name: 'b9', apk: 'https://github.com/x/a.apk' } } }, 'sudah tidak bisa dipakai'],
  ['Panel mengunduh', 'UpdatePanel', { initUp: { phase: 'downloading', received: 20971520, total: 41943040 }, rel: { latest: { build: 9, name: 'b9' } } }, '50% · 20.0 / 40.0 MB'], ['Panel batal', 'UpdatePanel', { initUp: { phase: 'downloading', received: 1, total: 2 }, rel: { latest: { build: 9, name: 'b9' } } }, 'Batal'],
  ['Panel siap', 'UpdatePanel', { initUp: { phase: 'ready' }, rel: { latest: { build: 9, name: 'b9' } } }, 'Pasang sekarang'], ['Panel galat', 'UpdatePanel', { initUp: { phase: 'error', error: 'Ukuran file unduhan tidak sesuai. Coba lagi.' }, rel: { latest: { build: 9, name: 'b9' } } }, 'Coba lagi'],
  ['Panel di luar Android', 'UpdatePanel', { initUp: { phase: 'unsupported' }, rel: { latest: { build: 9, name: 'b9', apk: 'https://github.com/x/a.apk' } } }, 'Unduh lewat browser'],
  ['Update tersedia', 'Update', { rel: { newer: true, latest: { build: 9, name: 'StikerCuy 0.2.0 (build 9)', size: 41943040, notes: 'Perbaikan', apk: 'https://x/a.apk', page: 'https://x' } } }, 'Versi baru tersedia'],
  ['Update terbaru', 'Update', { rel: { newer: false, latest: { build: 7, page: 'https://x' } } }, 'Sudah versi terbaru'], ['Update galat', 'Update', { rel: { error: 'Belum ada rilis' } }, 'Belum ada rilis'],
  ['Update memeriksa', 'Update', { rel: null, updBusy: true }, 'Memeriksa pembaruan'], ['About', 'About', {}, 'Versi 0.2.0 · build 7'], ['Diag', 'Diag', {}, 'Diagnostik'],
];
for (const [name, comp, over, expect] of cases) {
  const out = E[comp](comp === 'UpdatePanel' ? { a: { ...base, ...over } } : { ...base, ...over });
  const t = text(out);
  assert.ok(t.includes(expect), `${name}: tidak ada "${expect}" di: ${t.slice(0, 200)}`);
  console.log('OK  render', name);
}
const about = JSON.stringify(E.About(base), (k, v) => (typeof v === 'function' ? undefined : v));
for (const s of ['https://www.tiktok.com/@ian_officialian', 'https://github.com/Roichan-cloud', 'https://whatsapp.com/channel/0029VbD7gCb11ulO7nHLOy11', '/ian-studio.jpg']) assert.ok(about.includes(s), 'Tentang kurang: ' + s);
console.log('OK  Tentang berisi nama tim, 3 kontak, dan gambar profil');

const json = (n) => JSON.stringify(n, (k, v) => (typeof v === 'function' ? undefined : v));
assert.ok(json(E.Sheet({ ...base, chats: null })).includes('"sk"') || json(E.Sheet({ ...base, chats: null })).includes('av sk'), 'skeleton harus tampil saat chat dimuat');
assert.ok(json(E.Avatar({ id: '1@g.us' })).includes('av sk'), 'avatar awal harus skeleton');
console.log('OK  skeleton shimmer saat memuat chat dan avatar');
{ const bp = E.backPlan; const k = (o) => bp({ sending: false, sheet: false, sheetMode: 'list', dirty: false, armed: false, items: 0, ...o });
  assert.strictEqual(k({ sending: true, stack: ['home', 'sending'], screen: 'sending', items: 2 }).kind, 'block');
  assert.strictEqual(k({ sheet: true, sheetMode: 'number', stack: ['home'], screen: 'home', items: 1 }).kind, 'sheet-list');
  assert.strictEqual(k({ sheet: true, stack: ['home'], screen: 'home', items: 1 }).kind, 'sheet-close');
  let p = k({ stack: ['home', 'settings'], screen: 'settings' }); assert.ok(p.kind === 'pop' && p.screen === 'home' && !p.reset, 'Pengaturan: Back kembali ke Beranda');
  p = k({ stack: ['home', 'editor', 'preview'], screen: 'preview', items: 2 }); assert.ok(p.kind === 'pop' && p.screen === 'editor' && !p.reset, 'Pratinjau: Back kembali ke editor');
  p = k({ stack: ['home', 'editor'], screen: 'editor', items: 2 }); assert.ok(p.kind === 'pop' && p.screen === 'home' && p.reset === true, 'Editor: Back ke Beranda dan membatalkan paket');
  p = k({ stack: ['link'], screen: 'link' }); assert.ok(p.kind === 'home' && p.screen === 'home', 'Tautkan (layar awal): Back ke Beranda');
  p = k({ stack: ['home', 'done'], screen: 'done', items: 3 }); assert.ok(p.kind === 'pop' && p.screen === 'home' && p.reset === true, 'Hasil: Back ke Beranda');
  p = k({ stack: ['home', 'link', 'tutorial'], screen: 'tutorial' }); assert.ok(p.kind === 'pop' && p.screen === 'link', 'Tutorial dari Tautkan: Back kembali ke Tautkan');
  p = k({ stack: ['home', 'editor', 'preview'], screen: 'preview', items: 0 }); assert.strictEqual(p.screen, 'home');
  p = k({ stack: ['home', 'packedit', 'editor'], screen: 'editor', items: 0 }); assert.deepStrictEqual(JSON.parse(JSON.stringify(p.stack)), ['home'], 'riwayat basi tanpa media kembali ke Beranda');
  assert.strictEqual(k({ stack: ['home', 'packedit'], screen: 'packedit', dirty: true, items: 2 }).kind, 'arm');
  assert.strictEqual(k({ stack: ['home', 'packedit'], screen: 'packedit', dirty: true, armed: true, items: 2 }).kind, 'pop');
  assert.strictEqual(k({ stack: ['forceupdate'], screen: 'forceupdate' }).kind, 'root', 'layar pembaruan wajib tidak bisa dilewati lewat Back');
  assert.strictEqual(k({ stack: ['home'], screen: 'home' }).kind, 'root'); assert.strictEqual(k({ stack: ['welcome'], screen: 'welcome' }).kind, 'root');
  const rb = E.rootBack; assert.strictEqual(rb(1000, 0).exit, false); assert.strictEqual(rb(2000, 1000).exit, true); assert.strictEqual(rb(5000, 1000).exit, false);
  console.log('OK  tombol Back: kembali ke layar sebelumnya; keluar hanya dari Beranda (tekan dua kali)'); }
{ const fs2 = require('node:fs'), path2 = require('node:path');
  const css = fs2.readFileSync(path2.join(__dirname, '..', 'public', 'app.css'), 'utf8'), html = fs2.readFileSync(path2.join(__dirname, '..', 'public', 'index.html'), 'utf8'), js = fs2.readFileSync(path2.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.ok(!/<body[^>]*style=/.test(html), 'tidak boleh ada latar hijau permanen di <body>'); assert.ok(html.includes('class="boot"'));
  assert.ok(css.lastIndexOf('body.boot') > css.indexOf('body{background:var(--bg)'), 'body.boot harus setelah aturan body supaya menang');
  assert.ok(js.includes("classList.remove('boot')") && js.includes('window.__scBack'));
  console.log('OK  latar hijau awal dilepas setelah aplikasi tampil (tidak ada kedipan hijau antar layar)'); }

// ---- penyimpanan paket (IndexedDB palsu) ----
const stores = { packs: new Map(), blobs: new Map() };
const mkReq = (fn) => { const r = {}; setTimeout(() => { try { r.result = fn(); if (r.onsuccess) r.onsuccess(); } catch (e) { r.error = e; if (r.onerror) r.onerror(); } }, 0); return r; };
const mkTx = () => { const t = { error: null }; let pend = 0; const track = (fn) => { pend++; return mkReq(() => { try { return fn(); } finally { pend--; if (!pend) setTimeout(() => t.oncomplete && t.oncomplete(), 0); } }); };
  t.objectStore = (n) => ({ get: (k) => track(() => stores[n].get(k)), getAll: () => track(() => [...stores[n].values()]), put: (v, k) => track(() => { stores[n].set(n === 'packs' ? v.id : k, v); }), delete: (k) => track(() => { stores[n].delete(k); }) }); return t; };
ctx.indexedDB = { open: () => { const r = {}; setTimeout(() => { r.result = { createObjectStore() {}, transaction: () => mkTx() }; if (r.onupgradeneeded) r.onupgradeneeded(); if (r.onsuccess) r.onsuccess(); }, 0); return r; } };
(async () => {
  const DBm = E.DB;
  const meta = (id, at, keys) => ({ id, name: id, updatedAt: at, dest: null, thumbs: [], items: keys.map((k) => ({ vkey: k, akey: null })) });
  await DBm.save(meta('a', 1, ['a1', 'a2']), { a1: 'B1', a2: 'B2' }, null);
  await DBm.save(meta('b', 5, ['b1']), { b1: 'B3' }, null);
  assert.strictEqual(JSON.stringify((await DBm.list()).map((p) => p.id)), '["b","a"]', 'urut terbaru dulu');
  assert.strictEqual(JSON.stringify(await DBm.blobs(['a1', 'a2', 'b1'])), '["B1","B2","B3"]');
  await DBm.touch('a', { dest: { id: 'x', name: 'Dina' } }); const a1 = await DBm.get('a'); assert.strictEqual(a1.dest.name, 'Dina'); assert.ok(a1.updatedAt > 5, 'touch memperbarui waktu');
  await DBm.save(meta('a', 9, ['a3']), { a3: 'B4' }, await DBm.get('a'));
  assert.strictEqual(stores.blobs.has('a1'), false, 'file lama yang tidak dipakai dihapus'); assert.strictEqual(stores.blobs.get('a3'), 'B4');
  await DBm.del('a'); assert.strictEqual(JSON.stringify((await DBm.list()).map((p) => p.id)), '["b"]'); assert.strictEqual(stores.blobs.has('a3'), false);
  console.log('OK  penyimpanan paket: simpan, urut, ambil file, ubah tujuan, buang file lama, hapus');
  console.log('Semua tes UI lolos.');
})().catch((e) => { console.error(e); process.exit(1); });
