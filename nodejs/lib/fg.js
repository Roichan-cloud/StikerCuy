'use strict';
/** Meminta layanan latar belakang native (notifikasi "Mengirim 2/3") lewat layanan lokal. Di luar Android: tidak melakukan apa-apa. */
const http = require('node:http');

function call(body) {
  if (!process.env.FFMPEG_PORT || !process.env.FFMPEG_TOKEN) return Promise.resolve(false);
  return new Promise((resolve) => {
    const data = JSON.stringify(body);
    const req = http.request({
      host: '127.0.0.1', port: Number(process.env.FFMPEG_PORT), method: 'POST', path: '/fg',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data), 'X-Token': process.env.FFMPEG_TOKEN },
    }, (res) => { res.resume(); res.on('end', () => resolve(true)); });
    req.on('error', () => resolve(false));
    req.setTimeout(3000, () => req.destroy());
    req.end(data);
  });
}

module.exports = { show: (text) => call({ action: 'show', text: String(text || '').slice(0, 120) }), stop: () => call({ action: 'stop' }) };
