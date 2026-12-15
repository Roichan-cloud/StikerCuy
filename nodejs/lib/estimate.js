'use strict';
/** Coba buat stikernya (tanpa mengirim) lalu laporkan ukurannya terhadap batas WhatsApp. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ff = require('./ffmpeg');

async function estimate(visual, audioBuf, { audioStart = 0 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'est-'));
  try {
    const vPath = path.join(dir, 'visual.bin');
    fs.writeFileSync(vPath, visual.buf);
    const animated = visual.kind === 'video';
    const visualSec = animated ? await ff.getDuration(vPath) : 0;
    const limit = animated ? ff.MAX_ANIMATED_BYTES : ff.MAX_STATIC_BYTES;
    const out = { animated, visualSec, limitKB: Math.round(limit / 1024) };
    const webp = path.join(dir, 'e.webp');
    try {
      const info = await ff.toStickerWebp(vPath, webp, animated, { durationSec: visualSec });
      const size = fs.statSync(webp).size;
      out.ok = true; out.sizeKB = Math.round(size / 1024); out.shortenedTo = (info && info.shortenedTo) || null;
      out.status = out.shortenedTo ? 'shortened' : size / limit > 0.9 ? 'tight' : 'ok';
    } catch (e) {
      out.ok = false; out.status = 'fail'; out.message = String((e && e.message) || e).split('\n')[0];
    }
    if (audioBuf) {
      const aPath = path.join(dir, 'audio.bin');
      fs.writeFileSync(aPath, audioBuf);
      try {
        const total = await ff.getDuration(aPath);
        out.audioSec = Math.max(0, total - audioStart); out.trimmedAudio = out.audioSec > ff.MAX_AUDIO_SECONDS + 0.2;
        if (audioStart > 0 && audioStart >= total - 0.3) { out.audioProblem = 'Titik mulai audio melewati akhir lagu.'; out.ok = false; out.status = 'fail'; out.message = out.audioProblem; }
      } catch { /* abaikan */ }
    }
    return out;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

module.exports = { estimate };
