/* StikerCuy UI — React (UMD) tanpa bundler: komponen ditulis dengan h = React.createElement. */
(function () {
'use strict';
const root = document.getElementById('root');
if (!window.React || !window.ReactDOM) { root.textContent = 'React belum terpasang. Jalankan scripts/prepare-ui.sh.'; return; }
const { createElement: h, useState, useEffect, useRef } = React;
const TEAM = 'IAN STUDIO LOCALIZE', MAXMB = 64, MAXV = 8, MAXA = 10;
const TINT = ['#F4B942', '#2EC4B6', '#7C6CF0', '#F07C9B'];
const LS = {
  get: (k, d = '') => { try { const v = localStorage.getItem('sc.' + k); return v === null ? d : v; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem('sc.' + k, v); } catch { /* abaikan */ } },
};
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const once = (el, ev) => new Promise((r) => { const t = setTimeout(r, 4000); el.addEventListener(ev, () => { clearTimeout(t); r(); }, { once: true }); });
const fmtT = (t) => { t = Math.max(0, t); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(Math.floor(t % 60)).padStart(2, '0'); };
const ago = (at) => { const d = Math.floor((Date.now() - at) / 864e5); return d <= 0 ? 'hari ini' : d === 1 ? 'kemarin' : d < 7 ? d + ' hari lalu' : 'minggu lalu'; };
const initials = (n) => ((String(n).match(/[\p{L}\p{N}]/gu) || ['#']).slice(0, 2).join('') || '#').toUpperCase();
const tint = (s) => TINT[[...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % 4];
const verLabel = (v) => 'Versi ' + ((v && v.version) || 'dev') + (v && v.build ? ' · build ' + v.build : '');
const oneLine = (s) => String(s || '').replace(/\s*\n\s*/g, ' ').trim();
const isImgEl = (it) => it.file.type.startsWith('image/');
async function api(p, o = {}) {
  const r = await fetch(p, { ...o, headers: { 'X-Requested-With': 'sticker-ui', ...(o.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || 'Gagal (' + r.status + ')'); e.detail = j.detail; throw e; }
  return j;
}

/* penyimpanan paket (IndexedDB): metadata di 'packs', file media di 'blobs' */
const DB = (() => {
  let p; const has = () => typeof indexedDB !== 'undefined';
  const open = () => p || (p = new Promise((res, rej) => { if (!has()) { rej(new Error('Penyimpanan tidak tersedia')); return; } const r = indexedDB.open('stikercuy', 1); r.onupgradeneeded = () => { r.result.createObjectStore('packs', { keyPath: 'id' }); r.result.createObjectStore('blobs'); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const rq = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const done = (t) => new Promise((res, rej) => { t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error); });
  return {
    list: async () => { const d = await open(); return (await rq(d.transaction('packs').objectStore('packs').getAll())).sort((a, b) => b.updatedAt - a.updatedAt); },
    get: async (id) => { const d = await open(); return rq(d.transaction('packs').objectStore('packs').get(id)); },
    blobs: async (keys) => { const d = await open(), s = d.transaction('blobs').objectStore('blobs'); return Promise.all(keys.map((k) => rq(s.get(k)))); },
    save: async (meta, blobs, old) => {
      const d = await open(), t = d.transaction(['packs', 'blobs'], 'readwrite'), s = t.objectStore('blobs');
      for (const [k, b] of Object.entries(blobs)) s.put(b, k);
      if (old) for (const i of old.items) for (const k of [i.vkey, i.akey]) if (k && !(k in blobs)) s.delete(k);
      t.objectStore('packs').put(meta); return done(t);
    },
    touch: async (id, patch) => { const m = await DB.get(id); if (!m) return; const d = await open(), t = d.transaction('packs', 'readwrite'); t.objectStore('packs').put({ ...m, ...patch, updatedAt: Date.now() }); return done(t); },
    del: async (id) => { const m = await DB.get(id), d = await open(), t = d.transaction(['packs', 'blobs'], 'readwrite'); if (m) for (const i of m.items) for (const k of [i.vkey, i.akey]) if (k) t.objectStore('blobs').delete(k); t.objectStore('packs').delete(id); return done(t); },
  };
})();
async function thumbOf(it) {
  try {
    const S = 96, c = document.createElement('canvas'); c.width = S; c.height = S; const g = c.getContext('2d'); let src, sw, sh;
    if (isImgEl(it)) { src = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = it.url; }); sw = src.naturalWidth; sh = src.naturalHeight; }
    else { const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = it.url; await once(v, 'loadeddata'); v.currentTime = Math.min(it.start + 0.2, Math.max(0, (it.dur || 1) - 0.1)); await once(v, 'seeked'); src = v; sw = v.videoWidth; sh = v.videoHeight; }
    const cr = it.crop || { x: 0, y: 0, w: 1, h: 1 }, cw = cr.w * sw, ch = cr.h * sh, m = Math.min(cw, ch);
    g.drawImage(src, cr.x * sw + (cw - m) / 2, cr.y * sh + (ch - m) / 2, m, m, 0, 0, S, S);
    return c.toDataURL('image/jpeg', 0.7);
  } catch { return null; }
}
const AVC = new Map();
const avatarUrl = (id) => { if (!AVC.has(id)) AVC.set(id, api('/api/avatar?jid=' + encodeURIComponent(id)).then((r) => r.url || null).catch(() => { AVC.delete(id); return null; })); return AVC.get(id); };

const estInfo = (e) => {
  if (!e) return { t: 'Ukuran belum dicek', c: 'var(--mut)' };
  if (e.status === 'ok') return { t: e.sizeKB + ' KB dari batas ' + e.limitKB + ' KB · aman', c: 'var(--gd)' };
  if (e.status === 'tight') return { t: e.sizeKB + ' KB dari batas ' + e.limitKB + ' KB · mendekati batas', c: 'var(--amber)' };
  if (e.status === 'shortened') return { t: 'Video akan dipersingkat ke ' + Number(e.shortenedTo).toFixed(1) + ' dtk agar muat (' + e.sizeKB + ' KB)', c: 'var(--amber)' };
  return { t: 'Kemungkinan gagal: ' + (e.message || 'terlalu besar'), c: 'var(--red)' };
};
function itemForm(it, o = {}) {
  const fd = new FormData(), vid = it.kind === 'video' && it.dur && it.file.type !== 'image/gif';
  fd.append('kind', it.kind); fd.append('audioMode', it.audioMode); fd.append('visual', it.file, it.file.name);
  if (it.audioMode === 'file' && it.audio) { fd.append('audio', it.audio, it.audio.name); fd.append('audioStart', String(it.audioStart || 0)); }
  if (it.crop) fd.append('crop', JSON.stringify(it.crop));
  if (vid && (it.start > 0.05 || it.end < it.dur - 0.05)) { fd.append('start', String(it.start)); fd.append('end', String(it.end)); }
  if (vid) { fd.append('speed', String(it.speed || 1)); fd.append('reverse', it.reverse ? '1' : '0'); fd.append('boomerang', it.boomerang ? '1' : '0'); fd.append('repeat', String(it.repeat || 1)); }
  Object.entries(o).forEach(([k, v]) => fd.append(k, String(v)));
  return fd;
}

const FROM_LOADER = typeof location !== 'undefined' && /[?&]from=loader/.test(location.search || '');
async function copyText(txt) {
  try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(txt); return true; } } catch { /* coba cara lama */ }
  try { const ta = document.createElement('textarea'); ta.value = txt; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); document.body.removeChild(ta); return !!ok; } catch { return false; }
}
/** Di Beranda: Back pertama hanya memberi petunjuk, Back kedua dalam 2,5 detik keluar. */
const rootBack = (now, armAt) => (armAt && now - armAt < 2500 ? { exit: true, armAt } : { exit: false, armAt: now });
/** Menentukan apa yang terjadi saat tombol Back ditekan. Murni (tanpa efek samping) supaya bisa diuji. */
function backPlan(o) {
  if (o.sending) return { kind: 'block', toast: 'Sedang mengirim. Tunggu sampai selesai.' };
  if (o.sheet) return { kind: o.sheetMode === 'number' ? 'sheet-list' : 'sheet-close' };
  if (o.screen === 'packedit' && o.dirty && !o.armed) return { kind: 'arm', toast: 'Perubahan belum disimpan. Tekan kembali sekali lagi untuk membuang.' };
  if (o.stack.length > 1) {
    const rest = o.stack.slice(0, -1); const s = rest[rest.length - 1];
    if (['editor', 'preview', 'packedit'].includes(s) && !o.items) return { kind: 'pop', stack: ['home'], screen: 'home', reset: false };
    return { kind: 'pop', stack: rest, screen: s, reset: s === 'home' && o.items > 0 };
  }
  if (!['home', 'welcome', 'splash', 'forceupdate'].includes(o.screen)) return { kind: 'home', stack: ['home'], screen: 'home', reset: o.items > 0 };
  return { kind: 'root', toast: 'Tekan Back sekali lagi untuk keluar' };
}
const CODES = [['62', 'Indonesia'], ['60', 'Malaysia'], ['65', 'Singapura'], ['673', 'Brunei'], ['66', 'Thailand'], ['63', 'Filipina'], ['61', 'Australia'], ['91', 'India'], ['81', 'Jepang'], ['82', 'Korea Selatan'], ['86', 'Tiongkok'], ['966', 'Arab Saudi'], ['971', 'UEA'], ['20', 'Mesir'], ['90', 'Turki'], ['44', 'Inggris'], ['49', 'Jerman'], ['31', 'Belanda'], ['1', 'AS/Kanada'], ['55', 'Brasil']];

const P = {
  dial: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z"/>',
  film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 012-2h9"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 015 .5c0 1.5-2.5 2-2.5 3.5M12 17h.01"/>',
  play: '<path d="M7 5l12 7-12 7z"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>', link: '<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>', send: '<path d="M3 11l18-8-8 18-2-8-8-2z"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  back: '<path d="M15 5l-7 7 7 7"/>', crop: '<path d="M6 2v14a2 2 0 002 2h14M2 6h14a2 2 0 012 2v14"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  vol: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 9a4 4 0 010 6"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4-4"/>',
  check: '<path d="M5 12l5 5 9-10"/>', chev: '<path d="M9 5l7 7-7 7"/>', gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  home: '<path d="M4 11l8-7 8 7v9H4z"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
};
const Ic = (n, s = 24) => h('svg', { width: s, height: s, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, style: { flex: 'none' }, dangerouslySetInnerHTML: { __html: P[n] } });
const Tile = (c, s, r) => h('div', { className: 'tile', style: { background: c, width: s, height: s, borderRadius: r } }, h('i'));
const Btn = (p) => h('button', { className: 'btn ' + (p.k || 'pri'), onClick: p.onClick, disabled: p.disabled }, p.children);
const Top = ({ t, s, right, onBack }) => h('div', { className: 'top' },
  h('button', { className: 'ibtn', 'aria-label': 'Kembali', onClick: onBack }, Ic('back', 22)),
  h('div', { className: 'mid' }, h('div', { className: 't1' }, t), s ? h('div', { className: 't2' }, s) : null),
  h('div', { style: { minWidth: 44, textAlign: 'right' } }, right));

/* tampilan hasil crop (dipakai di pratinjau, gelembung chat, thumbnail) */
function CropView({ it, box, r }) {
  const c = it.crop || { x: 0, y: 0, w: 1, h: 1 }, nw = it.nw || 1, nh = it.nh || 1;
  const ar = (c.w * nw) / (c.h * nh);
  const bw = ar >= 1 ? box : box * ar, bh = ar >= 1 ? box / ar : box;
  const mw = bw / c.w, mh = (mw * nh) / nw;
  const st = { width: mw, height: mh, left: -c.x * mw, top: -c.y * mh };
  const m = isImgEl(it) ? h('img', { src: it.url, style: st, alt: '' }) : h('video', { src: it.url + '#t=0.1', style: st, muted: true, playsInline: true, preload: 'metadata' });
  return h('div', { style: { width: box, height: box, display: 'flex', alignItems: 'center', justifyContent: 'center' } }, h('div', { className: 'cv', style: { width: bw, height: bh, borderRadius: r || 0 } }, m));
}

/* ---------- layar ---------- */
const Splash = () => h('div', { className: 'screen', style: { background: '#02DA2B', alignItems: 'center', justifyContent: 'center', gap: 18, color: '#0A1F12', paddingTop: 0, animation: 'none', fontFamily: 'system-ui, sans-serif', lineHeight: 'normal', textAlign: 'center' } },
  h('img', { src: '/logo.png', className: 'logo', alt: '' }), h('div', { style: { font: '800 30px system-ui,sans-serif', color: '#0A1F12' } }, 'StikerCuy'),
  h('div', { style: { fontSize: 15 } }, 'Stiker bersuara untuk WhatsApp'),
  h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'center' } }, h('div', { className: 'ring', style: { marginTop: 12 } }),
    h('div', { style: { marginTop: 14, fontWeight: 600 } }, 'Menyiapkan', h('span', { className: 'dots' }, h('i'), h('i'), h('i')))));

