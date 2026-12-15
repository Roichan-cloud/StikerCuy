'use strict';
const { execFile } = require('./proc');
const os = require('node:os');
const fs = require('node:fs');
const { mergeAnimatedWebp } = require('./webpmerge');

// batas WhatsApp 500KB / 100KB, dikurangi sedikit untuk ruang metadata EXIF
const MAX_ANIMATED_BYTES = 500 * 1024 - 2048;
const MAX_STATIC_BYTES = 100 * 1024 - 1024;
const MAX_VISUAL_SECONDS = 8;
const MAX_AUDIO_SECONDS = 10;

const RUN_TIMEOUT_MS = 90 * 1000; // satu proses ffmpeg tidak boleh menggantung lebih dari ini
const TOTAL_BUDGET_MS = 150 * 1000; // batas total pembuatan satu stiker

function run(cmd, args, timeout = RUN_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { maxBuffer: 1 << 26, timeout, killSignal: 'SIGKILL' }, (err, stdout, stderr) => {
      if (err) {
        if (err.killed) {
          return reject(new Error(`${cmd} terlalu lama (>${Math.round(timeout / 1000)} detik) dan dihentikan. Coba video yang lebih pendek/kecil.`));
        }
        const detail = String(stderr || err.message).split('\n').slice(-6).join('\n');
        return reject(new Error(`${cmd} gagal:\n${detail}`));
      }
      resolve(stdout);
    });
  });
}

async function checkFfmpeg() {
  await run('ffmpeg', ['-version']);
  await run('ffprobe', ['-version']);
}

async function hasAudio(file) {
  const out = await run('ffprobe', [
    '-v', 'error', '-select_streams', 'a',
    '-show_entries', 'stream=index', '-of', 'csv=p=0', file,
  ]);
  return out.trim().length > 0;
}

