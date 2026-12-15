'use strict';
/**
 * Crop (ukuran), potong durasi, dan efek video (kecepatan, putar balik, maju-mundur, ulang)
 * dikerjakan ffmpeg sebelum jadi stiker.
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
const flag = (v) => v === true || v === 1 || v === '1' || v === 'true';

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

/** Efek video; null jika semuanya bawaan. */
function normFx(o = {}) {
  const speed = clamp(Number(o.speed) || 1, 0.25, 4);
  const repeat = Math.round(clamp(Number(o.repeat) || 1, 1, 4));
  const reverse = flag(o.reverse);
  const boomerang = flag(o.boomerang);
  if (Math.abs(speed - 1) < 0.01 && !reverse && !boomerang && repeat === 1) return null;
  return { speed, reverse, boomerang, repeat };
}

const atempoChain = (s) => {
  const out = [];
  while (s < 0.5) { out.push('atempo=0.5'); s /= 0.5; }
  while (s > 2) { out.push('atempo=2'); s /= 2; }
  out.push(`atempo=${s.toFixed(4)}`);
  return out;
};

// Genap semua supaya aman untuk yuv420p
const cropFilter = (c) =>
  `crop=max(2\\,trunc(iw*${c.w.toFixed(5)}/2)*2):max(2\\,trunc(ih*${c.h.toFixed(5)}/2)*2):trunc(iw*${c.x.toFixed(5)}/2)*2:trunc(ih*${c.y.toFixed(5)}/2)*2`;

const VENC = ['-c:v', 'mpeg4', '-q:v', '3', '-pix_fmt', 'yuv420p'];
const AENC = ['-c:a', 'aac', '-b:a', '96k'];

/** Mengembalikan { buf, kind } — buf asli kalau tidak ada yang perlu diubah. */
async function prepare({ buf, kind, crop, start, end, speed, reverse, boomerang, repeat }) {
  const c = normCrop(crop);
  const fx = kind === 'video' ? normFx({ speed, reverse, boomerang, repeat }) : null;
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
    if (!c && !trim && !fx) return { buf, kind };

    const hasA = kind === 'video' ? await ff.hasAudio(inp) : false;
    const out1 = path.join(dir, kind === 'video' ? 'out1.mp4' : 'out.png');
    const args = ['-y', '-nostdin'];
    if (trim) args.push('-ss', ss.toFixed(3), '-t', len.toFixed(3));
    args.push('-i', inp);

    const vf = [];
    if (c) vf.push(cropFilter(c));
    if (fx) vf.push('scale=w=min(512\\,iw):h=min(512\\,ih):force_original_aspect_ratio=decrease:force_divisible_by=2'); // hanya memperkecil (ringankan memori sebelum reverse)
    if (fx && Math.abs(fx.speed - 1) >= 0.01) vf.push(`setpts=PTS/${fx.speed.toFixed(4)}`);
    if (fx && fx.reverse) vf.push('reverse');
    if (vf.length) args.push('-vf', vf.join(','));

    if (kind === 'video') {
      const af = [];
      if (fx && hasA) {
        if (Math.abs(fx.speed - 1) >= 0.01) af.push(...atempoChain(fx.speed));
        if (fx.reverse) af.push('areverse');
      }
      if (af.length) args.push('-af', af.join(','));
      args.push(...VENC, ...(hasA ? AENC : ['-an']));
    } else {
      args.push('-frames:v', '1');
    }
    args.push(out1);
    await run(args);

    let cur = out1;
    if (fx && fx.boomerang) {
      const out2 = path.join(dir, 'out2.mp4');
      const fc = hasA
        ? '[0:v]split[a][b];[b]reverse[r];[a][r]concat=n=2:v=1:a=0[v];[0:a]asplit[x][y];[y]areverse[z];[x][z]concat=n=2:v=0:a=1[o]'
        : '[0:v]split[a][b];[b]reverse[r];[a][r]concat=n=2:v=1:a=0[v]';
      await run(['-y', '-nostdin', '-i', cur, '-filter_complex', fc, '-map', '[v]', ...(hasA ? ['-map', '[o]'] : []), ...VENC, ...(hasA ? AENC : ['-an']), out2]);
      cur = out2;
    }
    if (fx && fx.repeat > 1) {
      const out3 = path.join(dir, 'out3.mp4');
      await run(['-y', '-nostdin', '-stream_loop', String(fx.repeat - 1), '-i', cur, '-c', 'copy', out3]);
      cur = out3;
    }
    return { buf: fs.readFileSync(cur), kind };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

module.exports = { prepare, normCrop, normFx };