const Welcome = ({ onOk, again }) => {
  const row = (i, t, d) => h('div', { className: 'row', style: { alignItems: 'flex-start', gap: 14 }, key: t }, h('div', { className: 'ico', style: { background: 'var(--card)' } }, Ic(i, 22)),
    h('div', null, h('div', { style: { fontWeight: 600, fontSize: 16 } }, t), h('div', { className: 'mut', style: { fontSize: 14, lineHeight: '20px' } }, d)));
  return h('div', { className: 'screen' }, h('div', { className: 'scroll', style: { paddingTop: 40 } },
    h('div', { className: 'ico', style: { width: 72, height: 72, borderRadius: 36, marginBottom: 24 } }, Ic('shield', 34)),
    h('h1', { style: { fontSize: 32, lineHeight: '38px', marginBottom: 28 } }, 'Sebelum mulai'),
    h('div', { className: 'col', style: { gap: 24 } },
      row('link', 'Pakai nomor cadangan', 'StikerCuy menautkan WhatsApp lewat cara tidak resmi, jadi akun bisa dibatasi atau diblokir.'),
      row('lock', 'Datamu tetap di HP', 'Semua diproses di perangkat ini. Paket yang kamu simpan tetap di HP dan bisa dihapus kapan saja.'),
      row('send', 'Kirim ke chat atau grup', 'Pilih tujuan sendiri. Stiker langsung terkirim tanpa paket stiker.'))),
    h('div', { className: 'foot' }, Btn({ onClick: onOk, children: again ? 'Mengerti' : 'Saya mengerti' })));
};

const TUT = [
  { img: '/tutorial/step1.png', alt: 'Menu titik tiga WhatsApp dengan pilihan Perangkat tertaut disorot', t: 'Buka Perangkat tertaut', d: 'Di WhatsApp, ketuk titik tiga di pojok kanan atas, lalu pilih Perangkat tertaut.' },
  { img: '/tutorial/step2.png', alt: 'Layar Perangkat Tertaut dengan tombol Tautkan Perangkat disorot', t: 'Ketuk Tautkan Perangkat', d: 'Di layar Perangkat Tertaut, ketuk tombol hijau Tautkan Perangkat.' },
  { img: '/tutorial/step3.png', alt: 'Pilihan Tautkan dengan nomor telepon saja disorot', t: 'Pilih nomor telepon saja', d: 'Pilih Tautkan dengan nomor telepon saja. WhatsApp lalu meminta kode 8 karakter dari StikerCuy.', small: true },
];
function Tutorial(a) {
  const [n, setN] = useState(a.initStep || 0), s = TUT[n], last = n === TUT.length - 1;
  return h('div', { className: 'screen' },
    h('div', { className: 'row', style: { justifyContent: 'space-between', padding: '4px 20px 0' } }, h('div', { className: 'mut small', style: { fontWeight: 600 } }, 'Langkah ' + (n + 1) + ' dari ' + TUT.length), h('button', { className: 'link', onClick: a.tutorialDone }, 'Lewati')),
    h('div', { style: { display: 'flex', gap: 6, padding: '0 20px' } }, TUT.map((x, i) => h('div', { key: i, style: { flex: 1, height: 4, borderRadius: 2, background: i <= n ? 'var(--gd)' : 'var(--ln)' } }))),
    h('div', { className: 'scroll', style: { paddingTop: 16 } },
      h('div', { style: { borderRadius: 24, overflow: 'hidden', background: '#0B120D', padding: s.small ? 16 : 0 } }, h('img', { src: s.img, alt: s.alt, style: { display: 'block', width: '100%', height: 'auto', borderRadius: s.small ? 12 : 0 } })),
      h('h1', { style: { fontSize: 25, lineHeight: '31px', margin: '22px 0 8px' } }, s.t), h('div', { className: 'mut', style: { fontSize: 15, lineHeight: '22px' } }, s.d),
      last ? h('div', { className: 'card', style: { textAlign: 'center', marginTop: 18 } }, h('div', { className: 'mut small' }, 'Contoh kode di StikerCuy'), h('div', { className: 'sora', style: { fontSize: 30, letterSpacing: 4, color: 'var(--gd)', marginTop: 6 } }, 'K7QM-4X2P')) : null),
    h('div', { className: 'foot', style: { flexDirection: 'row' } },
      n > 0 ? h('button', { className: 'btn sec', style: { flex: 1 }, onClick: () => setN(n - 1) }, 'Kembali') : null,
      h('button', { className: 'btn pri', style: { flex: 2 }, onClick: () => (last ? a.tutorialDone() : setN(n + 1)) }, last ? 'Mulai menautkan' : 'Lanjut')));
}

function Link(a) {
  const L = a.link, [m, setM] = useState('code'), [ph, setPh] = useState(LS.get('phone')), [err, setErr] = useState(''), [now, setNow] = useState(Date.now()), [fresh, setFresh] = useState(false), [copied, setCopied] = useState(false), prev = useRef(null);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const c = L.code || null; let t = null;
    if (prev.current && c && c !== prev.current) { setFresh(true); setCopied(false); t = setTimeout(() => setFresh(false), 5000); }
    prev.current = c; return () => { if (t) clearTimeout(t); };
  }, [L.code]);
  const go = async () => { setErr(''); LS.set('phone', ph); try { await api('/api/link', { method: 'POST', body: JSON.stringify({ method: m, phone: ph }), headers: { 'Content-Type': 'application/json' } }); } catch (e) { setErr(e.message); } };
  const copy = async () => {
    const ok = await copyText(String(L.code || '').replace(/-/g, ''));
    if (ok) { setCopied(true); a.toast('Kode disalin'); setTimeout(() => setCopied(false), 2500); } else a.toast('Tidak bisa menyalin. Tekan lama kodenya untuk menyalin.');
  };
  const age = L.codeAt ? Math.max(0, Math.floor((now - L.codeAt) / 1000)) : 0, lc = L.lastClose;
  return h('div', { className: 'screen' }, Top({ t: 'Tautkan WhatsApp', s: 'Seperti menautkan perangkat baru', onBack: a.back }),
    h('div', { className: 'scroll' },
      h('div', { className: 'seg', style: { margin: '8px 0 16px' } }, [['code', 'Kode pairing', 'Direkomendasikan'], ['qr', 'Pindai QR', 'Butuh 2 perangkat']].map(([k, l, sub]) => h('button', { key: k, className: m === k ? 'on' : '', style: { height: 'auto', minHeight: 64, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4 }, onClick: () => setM(k) }, l, h('span', { className: 'badge2' + (k === 'code' ? ' rec' : '') }, sub)))),
      m === 'code' ? h('div', null, h('label', { className: 'lbl', htmlFor: 'ph' }, 'Nomor telepon (dengan kode negara)'), h('input', { id: 'ph', className: 'field', type: 'tel', inputMode: 'tel', placeholder: '628123456789', value: ph, onChange: (e) => setPh(e.target.value) })) : null,
      Btn({ k: 'dk', onClick: go, disabled: L.state === 'connecting', children: L.state === 'connecting' ? 'Menghubungkan…' : m === 'code' ? 'Minta kode' : 'Buat QR' }),
      L.code ? h('div', { className: 'card', style: { textAlign: 'center', marginTop: 16 } }, h('div', { className: 'mut small' }, 'Masukkan kode ini di WhatsApp'), h('div', { className: 'sora', style: { fontSize: 34, letterSpacing: 4, color: 'var(--gd)', margin: '8px 0 12px', userSelect: 'all', WebkitUserSelect: 'all' } }, L.code),
        h('button', { className: 'btn ' + (copied ? 'soft' : 'sec'), style: { height: 52 }, onClick: copy }, Ic(copied ? 'check' : 'copy', 20), copied ? 'Tersalin' : 'Salin kode'),
        h('div', { className: 'mut small', style: { marginTop: 12 } }, 'Dibuat ' + fmtT(age) + ' lalu. Jika lebih dari 1–2 menit, minta kode baru.'), fresh ? h('div', { className: 'fresh' }, 'Kode diperbarui — pakai kode yang ini') : null,
        h('div', { className: 'mut small', style: { marginTop: 10 } }, 'Perangkat tertaut › Tautkan Perangkat › Tautkan dengan nomor telepon saja')) : null,
      L.qr ? h('div', { className: 'card', style: { marginTop: 16 } }, h('img', { src: L.qr, width: 240, height: 240, className: 'qr', alt: 'Kode QR' })) : null,
      m === 'code' && !L.code ? h('div', { className: 'row mut small', style: { alignItems: 'flex-start', gap: 10, marginTop: 14 } }, Ic('info', 18), h('span', null, 'Kode pairing paling mudah karena tidak perlu dua perangkat. Kode QR harus dipindai dari HP lain.')) : null,
      h('button', { className: 'link', style: { textAlign: 'left', display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, padding: 0 }, onClick: () => a.go('tutorial') }, Ic('help', 20), 'Lihat tutorial lagi'),
      (err || L.message) ? h('div', { className: 'warnc' }, err || L.message) : null,
      lc ? h('div', { className: 'card mut small', style: { marginTop: 12 } }, 'Terputus terakhir: ' + lc.label + (lc.code ? ' (kode ' + lc.code + ')' : '') + ' · ' + new Date(lc.at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })) : null));
}

const Nav = ({ on, a }) => h('nav', { className: 'nav' }, [['home', 'Beranda', () => a.goTab('home')], ['plus', 'Buat', a.newPack], ['gear', 'Pengaturan', () => a.goTab('settings')]].map(([i, l, f], k) =>
  h('button', { key: l, className: on === k ? 'on' : '', onClick: f }, h('span', { className: 'pl' }, Ic(i, 22)), l)));

function Home(a) {
  const ok = a.link.state === 'connected';
  const pack = (p) => h('div', { className: 'card', key: p.id, style: { padding: 12 } },
    h('div', { className: 'row', style: { gap: 14 } },
      h('div', { className: 'tg' }, [0, 1, 2, 3].map((j) => (p.thumbs && p.thumbs[j] ? h('img', { key: j, src: p.thumbs[j], alt: '' }) : h('div', { key: j, className: 'tt', style: { background: TINT[j % 4] } })))),
      h('div', { className: 'grow' }, h('div', { style: { fontWeight: 600, fontSize: 16 } }, oneLine(p.name) || 'Paket tanpa nama'),
        h('div', { className: 'mut small' }, p.items.length + ' stiker · ' + p.items.filter((i) => i.audioMode !== 'none').length + ' bersuara'),
        h('div', { className: 'mut', style: { fontSize: 12 } }, p.dest ? 'Terakhir ke ' + p.dest.name + ' · ' + ago(p.updatedAt) : 'Belum pernah dikirim'))),
    h('div', { className: 'row', style: { gap: 8, marginTop: 12 } },
      h('button', { className: 'btn pri sbtn', onClick: () => a.reuse(p) }, 'Pakai lagi'), h('button', { className: 'btn sec sbtn', onClick: () => a.editPack(p) }, 'Edit')));
  return h('div', { className: 'screen' }, h('div', { className: 'scroll', style: { paddingTop: 10 } },
    h('div', { className: 'row' }, h('img', { src: '/logo.png', width: 36, height: 36, style: { borderRadius: 10 }, alt: '' }), h('div', { className: 'sora grow', style: { fontSize: 20 } }, 'StikerCuy'),
      h('button', { className: 'pill', style: { border: 0, color: 'var(--ink)' }, onClick: () => a.go('link') }, h('span', { className: 'dot', style: { background: ok ? 'var(--gd)' : '#C62828' } }), ok ? 'Tertaut' : 'Belum tertaut')),
    h('div', { className: 'cta' }, h('div', { style: { fontWeight: 600, fontSize: 13, marginBottom: 6 } }, 'Mulai dari sini'), h('h2', { style: { fontSize: 28, lineHeight: '34px', marginBottom: 8 } }, 'Buat paket stiker'),
      h('div', { style: { fontSize: 14, marginBottom: 20 } }, 'Foto, video, dan suara jadi stiker bersuara.'),
      h('button', { className: 'btn dk', style: { width: 'auto', padding: '0 22px', height: 52 }, onClick: a.newPack }, Ic('plus', 20), ok ? 'Buat sekarang' : 'Tautkan dulu')),
    a.rel && a.rel.newer ? h('button', { className: 'card row', style: { width: '100%', border: 0, margin: '12px 0 0', textAlign: 'left', color: 'var(--ink)', background: 'var(--soft)', gap: 12 }, onClick: () => a.go('update') },
      Ic('info', 22), h('div', { className: 'grow' }, h('b', null, 'Pembaruan tersedia'), h('div', { className: 'mut small' }, 'Build ' + a.rel.latest.build + ' siap diunduh')), Ic('chev', 18)) : null,
    h('div', { className: 'row', style: { justifyContent: 'space-between', margin: '24px 0 10px' } }, h('h2', { style: { fontSize: 19 } }, 'Paket terakhir'), h('button', { className: 'link', style: { height: 36 }, onClick: () => a.go('help') }, 'Butuh bantuan?')),
    a.packs.length ? h('div', { className: 'col', style: { gap: 10 } }, a.packs.slice(0, 6).map(pack)) : h('div', { className: 'card mut', style: { fontSize: 14 } }, 'Belum ada paket. Paket yang sudah kamu kirim tersimpan di sini, jadi bisa dipakai lagi tanpa upload ulang.')),
    Nav({ on: 0, a }), a.sheet ? Sheet(a) : null);
}

