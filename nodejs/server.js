'use strict';
require('./lib/logbuf').install();
require('./lib/quiet').install();
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const ff = require('./lib/ffmpeg');
const prep = require('./lib/prep');
const { makePlainAndSend } = require('./lib/plain');
const { JobQueue } = require('./lib/queue');
const { UserError, explain } = require('./lib/errors');

const MAX_BYTES = (Number(process.env.MAX_MEDIA_MB) || 64) * 1024 * 1024;
const MAX_BODY = MAX_BYTES + 20 * 1024 * 1024 + 1024 * 1024; // visual + audio + kolom
const json = (res, code, obj) => {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(obj));
};

function readBody(req, max) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (d) => {
      size += d.length;
      if (size > max) { reject(new UserError('File terlalu besar.')); req.destroy(); return; }
      chunks.push(d);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/** Parser multipart/form-data sederhana: { fields, files } (isi file berupa Buffer). */
function parseMultipart(body, contentType) {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || '');
  if (!m) throw new UserError('Permintaan tidak valid.');
  const delim = Buffer.from(`--${m[1] || m[2]}`);
  const fields = {};
  const files = {};
  let pos = body.indexOf(delim);
  while (pos !== -1) {
    const next = body.indexOf(delim, pos + delim.length);
    if (next === -1) break;
    const part = body.subarray(pos + delim.length + 2, next - 2); // buang CRLF di kedua ujung
    const he = part.indexOf('\r\n\r\n');
    if (he !== -1) {
      const head = part.subarray(0, he).toString('utf8');
      const data = part.subarray(he + 4);
      const name = /name="([^"]*)"/.exec(head)?.[1];
      if (name) { if (/filename="/.test(head)) files[name] = data; else fields[name] = data.toString('utf8'); }
    }
    pos = next;
  }
  return { fields, files };
}

function toJid(v) {
  const s = String(v || '').trim();
  if (/^[\d-]+@(s\.whatsapp\.net|g\.us|lid)$/.test(s)) return s;
  const d = s.replace(/\D/g, '');
  return d.length >= 8 && d.length <= 15 ? `${d}@s.whatsapp.net` : null;
}
const clean = (v) => String(v || '').replace(/\r\n?/g, '\n').trim(); // boleh kosong, tanpa batas karakter; baris baru dipertahankan

