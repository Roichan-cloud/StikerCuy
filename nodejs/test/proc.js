'use strict';
// Menguji klien lib/proc.js terhadap layanan tiruan (protokol sama dengan FfmpegPlugin.java).
const assert = require('node:assert');
const http = require('node:http');
const cp = require('node:child_process');
const TOKEN = 'abc123';
const svc = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (d) => chunks.push(d));
  req.on('end', () => {
    const send = (o, c = 200) => { const b = JSON.stringify(o); res.writeHead(c, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(b) }); res.end(b); };
    if (req.headers['x-token'] !== TOKEN) return send({ error: 'token salah' }, 403);
    const { bin, args, timeoutMs } = JSON.parse(Buffer.concat(chunks).toString());
    cp.execFile(bin, args, { timeout: timeoutMs, killSignal: 'SIGKILL' }, (err, stdout, stderr) =>
      send({ code: err ? (err.code === undefined || typeof err.code !== 'number' ? -1 : err.code) : 0, killed: !!(err && err.killed), stdout, stderr }));
  });
});
svc.listen(0, '127.0.0.1', async () => {
  process.env.FFMPEG_PORT = String(svc.address().port); process.env.FFMPEG_TOKEN = TOKEN;
  const ff = require('../lib/ffmpeg'); const { diag } = require('../lib/diag'); const { remoteEnabled } = require('../lib/proc');
  try {
    assert.ok(remoteEnabled());
    await ff.checkFfmpeg(); console.log('OK  ffmpeg/ffprobe lewat layanan');
    const text = await diag(); console.log(text);
    assert.ok(/layanan native/.test(text) && !/^GAGAL/m.test(text), 'diag harus lolos semua');
    console.log('OK  halaman tes ffmpeg lolos lewat layanan');
    process.env.FFMPEG_TOKEN = 'salah';
    await assert.rejects(() => ff.checkFfmpeg(), /layanan ffmpeg/); console.log('OK  token salah ditolak');
  } catch (e) { console.error(e); process.exitCode = 1; } finally { svc.close(); }
});