/* ---------- editor ---------- */
function Stage({ it, sref, onCrop, sound }) {
  const drag = useRef(null), vr = useRef(null), c = it.crop || { x: 0, y: 0, w: 1, h: 1 };
  useEffect(() => { const v = vr.current; if (v) { v.muted = !sound; v.playbackRate = it.speed || 1; } }, [sound, it.speed]);
  const down = (e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = { m: e.target.dataset.h || 'move', sx: e.clientX, sy: e.clientY, r: sref.current.getBoundingClientRect(), o: { ...c } }; };
  const move = (e) => {
    const d = drag.current; if (!d) return;
    const M = 0.08, dx = (e.clientX - d.sx) / d.r.width, dy = (e.clientY - d.sy) / d.r.height; let { x, y, w, h: hh } = d.o; const k = d.m;
    if (k === 'move') { x = clamp(x + dx, 0, 1 - w); y = clamp(y + dy, 0, 1 - hh); }
    else {
      if (k.includes('w')) { const nx = clamp(x + dx, 0, x + w - M); w += x - nx; x = nx; }
      if (k.includes('e')) w = clamp(w + dx, M, 1 - x);
      if (k.includes('n')) { const ny = clamp(y + dy, 0, y + hh - M); hh += y - ny; y = ny; }
      if (k.includes('s')) hh = clamp(hh + dy, M, 1 - y);
    }
    onCrop({ x, y, w, h: hh });
  };
  const up = () => { drag.current = null; };
  const media = isImgEl(it) ? h('img', { src: it.url, className: 'media', draggable: false, alt: '' }) : h('video', {
    src: it.url, className: 'media', muted: true, playsInline: true, autoPlay: true, ref: (v) => { vr.current = v; if (v) { v.muted = !sound; v.playbackRate = it.speed || 1; } },
    onLoadedMetadata: (e) => { e.target.currentTime = it.start; },
    onTimeUpdate: (e) => { const v = e.target; if (v.currentTime >= it.end - 0.05 || v.currentTime < it.start - 0.15) { v.currentTime = it.start; v.play().catch(() => {}); } },
  });
  const label = it.audioMode === 'video' ? (sound ? 'Suara asli (didengar)' : 'Suara asli') : it.audioMode === 'file' ? 'Audio .mp3' : '';
  return h('div', { className: 'stagewrap' }, h('div', { className: 'stage', ref: sref }, media,
    h('div', { className: 'cbox', style: { left: c.x * 100 + '%', top: c.y * 100 + '%', width: c.w * 100 + '%', height: c.h * 100 + '%' }, onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up },
      ['nw', 'ne', 'sw', 'se'].map((k) => h('b', { key: k, 'data-h': k, className: 'hd ' + k }))),
    label ? h('div', { className: 'badge' }, Ic('vol', 16), label) : null));
}

function Filmstrip({ it, onRange }) {
  const [fr, setFr] = useState([]), ref = useRef(null), drag = useRef(null);
  useEffect(() => {
    if (!it.dur) return undefined;
    let dead = false;
    (async () => {
      const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = it.url;
      await once(v, 'loadeddata');
      const hh = 56, ww = Math.max(24, Math.round((hh * (it.nw || 1)) / (it.nh || 1))), c = document.createElement('canvas'); c.width = ww; c.height = hh;
      const g = c.getContext('2d'), out = [];
      for (let k = 0; k < 8 && !dead; k++) { v.currentTime = Math.min(it.dur - 0.05, (it.dur * (k + 0.5)) / 8); await once(v, 'seeked'); g.drawImage(v, 0, 0, ww, hh); out.push(c.toDataURL('image/jpeg', 0.55)); setFr(out.slice()); }
    })().catch(() => {});
    return () => { dead = true; };
  }, [it.id, it.dur]);
  const d = it.dur || 1, sf = (it.start / d) * 100, ef = (it.end / d) * 100, MIN = Math.min(0.5, d / 2);
  const down = (e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = e.currentTarget.dataset.k; };
  const move = (e) => {
    if (!drag.current) return;
    const r = ref.current.getBoundingClientRect(), t = clamp((e.clientX - r.left) / r.width, 0, 1) * d;
    if (drag.current === 'a') onRange({ start: clamp(t, Math.max(0, it.end - MAXV), it.end - MIN), end: it.end });
    else onRange({ start: it.start, end: clamp(t, it.start + MIN, Math.min(d, it.start + MAXV)) });
  };
  const up = () => { drag.current = null; };
  return h('div', null,
    h('div', { className: 'row', style: { justifyContent: 'space-between', marginBottom: 8, fontWeight: 600, fontSize: 13 } }, h('span', { className: 'mut' }, 'Durasi'), h('span', { style: { color: 'var(--g)' } }, fmtT(it.start) + ' – ' + fmtT(it.end) + ' · ' + (it.end - it.start).toFixed(1) + ' dtk')),
    h('div', { className: 'strip', ref }, fr.length ? fr.map((s, i) => h('img', { key: i, src: s, alt: '' })) : [0, 1, 2, 3, 4, 5, 6, 7].map((i) => h('span', { key: i, style: { background: TINT[i % 4], opacity: 0.5 } })),
      h('div', { className: 'sh', style: { left: 0, width: sf + '%' } }), h('div', { className: 'sh', style: { right: 0, width: 100 - ef + '%' } }),
      h('div', { className: 'sel', style: { left: sf + '%', width: ef - sf + '%' } }),
      ['a', 'b'].map((k) => h('div', { key: k, className: 'hh', 'data-k': k, style: { left: (k === 'a' ? sf : ef) + '%' }, onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up }))),
    h('div', { className: 'mut small', style: { marginTop: 8 } }, 'Visual maksimal ' + MAXV + ' detik. Geser ujung kiri dan kanan.'));
}

function Editor(a) {
  const it = a.items[a.cur], [tool, setTool] = useState(a.initTool || 'crop'), [ratio, setRatio] = useState('Bebas'), [listen, setListen] = useState(false), [aurl, setAurl] = useState(null), [playing, setPlaying] = useState(false);
  const sref = useRef(null), aref = useRef(null), aud = it ? it.audio : null;
  useEffect(() => { if (!aud) { setAurl(null); return undefined; } const u = URL.createObjectURL(aud); setAurl(u); return () => URL.revokeObjectURL(u); }, [aud]);
  useEffect(() => {
    if (!aurl || !it || it.audioDur) return;
    const au = new Audio(); au.preload = 'metadata'; au.onloadedmetadata = () => { if (isFinite(au.duration)) a.upd(it.id, { audioDur: au.duration }); }; au.src = aurl;
  }, [aurl]);
  const stopAudio = () => { if (aref.current) { aref.current.pause(); aref.current = null; } setPlaying(false); };
  useEffect(() => stopAudio, [a.cur, tool]);
  if (!it) return h('div', { className: 'screen dark' });
  const V = it.kind === 'video', gif = it.file.type === 'image/gif', adur = it.audioDur || 0, ast = it.audioStart || 0;
  const tools = [['crop', 'Crop', 'crop']].concat(V && !gif ? [['dur', 'Durasi', 'clock'], ['fx', 'Efek', 'film']] : [], [['snd', 'Suara', 'vol'], ['del', 'Hapus', 'trash']]);
  const applyRatio = (name, r) => {
    setRatio(name);
    if (!r) { a.upd(it.id, { crop: null }); return; }
    const b = sref.current.getBoundingClientRect(), A = b.width / b.height; let w, hh;
    if (r >= A) { w = 1; hh = A / r; } else { hh = 1; w = r / A; }
    a.upd(it.id, { crop: { x: (1 - w) / 2, y: (1 - hh) / 2, w, h: hh } });
  };
  const playAudio = () => {
    if (playing) { stopAudio(); return; }
    const au = new Audio(aurl); au.onloadedmetadata = () => { au.currentTime = ast; au.play().catch(() => {}); };
    au.ontimeupdate = () => { if (au.currentTime >= ast + MAXA - 0.05) stopAudio(); }; au.onended = stopAudio; aref.current = au; setPlaying(true);
  };
  const modes = V && !gif ? [['video', 'Suara asli'], ['file', 'Audio .mp3'], ['none', 'Tanpa suara']] : [['none', 'Tanpa suara'], ['file', 'Audio .mp3']];
  const sw = (label, on, f) => h('div', { className: 'trow', key: label }, h('span', { style: { fontWeight: 600 } }, label), h('button', { className: 'sw' + (on ? ' on' : ''), role: 'switch', 'aria-checked': on, 'aria-label': label, onClick: f }, h('i')));
  const chipRow = (vals, cur, f, fmt) => h('div', { className: 'chips' }, vals.map((v) => h('button', { key: v, className: 'chip' + (cur === v ? ' on' : ''), onClick: () => f(v) }, fmt(v))));
  let panel;
  if (tool === 'crop') panel = h('div', { className: 'chips' }, [['Bebas', null], ['1:1', 1], ['4:5', 0.8], ['16:9', 16 / 9]].map(([n, r]) => h('button', { key: n, className: 'chip' + (ratio === n ? ' on' : ''), onClick: () => applyRatio(n, r) }, n)));
  else if (tool === 'dur' && V) panel = h(Filmstrip, { it, onRange: (r) => a.upd(it.id, r) });
  else if (tool === 'fx' && V) {
    const eff = ((Math.max(0, it.end - it.start) / (it.speed || 1)) * (it.boomerang ? 2 : 1) * (it.repeat || 1));
    panel = h('div', null, h('div', { className: 'mut small', style: { marginBottom: 6 } }, 'Kecepatan'), chipRow([0.5, 0.75, 1, 1.5, 2], it.speed || 1, (v) => a.upd(it.id, { speed: v }), (v) => v + '×'),
      sw('Putar balik', !!it.reverse, () => a.upd(it.id, { reverse: !it.reverse })), sw('Maju lalu mundur (boomerang)', !!it.boomerang, () => a.upd(it.id, { boomerang: !it.boomerang })),
      h('div', { className: 'mut small', style: { margin: '4px 0 6px' } }, 'Ulangi'), chipRow([1, 2, 3], it.repeat || 1, (v) => a.upd(it.id, { repeat: v }), (v) => v + '×'),
      h('div', { className: 'small', style: { marginTop: 10, color: eff > MAXV ? 'var(--amber)' : 'var(--mut)' } }, 'Durasi hasil ≈ ' + eff.toFixed(1) + ' dtk' + (eff > MAXV ? ' — akan dipotong ke ' + MAXV + ' dtk' : '') + '. Putar balik tidak terlihat di pratinjau ini.'));
  } else {
    const len = Math.max(0, Math.min(MAXA, (adur || ast + MAXA) - ast));
    panel = h('div', null,
      h('div', { className: 'seg' }, modes.map(([k, l]) => h('button', { key: k, className: it.audioMode === k ? 'on' : '', onClick: () => a.upd(it.id, { audioMode: k }) }, l))),
      it.audioMode === 'video' ? h('div', { style: { marginTop: 10 } }, h('button', { className: 'chip' + (listen ? ' on' : ''), style: { display: 'inline-flex', alignItems: 'center', gap: 8 }, onClick: () => setListen(!listen) }, Ic(listen ? 'stop' : 'play', 18), listen ? 'Matikan suara pratinjau' : 'Dengarkan suaranya')) : null,
      it.audioMode === 'file' ? h('label', { className: 'btn sec', style: { marginTop: 10, height: 48 } }, it.audio ? it.audio.name : 'Pilih file .mp3',
        h('input', { type: 'file', accept: 'audio/*,.mp3', hidden: true, onChange: (e) => { const f = e.target.files[0]; if (f) a.upd(it.id, { audio: f, audioMode: 'file', audioStart: 0, audioDur: 0 }); } })) : null,
      it.audioMode === 'file' && it.audio ? h('div', { style: { marginTop: 12 } },
        h('div', { className: 'row', style: { justifyContent: 'space-between' } }, h('span', { className: 'small mut' }, 'Mulai dari ' + fmtT(ast)), h('span', { className: 'small', style: { color: 'var(--g)' } }, fmtT(ast) + ' – ' + fmtT(ast + len) + ' · ' + len.toFixed(1) + ' dtk')),
        adur ? h('input', { type: 'range', min: 0, max: Math.max(0, adur - 1), step: 0.1, value: Math.min(ast, Math.max(0, adur - 1)), 'aria-label': 'Titik mulai audio', style: { width: '100%' }, onChange: (e) => { stopAudio(); a.upd(it.id, { audioStart: Number(e.target.value) }); } }) : h('div', { className: 'mut small' }, 'Membaca audio…'),
        h('button', { className: 'chip' + (playing ? ' on' : ''), style: { display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 8 }, onClick: playAudio }, Ic(playing ? 'stop' : 'play', 18), playing ? 'Berhenti' : 'Putar bagian ini')) : null,
      h('div', { className: 'mut small', style: { marginTop: 8 } }, it.audioMode === 'file' ? 'Dipakai maksimal ' + MAXA + ' detik dari titik mulai.' : it.audioMode === 'video' ? 'Memakai suara dari video ini (mengikuti potongan dan efeknya).' : 'Terkirim sebagai stiker biasa.'));
  }
  const ei = estInfo(a.est[it.id]);
  return h('div', { className: 'screen dark' },
    Top({ t: 'Stiker ' + (a.cur + 1) + ' dari ' + a.items.length, s: V ? (gif ? 'GIF' : 'Video · ' + (it.end - it.start).toFixed(1) + ' dtk') : 'Foto', onBack: a.back, right: h('button', { className: 'link', style: { color: 'var(--g)' }, onClick: a.finishEdit }, 'Selesai') }),
    a.items.length > 1 ? h('div', { className: 'mini' }, a.items.map((x, i) => h('button', { key: x.id, className: i === a.cur ? 'on' : '', 'aria-label': 'Stiker ' + (i + 1), onClick: () => a.setCur(i) }, h(CropView, { it: x, box: 38 })))) : null,
    h(Stage, { key: it.id, it, sref, sound: listen && it.audioMode === 'video', onCrop: (c) => a.upd(it.id, { crop: c }) }),
    h('div', { className: 'row', style: { padding: '4px 16px', gap: 8, justifyContent: 'space-between' } }, h('div', { className: 'small', style: { color: ei.c, flex: 1 } }, ei.t),
      h('button', { className: 'chip', style: { height: 36, flex: 'none' }, disabled: a.estBusy === it.id, onClick: () => a.estimateItem(it.id) }, a.estBusy === it.id ? 'Mengecek…' : 'Cek ukuran')),
    h('div', { className: 'panel' }, panel),
    h('div', { className: 'tools' }, tools.map(([k, l, i]) => h('button', { key: k, className: tool === k ? 'on' : '', onClick: () => (k === 'del' ? a.remove(it.id) : setTool(k)) }, Ic(i, 24), l))));
}

