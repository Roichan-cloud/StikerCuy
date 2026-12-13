'use strict';
/**
 * execFile yang kompatibel. Di Android (nodejs-mobile) child_process tidak didukung, jadi
 * ffmpeg/ffprobe dijalankan oleh layanan native lewat HTTP localhost (env FFMPEG_PORT + FFMPEG_TOKEN).
 * Di Termux/komputer: memakai child_process biasa.
 */
const cp = require('node:child_process');
const http = require('node:http');

const remoteEnabled = () => !!(process.env.FFMPEG_PORT && process.env.FFMPEG_TOKEN);

function remote(cmd, args, opts, cb) {
  const timeout = opts.timeout || 90000;
  const body = JSON.stringify({ bin: cmd, args, timeoutMs: timeout });
  let done = false;
  const finish = (e, o, s) => { if (!done) { done = true; cb(e, o || '', s || ''); } };
  const req = http.request({
    host: '127.0.0.1', port: Number(process.env.FFMPEG_PORT), method: 'POST', path: '/run',
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), 'X-Token': process.env.FFMPEG_TOKEN },
  }, (res) => {
    const chunks = [];
    res.on('data', (d) => chunks.push(d));
    res.on('end', () => {
      let j;
      try { j = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { return finish(e); }
      if (j.error) return finish(new Error(`layanan ffmpeg: ${j.error}`));
      if (j.killed) { const e = new Error('timeout'); e.killed = true; return finish(e, j.stdout, j.stderr); }
      if (j.code !== 0) { const e = new Error(`${cmd} keluar dengan kode ${j.code}`); e.code = j.code; return finish(e, j.stdout, j.stderr); }
      return finish(null, j.stdout, j.stderr);
    });
  });
  req.setTimeout(timeout + 15000, () => req.destroy(new Error('layanan ffmpeg tidak menjawab')));
  req.on('error', (e) => finish(e));
  req.end(body);
}

function execFile(cmd, args, opts, cb) {
  if (typeof opts === 'function') { cb = opts; opts = {}; }
  if (remoteEnabled() && (cmd === 'ffmpeg' || cmd === 'ffprobe')) return remote(cmd, args, opts || {}, cb);
  return cp.execFile(cmd, args, opts, cb);
}

module.exports = { execFile, remoteEnabled };
