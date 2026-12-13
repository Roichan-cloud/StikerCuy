'use strict';
/**
 * Crop (ukuran) + potong durasi, dikerjakan ffmpeg sebelum jadi stiker.
 * crop = { x, y, w, h } berupa pecahan 0..1 dari lebar/tinggi asli.
 */
const { execFile } = require('./proc');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ff = require('./ffmpeg');

const run = (args) => new Promise((resolve, reject) => {
  execFile('ffmpeg', args, { timeout: 120000, killSignal: 'SIGKILL', maxBuffer: 1 << 26 }, (err, _o, stderr) => {
    if (err) return reject(new Error(`ffmpeg gagal:\n${String(stderr || err.message).split('\n').slice(-6).join('\n')}`));
    resolve();
  });
});

const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

function normCrop(c) {
  if (!c || typeof c !== 'object') return null;
  const x = clamp(Number(c.x), 0, 0.98);
  const y = clamp(Number(c.y), 0, 0.98);
  const w = clamp(Number(c.w), 0.02, 1 - x);
  const h = clamp(Number(c.h), 0.02, 1 - y);
  if (![x, y, w, h].every(Number.isFinite)) return null;
  if (x < 0.005 && y < 0.005 && w > 0.99 && h > 0.99) return null; // sama dengan tanpa crop
  return { x, y, w, h };
}

// Genap semua supaya aman untuk libx264 (yuv420p)
const cropFilter = (c) =>
  `crop=max(2\\,trunc(iw*${c.w.toFixed(5)}/2)*2):max(2\\,trunc(ih*${c.h.toFixed(5)}/2)*2):trunc(iw*${c.x.toFixed(5)}/2)*2:trunc(ih*${c.y.toFixed(5)}/2)*2`;

/** Mengembalikan { buf, kind } — buf asli kalau tidak ada yang perlu diubah. */
async function prepare({ buf, kind, crop, start, end }) {
  const c = normCrop(crop);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prep-'));
  try {
    const inp = path.join(dir, 'in.bin');
    fs.writeFileSync(inp, buf);

    let trim = false;
    let ss = 0;
    let len = 0;
    if (kind === 'video') {
      const dur = await ff.getDuration(inp);
      ss = clamp(Number(start) || 0, 0, Math.max(0, dur - 0.1));
      const e = end !== undefined && end !== '' && Number.isFinite(Number(end)) ? clamp(Number(end), ss + 0.1, dur) : dur;
      len = e - ss;
      trim = ss > 0.05 || len < dur - 0.05;
    }
    if (!c && !trim) return { buf, kind };

    const out = path.join(dir, kind === 'video' ? 'out.mp4' : 'out.png');
    const args = ['-y', '-nostdin'];
    if (trim) args.push('-ss', ss.toFixed(3), '-t', len.toFixed(3));
    args.push('-i', inp);
    if (c) args.push('-vf', cropFilter(c));
    if (kind === 'video') {
      args.push('-c:v', 'mpeg4', '-q:v', '3', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k');
    } else {
      args.push('-frames:v', '1');
    }
    args.push(out);
    await run(args);
    return { buf: fs.readFileSync(out), kind };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

module.exports = { prepare, normCrop };