/* ---------- pratinjau & tujuan ---------- */
function Avatar({ id, size }) {
  const [st, setSt] = useState({ url: null, ok: false }), ref = useRef(null);
  useEffect(() => {
    let dead = false, started = false, io = null;
    const run = () => { if (started) return; started = true; avatarUrl(id).then((u) => { if (!dead && u) setSt({ url: u, ok: false }); }); };
    if (typeof IntersectionObserver === 'function' && ref.current) { io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { run(); io.disconnect(); } }); io.observe(ref.current); } else run();
    return () => { dead = true; if (io) io.disconnect(); };
  }, [id]);
  return h('div', { ref, className: 'av' + (st.ok ? '' : ' sk'), style: { width: size || 44, height: size || 44, borderRadius: '50%', flex: 'none' } },
    st.url ? h('img', { src: st.url, alt: '', referrerPolicy: 'no-referrer', style: { opacity: st.ok ? 1 : 0 }, onLoad: () => setSt((s) => ({ ...s, ok: true })), onError: () => setSt({ url: null, ok: false }) }) : null);
}

function NumberPane({ a }) {
  let recents = []; try { recents = JSON.parse(LS.get('recents', '[]')); } catch { recents = []; }
  const [cc, setCc] = useState(LS.get('cc', '62')), [num, setNum] = useState(''), [st, setSt] = useState({ s: 'idle' });
  const digits = num.replace(/\D/g, '').replace(/^0+/, ''), full = cc + digits, okLen = full.length >= 8 && full.length <= 15;
  useEffect(() => {
    if (!okLen) { setSt({ s: 'idle' }); return undefined; }
    let dead = false; setSt({ s: 'check' });
    const t = setTimeout(async () => { try { const r = await api('/api/check?number=' + full); if (!dead) setSt(r.exists ? { s: 'ok', jid: r.jid } : { s: 'bad' }); } catch { if (!dead) setSt({ s: 'err' }); } }, 700);
    return () => { dead = true; clearTimeout(t); };
  }, [full]);
  const n = a.items.filter((i) => i.selected).length, label = '+' + cc + ' ' + digits;
  const send = () => {
    LS.set('recents', JSON.stringify([{ cc, num: digits }, ...recents.filter((r) => !(r.cc === cc && r.num === digits))].slice(0, 5))); LS.set('cc', cc);
    a.runSend({ id: st.jid || full + '@s.whatsapp.net', name: label });
  };
  let status = null;
  if (st.s === 'check') status = h('div', { className: 'card row', style: { gap: 12 } }, h('div', { className: 'sp' }), h('div', null, 'Memeriksa nomor…'));
  else if (st.s === 'ok') status = h('div', { className: 'card row', style: { gap: 12, background: 'var(--soft)' } }, h(Avatar, { id: st.jid, size: 44 }), h('div', { className: 'grow' }, h('div', { className: 'row', style: { gap: 6, fontWeight: 600, color: 'var(--gd)' } }, Ic('check', 18), 'Terdaftar di WhatsApp'), h('div', { className: 'mut small' }, label)));
  else if (st.s === 'bad') status = h('div', { className: 'card', style: { background: 'var(--redbg)', color: 'var(--redtx)' } }, h('b', null, 'Nomor ini tidak terdaftar di WhatsApp'), h('div', { className: 'small', style: { marginTop: 2 } }, 'Periksa kode negara dan pastikan tidak diawali angka 0.'));
  else if (st.s === 'err') status = h('div', { className: 'warnc' }, 'Tidak bisa memeriksa nomor sekarang. Kamu tetap bisa mencoba mengirim.');
  const can = (st.s === 'ok' || st.s === 'err') && n > 0;
  return h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 } },
    h('div', { className: 'row', style: { gap: 8, margin: '0 -8px 6px' } }, h('button', { className: 'ibtn', style: { background: 'var(--bg)' }, 'aria-label': 'Kembali ke daftar', onClick: () => a.setSheetMode('list') }, Ic('back', 22)),
      h('div', null, h('h2', { style: { fontSize: 20 } }, 'Kirim ke nomor lain'), h('div', { className: 'mut small' }, n + ' stiker' + (oneLine(a.pack) ? ' · ' + oneLine(a.pack) : '')))),
    h('div', { style: { flex: 1, overflowY: 'auto', overscrollBehavior: 'contain' } },
      h('label', { className: 'lbl', htmlFor: 'nm', style: { marginTop: 10 } }, 'Nomor WhatsApp'),
      h('div', { className: 'row', style: { gap: 8, alignItems: 'flex-start' } },
        h('select', { className: 'field sel', 'aria-label': 'Kode negara', value: cc, onChange: (e) => setCc(e.target.value), style: { marginBottom: 0 } }, CODES.map(([c, nm]) => h('option', { key: c, value: c }, '+' + c + ' ' + nm))),
        h('input', { id: 'nm', className: 'field', type: 'tel', inputMode: 'numeric', placeholder: '812 3456 7890', value: num, onChange: (e) => setNum(e.target.value), style: { flex: 1, minWidth: 0, marginBottom: 0 } })),
      h('div', { className: 'mut', style: { fontSize: 12, margin: '6px 2px 12px' } }, 'Tulis tanpa angka 0 di depan. Kode negara dipilih di kiri.'), status,
      recents.length ? h('div', null, h('div', { className: 'cap' }, 'Terakhir dipakai'), h('div', { className: 'chips' }, recents.map((r) => h('button', { key: r.cc + r.num, className: 'chip', onClick: () => { setCc(r.cc); setNum(r.num); } }, '+' + r.cc + ' ' + r.num)))) : null),
    Btn({ onClick: send, disabled: !can, children: st.s === 'ok' || st.s === 'err' ? 'Kirim ' + n + ' stiker ke ' + label : 'Kirim ' + n + ' stiker' }));
}

function Sheet(a) {
  const q = a.q.trim().toLowerCase(), digits = q.replace(/\D/g, ''), n = a.items.filter((i) => i.selected).length;
  if (a.sheetMode === 'number') return h('div', null, h('div', { className: 'ov', onClick: a.closeSheet }), h('div', { className: 'sheet' }, h('div', { className: 'grab' }), h(NumberPane, { a })));
  const list = (a.chats || []).filter((c) => (a.tab === 'all' || c.type === (a.tab === 'group' ? 'group' : 'chat')) && (!q || c.name.toLowerCase().includes(q) || c.id.includes(q)));
  const manual = digits.length >= 8 && !(a.chats || []).some((c) => c.id.startsWith(digits));
  const row = (id, name, sub, key) => h('button', { className: 'crow', key, onClick: () => a.setDest({ id, name }) },
    h(Avatar, { id, size: 44 }), h('div', { className: 'grow' }, h('div', { style: { fontWeight: 600 } }, name), h('div', { className: 'mut small' }, sub)),
    h('div', { className: 'rd' + (a.dest && a.dest.id === id ? ' on' : '') }, a.dest && a.dest.id === id ? Ic('check', 16) : null));
  const skel = (i) => h('div', { className: 'crow', key: 'sk' + i }, h('div', { className: 'av sk', style: { width: 44, height: 44, borderRadius: '50%' } }),
    h('div', { className: 'grow' }, h('div', { className: 'sk', style: { height: 14, width: '55%', borderRadius: 7 } }), h('div', { className: 'sk', style: { height: 11, width: '35%', borderRadius: 6, marginTop: 8 } })));
  return h('div', null, h('div', { className: 'ov', onClick: a.closeSheet }), h('div', { className: 'sheet' }, h('div', { className: 'grab' }),
    h('h2', { style: { fontSize: 22 } }, 'Kirim ke'), h('div', { className: 'mut small', style: { margin: '2px 0 12px' } }, n + ' stiker' + (oneLine(a.pack) ? ' · ' + oneLine(a.pack) : '')),
    h('input', { className: 'field', style: { borderRadius: 26, marginBottom: 10 }, placeholder: 'Cari chat atau grup', value: a.q, onChange: (e) => a.setQ(e.target.value), 'aria-label': 'Cari' }),
    h('button', { className: 'crow', style: { background: 'var(--soft)', borderRadius: 18, padding: '0 14px', minHeight: 64, marginBottom: 8 }, onClick: () => a.setSheetMode('number') },
      h('span', { className: 'ico', style: { background: 'var(--card)', borderRadius: 20, width: 40, height: 40 } }, Ic('dial', 20)), h('span', { className: 'grow' }, h('span', { style: { display: 'block', fontWeight: 600 } }, 'Ketik nomor sendiri'), h('span', { className: 'mut small', style: { display: 'block' } }, 'Kirim ke nomor yang belum ada di daftar chat')), Ic('chev', 18)),
    h('div', { className: 'row', style: { gap: 8, marginBottom: 6 } }, [['all', 'Semua'], ['group', 'Grup'], ['chat', 'Pribadi']].map(([k, l]) => h('button', { key: k, className: 'chip' + (a.tab === k ? ' on' : ''), style: { height: 40 }, onClick: () => a.setTab(k) }, l))),
    h('div', { style: { flex: 1, overflowY: 'auto', overscrollBehavior: 'contain' } },
      a.chats === null ? [0, 1, 2, 3, 4].map(skel) : null,
      manual ? row(digits + '@s.whatsapp.net', '+' + digits, 'Kirim ke nomor ini (harus punya WhatsApp)', 'manual') : null,
      list.slice(0, 80).map((c) => row(c.id, c.name, c.type === 'group' ? 'Grup' : 'Chat pribadi', c.id)),
      a.chats && !list.length && !manual ? h('div', { className: 'mut', style: { padding: 16 } }, 'Tidak ada yang cocok. Pakai "Ketik nomor sendiri" untuk nomor lain.') : null),
    Btn({ onClick: () => a.runSend(), disabled: !a.dest || !n, children: a.dest ? 'Kirim ' + n + ' stiker ke ' + a.dest.name : 'Pilih tujuan' })));
}

const Fields = (a) => h('div', { className: 'card' },
  h('label', { className: 'lbl', htmlFor: 'pk' }, 'Nama paket (opsional)'), h('textarea', { id: 'pk', className: 'field area', rows: 2, placeholder: 'Boleh dikosongkan', value: a.pack, onChange: (e) => a.setPack(e.target.value) }),
  h('label', { className: 'lbl', htmlFor: 'au' }, 'Nama pembuat (opsional)'), h('textarea', { id: 'au', className: 'field area', style: { marginBottom: 0 }, rows: 2, placeholder: 'Boleh dikosongkan', value: a.author, onChange: (e) => a.setAuthor(e.target.value) }),
  h('div', { className: 'mut small', style: { marginTop: 8 } }, 'Tekan Enter untuk pindah baris. Kolom yang kosong tidak ditulis di stiker.'));

const ItemActions = (a, it) => {
  const i = a.items.indexOf(it), last = i === a.items.length - 1;
  return h('div', { className: 'row', style: { gap: 8, marginTop: 4 } },
    h('button', { className: 'ibtn sm', 'aria-label': 'Geser ke kiri', disabled: i <= 0, onClick: () => a.moveItem(it.id, -1) }, Ic('back', 20)),
    h('button', { className: 'ibtn sm', 'aria-label': 'Geser ke kanan', disabled: last, onClick: () => a.moveItem(it.id, 1) }, Ic('chev', 20)),
    h('button', { className: 'chip', style: { display: 'inline-flex', alignItems: 'center', gap: 6, height: 40 }, onClick: () => a.dupItem(it.id) }, Ic('copy', 18), 'Duplikat stiker'));
};
const SizeCard = (a, sel) => h('div', { className: 'card' },
  sel.map((it, n) => { const e = estInfo(a.est[it.id]); return h('div', { key: it.id, style: { padding: '6px 0', borderBottom: n < sel.length - 1 ? '1px solid var(--ln)' : 0 } }, h('b', { style: { fontSize: 14 } }, 'Stiker ' + (a.items.indexOf(it) + 1) + ' · ' + (it.kind === 'video' ? 'Video' : 'Foto')), h('div', { className: 'small', style: { color: e.c } }, a.estBusy === it.id ? 'Mengecek…' : e.t)); }),
  h('div', { style: { marginTop: 10 } }, Btn({ k: 'sec', disabled: a.estBusy !== null && a.estBusy !== undefined, onClick: a.estimateAll, children: 'Cek ukuran semua' })));