/** Cek apakah Buffer video punya jalur audio (lewat file sementara). */
async function hasAudioBuffer(buf) {
  const dir = fs.mkdtempSync(require('node:path').join(os.tmpdir(), 'chk-'));
  try {
    const p = require('node:path').join(dir, 'v.bin');
    fs.writeFileSync(p, buf);
    return await hasAudio(p);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function getDuration(file) {
  const out = await run('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file,
  ]);
  const d = parseFloat(out.trim());
  return Number.isFinite(d) ? d : 0;
}

// [fps, quality], urut dari kualitas terbaik ke file terkecil. fps 15 dipertahankan selama mungkin
// supaya gerakan tetap halus; yang diturunkan lebih dulu adalah kualitas gambar.
const ANIMATED_LEVELS = [
  [15, 52], [15, 45], [15, 38], [15, 30], [12, 30], [12, 22],
  [10, 22], [10, 15], [8, 15], [8, 10], [6, 10], [6, 5],
];
const STATIC_LEVELS = [[0, 80], [0, 60], [0, 40], [0, 25], [0, 15], [0, 8]];
// Kalau level terendah pun masih kebesaran, durasi dipersingkat sebanding rasio kebesarannya,
// tapi tidak sampai lebih pendek dari ini (kalau perlu lebih pendek lagi, lebih baik gagal).
const MIN_SHORTENED_SEC = 2;
const MAX_ATTEMPTS = 12;
// compression_level libwebp: 6 = sangat lambat (~10x), 2 = hampir sama ukurannya tapi jauh lebih cepat
const WEBP_METHOD = 2;
const MAX_JOBS = 4;
const MIN_SEGMENT_SEC = 1.5;

/** Berapa proses ffmpeg yang dijalankan bersamaan untuk satu stiker animasi. */
function availableJobs() {
  const env = Number(process.env.SPLIT_JOBS);
  if (env > 0) return Math.min(env, 8);
  // os.cpus() bisa kosong di Android/Termux, jadi pakai availableParallelism
  const n = (os.availableParallelism && os.availableParallelism()) || (os.cpus() || []).length || 2;
  return Math.max(1, Math.min(MAX_JOBS, n));
}

function webpArgs(input, output, { animated, fps, quality, ss = 0, t = MAX_VISUAL_SECONDS }) {
  const filters = [
    animated ? `fps=${fps}` : null,
    'scale=512:512:force_original_aspect_ratio=decrease:flags=bilinear',
    'format=rgba',
    'pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000',
  ].filter(Boolean).join(',');

  const args = ['-y', '-nostdin'];
  // -ss / -t sebelum -i = opsi input: video panjang tidak dibaca/didekode seluruhnya
  if (animated) {
    if (ss > 0) args.push('-ss', ss.toFixed(3));
    args.push('-t', t.toFixed(3));
  }
  args.push('-i', input);
  if (!animated) args.push('-frames:v', '1');
  args.push(
    '-vf', filters, '-an',
    '-c:v', 'libwebp', '-lossless', '0',
    '-quality', String(quality), '-compression_level', String(WEBP_METHOD),
  );
  if (animated) args.push('-loop', '0');
  args.push(output);
  return args;
}

/**
 * Satu percobaan encode animasi. Kalau jobs > 1, video dibagi per potongan waktu,
 * tiap potongan di-encode di proses ffmpeg sendiri (paralel di banyak core),
 * lalu disambung. Kalau penyambungan gagal, jatuh ke satu proses.
 */
async function encodeAnimated(input, output, { fps, quality, totalSec, jobs, timeout }) {
  const single = () => run('ffmpeg', webpArgs(input, output, { animated: true, fps, quality, t: totalSec }), timeout);
  if (jobs <= 1) return single();

  const per = Math.ceil((totalSec * fps) / jobs); // frame per potongan
  const segLen = per / fps;
  const segs = [];
  for (let i = 0; i < jobs; i++) {
    const start = i * segLen;
    const len = Math.min(segLen, totalSec - start);
    if (len > 0.05) segs.push({ start, len, file: `${output}.part${i}.webp` });
  }
  if (segs.length < 2) return single();

  try {
    await Promise.all(segs.map((sg) => run('ffmpeg',
      webpArgs(input, sg.file, { animated: true, fps, quality, ss: sg.start, t: Math.max(0.05, sg.len - 0.5 / fps) }), timeout)));
    fs.writeFileSync(output, mergeAnimatedWebp(segs.map((sg) => fs.readFileSync(sg.file))));
  } catch (err) {
    if (/terlalu lama/.test(err.message)) throw err;
    console.warn(`[webp] encode paralel gagal (${err.message.split('\n')[0]}), pakai satu proses`);
    await single();
  } finally {
    segs.forEach((sg) => fs.rmSync(sg.file, { force: true }));
  }
}

/**
 * Gambar/video -> WebP 512x512. Animated untuk video, statis untuk gambar.
 * options.durationSec: durasi video asli (dipakai untuk membagi potongan paralel).
 *
 * Mencari tingkat kualitas TERBAIK yang masih muat di batas ukuran WhatsApp:
 * mulai dari kualitas terbaik, turun bertahap (loncat lebih jauh kalau jauh kebesaran),
 * lalu menyempitkan di antara tingkat yang gagal dan yang muat. Kalau tingkat terendah pun
 * kebesaran, video dipersingkat. Mengembalikan { shortenedTo } (null kalau tidak dipersingkat).
 */
async function toStickerWebp(input, output, animated, { durationSec } = {}) {
  const levels = animated ? ANIMATED_LEVELS : STATIC_LEVELS;
  const limit = animated ? MAX_ANIMATED_BYTES : MAX_STATIC_BYTES;
  const fullSec = Math.min(MAX_VISUAL_SECONDS, durationSec > 0 ? durationSec : MAX_VISUAL_SECONDS);
  const best = `${output}.best`;
  const t0 = Date.now();
  let attempts = 0;
  const sizeError = () => new Error(
    `Hasil stiker masih lebih dari ${Math.round(limit / 1024)}KB. Coba video yang lebih pendek/sederhana.`,
  );

  const attempt = async (lvl, sec, jobs) => {
    const elapsed = Date.now() - t0;
    if (elapsed > TOTAL_BUDGET_MS) {
      throw new Error('Pembuatan stiker terlalu lama. Coba video yang lebih pendek/sederhana.');
    }
    if (attempts >= MAX_ATTEMPTS) throw sizeError();
    attempts++;
    const [fps, quality] = levels[lvl];
    const timeout = Math.max(10 * 1000, Math.min(RUN_TIMEOUT_MS, TOTAL_BUDGET_MS - elapsed));
    const ta = Date.now();
    if (animated) {
      await encodeAnimated(input, output, { fps, quality, totalSec: sec, jobs, timeout });
    } else {
      await run('ffmpeg', webpArgs(input, output, { animated: false, fps, quality }), timeout);
    }
    const size = fs.statSync(output).size;
    console.log(`[webp] percobaan ${attempts}: ${animated ? `${fps}fps ` : ''}q${quality}${animated ? `, ${sec.toFixed(1)}dtk, ${jobs} proses` : ''} → ${((Date.now() - ta) / 1000).toFixed(1)}s, ${Math.round(size / 1024)}KB (batas ${Math.round(limit / 1024)}KB)`);
    return size;
  };

  const jobsFor = (sec) => (animated
    ? Math.max(1, Math.min(availableJobs(), Math.floor(sec / MIN_SEGMENT_SEC)))
    : 1);

  // Cari level terbaik yang muat. { ok: true } = berhasil (hasil ada di `output`);
  // { ok: false, lowestSize } = level terendah pun kebesaran.
  const search = async (sec) => {
    const jobs = jobsFor(sec);
    let lo = -1; // level terakhir yang gagal (kebesaran)
    let hi = null; // level terbaik yang muat
    let idx = 0;
    for (;;) {
      const size = await attempt(idx, sec, jobs);
      if (size <= limit) {
        hi = idx;
        fs.copyFileSync(output, best);
        // sudah paling bagus, atau sudah cukup mepet batas: tidak perlu mencoba lagi
        if (hi - lo <= 1 || size / limit > 0.9) break;
        idx = Math.floor((lo + hi) / 2);
      } else {
        lo = idx;
        if (hi !== null) {
          if (hi - lo <= 1) break;
          idx = Math.floor((lo + hi) / 2);
        } else {
          if (idx >= levels.length - 1) return { ok: false, lowestSize: size };
          const r = size / limit;
          idx = Math.min(levels.length - 1, lo + (r > 3 ? 4 : r > 2 ? 3 : r > 1.4 ? 2 : 1));
        }
      }
    }
    fs.copyFileSync(best, output); // pulihkan hasil terbaik (output bisa berisi percobaan yang gagal)
    return { ok: true };
  };

  try {
    const first = await search(fullSec);
    if (first.ok) return { shortenedTo: null };

    if (animated) {
      // Ukuran kira-kira sebanding durasi: hitung durasi yang muat dari rasio kebesaran
      let sec = fullSec;
      let size = first.lowestSize;
      for (let i = 0; i < 3; i++) {
        sec *= (limit / size) * 0.9;
        if (sec < MIN_SHORTENED_SEC) break;
        size = await attempt(levels.length - 1, sec, jobsFor(sec));
        if (size <= limit) return { shortenedTo: sec };
      }
    }
  } finally {
    fs.rmSync(best, { force: true });
  }
  throw sizeError();
}

/** Audio apa pun -> OGG Opus mono 48 kHz, maks 10 detik. */
async function toOpus(input, output, { start = 0 } = {}) {
  await run('ffmpeg', [
    '-y', '-nostdin', ...(start > 0 ? ['-ss', String(start)] : []), '-t', String(MAX_AUDIO_SECONDS), '-i', input, '-vn',
    '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '32k', output,
  ]);
}

module.exports = {
  checkFfmpeg, hasAudio, hasAudioBuffer, getDuration, toStickerWebp, toOpus, ANIMATED_LEVELS,
  MAX_VISUAL_SECONDS, MAX_AUDIO_SECONDS, MAX_ANIMATED_BYTES, MAX_STATIC_BYTES,
};
