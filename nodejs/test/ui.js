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
const items = [mk(1, 'video'), mk(2, 'image'), mk(3, 'image', { audioMode: 'file', audio: { name: 'lagu.mp3' } })];
const base = {
  screen: 'home', go() {}, back() {}, link: { state: 'connected', me: '6281234567890:12@s.whatsapp.net' }, items, cur: 0, setCur() {}, focus: 0, setFocus() {}, upd() {}, remove() {}, start() {}, finishEdit() {},
  pack: 'Koleksi Lucu', author: 'Budi', setPack() {}, setAuthor() {}, packs: [{ name: 'Koleksi Lucu', author: 'Budi', count: 4, sound: 2, dest: 'Keluarga Besar', at: Date.now() - 864e5 }],
  ver: { version: '0.2.0', build: 7 }, rel: null, updBusy: false, checkUpdate() {},
  theme: 'auto', cycleTheme() {}, haptic: true, toggleHaptic() {}, sheet: false, openSheet() {}, closeSheet() {}, q: '', setQ() {}, tab: 'all', setTab() {}, dest: { id: '1@g.us', name: 'Keluarga Besar' },
  chats: [{ id: '1@g.us', name: 'Keluarga Besar', type: 'group' }, { id: '2@s.whatsapp.net', name: 'Dina', type: 'chat' }], runSend() {}, cancelSend() {}, finish() {}, again() {}, logout() {}, welcomed() {},
  send: { rows: [{ kind: 'image', st: 'ok', sound: true, msg: '' }, { kind: 'video', st: 'run', msg: '' }, { kind: 'video', st: 'err', msg: 'ffmpeg gagal' }, { kind: 'image', st: 'wait', msg: '' }] },
};
const cases = [
  ['Splash', 'Splash', {}, 'StikerCuy'], ['Welcome', 'WelcomeScreen', { screen: 'welcome' }, 'Sebelum mulai'], ['Risiko', 'WelcomeScreen', { screen: 'risk' }, 'Mengerti'],
  ['Link', 'Link', { link: { state: 'pairing', code: 'K7QM-4X2P' } }, 'K7QM-4X2P'], ['Link QR', 'Link', { link: { state: 'pairing', qr: 'data:x' } }, 'Tautkan WhatsApp'],
  ['Home', 'Home', {}, 'Buat paket stiker'], ['Home kosong', 'Home', { packs: [], link: { state: 'idle' } }, 'Belum ada paket'],
  ['Editor video', 'Editor', {}, 'Stiker 1 dari 3'], ['Editor foto', 'Editor', { cur: 1 }, 'Foto'], ['Editor foto+mp3', 'Editor', { cur: 2 }, 'Stiker 3 dari 3'],
  ['Preview', 'Preview', {}, 'Pilih tujuan (3)'], ['Preview nama kosong', 'Preview', { pack: '', author: '' }, 'opsional'], ['Done nama kosong', 'Done', { pack: '', author: '' }, 'Tanpa nama'], ['Preview+sheet', 'Preview', { sheet: true, chats: base.chats }, 'Keluarga Besar'], ['Sheet memuat', 'Sheet', { chats: null }, 'Memuat chat'],
  ['Sending', 'Sending', {}, 'Mengirim'], ['Done', 'Done', {}, 'Selesai sebagian'], ['Settings', 'Settings', {}, 'Pengaturan'], ['Settings update', 'Settings', { rel: { newer: true, latest: { build: 9 } } }, 'Tersedia'],
  ['Home banner', 'Home', { rel: { newer: true, latest: { build: 9 } } }, 'Pembaruan tersedia'],
  ['Update tersedia', 'Update', { rel: { newer: true, latest: { build: 9, name: 'StikerCuy 0.2.0 (build 9)', size: 41943040, notes: 'Perbaikan', apk: 'https://x/a.apk', page: 'https://x' } } }, 'Versi baru tersedia'],
  ['Update terbaru', 'Update', { rel: { newer: false, latest: { build: 7, page: 'https://x' } } }, 'Sudah versi terbaru'], ['Update galat', 'Update', { rel: { error: 'Belum ada rilis' } }, 'Belum ada rilis'],
  ['Update memeriksa', 'Update', { rel: null, updBusy: true }, 'Memeriksa pembaruan'], ['About', 'About', {}, 'Versi 0.2.0 · build 7'], ['Diag', 'Diag', {}, 'Diagnostik'],
];
for (const [name, comp, over, expect] of cases) {
  const out = E[comp]({ ...base, ...over });
  const t = text(out);
  assert.ok(t.includes(expect), `${name}: tidak ada "${expect}" di: ${t.slice(0, 200)}`);
  console.log('OK  render', name);
}
const about = JSON.stringify(E.About(base), (k, v) => (typeof v === 'function' ? undefined : v));
for (const s of ['https://www.tiktok.com/@ian_officialian', 'https://github.com/Roichan-cloud', 'https://whatsapp.com/channel/0029VbD7gCb11ulO7nHLOy11', '/ian-studio.jpg']) assert.ok(about.includes(s), 'Tentang kurang: ' + s);
console.log('OK  Tentang berisi nama tim, 3 kontak, dan gambar profil');
console.log('Semua tes UI lolos.');