function Preview(a) {
  const sel = a.items.filter((i) => i.selected), f = a.items[a.focus] || sel[0] || a.items[0];
  if (!f) return h('div', { className: 'screen' });
  const snd = f.audioMode !== 'none', dur = f.kind === 'video' && f.dur ? Math.min(MAXV, f.end - f.start) : 0;
  return h('div', { className: 'screen' },
    Top({ t: 'Pratinjau', s: [oneLine(a.pack), oneLine(a.author)].filter(Boolean).join(' · ') || 'Nama paket & pembuat opsional', onBack: a.back, right: h('b', { style: { fontSize: 13, color: 'var(--gd)' } }, sel.length + ' dipilih') }),
    h('div', { className: 'scroll' },
      h('div', { className: 'cb' }, h(CropView, { it: f, box: 160, r: 24 }), h('div', { className: 'badge', style: { background: '#0A1F12' } }, Ic('vol', 16), (dur ? dur.toFixed(0) + ' dtk · ' : '') + (snd ? 'bersuara' : 'tanpa suara'))),
      h('div', { className: 'cap' }, 'Begini tampilannya di chat'),
      h('div', { className: 'bub' }, h('div', { className: 'in' }, 'Kirim stikernya dong'), h('div', { className: 'out' }, h(CropView, { it: f, box: 96, r: 14 }))),
      h('div', { className: 'cap' }, 'Detail paket'),
      Fields(a),
      h('div', { className: 'cap' }, 'Stiker'),
      h('div', { className: 'row', style: { gap: 12, overflowX: 'auto', padding: '6px 6px 10px' } },
        a.items.map((it, i) => h('div', { key: it.id, style: { position: 'relative', flex: 'none' } },
          h('button', { className: 'th' + (it === f ? ' on' : ''), 'aria-label': 'Lihat stiker ' + (i + 1), onClick: () => a.setFocus(i) }, h(CropView, { it, box: 66, r: 14 })),
          h('button', { className: 'chk' + (it.selected ? ' on' : ''), 'aria-label': it.selected ? 'Batal pilih' : 'Pilih', onClick: () => a.upd(it.id, { selected: !it.selected }) }, it.selected ? Ic('check', 14) : null))),
        h('button', { className: 'th', 'aria-label': 'Tambah file', onClick: a.pickFiles, style: { background: 'var(--chip)', borderRadius: 18, color: 'var(--ink)', display: 'flex', alignItems: 'center', justifyContent: 'center' } }, Ic('plus', 24))),
      ItemActions(a, f), h('div', { className: 'cap' }, 'Ukuran hasil'), SizeCard(a, sel),
      h('div', { style: { marginTop: 12 } }, Btn({ k: 'sec', onClick: () => { a.setCur(a.items.indexOf(f)); a.go('editor'); }, children: 'Edit crop, efek & suara stiker ini' }))),
    h('div', { className: 'foot' }, Btn({ onClick: a.openSheet, disabled: !sel.length, children: 'Pilih tujuan (' + sel.length + ')' })),
    a.sheet ? Sheet(a) : null);
}