function createApp({ session, queue, checkUpdate }) {
  const updateCheck = checkUpdate || require('./lib/update').checkUpdate;
  const { makeAndSend } = require('./lib/soundSticker');
  const indexHtml = () => fs.readFileSync(path.join(__dirname, 'public', 'index.html'));

  return http.createServer(async (req, res) => {
    try {
      // Hanya boleh diakses lewat localhost (cegah DNS rebinding) dan lewat halaman ini sendiri (cegah situs lain)
      if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || '')) return json(res, 403, { error: 'Host tidak diizinkan.' });
      const reqUrl = new URL(req.url, 'http://localhost');
      const { pathname } = reqUrl;
      if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(indexHtml());
      }
      if (req.method === 'GET' && /^\/(app\.js|app\.css|logo\.png|ian-studio\.jpg|vendor\/[\w.-]+\.js|fonts\/[\w.-]+\.woff2)$/.test(pathname)) {
        const file = path.join(__dirname, 'public', pathname);
        if (!fs.existsSync(file)) return json(res, 404, { error: 'Tidak ditemukan.' });
        const types = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
        res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
        return res.end(fs.readFileSync(file));
      }
      if (req.method === 'GET' && pathname === '/log') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Log</title><body style="font:12px monospace;padding:16px;background:#F6F7F5"><h3>Log terbaru</h3><p><a href="/log">Muat ulang</a> · <a href="/">Buka aplikasi</a> · <a href="/diag">Tes ffmpeg</a></p><pre style="white-space:pre-wrap;word-break:break-word">${require('./lib/logbuf').text().replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`);
      }
      if (req.method === 'GET' && pathname === '/diag') {
        const text = await require('./lib/diag').diag();
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tes ffmpeg</title><body style="font:14px monospace;padding:16px;background:#F6F7F5"><h3>Tes ffmpeg</h3><pre style="white-space:pre-wrap">${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre><p><a href="/">Buka aplikasi</a> · <a href="/log">Lihat log</a></p>`);
      }
      if (!pathname.startsWith('/api/')) return json(res, 404, { error: 'Tidak ditemukan.' });
      if (req.method === 'POST' && req.headers['x-requested-with'] !== 'sticker-ui') return json(res, 403, { error: 'Ditolak.' });

      if (req.method === 'GET' && pathname === '/api/status') return json(res, 200, session.status());
      if (req.method === 'GET' && pathname === '/api/version') return json(res, 200, require('./lib/update').readVersion());
      if (req.method === 'GET' && pathname === '/api/update') return json(res, 200, await updateCheck());
      if (req.method === 'GET' && pathname === '/api/diag') return json(res, 200, { text: await require('./lib/diag').diag() });
      if (req.method === 'GET' && pathname === '/api/logtext') return json(res, 200, { text: require('./lib/logbuf').text() });

      if (req.method === 'POST' && pathname === '/api/link') {
        const { method, phone } = JSON.parse((await readBody(req, 1e5)).toString() || '{}');
        try { await session.start({ method: method === 'qr' ? 'qr' : 'code', phone }); } catch (e) { return json(res, 400, { error: e.message }); }
        return json(res, 200, session.status());
      }

      if (req.method === 'POST' && pathname === '/api/logout') {
        await session.logout();
        return json(res, 200, session.status());
      }

      if (req.method === 'GET' && pathname === '/api/avatar') {
        const jid = toJid(reqUrl.searchParams.get('jid'));
        if (!jid) return json(res, 400, { error: 'Tujuan tidak valid.' });
        if (session.state !== 'connected') return json(res, 409, { error: 'WhatsApp belum terhubung.' });
        return json(res, 200, { url: (await session.avatar(jid)) || null });
      }
      if (req.method === 'GET' && pathname === '/api/chats') {
        try { return json(res, 200, { chats: await session.chats() }); } catch (e) { return json(res, 409, { error: e.message }); }
      }

      if (req.method === 'POST' && pathname === '/api/send') {
        if (session.state !== 'connected') return json(res, 409, { error: 'WhatsApp belum terhubung.' });
        if (queue.isFull) return json(res, 429, { error: 'Antrean penuh. Tunggu sebentar lalu coba lagi.' });
        const { fields: f, files } = parseMultipart(await readBody(req, MAX_BODY), req.headers['content-type']);
        const jid = toJid(f.to);
        if (!jid) return json(res, 400, { error: 'Tujuan tidak valid.' });
        if (!files.visual || !files.visual.length) return json(res, 400, { error: 'File foto/video tidak ada.' });
        if (files.visual.length > MAX_BYTES) return json(res, 400, { error: `File lebih dari ${Math.round(MAX_BYTES / 1048576)} MB.` });
        const kind = f.kind === 'video' ? 'video' : 'image';
        const mode = ['video', 'file', 'none'].includes(f.audioMode) ? f.audioMode : 'none';
        if (mode === 'file' && !(files.audio && files.audio.length)) return json(res, 400, { error: 'File audio (.mp3) belum dipilih.' });
        if (mode === 'video' && kind !== 'video') return json(res, 400, { error: 'Foto tidak punya suara bawaan. Pilih file audio.' });
        const names = { pack: clean(f.pack), author: clean(f.author) };
        let crop = null;
        try { crop = f.crop ? JSON.parse(f.crop) : null; } catch { /* abaikan crop rusak */ }

        const result = await queue.add(async () => {
          const sock = session.sock;
          if (!sock) throw new Error('not connected');
          const t0 = Date.now();
          const visual = await prep.prepare({ buf: files.visual, kind, crop, start: f.start, end: f.end });
          if (mode === 'none') return makePlainAndSend(sock, jid, visual, names);
          const out = await makeAndSend(sock, jid, visual, mode === 'file' ? files.audio : null, names);
          console.log(`[kirim] ${kind} ${mode} → ${((Date.now() - t0) / 1000).toFixed(1)}s, bersuara=${out.sound}`);
          return out;
        });
        const notes = [];
        if (result.trimmedAudio) notes.push('audio dipotong ke 10 detik');
        if (result.shortenedTo) notes.push(`video dipersingkat ke ${result.shortenedTo.toFixed(1)} detik agar muat`);
        const warning = mode !== 'none' && !result.sound ? 'Stiker bersuara gagal, terkirim sebagai stiker biasa (lihat terminal).' : '';
        return json(res, 200, { ok: true, sound: !!result.sound, notes, warning });
      }

      return json(res, 404, { error: 'Tidak ditemukan.' });
    } catch (err) {
      console.error('[api]', err);
      return json(res, err instanceof UserError ? 400 : 500, { error: explain(err).replace(/^[^\p{L}\p{N}]+/u, ''), detail: err instanceof UserError ? undefined : String((err && err.message) || err).slice(0, 700) });
    }
  });
}

async function main() {
  const { WaSession } = require('./lib/session');
  const PORT = Number(process.env.PORT) || 3000;
  await ff.checkFfmpeg().catch((e) => { console.error('ffmpeg/ffprobe belum bisa dipakai:', e.message); if (!process.env.FFMPEG_PORT) process.exit(1); });
  const session = new WaSession();
  const queue = new JobQueue({ concurrency: Number(process.env.MAX_CONCURRENT) || 1, maxWaiting: Number(process.env.MAX_QUEUE) || 12 });
  session.autoStart().catch((e) => console.error('[autoStart]', e.message));
  createApp({ session, queue }).listen(PORT, '127.0.0.1', () => console.log(`Buka http://localhost:${PORT} di browser.`));
}

module.exports = { createApp, parseMultipart, toJid, main };

if (require.main === module) {
  main();
  process.on('unhandledRejection', (e) => console.error('[unhandledRejection]', e));
}
