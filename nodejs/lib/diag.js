'use strict';
/** Halaman tes: apakah ffmpeg/ffprobe bisa jalan dan punya encoder libwebp + libopus. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile, remoteEnabled } = require('./proc');

const run = (cmd, args, timeout = 60000) => new Promise((resolve) => {
  const t0 = Date.now();
  execFile(cmd, args, { timeout, maxBuffer: 1 << 24, killSignal: 'SIGKILL' }, (err, stdout, stderr) => {
    resolve({ ok: !err, ms: Date.now() - t0, out: String(stdout || ''), err: err ? `${err.message}\n${String(stderr || '').split('\n').slice(-5).join('\n')}` : '' });
  });
});

async function diag() {
  const L = [];
  const add = (ok, label, extra = '') => L.push(`${ok ? 'OK  ' : 'GAGAL'} ${label}${extra ? ' — ' + extra : ''}`);
  L.push(`node ${process.version} · ${process.platform}/${process.arch} · tmp=${os.tmpdir()}`);
  L.push(`mode ffmpeg: ${remoteEnabled() ? `layanan native (port ${process.env.FFMPEG_PORT})` : 'proses lokal'}`);
  const v = await run('ffmpeg', ['-version']);
  add(v.ok, 'ffmpeg -version', v.ok ? v.out.split('\n')[0] : v.err);
  const pv = await run('ffprobe', ['-version']);
  add(pv.ok, 'ffprobe -version', pv.ok ? pv.out.split('\n')[0] : pv.err);
  if (v.ok) {
    const enc = await run('ffmpeg', ['-hide_banner', '-encoders']);
    for (const name of ['libwebp', 'libopus', 'aac', 'mpeg4']) add(new RegExp(`\\b${name}\\b`).test(enc.out), `encoder ${name}`);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'diag-'));
  try {
    const webp = path.join(dir, 't.webp');
    const w = await run('ffmpeg', ['-y', '-nostdin', '-f', 'lavfi', '-i', 'testsrc=duration=2:size=320x240:rate=15', '-vf', 'scale=512:512', '-c:v', 'libwebp', '-loop', '0', webp]);
    add(w.ok && fs.existsSync(webp), 'buat WebP animasi', w.ok && fs.existsSync(webp) ? `${Math.round(fs.statSync(webp).size / 1024)} KB, ${w.ms} ms` : w.err);
    const ogg = path.join(dir, 't.ogg');
    const o = await run('ffmpeg', ['-y', '-nostdin', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '32k', ogg]);
    add(o.ok && fs.existsSync(ogg), 'buat audio OGG Opus', o.ok && fs.existsSync(ogg) ? `${Math.round(fs.statSync(ogg).size / 1024)} KB, ${o.ms} ms` : o.err);
    if (w.ok) { const d = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=format_name', '-of', 'csv=p=0', webp]); add(d.ok, 'ffprobe membaca WebP', d.ok ? d.out.trim() : d.err); }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  return L.join('\n');
}

module.exports = { diag };