/* ---------- kirim ---------- */
function Sending(a) {
  const rows = a.send ? a.send.rows : [], fin = rows.filter((r) => ['ok', 'err', 'skip'].includes(r.st)).length, total = rows.length || 1, C = 2 * Math.PI * 72;
  const icon = (r) => (r.st === 'ok' ? h('div', { className: 'ok' }, Ic('check', 16)) : r.st === 'err' ? h('div', { className: 'er' }, '!') : r.st === 'run' ? h('div', { className: 'sp' }) : h('div', { className: 'wt' }));
  const txt = { wait: 'Menunggu', run: 'Memproses & mengirim…', ok: 'Terkirim', err: 'Gagal', skip: 'Dibatalkan' };
  return h('div', { className: 'screen' }, h('div', { className: 'scroll', style: { paddingTop: 36, textAlign: 'center' } },
    h('div', { style: { position: 'relative', width: 170, height: 170, margin: '0 auto' } },
      h('svg', { width: 170, height: 170, viewBox: '0 0 170 170', style: { transform: 'rotate(-90deg)' }, 'aria-hidden': true }, h('circle', { cx: 85, cy: 85, r: 72, fill: 'none', stroke: 'var(--ln)', strokeWidth: 12 }), h('circle', { cx: 85, cy: 85, r: 72, fill: 'none', stroke: 'var(--gd)', strokeWidth: 12, strokeLinecap: 'round', strokeDasharray: (C * fin) / total + ' ' + C, style: { transition: 'stroke-dasharray .4s' } })),
      h('div', { style: { position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' } }, h('div', { className: 'sora', style: { fontSize: 40 } }, fin + '/' + rows.length), h('div', { className: 'mut small' }, 'stiker'))),
    h('h2', { style: { fontSize: 22, marginTop: 20 } }, 'Mengirim…'), h('div', { className: 'mut', style: { marginTop: 4 } }, 'Ke ' + (a.dest ? a.dest.name : '')),
    h('div', { style: { textAlign: 'left', marginTop: 28 } }, rows.map((r, i) => h('div', { className: 'srow', key: i }, icon(r), h('div', { className: 'grow' }, h('div', { style: { fontWeight: 600 } }, 'Stiker ' + (i + 1) + ' · ' + (r.kind === 'video' ? 'Video' : 'Foto')), h('div', { className: 'mut small' }, r.st === 'err' ? r.msg : txt[r.st])))))),
    h('div', { className: 'foot', style: { textAlign: 'center' } }, h('div', { className: 'mut small' }, 'Biarkan aplikasi terbuka sampai selesai'), Btn({ k: 'sec', onClick: a.cancelSend, children: 'Batalkan sisa' })));
}

function Done(a) {
  const rows = a.send ? a.send.rows : [], ok = rows.filter((r) => r.st === 'ok'), bad = rows.filter((r) => r.st === 'err'), snd = ok.filter((r) => r.sound).length;
  const title = bad.length ? (ok.length ? 'Selesai sebagian' : 'Gagal terkirim') : 'Terkirim';
  return h('div', { className: 'screen' }, h('div', { className: 'scroll', style: { display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 40 } },
    h('div', { className: 'big', style: bad.length && !ok.length ? { background: '#C62828', color: '#fff' } : null }, bad.length && !ok.length ? h('span', { className: 'sora', style: { fontSize: 56 } }, '!') : Ic('check', 60)),
    h('h1', { style: { fontSize: 32, margin: '24px 0 8px' } }, title), h('div', { className: 'mut', style: { textAlign: 'center' } }, ok.length + ' stiker sampai di ' + (a.dest ? a.dest.name : '')),
    h('div', { className: 'card', style: { width: '100%', marginTop: 24 } },
      h('div', { className: 'sr' }, h('span', { className: 'mut' }, 'Paket'), h('b', null, [oneLine(a.pack), oneLine(a.author)].filter(Boolean).join(' · ') || 'Tanpa nama')),
      h('div', { className: 'sr' }, h('span', { className: 'mut' }, 'Jenis'), h('b', null, snd + ' bersuara · ' + (ok.length - snd) + ' biasa'))),
    bad.length ? h('div', { className: 'warnc', style: { width: '100%' } }, h('b', null, bad.length + ' gagal. '), bad.slice(0, 3).map((r, i) => h('div', { key: i, style: { marginTop: 6, wordBreak: 'break-word' } }, r.msg))) : null),
    h('div', { className: 'foot' }, Btn({ onClick: a.finish, children: 'Selesai' }), Btn({ k: 'sec', onClick: a.again, children: 'Kirim ke chat lain' })));
}

function PackEdit(a) {
  const [arm, setArm] = useState(false);
  return h('div', { className: 'screen' },
    Top({ t: 'Edit paket', s: a.items.length + ' stiker', onBack: a.backEdit, right: h('button', { className: 'link', onClick: a.savePack }, 'Simpan') }),
    h('div', { className: 'scroll' }, Fields(a), h('div', { className: 'cap' }, 'Stiker (urutan = urutan kirim)'),
      h('div', { className: 'g2' }, a.items.map((it, i) => h('div', { key: it.id, className: 'card', style: { padding: 10 } },
        h('button', { className: 'pk', 'aria-label': 'Edit stiker ' + (i + 1), onClick: () => { a.setCur(i); a.go('editor'); } }, h(CropView, { it, box: 110, r: 14 })),
        h('div', { className: 'mut small', style: { margin: '8px 2px 6px' } }, (i + 1) + '. ' + (it.kind === 'video' ? 'Video' : 'Foto') + ' · ' + (it.audioMode === 'none' ? 'tanpa suara' : 'bersuara')),
        h('div', { className: 'row', style: { gap: 6 } },
          h('button', { className: 'ibtn sm', 'aria-label': 'Geser ke kiri', disabled: i === 0, onClick: () => a.moveItem(it.id, -1) }, Ic('back', 18)),
          h('button', { className: 'ibtn sm', 'aria-label': 'Geser ke kanan', disabled: i === a.items.length - 1, onClick: () => a.moveItem(it.id, 1) }, Ic('chev', 18)),
          h('button', { className: 'ibtn sm', 'aria-label': 'Duplikat stiker', onClick: () => a.dupItem(it.id) }, Ic('copy', 18))),
        h('div', { className: 'row', style: { gap: 6, marginTop: 6 } },
          h('button', { className: 'btn sec sbtn', style: { height: 40 }, onClick: () => { a.setCur(i); a.go('editor'); } }, 'Edit'),
          h('label', { className: 'ibtn sm', 'aria-label': 'Ganti file' }, Ic('image', 18), h('input', { type: 'file', accept: 'image/*,video/*', hidden: true, onChange: (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) a.replaceFile(it.id, f); } })),
          h('button', { className: 'ibtn sm', 'aria-label': 'Hapus stiker', onClick: () => a.remove(it.id) }, Ic('trash', 18))))),
        h('button', { className: 'card', style: { border: '2px dashed var(--ln)', background: 'transparent', color: 'var(--gd)', fontWeight: 600, minHeight: 180 }, onClick: a.pickFiles }, Ic('plus', 28), h('div', null, 'Tambah media'))),
      h('div', { style: { marginTop: 24, display: 'flex', flexDirection: 'column', gap: 10 } },
        Btn({ k: 'sec', onClick: a.duplicatePack, children: 'Duplikat paket' }),
        Btn({ k: 'sec', onClick: () => (arm ? a.deletePack() : setArm(true)), children: arm ? 'Yakin hapus paket ini?' : 'Hapus paket' }))),
    h('div', { className: 'foot' }, Btn({ onClick: a.savePack, children: 'Simpan' })));
}

const HELP = [
  { t: 'Cara kerja stiker bersuara', p: ['Stiker bersuara adalah stiker (foto atau video pendek) yang membawa audio. StikerCuy membuat stikernya dan audionya, lalu mengirim keduanya sebagai satu pesan ke chat atau grup yang kamu pilih.', 'Visual maksimal 8 detik dan audio dipakai maksimal 10 detik. Kalau WhatsApp penerima belum mendukung stiker bersuara, kemungkinan suaranya tidak terputar.'] },
  { t: 'Langkah cepat', p: ['1. Tautkan nomor WhatsApp (kode pairing atau QR).', '2. Pilih foto atau video.', '3. Atur crop, durasi, efek, dan suara.', '4. Lihat pratinjau, isi nama paket dan pembuat (boleh dikosongkan), lalu cek ukuran.', '5. Pilih chat atau grup, lalu kirim. Paketnya tersimpan di beranda: "Pakai lagi" mengirimnya ke chat lain tanpa upload ulang, "Edit" untuk mengubahnya.'] },
  { t: 'Tips supaya tidak diblokir', p: ['• Pakai nomor cadangan, bukan nomor utama.', '• Jangan mengirim terlalu banyak stiker dalam waktu singkat. Mulai dengan sedikit.', '• Hindari mengirim ke banyak orang yang tidak mengenalmu atau tidak mengharapkan pesan.', '• Jangan menautkan dan memutus tautan berulang kali dalam waktu dekat.', '• Kalau WhatsApp menolak atau memutus tautan, berhenti dulu beberapa jam sebelum mencoba lagi.', 'Cara ini tidak resmi, jadi tidak ada jaminan akunmu aman.'] },
  { t: 'Masalah yang sering muncul', qa: [
    ['Kode pairing gagal', 'Minta kode baru dan ketik kode yang sedang tampil, karena kode bisa berganti sendiri. Pastikan perangkat tertaut belum penuh (maksimal 4). Setelah dilogout, tunggu beberapa jam.'],
    ['Tidak bisa kirim ke diri sendiri', 'WhatsApp kadang menolak pengiriman ke chat diri sendiri lewat cara tidak resmi. StikerCuy otomatis mencoba alamat alternatif; kalau tetap gagal, kirim ke grup atau nomor lain.'],
    ['Perangkat dilogout dari WhatsApp', 'Itu keputusan WhatsApp. Tunggu beberapa jam, hapus data aplikasi bila perlu, lalu tautkan ulang dengan nomor cadangan.'],
    ['Stiker terkirim tanpa suara', 'Pastikan videonya punya suara atau pilih audio .mp3. Kalau muncul peringatan "terkirim sebagai stiker biasa", buka Pengaturan → Diagnostik → Lihat log. Penerima juga perlu WhatsApp yang mendukung stiker bersuara.'],
    ['Stiker gagal terkirim atau terlalu besar', 'Pakai "Cek ukuran". Persingkat durasi, crop bagian yang penting, kurangi kecepatan atau ulangan, atau pilih video yang tidak terlalu ramai.'],
    ['Chat tidak muncul di daftar', 'Grup selalu muncul. Chat pribadi hanya yang dikenali sejak login. Ketik nomor lengkap dengan kode negara untuk mengirim ke nomor tertentu.'],
    ['Pengiriman berhenti saat layar mati', 'Izinkan notifikasi untuk StikerCuy dan matikan penghematan baterai untuk aplikasi ini. Saat mengirim, StikerCuy menampilkan notifikasi "Mengirim 2/3" supaya Android tidak mematikannya.'],
    ['Paket hilang', 'Paket tersimpan di HP. Menghapus data aplikasi menghapusnya juga.'],
  ] },
  { t: 'Butuh bantuan lain?', p: ['Hubungi IAN STUDIO LOCALIZE lewat Saluran WhatsApp atau TikTok di menu Tentang.'] },
];
function Help(a) {
  const [open, setOpen] = useState(a.initOpen === undefined ? 0 : a.initOpen);
  return h('div', { className: 'screen' }, Top({ t: 'Bantuan', s: 'Tutorial & tanya jawab', onBack: a.back }), h('div', { className: 'scroll' },
    HELP.map((s, i) => h('div', { className: 'card', key: s.t, style: { marginBottom: 10, padding: 0 } },
      h('button', { className: 'sr', style: { padding: '0 16px', minHeight: 56, border: 0 }, 'aria-expanded': open === i, onClick: () => setOpen(open === i ? -1 : i) }, h('b', null, s.t), h('span', { style: { transform: open === i ? 'rotate(90deg)' : 'none', transition: 'transform .2s', display: 'flex' } }, Ic('chev', 18))),
      open === i ? h('div', { style: { padding: '0 16px 16px', fontSize: 14, lineHeight: '21px' } },
        (s.p || []).map((x, k) => h('p', { key: k, style: { margin: '0 0 8px' } }, x)),
        (s.qa || []).map(([q, ans]) => h('div', { key: q, style: { marginBottom: 12 } }, h('b', null, q), h('div', { className: 'mut' }, ans)))) : null))));
}

/* ---------- pengaturan, tentang, diagnostik ---------- */
function Settings(a) {
  const ok = a.link.state === 'connected', [arm, setArm] = useState(false), names = { auto: 'Otomatis', light: 'Terang', dark: 'Gelap' };
  const row = (t, right, f) => h('button', { className: 'sr', key: t, onClick: f }, h('b', null, t), right);
  const chevv = (v) => h('span', { className: 'row mut small', style: { gap: 6 } }, v, Ic('chev', 18));
  return h('div', { className: 'screen' }, h('div', { className: 'scroll', style: { paddingTop: 16 } }, h('h1', { style: { fontSize: 30, marginBottom: 20 } }, 'Pengaturan'),
    h('div', { className: 'card row', style: { gap: 14 } }, h('img', { src: '/logo.png', width: 48, height: 48, style: { borderRadius: 24 }, alt: '' }),
      h('div', { className: 'grow' }, h('div', { style: { fontWeight: 600 } }, ok ? 'WhatsApp tertaut' : 'Belum tertaut'), h('div', { className: 'mut small' }, ok && a.link.me ? '+' + String(a.link.me).split(/[:@]/)[0] : 'Tautkan untuk mulai')),
      ok ? h('button', { className: 'btn sec', style: { width: 'auto', height: 44, padding: '0 14px', fontSize: 13, borderRadius: 14 }, onClick: () => (arm ? a.logout() : setArm(true)) }, arm ? 'Yakin?' : 'Putuskan')
        : h('button', { className: 'btn sec', style: { width: 'auto', height: 44, padding: '0 14px', fontSize: 13, borderRadius: 14 }, onClick: () => a.go('link') }, 'Tautkan')),
    h('div', { className: 'cap' }, 'Tampilan'), h('div', { className: 'card', style: { padding: '0 18px' } },
      row('Tema', chevv(names[a.theme]), a.cycleTheme),
      h('div', { className: 'sr', key: 'h' }, h('b', null, 'Getar saat memilih'), h('button', { className: 'sw' + (a.haptic ? ' on' : ''), role: 'switch', 'aria-checked': a.haptic, 'aria-label': 'Getar saat memilih', onClick: a.toggleHaptic }, h('i')))),
    h('div', { className: 'cap' }, 'Lanjutan'), h('div', { className: 'card', style: { padding: '0 18px' } },
      row('Tutorial menautkan', chevv('3 langkah'), () => a.go('tutorial')), row('Bantuan & tutorial', chevv('Cara pakai, tips, masalah'), () => a.go('help')), row('Cek pembaruan', chevv(a.rel && a.rel.newer ? 'Tersedia' : verLabel(a.ver)), () => a.go('update')), row('Diagnostik', chevv('Tes ffmpeg & log'), () => a.go('diag')), row('Risiko akun', chevv('Baca'), () => a.go('risk')), row('Tentang', chevv(verLabel(a.ver)), () => a.go('about')))),
    Nav({ on: 2, a }));
}

function About(a) {
  const lib = (n, l) => h('div', { className: 'sr', key: n, style: { minHeight: 44 } }, h('b', null, n), h('span', { className: 'mut small' }, l));
  const lk = (i, t, v, href) => h('a', { className: 'lrow', key: t, href, rel: 'noopener' }, h('div', { className: 'ico' }, Ic(i, 20)), h('div', { className: 'grow' }, h('div', { style: { fontWeight: 600 } }, t), h('div', { className: 'mut small' }, v)), Ic('chev', 18));
  return h('div', { className: 'screen' }, Top({ t: 'Tentang', s: 'StikerCuy', onBack: a.back }), h('div', { className: 'scroll' },
    h('div', { className: 'col', style: { alignItems: 'center', padding: '12px 0 8px', textAlign: 'center' } }, h('img', { src: '/logo.png', className: 'logo', style: { width: 96, height: 96, borderRadius: 28 }, alt: '' }),
      h('h1', { style: { fontSize: 26, marginTop: 16 } }, 'StikerCuy'), h('div', { className: 'pill', style: { marginTop: 8 } }, verLabel(a.ver)),
      h('div', { className: 'mut', style: { marginTop: 14, maxWidth: 300 } }, 'Buat stiker bersuara dan kirim langsung ke chat atau grup WhatsApp pilihanmu.')),
    h('div', { className: 'cap' }, 'Tentang aplikasi'), h('div', { className: 'card', style: { fontSize: 14, lineHeight: '22px' } }, 'StikerCuy mengubah foto, video, dan audio menjadi stiker, lalu mengirimnya langsung ke chat atau grup yang kamu pilih, tanpa perlu membuat paket stiker. Semua diproses di HP kamu. Paket yang kamu simpan tetap di HP dan bisa dihapus kapan saja; file sementara dihapus setelah terkirim.'),
    h('div', { className: 'cap' }, 'Dibuat oleh'), h('div', { className: 'card' },
      h('div', { className: 'row', style: { gap: 14, paddingBottom: 12 } }, h('img', { src: '/ian-studio.jpg', className: 'ian', style: { width: 64, height: 64, borderRadius: 20 }, alt: 'Logo ' + TEAM }), h('div', null, h('div', { className: 'sora', style: { fontSize: 17 } }, TEAM), h('div', { className: 'mut small' }, 'Pembuat & pengembang'))),
      lk('link', 'TikTok', '@ian_officialian', 'https://www.tiktok.com/@ian_officialian'), lk('link', 'GitHub', 'Roichan-cloud', 'https://github.com/Roichan-cloud'),
      lk('send', 'Saluran WhatsApp', 'Ikuti kabar dan pembaruan', 'https://whatsapp.com/channel/0029VbD7gCb11ulO7nHLOy11')),
    h('div', { className: 'cap' }, 'Bantuan'), h('div', { className: 'card', style: { padding: '0 18px' } }, h('button', { className: 'sr', onClick: () => a.go('risk') }, h('b', null, 'Risiko akun'), Ic('chev', 18))),
    h('div', { className: 'cap' }, 'Dibangun dengan'), h('div', { className: 'card', style: { padding: '0 18px' } }, lib('FFmpeg', 'LGPL 2.1+'), lib('libwebp', 'BSD'), lib('Opus', 'BSD'), lib('Baileys', 'MIT'), lib('Capacitor', 'MIT'), lib('nodejs-mobile', 'MIT'), lib('React', 'MIT')),
    h('div', { className: 'mut', style: { fontSize: 12, textAlign: 'center', marginTop: 22, lineHeight: '18px' } }, 'StikerCuy tidak berafiliasi dengan, didukung, atau disponsori oleh WhatsApp atau Meta. WhatsApp adalah merek dagang Meta Platforms, Inc.'),
    h('div', { style: { fontWeight: 600, fontSize: 12, textAlign: 'center', margin: '14px 0 8px' } }, '© 2026 ' + TEAM)));
}

function Diag(a) {
  const [txt, setTxt] = useState(''), [busy, setBusy] = useState(false);
  const run = async (p) => { setBusy(true); setTxt('Memuat…'); try { setTxt((await api(p)).text); } catch (e) { setTxt('Gagal: ' + e.message); } setBusy(false); };
  return h('div', { className: 'screen' }, Top({ t: 'Diagnostik', s: 'Untuk pengembang', onBack: a.back }), h('div', { className: 'scroll' },
    h('div', { className: 'row', style: { gap: 10 } }, Btn({ k: 'dk', disabled: busy, onClick: () => run('/api/diag'), children: 'Tes ffmpeg' }), Btn({ k: 'sec', disabled: busy, onClick: () => run('/api/logtext'), children: 'Lihat log' })),
    txt ? h('div', { className: 'pre' }, txt) : null));
}

function UpdatePanel({ a }) {
  const [st, setSt] = useState(a.initUp || { phase: 'idle' }), [msg, setMsg] = useState(''), [perm, setPerm] = useState(false), L = a.rel && a.rel.latest ? a.rel.latest : null;
  const mb = (n) => (n / 1048576).toFixed(1), pct = st.total ? Math.min(100, Math.round((st.received / st.total) * 100)) : 0;
  const install = async () => {
    try {
      const r = await api('/api/update/install', { method: 'POST' });
      if (r.ok) { setPerm(false); setMsg('Layar pemasangan Android terbuka. Ketuk "Perbarui", lalu buka StikerCuy lagi.'); }
      else if (r.needPermission) { setPerm(true); setMsg('Izinkan StikerCuy memasang aplikasi, lalu kembali ke sini dan ketuk "Pasang sekarang".'); }
      else setMsg(r.error || 'Gagal membuka pemasangan.');
    } catch (e) { setMsg(e.message); }
  };
  const start = async () => { setMsg(''); setPerm(false); try { setSt(await api('/api/update/start', { method: 'POST' })); } catch (e) { setMsg(e.message); } };
  const cancel = async () => { try { setSt(await api('/api/update/cancel', { method: 'POST' })); } catch { /* abaikan */ } };
  const openSettings = async () => { try { await api('/api/update/settings', { method: 'POST' }); } catch (e) { setMsg(e.message); } };
  useEffect(() => {
    if (!['downloading', 'verifying'].includes(st.phase)) return undefined;
    let dead = false; const t = setInterval(async () => { try { const s = await api('/api/update/status'); if (!dead) setSt(s); } catch { /* abaikan */ } }, 600);
    return () => { dead = true; clearInterval(t); };
  }, [st.phase]);
  useEffect(() => { if (st.phase === 'ready' && !perm) install(); }, [st.phase]);
  const gap = (x) => h('div', { style: { marginTop: 12 } }, x);
  let ctl;
  if (st.phase === 'unsupported') ctl = h('div', null, h('div', { className: 'warnc' }, 'Pemasangan otomatis hanya tersedia di aplikasi Android.'), L && L.apk ? gap(h('a', { className: 'btn pri', href: L.apk }, 'Unduh lewat browser')) : null);
  else if (st.phase === 'downloading' || st.phase === 'verifying') ctl = h('div', null,
    h('div', { className: 'row', style: { justifyContent: 'space-between', fontSize: 14, marginBottom: 8 } }, h('b', null, st.phase === 'verifying' ? 'Memeriksa file…' : 'Mengunduh…'), h('span', { className: 'mut' }, pct + '% · ' + mb(st.received) + (st.total ? ' / ' + mb(st.total) : '') + ' MB')),
    h('div', { className: 'pbar' }, h('i', { style: { width: pct + '%' } })), gap(Btn({ k: 'sec', onClick: cancel, children: 'Batal' })));
  else if (st.phase === 'ready' || st.phase === 'installing') ctl = h('div', null,
    msg ? h('div', { className: perm ? 'warnc' : 'card', style: { fontSize: 14 } }, msg) : h('div', { className: 'card row', style: { gap: 12 } }, h('div', { className: 'sp' }), h('div', null, 'Membuka pemasangan…')),
    perm ? gap(Btn({ k: 'sec', onClick: openSettings, children: 'Buka pengaturan izin' })) : null, gap(Btn({ onClick: install, children: 'Pasang sekarang' })));
  else ctl = h('div', null, st.error ? h('div', { className: 'warnc' }, st.error) : null, msg ? h('div', { className: 'warnc' }, msg) : null, gap(Btn({ onClick: start, children: st.error ? 'Coba lagi' : 'Perbarui sekarang' })));
  return h('div', null,
    L ? h('div', { className: 'card' }, h('div', { className: 'sora', style: { fontSize: 20 } }, 'Versi baru tersedia'),
      h('div', { className: 'mut small', style: { marginTop: 4 } }, L.name + (L.size ? ' · ' + Math.round(L.size / 1048576) + ' MB' : '')),
      L.notes ? h('div', { style: { marginTop: 12, fontSize: 14, whiteSpace: 'pre-wrap', lineHeight: '20px' } }, L.notes) : null) : null,
    h('div', { style: { height: 14 } }), ctl,
    st.phase === 'idle' || st.phase === 'error' ? h('div', { className: 'mut small', style: { marginTop: 14 } }, 'Setelah diunduh, Android meminta konfirmasi. Ketuk Perbarui; aplikasi menutup, lalu buka lagi. Data dan tautan WhatsApp tetap ada.') : null);
}

function ForceUpdate(a) {
  return h('div', { className: 'screen' }, h('div', { className: 'scroll', style: { paddingTop: 28 } },
    h('img', { src: '/logo.png', className: 'logo', style: { width: 72, height: 72, borderRadius: 20 }, alt: '' }),
    h('h1', { style: { fontSize: 28, margin: '18px 0 8px' } }, 'Pembaruan wajib'),
    h('div', { className: 'mut', style: { fontSize: 15, lineHeight: '22px', marginBottom: 16 } }, 'Versi StikerCuy yang kamu pakai (' + verLabel(a.ver) + ') sudah tidak bisa dipakai. Perbarui dulu untuk melanjutkan.'),
    h(UpdatePanel, { a })));
}

function Update(a) {
  useEffect(() => { if (!a.rel && !a.updBusy) a.checkUpdate(); }, []);
  const u = a.rel; let body;
  if (a.updBusy || !u) body = h('div', { className: 'card row', style: { gap: 14 } }, h('div', { className: 'sp' }), h('div', null, 'Memeriksa pembaruan…'));
  else if (u.error) body = h('div', { className: 'warnc' }, u.error);
  else if (u.newer) body = h(UpdatePanel, { a });
  else body = h('div', { className: 'card row', style: { gap: 14 } }, h('div', { className: 'ok' }, Ic('check', 16)), h('div', null, h('b', null, 'Sudah versi terbaru'), h('div', { className: 'mut small' }, verLabel(a.ver))));
  return h('div', { className: 'screen' }, Top({ t: 'Pembaruan', s: verLabel(a.ver), onBack: a.back }), h('div', { className: 'scroll' }, body),
    h('div', { className: 'foot' }, Btn({ k: 'sec', onClick: a.checkUpdate, disabled: a.updBusy, children: 'Periksa lagi' }),
      u && u.latest && u.latest.page ? h('a', { className: 'btn txt', href: u.latest.page }, 'Buka halaman rilis') : null));
}

/* ---------- aplikasi ---------- */
const WelcomeScreen = (a) => Welcome({ again: a.screen === 'risk', onOk: a.screen === 'risk' ? a.back : a.welcomed });
const SCREENS = { splash: Splash, welcome: WelcomeScreen, risk: WelcomeScreen, link: Link, home: Home, editor: Editor, preview: Preview, sending: Sending, done: Done, settings: Settings, about: About, diag: Diag, update: Update, packedit: PackEdit, help: Help, tutorial: Tutorial, forceupdate: ForceUpdate };

const loadMeta = (url, isV) => new Promise((res) => {
  const bad = { nw: 1, nh: 1, dur: 0 }, t = setTimeout(() => res(bad), 8000);
  if (isV) {
    const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true;
    v.onloadedmetadata = () => { clearTimeout(t); res({ nw: v.videoWidth || 1, nh: v.videoHeight || 1, dur: isFinite(v.duration) ? v.duration : 0 }); };
    v.onerror = () => { clearTimeout(t); res(bad); }; v.src = url;
  } else {
    const i = new Image(); i.onload = () => { clearTimeout(t); res({ nw: i.naturalWidth || 1, nh: i.naturalHeight || 1, dur: 0 }); };
    i.onerror = () => { clearTimeout(t); res(bad); }; i.src = url;
  }
});

function App() {
  const [screen, setScreen] = useState('splash'), [link, setLink] = useState({ state: 'idle' }), [linkOk, setLinkOk] = useState(false);
  const [items, setItems] = useState([]), [cur, setCur] = useState(0), [focus, setFocus] = useState(0);
  const [pack, setPackS] = useState(''), [author, setAuthorS] = useState(''), [packId, setPackId] = useState(null), [editMode, setEditMode] = useState(false), [packs, setPacks] = useState([]);
  const [theme, setTheme] = useState(LS.get('theme', 'auto')), [haptic, setHaptic] = useState(LS.get('haptic', '1') === '1');
  const [sheet, setSheet] = useState(false), [chats, setChats] = useState(null), [q, setQ] = useState(''), [tab, setTab] = useState('all'), [dest, setDest] = useState(null), [sheetMode, setSheetMode] = useState('list');
  const [est, setEst] = useState({}), [estBusy, setEstBusy] = useState(null), [send, setSend] = useState(null), [toastMsg, setToastMsg] = useState(''), [ver, setVer] = useState({ version: 'dev', build: 0 }), [rel, setRel] = useState(null), [updBusy, setUpdBusy] = useState(false), [relChecked, setRelChecked] = useState(false), [waited, setWaited] = useState(false);
  const forced = !!(rel && rel.newer && rel.mandatory !== false);
  const itemsRef = useRef(items), screenRef = useRef(screen), prevRef = useRef('home'), seq = useRef(0), fileRef = useRef(null), tt = useRef(0), sendRef = useRef({ running: false, cancel: false });
  const rootArm = useRef(0), lastCheck = useRef(0), dirty = useRef(false), armRef = useRef(false), resetRef = useRef(null), stack = useRef(['splash']), sheetRef = useRef(false), sheetModeRef = useRef('list'), exitTimer = useRef(0), handleBackRef = useRef(null);
  itemsRef.current = items; screenRef.current = screen; sheetRef.current = sheet; sheetModeRef.current = sheetMode;

  const toast = (m) => { setToastMsg(m); clearTimeout(tt.current); tt.current = setTimeout(() => setToastMsg(''), 3400); };
  const vib = () => { if (haptic && navigator.vibrate) { try { navigator.vibrate(12); } catch { /* abaikan */ } } };
  const go = (s, replace) => { prevRef.current = screenRef.current; if (replace) stack.current[stack.current.length - 1] = s; else stack.current.push(s); setScreen(s); };
  const goRoot = (s) => { prevRef.current = screenRef.current; stack.current = [s]; setScreen(s); };
  const closeSheet = () => { setSheet(false); setSheetMode('list'); if (screenRef.current === 'home' && itemsRef.current.length) resetRef.current(); };
  const handleBack = () => {
    const plan = backPlan({ sending: sendRef.current.running, sheet: sheetRef.current, sheetMode: sheetModeRef.current, screen: screenRef.current, dirty: dirty.current, armed: armRef.current, stack: stack.current, items: itemsRef.current.length });
    if (plan.kind === 'arm') { armRef.current = true; setTimeout(() => { armRef.current = false; }, 3500); }
    if (plan.toast && plan.kind !== 'root') toast(plan.toast);
    if (plan.kind === 'sheet-list') setSheetMode('list');
    else if (plan.kind === 'sheet-close') closeSheet();
    else if (plan.kind === 'pop' || plan.kind === 'home') { prevRef.current = screenRef.current; stack.current = plan.stack; if (plan.reset) resetRef.current(); setScreen(plan.screen); }
    return plan.kind;
  };
  handleBackRef.current = handleBack;
  const back = () => { if (handleBackRef.current() === 'root') toast('Tekan Back sekali lagi untuk keluar'); };
  const goTab = (n) => { if (n === screenRef.current) return; if (n === 'home') { if (stack.current[stack.current.length - 2] === 'home') handleBack(); else goRoot('home'); } else go(n); };
  const setPack = (v) => { dirty.current = true; setPackS(v); };
  const setAuthor = (v) => { dirty.current = true; setAuthorS(v); };
  const refreshPacks = () => DB.list().then(setPacks).catch(() => {});
  const resetWork = () => {
    itemsRef.current.forEach((i) => URL.revokeObjectURL(i.url)); itemsRef.current = [];
    setItems([]); setCur(0); setFocus(0); setDest(null); setSend(null); setPackId(null); setEditMode(false); setPackS(''); setAuthorS(''); dirty.current = false;
  };
  resetRef.current = resetWork;
  const dropEst = (id) => setEst((p) => { if (!(id in p)) return p; const n = { ...p }; delete n[id]; return n; });
  const upd = (id, patch) => { if ('selected' in patch) vib(); else { dirty.current = true; dropEst(id); } setItems((p) => p.map((i) => (i.id === id ? { ...i, ...patch } : i))); };
  const remove = (id) => {
    const it = itemsRef.current.find((i) => i.id === id); if (it) URL.revokeObjectURL(it.url);
    const rest = itemsRef.current.filter((i) => i.id !== id); dirty.current = true; setItems(rest); setCur((c) => clamp(c, 0, Math.max(0, rest.length - 1))); setFocus(0);
    if (!rest.length) go(editMode ? 'packedit' : 'home', true);
  };
  const makeItem = async (f) => {
    if (f.size > MAXMB * 1048576) { toast(f.name + ' lebih dari ' + MAXMB + ' MB.'); return null; }
    const gif = f.type === 'image/gif', vid = f.type.startsWith('video/') || gif;
    if (!vid && !f.type.startsWith('image/')) { toast(f.name + ' bukan foto atau video.'); return null; }
    const url = URL.createObjectURL(f), m = await loadMeta(url, f.type.startsWith('video/'));
    return { id: ++seq.current, file: f, kind: vid ? 'video' : 'image', url, nw: m.nw, nh: m.nh, dur: m.dur, start: 0, end: Math.min(m.dur, MAXV), crop: null, audioMode: vid && !gif ? 'video' : 'none', audio: null, audioStart: 0, audioDur: 0, speed: 1, reverse: false, boomerang: false, repeat: 1, selected: true };
  };
  const addFiles = async (fs) => {
    const out = []; for (const f of fs) { const it = await makeItem(f); if (it) out.push(it); }
    if (!out.length) return;
    const first = itemsRef.current.length; dirty.current = true; setItems((p) => [...p, ...out]); setCur(first); setFocus(first);
    if (screenRef.current === 'home') go('editor');
  };
  const replaceFile = async (id, f) => {
    const n = await makeItem(f); if (!n) return; const old = itemsRef.current.find((i) => i.id === id); if (old) URL.revokeObjectURL(old.url);
    dirty.current = true; dropEst(id); setItems((p) => p.map((i) => (i.id === id ? { ...n, id, selected: i.selected } : i)));
  };
  const moveItem = (id, dir) => {
    const i = itemsRef.current.findIndex((x) => x.id === id), j = i + dir; if (i < 0 || j < 0 || j >= itemsRef.current.length) return;
    const n = [...itemsRef.current]; [n[i], n[j]] = [n[j], n[i]]; itemsRef.current = n; dirty.current = true; setItems(n); setCur(j); setFocus(j);
  };
  const dupItem = (id) => {
    const i = itemsRef.current.findIndex((x) => x.id === id); if (i < 0) return;
    const src = itemsRef.current[i], cp = { ...src, id: ++seq.current, url: URL.createObjectURL(src.file), selected: true };
    const n = [...itemsRef.current]; n.splice(i + 1, 0, cp); itemsRef.current = n; dirty.current = true; setItems(n); setCur(i + 1); setFocus(i + 1); toast('Stiker digandakan');
  };
  const estimateItem = async (id) => {
    const it = itemsRef.current.find((x) => x.id === id); if (!it) return;
    setEstBusy(id);
    try { const r = await api('/api/estimate', { method: 'POST', body: itemForm(it) }); setEst((p) => ({ ...p, [id]: r })); }
    catch (e) { setEst((p) => ({ ...p, [id]: { ok: false, status: 'fail', message: e.message } })); }
    setEstBusy(null);
  };
  const estimateAll = async () => { for (const it of itemsRef.current.filter((x) => x.selected)) await estimateItem(it.id); };
  const pickFiles = () => { if (fileRef.current) fileRef.current.click(); };
  const newPack = () => { if (link.state !== 'connected') { go('link'); return; } resetWork(); pickFiles(); };
  const loadChats = async () => { try { setChats((await api('/api/chats')).chats); } catch (e) { setChats([]); toast(e.message); } };

  /* ---- paket tersimpan ---- */
  const persistPack = async (opts = {}) => {
    const its = opts.onlySelected ? itemsRef.current.filter((i) => i.selected) : itemsRef.current;
    if (!its.length) throw new Error('Paket kosong');
    const old = !opts.forceNew && packId ? await DB.get(packId) : null, id = packId && !opts.forceNew ? packId : 'p' + Date.now().toString(36), stamp = Date.now().toString(36), blobs = {};
    const metaItems = its.map((it, i) => {
      const vkey = id + ':' + stamp + ':' + i + ':v'; blobs[vkey] = it.file; let akey = null;
      if (it.audioMode === 'file' && it.audio) { akey = id + ':' + stamp + ':' + i + ':a'; blobs[akey] = it.audio; }
      return { kind: it.kind, type: it.file.type, fname: it.file.name, vkey, akey, aname: it.audio ? it.audio.name : '', audioMode: it.audioMode, audioStart: it.audioStart || 0, audioDur: it.audioDur || 0, speed: it.speed || 1, reverse: !!it.reverse, boomerang: !!it.boomerang, repeat: it.repeat || 1, nw: it.nw, nh: it.nh, dur: it.dur, start: it.start, end: it.end, crop: it.crop };
    });
    const thumbs = []; for (const it of its.slice(0, 4)) { const th = await thumbOf(it); if (th) thumbs.push(th); }
    const meta = { id, name: (opts.name !== undefined ? opts.name : pack).trim(), author: author.trim(), createdAt: old ? old.createdAt : Date.now(), updatedAt: Date.now(), dest: opts.dest || (old && old.dest) || null, thumbs, items: metaItems };
    await DB.save(meta, blobs, old); setPackId(id); dirty.current = false; refreshPacks(); return meta;
  };
  const loadItems = async (pk) => {
    const keys = pk.items.flatMap((i) => [i.vkey, i.akey]).filter(Boolean), bl = await DB.blobs(keys), map = {}; keys.forEach((k, n) => { map[k] = bl[n]; });
    const out = [];
    for (const i of pk.items) {
      const b = map[i.vkey]; if (!b) continue;
      const au = i.akey && map[i.akey] ? new File([map[i.akey]], i.aname || 'audio.mp3', { type: map[i.akey].type || 'audio/mpeg' }) : null;
      out.push({ id: ++seq.current, file: new File([b], i.fname, { type: i.type }), kind: i.kind, url: URL.createObjectURL(b), nw: i.nw, nh: i.nh, dur: i.dur, start: i.start, end: i.end, crop: i.crop, audioMode: i.audioMode === 'file' && !au ? 'none' : i.audioMode, audio: au, audioStart: i.audioStart || 0, audioDur: i.audioDur || 0, speed: i.speed || 1, reverse: !!i.reverse, boomerang: !!i.boomerang, repeat: i.repeat || 1, selected: true });
    }
    if (!out.length) throw new Error('file paket tidak ditemukan');
    return out;
  };
  const reuse = async (pk) => {
    if (link.state !== 'connected') { toast('Tautkan WhatsApp dulu.'); go('link'); return; }
    try {
      const its = await loadItems(pk); resetWork(); itemsRef.current = its; setItems(its); setPackS(pk.name); setAuthorS(pk.author); setPackId(pk.id); setDest(pk.dest || null); dirty.current = false;
      setSheetMode('list'); setSheet(true); loadChats();
    } catch (e) { toast('Gagal memuat paket: ' + e.message); }
  };
  const editPack = async (pk) => {
    try { const its = await loadItems(pk); resetWork(); itemsRef.current = its; setItems(its); setPackS(pk.name); setAuthorS(pk.author); setPackId(pk.id); setEditMode(true); dirty.current = false; go('packedit'); }
    catch (e) { toast('Gagal memuat paket: ' + e.message); }
  };
  const savePack = async () => {
    try { await persistPack(); toast('Paket tersimpan'); setTimeout(() => { resetWork(); goRoot('home'); }, 400); } catch (e) { toast('Gagal menyimpan: ' + e.message); }
  };
  const duplicatePack = async () => {
    const nm = pack.trim() ? pack.trim() + ' (salinan)' : '';
    try { await persistPack({ forceNew: true, name: nm }); setPackS(nm); toast('Paket digandakan. Kamu sekarang mengedit salinannya.'); } catch (e) { toast('Gagal menggandakan: ' + e.message); }
  };
  const deletePack = async () => { try { if (packId) await DB.del(packId); refreshPacks(); resetWork(); goRoot('home'); toast('Paket dihapus'); } catch (e) { toast('Gagal menghapus: ' + e.message); } };
  const backEdit = () => back();

  const openSheet = () => {
    const sel = items.filter((i) => i.selected);
    if (!sel.length) return toast('Pilih minimal satu stiker.');
    const failIdx = sel.findIndex((i) => est[i.id] && est[i.id].status === 'fail');
    if (failIdx >= 0) toast('Stiker ' + (items.indexOf(sel[failIdx]) + 1) + ' kemungkinan gagal: ' + (est[sel[failIdx].id].message || 'terlalu besar'));
    const bad = sel.find((i) => i.audioMode === 'file' && !i.audio);
    if (bad) { setCur(items.indexOf(bad)); go('editor'); return toast('Pilih file .mp3 untuk stiker ini atau matikan suaranya.'); }
    setSheetMode('list'); setSheet(true); loadChats(); return undefined;
  };
  const runSend = async (override) => {
    const d = override && override.id ? override : dest;
    const sel = itemsRef.current.filter((i) => i.selected);
    if (!sel.length || !d) return;
    setDest(d);
    const rows = sel.map((i) => ({ kind: i.kind, st: 'wait', msg: '', sound: false })), push = () => setSend({ rows: rows.map((r) => ({ ...r })) });
    sendRef.current = { running: true, cancel: false }; setSheet(false); push(); go('sending');
    for (let n = 0; n < sel.length; n++) {
      if (sendRef.current.cancel) { for (let k = n; k < rows.length; k++) rows[k].st = 'skip'; break; }
      const it = sel[n], r = rows[n]; r.st = 'run'; push();
      try {
        const fd = itemForm(it, { to: d.id, pack, author, idx: n, total: sel.length, dname: d.name, gap: n < sel.length - 1 ? '1' : '0' });
        const j = await api('/api/send', { method: 'POST', body: fd });
        r.st = 'ok'; r.sound = !!j.sound; r.msg = [j.warning, ...(j.notes || [])].filter(Boolean).join(' · ');
      } catch (e) { r.st = 'err'; r.msg = e.message + (e.detail ? ' — ' + e.detail : ''); }
      push();
    }
    sendRef.current.running = false; push();
    api('/api/fg', { method: 'POST', body: '{"action":"stop"}', headers: { 'Content-Type': 'application/json' } }).catch(() => {});
    if (rows.some((r) => r.st === 'ok')) {
      try { if (packId && !dirty.current && !editMode) { await DB.touch(packId, { dest: d }); refreshPacks(); } else await persistPack({ dest: d, onlySelected: true }); }
      catch (e) { toast('Paket tidak tersimpan: ' + e.message); }
    }
    vib(); go('done', true);
  };
  const finish = () => { resetWork(); goRoot('home'); };
  const welcomed = () => { LS.set('welcomed', '1'); if (!LS.get('tutorial') && link.state !== 'connected') go('tutorial', true); else goRoot(link.state === 'connected' ? 'home' : 'link'); };
  const tutorialDone = () => { LS.set('tutorial', '1'); if (stack.current.length > 1) handleBack(); else goRoot(link.state === 'connected' ? 'home' : 'link'); };
  const checkUpdate = async () => {
    setUpdBusy(true); lastCheck.current = Date.now();
    // jika pemeriksaan gagal, pembaruan wajib yang sudah diketahui tetap berlaku
    try { const r = await api('/api/update'); setRel((p) => (r.error && p && p.newer ? p : r)); } catch (e) { setRel((p) => (p && p.newer ? p : { error: e.message })); }
    setUpdBusy(false); setRelChecked(true);
  };

  useEffect(() => {
    try { document.body.classList.remove('boot'); } catch { /* abaikan */ }
    // Di aplikasi Android: tombol Back ditangani native lewat fungsi ini (lihat MainActivity.java)
    window.__scBack = () => {
      const r = handleBackRef.current(); if (r !== 'root') return 'handled';
      const x = rootBack(Date.now(), rootArm.current); rootArm.current = x.armAt; if (x.exit) return 'exit';
      toast('Tekan Back sekali lagi untuk keluar'); return 'handled';
    };
    // Cadangan untuk browser biasa (Termux): entri riwayat cadangan agar Back ditangkap
    try { history.replaceState({ r: 1 }, ''); history.pushState({ r: 0 }, ''); } catch { /* abaikan */ }
    const on = () => {
      const r = handleBackRef.current();
      if (r === 'root') { toast('Tekan Back sekali lagi untuk keluar'); clearTimeout(exitTimer.current); exitTimer.current = setTimeout(() => { try { history.pushState({ r: 0 }, ''); } catch { /* abaikan */ } }, 2500); }
      else { try { history.pushState({ r: 0 }, ''); } catch { /* abaikan */ } }
    };
    window.addEventListener('popstate', on); return () => window.removeEventListener('popstate', on);
  }, []);
  useEffect(() => {
    let dead = false;
    const tick = async () => { try { const s = await api('/api/status'); if (!dead) { setLink(s); setLinkOk(true); } } catch { /* server belum siap */ } if (!dead) setTimeout(tick, 1500); };
    tick(); return () => { dead = true; };
  }, []);
  useEffect(() => { const w = setTimeout(() => setWaited(true), 5000); return () => clearTimeout(w); }, []);
  useEffect(() => {
    if (screen !== 'splash' || !linkOk || (!relChecked && !waited)) return undefined;
    const t = setTimeout(() => goRoot(forced ? 'forceupdate' : LS.get('welcomed') ? 'home' : 'welcome'), FROM_LOADER ? 0 : 900); return () => clearTimeout(t);
  }, [screen, linkOk, relChecked, waited, forced]);
  useEffect(() => { if (forced && !['splash', 'forceupdate', 'sending', 'done'].includes(screen) && !sendRef.current.running) goRoot('forceupdate'); }, [forced, screen]);
  useEffect(() => { if (screen === 'link' && link.state === 'connected') goRoot('home'); }, [screen, link.state]);
  useEffect(() => {
    api('/api/version').then(setVer).catch(() => {}); refreshPacks(); checkUpdate();
    const vis = () => { if (document.visibilityState === 'visible' && Date.now() - lastCheck.current > 300000) checkUpdate(); };
    document.addEventListener('visibilitychange', vis); return () => document.removeEventListener('visibilitychange', vis);
  }, []);
  useEffect(() => {
    const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const ap = () => document.documentElement.setAttribute('data-theme', theme === 'dark' || (theme === 'auto' && mq && mq.matches) ? 'dark' : 'light');
    ap(); if (mq && mq.addEventListener) mq.addEventListener('change', ap); return () => { if (mq && mq.removeEventListener) mq.removeEventListener('change', ap); };
  }, [theme]);

  const a = {
    screen, go, goTab, back, toast, tutorialDone, sheetMode, setSheetMode, link, ready: linkOk, items, cur, setCur, focus, setFocus, upd, remove, newPack, pickFiles, replaceFile,
    finishEdit: () => { setFocus(cur); if (editMode || stack.current[stack.current.length - 2] === 'preview') handleBack(); else go('preview'); },
    pack, setPack, author, setAuthor, packs, editMode, reuse, editPack, savePack, deletePack, backEdit,
    theme, cycleTheme: () => { const n = { auto: 'light', light: 'dark', dark: 'auto' }[theme]; setTheme(n); LS.set('theme', n); },
    est, estBusy, estimateItem, estimateAll, moveItem, dupItem, duplicatePack,
    ver, rel, forced, relChecked, updBusy, checkUpdate, haptic, toggleHaptic: () => { setHaptic(!haptic); LS.set('haptic', haptic ? '0' : '1'); },
    sheet, openSheet, closeSheet, chats, q, setQ, tab, setTab, dest, setDest, runSend, send, cancelSend: () => { sendRef.current.cancel = true; },
    finish, again: () => { setSend(null); setDest(null); stack.current.pop(); if (!stack.current.length) stack.current = ['home']; const s = stack.current[stack.current.length - 1]; setScreen(s); if (s !== 'preview') { setSheetMode('list'); setSheet(true); loadChats(); } },
    logout: async () => { try { await api('/api/logout', { method: 'POST' }); setChats(null); } catch (e) { toast(e.message); } }, welcomed,
  };
  const Comp = SCREENS[screen] || Home;
  return h('div', { style: { position: 'absolute', inset: 0 } }, h(Comp, Object.assign({ key: screen }, a)),
    h('input', { type: 'file', multiple: true, accept: 'image/*,video/*', hidden: true, ref: fileRef, onChange: (e) => { const fs = [...e.target.files]; e.target.value = ''; addFiles(fs); } }),
    toastMsg ? h('div', { className: 'toast', role: 'status' }, toastMsg) : null);
}

if (window.__SC_TEST) { window.__SC_TEST.exp = { Splash, WelcomeScreen, Link, Home, Editor, Preview, Sheet, Sending, Done, Settings, About, Diag, Update, PackEdit, Help, Tutorial, NumberPane, backPlan, rootBack, UpdatePanel, ForceUpdate, Avatar, Fields, DB, CropView, Filmstrip, Stage, App }; return; }
ReactDOM.createRoot(root).render(h(App));
})();
