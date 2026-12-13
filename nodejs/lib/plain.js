'use strict';
/** Stiker biasa (tanpa suara) dengan nama paket + pembuat. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ff = require('./ffmpeg');
const { addStickerExif } = require('./exif');
const human = require('./human');

async function makePlainAndSend(sock, jid, visual, names = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plain-'));
  try {
    const vPath = path.join(dir, 'visual.bin');
    const webpPath = path.join(dir, 'sticker.webp');
    fs.writeFileSync(vPath, visual.buf);
    const animated = visual.kind === 'video';
    const durationSec = animated ? await ff.getDuration(vPath) : 0;
    await ff.toStickerWebp(vPath, webpPath, animated, { durationSec });
    const webp = addStickerExif(fs.readFileSync(webpPath), { pack: names.pack || '', author: names.author || '' });
    await human.typing(sock, jid, 600, 1400);
    await sock.sendMessage(jid, { sticker: webp, isAnimated: animated });
    return { sound: false };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

module.exports = { makePlainAndSend };
