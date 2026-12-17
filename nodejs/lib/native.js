'use strict';
/** Memanggil layanan lokal di sisi Android (FfmpegPlugin.java) lewat HTTP localhost + token. */
const http = require('node:http');

function post(path, body) {
  if (!process.env.FFMPEG_PORT || !process.env.FFMPEG_TOKEN) return Promise.resolve({ ok: false, error: 'Layanan Android tidak tersedia.' });
  return new Promise((resolve) => {
    const data = JSON.stringify(body || {});
    const req = http.request({
      host: '127.0.0.1', port: Number(process.env.FFMPEG_PORT), method: 'POST', path,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data), 'X-Token': process.env.FFMPEG_TOKEN },
    }, (res) => {
      const chunks = [];
      res.on('data', (d) => chunks.push(d));
      res.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { resolve({ ok: false, error: 'Jawaban layanan tidak terbaca.' }); } });
    });
    req.on('error', (e) => resolve({ ok: false, error: e.message }));
    req.setTimeout(10000, () => req.destroy(new Error('Layanan Android tidak menjawab.')));
    req.end(data);
  });
}

module.exports = { post };
