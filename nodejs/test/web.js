'use strict';
// Tes server web dengan Baileys & soket PALSU (ffmpeg asli dipakai, tanpa internet).
process.env.HUMAN_DELAY = '0';
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const { execFileSync } = require('node:child_process');

const fake = {
  prepareWAMessageMedia: async (m) => (m.sticker
    ? { stickerMessage: { __webp: m.sticker, isAnimated: m.isAnimated } }
    : { audioMessage: { seconds: m.seconds } }),
  proto: { Message: {
    encode() {},
    StickerMessage: { encode: () => ({ finish: () => Buffer.from('s') }) },
    AudioMessage: { encode: () => ({ finish: () => Buffer.from('a') }) },
  } },
};
const origLoad = Module._load;
Module._load = function load(request, ...rest) {
  if (request === '@whiskeysockets/baileys') return fake;
  return origLoad.call(this, request, ...rest);
};

const { createApp, parseMultipart, toJid } = require('../server');
const prep = require('../lib/prep');
const { JobQueue } = require('../lib/queue');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'web-'));
const ffm = (...a) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...a], { stdio: 'ignore' });
const probe = (f, what) => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', what, '-of', 'csv=p=0', f]).toString().trim();
const V = path.join(dir, 'v.mp4'); const SIL = path.join(dir, 's.mp4'); const IMG = path.join(dir, 'i.png'); const AUD = path.join(dir, 'a.mp3');
ffm('-f', 'lavfi', '-i', 'testsrc=duration=5:size=320x240:rate=15', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=5', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', V);
ffm('-f', 'lavfi', '-i', 'testsrc=duration=3:size=320x240:rate=15', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', SIL);
ffm('-f', 'lavfi', '-i', 'testsrc=size=200x200:rate=1', '-frames:v', '1', IMG);
try { ffm('-f', 'lavfi', '-i', 'sine=frequency=330:duration=3', '-c:a', 'libmp3lame', AUD); } catch { ffm('-f', 'lavfi', '-i', 'sine=frequency=330:duration=3', AUD); }
const buf = (f) => fs.readFileSync(f);

(async () => {
  // prep: crop + trim benar-benar mengubah ukuran dan durasi
  { const out = await prep.prepare({ buf: buf(V), kind: 'video', crop: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }, start: 1, end: 4 });
    const f = path.join(dir, 'o.mp4'); fs.writeFileSync(f, out.buf);
    assert.strictEqual(probe(f, 'stream=width,height'), '160,120');
    const dur = parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString());
    assert.ok(Math.abs(dur - 3) < 0.4, `durasi ${dur}`);
    console.log('OK  prep video: crop 160x120, durasi ~3 dtk'); }
  { const out = await prep.prepare({ buf: buf(IMG), kind: 'image', crop: { x: 0, y: 0, w: 0.5, h: 1 } });
    const f = path.join(dir, 'o.png'); fs.writeFileSync(f, out.buf);
    assert.strictEqual(probe(f, 'stream=width,height'), '100,200');
    console.log('OK  prep foto: crop 100x200'); }
  { const same = await prep.prepare({ buf: buf(V), kind: 'video', crop: { x: 0, y: 0, w: 1, h: 1 }, start: 0, end: 5 });
    assert.strictEqual(same.buf.length, buf(V).length); console.log('OK  tanpa perubahan: file dipakai apa adanya'); }

  assert.strictEqual(toJid('0812-3456-7890'), '08123456789 0'.replace(' ', '') + '@s.whatsapp.net');
  assert.strictEqual(toJid('120363@g.us'), '120363@g.us'); assert.strictEqual(toJid('abc'), null);

  const log = [];
  const session = {
    state: 'connected', check: async (n) => (String(n).startsWith('62812') ? { exists: true, jid: n + '@s.whatsapp.net' } : { exists: false, jid: null }), avatar: async (jid) => (jid.startsWith('1@') ? 'https://pps.whatsapp.net/x.jpg' : null), status: () => ({ state: 'connected' }), chats: async () => [{ id: '1@s.whatsapp.net', name: 'Saya', type: 'chat' }],
    sock: { sendMessage: async (jid, c) => log.push({ t: 'plain', jid, animated: c.isAnimated }), relayMessage: async (jid) => log.push({ t: 'relay', jid }),
      presenceSubscribe: async () => {}, sendPresenceUpdate: async () => {}, waUploadToServer: 1 },
  };
  const fgCalls = []; let updRes = { current: { build: 5 }, error: 'x' };
  const fakeUpd = { status: () => ({ phase: 'idle' }), start: async () => ({ phase: 'downloading' }), cancel: () => ({ phase: 'idle' }), install: async () => ({ ok: true }), openSettings: async () => ({ ok: true }) };
  const server = createApp({ session, queue: new JobQueue({ concurrency: 1, maxWaiting: 4 }), updater: fakeUpd, checkUpdate: async () => updRes, fg: { show: async (t) => { fgCalls.push('show:' + t); }, stop: async () => { fgCalls.push('stop'); } } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (fields, files = {}, headers = { 'X-Requested-With': 'sticker-ui' }) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    for (const [k, f] of Object.entries(files)) fd.append(k, new Blob([buf(f)]), path.basename(f));
    return fetch(`${base}/api/send`, { method: 'POST', body: fd, headers }).then(async (r) => ({ code: r.status, body: await r.json() }));
  };
  const common = { to: '628111@s.whatsapp.net', pack: 'Koleksi', author: 'Budi' };

  try {
    assert.strictEqual((await post(common, { visual: IMG }, {})).code, 403); console.log('OK  tanpa header X-Requested-With ditolak');
    assert.strictEqual((await fetch(`${base}/api/chats`)).status, 200);
    assert.ok((await fetch(`${base}/`)).headers.get('content-type').includes('text/html'));
    { const a = await fetch(`${base}/app.js`); assert.ok((a.headers.get('content-type') || '').includes('javascript')); const c = await fetch(`${base}/app.css`); assert.strictEqual(c.status, 200); console.log('OK  app.js & app.css disajikan'); }
    { const t = await fetch(`${base}/..%2Fserver.js`); assert.notStrictEqual(t.status, 200); const t2 = await fetch(`${base}/vendor/../../server.js`); assert.notStrictEqual(t2.status, 200); console.log('OK  path traversal ditolak'); }
    { const d = await (await fetch(`${base}/api/diag`)).json(); assert.ok(/ffmpeg -version/.test(d.text)); const g = await (await fetch(`${base}/api/logtext`)).json(); assert.ok(typeof g.text === 'string'); console.log('OK  /api/diag & /api/logtext'); }
    { const ok = await (await fetch(`${base}/api/avatar?jid=${encodeURIComponent('1@g.us')}`)).json(); assert.strictEqual(ok.url, 'https://pps.whatsapp.net/x.jpg');
      const none = await (await fetch(`${base}/api/avatar?jid=${encodeURIComponent('2@s.whatsapp.net')}`)).json(); assert.strictEqual(none.url, null);
      assert.strictEqual((await fetch(`${base}/api/avatar?jid=abc`)).status, 400); console.log('OK  /api/avatar (ada foto, tanpa foto, jid salah)'); }
    { const ok = await (await fetch(`${base}/api/check?number=628123456789`)).json(); assert.strictEqual(ok.exists, true); assert.strictEqual(ok.jid, '628123456789@s.whatsapp.net');
      const no = await (await fetch(`${base}/api/check?number=62999000111`)).json(); assert.strictEqual(no.exists, false);
      assert.strictEqual((await fetch(`${base}/api/check?number=12`)).status, 400); console.log('OK  /api/check (terdaftar, tidak terdaftar, nomor salah)'); }
    { const t1 = await fetch(`${base}/tutorial/step1.png`); assert.strictEqual(t1.headers.get('content-type'), 'image/png'); assert.ok((await t1.arrayBuffer()).byteLength > 1000); assert.strictEqual((await fetch(`${base}/tutorial/step9.png`)).status, 404); console.log('OK  gambar tutorial step1.png disajikan'); }
    { // kirim ke diri sendiri: alamat pertama ditolak (bad-request), alamat alternatif (LID) berhasil
      session.sock.user = { id: '628111:5@s.whatsapp.net', lid: '999111:5@lid' };
      const realRelay = session.sock.relayMessage, realSend = session.sock.sendMessage; const tried = []; const badReq = () => { const e = new Error('bad-request'); e.output = { statusCode: 400 }; return e; };
      session.sock.relayMessage = async (jid, ...r) => { tried.push(jid); if (jid.endsWith('@s.whatsapp.net')) throw badReq(); return realRelay(jid, ...r); };
      session.sock.sendMessage = async (jid, ...r) => { if (jid.endsWith('@s.whatsapp.net')) throw badReq(); return realSend(jid, ...r); };
      const self = await post({ ...common, to: '628111@s.whatsapp.net', kind: 'image', audioMode: 'file' }, { visual: IMG, audio: AUD });
      assert.strictEqual(self.code, 200, JSON.stringify(self.body)); assert.strictEqual(JSON.stringify(tried), '["628111@s.whatsapp.net","999111@lid"]');
      // tujuan lain yang ditolak: tidak dicoba alamat lain, pesan error asli
      tried.length = 0; const other = await post({ ...common, to: '62855@s.whatsapp.net', kind: 'image', audioMode: 'file' }, { visual: IMG, audio: AUD });
      assert.notStrictEqual(other.code, 200); assert.strictEqual(tried.length, 1);
      // diri sendiri dan semua alamat ditolak: pesan jelas
      session.sock.relayMessage = async () => { throw badReq(); }; session.sock.sendMessage = async () => { throw badReq(); };
      const all = await post({ ...common, to: '628111@s.whatsapp.net', kind: 'image', audioMode: 'file' }, { visual: IMG, audio: AUD });
      assert.strictEqual(all.code, 400); assert.ok(/diri sendiri/.test(all.body.error), all.body.error);
      session.sock.relayMessage = realRelay; session.sock.sendMessage = realSend; delete session.sock.user; log.length = 0;
      console.log('OK  kirim ke diri sendiri: alamat alternatif dicoba, pesan jelas bila semua ditolak'); }
    { // pembaruan wajib: kirim dan tautkan diblokir (426); [opsional] tidak memblokir
      const rel = (mand) => ({ current: { build: 5 }, newer: true, mandatory: mand, latest: { build: 9, apk: 'https://github.com/x/a.apk' } });
      updRes = rel(true); await fetch(`${base}/api/update`);
      const blocked = await post({ ...common, kind: 'image', audioMode: 'none' }, { visual: IMG }); assert.strictEqual(blocked.code, 426); assert.ok(/Perbarui/.test(blocked.body.error));
      const lk = await fetch(`${base}/api/link`, { method: 'POST', headers: { 'X-Requested-With': 'sticker-ui', 'Content-Type': 'application/json' }, body: '{}' }); assert.strictEqual(lk.status, 426);
      updRes = rel(false); await fetch(`${base}/api/update`);
      assert.strictEqual((await post({ ...common, kind: 'image', audioMode: 'none' }, { visual: IMG })).code, 200);
      updRes = rel(true); await fetch(`${base}/api/update`); updRes = { current: { build: 9 }, newer: false, latest: { build: 9 } }; await fetch(`${base}/api/update`);
      assert.strictEqual((await post({ ...common, kind: 'image', audioMode: 'none' }, { visual: IMG })).code, 200);
      const j = (p, m = 'POST') => fetch(`${base}${p}`, { method: m, headers: { 'X-Requested-With': 'sticker-ui' } }).then((r) => r.json());
      assert.strictEqual((await j('/api/update/start')).phase, 'downloading'); assert.strictEqual((await j('/api/update/status', 'GET')).phase, 'idle'); assert.strictEqual((await j('/api/update/install')).ok, true); assert.strictEqual((await j('/api/update/cancel')).phase, 'idle');
      log.length = 0; console.log('OK  pembaruan wajib memblokir kirim & tautkan (426); [opsional] tidak; rute unduh/pasang tersambung'); }
    { const v = await (await fetch(`${base}/api/version`)).json(); assert.ok(v.version); const u = await (await fetch(`${base}/api/update`)).json(); assert.ok(u.error || u.current); console.log('OK  /api/version & /api/update'); }
    { const j = await fetch(`${base}/ian-studio.jpg`); assert.strictEqual(j.headers.get('content-type'), 'image/jpeg'); console.log('OK  gambar IAN STUDIO disajikan'); }
    { const l = await fetch(`${base}/logo.png`); assert.strictEqual(l.headers.get('content-type'), 'image/png'); assert.ok((await l.arrayBuffer()).byteLength > 1000); console.log('OK  logo.png disajikan'); }

    assert.ok((await (await fetch(`${base}/log`)).text()).includes('Log terbaru')); console.log('OK  halaman /log');
    { const bad = path.join(dir, 'bad.mp4'); fs.writeFileSync(bad, Buffer.from('bukan video')); const x = await post({ ...common, kind: 'video', audioMode: 'none' }, { visual: bad });
      assert.strictEqual(x.code, 500); assert.ok(x.body.detail && x.body.detail.length > 5, 'detail error harus ada'); console.log('OK  error asli ikut dikirim ke UI:', x.body.detail.split('\n')[0].slice(0, 60)); }

    let r = await post({ ...common, kind: 'image', audioMode: 'file' }, { visual: IMG, audio: AUD });
    assert.strictEqual(r.code, 200, JSON.stringify(r.body)); assert.strictEqual(r.body.sound, true);
    assert.strictEqual(log.filter((x) => x.t === 'relay').length, 1); console.log('OK  foto + .mp3 → stiker bersuara terkirim');

    r = await post({ ...common, kind: 'video', audioMode: 'video', crop: JSON.stringify({ x: 0.1, y: 0.1, w: 0.6, h: 0.6 }), start: '1', end: '4' }, { visual: V });
    assert.strictEqual(r.code, 200, JSON.stringify(r.body)); assert.strictEqual(r.body.sound, true);
    assert.strictEqual(log.filter((x) => x.t === 'relay').length, 2); console.log('OK  video + suara asli (crop & potong durasi) terkirim');

    r = await post({ ...common, kind: 'video', audioMode: 'file' }, { visual: SIL, audio: AUD });
    assert.strictEqual(r.code, 200, JSON.stringify(r.body)); assert.strictEqual(r.body.sound, true);
    console.log('OK  video tanpa suara asli + .mp3 sendiri terkirim');

    r = await post({ ...common, kind: 'video', audioMode: 'none' }, { visual: V });
    assert.strictEqual(r.code, 200, JSON.stringify(r.body)); assert.strictEqual(r.body.sound, false);
    assert.strictEqual(log.filter((x) => x.t === 'plain').length, 1); console.log('OK  suara dimatikan → stiker animasi biasa');

    r = await post({ ...common, kind: 'image', audioMode: 'none' }, { visual: IMG });
    assert.strictEqual(r.code, 200); assert.strictEqual(log.filter((x) => x.t === 'plain').length, 2); console.log('OK  foto tanpa audio → stiker biasa');

    r = await post({ ...common, kind: 'video', audioMode: 'video' }, { visual: SIL });
    assert.strictEqual(r.code, 400); assert.ok(/tidak punya suara/i.test(r.body.error), r.body.error); console.log('OK  video tanpa suara + mode "suara asli" → pesan jelas');
    assert.strictEqual((await post({ ...common, kind: 'image', audioMode: 'file' }, { visual: IMG })).code, 400);
    assert.strictEqual((await post({ ...common, kind: 'image', audioMode: 'video' }, { visual: IMG })).code, 400);
    assert.strictEqual((await post({ ...common, to: 'abc', kind: 'image', audioMode: 'none' }, { visual: IMG })).code, 400);
    console.log('OK  input tidak valid ditolak (audio hilang, tujuan salah)');
    { fgCalls.length = 0;
      let x = await post({ ...common, kind: 'image', audioMode: 'none', idx: '0', total: '2', dname: 'Dina', gap: '1' }, { visual: IMG }); assert.strictEqual(x.code, 200);
      assert.deepStrictEqual([...fgCalls], ['show:Mengirim 1/2 ke Dina']); // belum selesai: layanan tetap menyala
      x = await post({ ...common, kind: 'image', audioMode: 'none', idx: '1', total: '2', dname: 'Dina' }, { visual: IMG }); assert.strictEqual(x.code, 200);
      assert.deepStrictEqual([...fgCalls], ['show:Mengirim 1/2 ke Dina', 'show:Mengirim 2/2 ke Dina', 'stop']);
      console.log('OK  notifikasi latar belakang: "Mengirim 1/2", "Mengirim 2/2", lalu berhenti'); }
    { const e1 = await fetch(`${base}/api/estimate`, { method: 'POST', headers: { 'X-Requested-With': 'sticker-ui' }, body: (() => { const fd = new FormData(); fd.append('kind', 'video'); fd.append('audioMode', 'file'); fd.append('audioStart', '1'); fd.append('visual', new Blob([buf(V)]), 'v.mp4'); fd.append('audio', new Blob([buf(AUD)]), 'a.mp3'); return fd; })() });
      const e = await e1.json(); assert.strictEqual(e1.status, 200, JSON.stringify(e)); assert.ok(e.ok && e.sizeKB > 0 && e.limitKB > 400 && ['ok', 'tight', 'shortened'].includes(e.status), JSON.stringify(e)); assert.ok(e.audioSec > 0 && e.audioSec <= 2.1, 'audio dihitung dari titik mulai: ' + e.audioSec);
      const f2 = new FormData(); f2.append('kind', 'image'); f2.append('audioMode', 'file'); f2.append('audioStart', '99'); f2.append('visual', new Blob([buf(IMG)]), 'i.png'); f2.append('audio', new Blob([buf(AUD)]), 'a.mp3');
      const bad = await (await fetch(`${base}/api/estimate`, { method: 'POST', headers: { 'X-Requested-With': 'sticker-ui' }, body: f2 })).json(); assert.strictEqual(bad.status, 'fail'); assert.ok(/melewati/.test(bad.message));
      console.log('OK  /api/estimate: ukuran terhadap batas, audio dari titik mulai, titik mulai kelewat ditandai'); }
    { const r1 = await post({ ...common, kind: 'video', audioMode: 'video', speed: '2', reverse: '1', repeat: '2', boomerang: '1' }, { visual: V }); assert.strictEqual(r1.code, 200, JSON.stringify(r1.body));
      const r2 = await post({ ...common, kind: 'image', audioMode: 'file', audioStart: '1' }, { visual: IMG, audio: AUD }); assert.strictEqual(r2.code, 200, JSON.stringify(r2.body)); assert.strictEqual(r2.body.sound, true);
      const r3 = await post({ ...common, kind: 'image', audioMode: 'file', audioStart: '60' }, { visual: IMG, audio: AUD }); assert.strictEqual(r3.code, 400); assert.ok(/melewati akhir lagu/.test(r3.body.error), r3.body.error);
      console.log('OK  kirim dengan efek video & titik mulai audio; titik mulai kelewat ditolak dengan pesan jelas'); }
    { const e1 = await post({ ...common, pack: '', author: '', kind: 'image', audioMode: 'none' }, { visual: IMG }); assert.strictEqual(e1.code, 200, JSON.stringify(e1.body));
      const e2 = await post({ ...common, pack: 'Baris 1\nBaris 2', author: '', kind: 'image', audioMode: 'none' }, { visual: IMG }); assert.strictEqual(e2.code, 200, JSON.stringify(e2.body));
      console.log('OK  nama paket & pembuat opsional (kosong diterima, baris baru diterima)'); }
  } finally { server.close(); }
  console.log('Semua tes web lolos.');
})().catch((e) => { console.error(e); process.exit(1); });
