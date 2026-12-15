'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const baileys = require('@whiskeysockets/baileys');
const { buildAudioStickerPayload, installPatch } = require('./protobuf');
const ff = require('./ffmpeg');
const { addStickerExif, webpInfo } = require('./exif');
const human = require('./human');
const { UserError } = require('./errors');

const { prepareWAMessageMedia, proto } = baileys;
installPatch(proto);

/**
 * Upload stiker + audio lalu kirim sebagai SATU pesan sound sticker.
 */
async function sendSoundSticker(sock, jid, webp, ogg, { animated, seconds }) {
  const upload = sock.waUploadToServer;

  const stk = await prepareWAMessageMedia(
    { sticker: webp, mimetype: 'image/webp', isAnimated: animated, width: 512, height: 512 },
    { upload },
  );
  const aud = await prepareWAMessageMedia(
    { audio: ogg, mimetype: 'audio/ogg; codecs=opus', seconds, ptt: false },
    { upload },
  );

  const stickerBytes = proto.Message.StickerMessage.encode(stk.stickerMessage).finish();
  const audioBytes = proto.Message.AudioMessage.encode(aud.audioMessage).finish();
  const payload = buildAudioStickerPayload(stickerBytes, audioBytes);

  await sock.relayMessage(jid, { stickerMessage: stk.stickerMessage, __audioSticker: payload }, {});
}

/**
 * visual: { buf, kind: 'image' | 'video' | 'sticker' }
 * audioBuf: Buffer audio terpisah; kalau null, pakai suara dari video itu sendiri.
 * names: { pack, author } -> dua nama yang tampil di info stiker.
 * Mengembalikan { sound, trimmedVisual, trimmedAudio, visualSec, audioSec }
 * (sound=false berarti jatuh ke stiker biasa).
 */
async function makeAndSend(sock, jid, visual, audioBuf, names = {}, opts = {}) {
  const audioStart = audioBuf ? Math.max(0, Number(opts.audioStart) || 0) : 0;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sss-'));
  try {
    const vPath = path.join(dir, 'visual.bin');
    const webpPath = path.join(dir, 'sticker.webp');
    const oggPath = path.join(dir, 'audio.ogg');
    const isSticker = visual.kind === 'sticker';

    let aPath = vPath;
    if (audioBuf) {
      aPath = path.join(dir, 'audio.bin');
      fs.writeFileSync(aPath, audioBuf);
    }
    if (isSticker && !audioBuf) throw new UserError('Stiker tidak punya suara. Pilih audionya dulu.');
    if (!isSticker) fs.writeFileSync(vPath, visual.buf);
    if (!(await ff.hasAudio(aPath))) {
      throw new UserError('Video/audio yang kamu pilih untuk suara ternyata tidak punya suara. Pilih file lain yang ada suaranya.');
    }

    const t0 = Date.now();
    let animated;
    let visualSec;
    let rawWebp;

    if (isSticker) {
      // Stiker WhatsApp sudah WebP 512x512 yang valid: dipakai apa adanya (tanpa encode ulang).
      // Catatan: ffmpeg tidak bisa mendekode WebP animasi, jadi memang tidak boleh lewat ffmpeg.
      const meta = webpInfo(visual.buf); // melempar error kalau bukan WebP
      animated = meta.animated;
      visualSec = meta.durationMs / 1000;
      rawWebp = visual.buf;
    } else {
      animated = visual.kind === 'video';
      visualSec = animated ? await ff.getDuration(vPath) : 0;
    }
    const audioSec = await ff.getDuration(aPath);
    if (audioStart > 0 && audioStart >= audioSec - 0.3) throw new UserError('Titik mulai audio melewati akhir lagu. Geser titik mulainya ke depan.');
    const info = {
      visualSec, audioSec,
      trimmedVisual: !isSticker && animated && visualSec > ff.MAX_VISUAL_SECONDS + 0.2,
      trimmedAudio: audioSec - audioStart > ff.MAX_AUDIO_SECONDS + 0.2,
    };

    // Dikerjakan bersamaan; visual dipotong ke 8 detik, audio ke 10 detik
    const [visualInfo] = await Promise.all([
      isSticker ? null : ff.toStickerWebp(vPath, webpPath, animated, { durationSec: visualSec }),
      ff.toOpus(aPath, oggPath, { start: audioStart }),
    ]);
    info.shortenedTo = visualInfo?.shortenedTo || null;

    const webp = addStickerExif(rawWebp || fs.readFileSync(webpPath), {
      pack: names.pack || '',
      author: names.author || '',
    });
    const ogg = fs.readFileSync(oggPath);
    const seconds = Math.max(1, Math.min(ff.MAX_AUDIO_SECONDS, Math.ceil(await ff.getDuration(oggPath))));

    const t1 = Date.now();
    await human.typing(sock, jid, 600, 1400); // indikator "mengetik" + jeda acak sebelum stiker muncul
    try {
      await sendSoundSticker(sock, jid, webp, ogg, { animated, seconds });
      console.log(`[stiker] ffmpeg ${((t1 - t0) / 1000).toFixed(1)}s, upload+kirim ${((Date.now() - t1) / 1000).toFixed(1)}s (webp ${Math.round(webp.length / 1024)}KB${isSticker ? ', dari stiker' : ''})`);
      return { ...info, sound: true };
    } catch (err) {
      console.error('[sound sticker gagal, kirim stiker biasa]', err);
      await sock.sendMessage(jid, { sticker: webp, isAnimated: animated });
      return { ...info, sound: false, error: err };
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

module.exports = { makeAndSend, sendSoundSticker };
