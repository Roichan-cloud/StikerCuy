'use strict';
/**
 * Menulis metadata stiker WhatsApp (nama paket + nama pembuat) ke file WebP
 * sebagai chunk EXIF, tanpa library tambahan (tanpa sharp/webpmux).
 * Dua nama inilah yang tampil di info stiker WhatsApp.
 */
const crypto = require('node:crypto');

const TIFF_HEADER = Buffer.from([
  0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57,
  0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
]);

function buildExif({ pack, author }) {
  // id stabil: stiker dengan nama yang sama dikelompokkan sebagai satu paket
  const id = crypto.createHash('sha1').update(`${pack}\0${author}`).digest('hex');
  // kolom yang kosong tidak ditulis sama sekali
  const meta = { 'sticker-pack-id': id };
  if (pack) meta['sticker-pack-name'] = pack;
  if (author) meta['sticker-pack-publisher'] = author;
  meta.emojis = [];
  const json = Buffer.from(JSON.stringify(meta), 'utf8');
  const exif = Buffer.concat([TIFF_HEADER, json]);
  exif.writeUInt32LE(json.length, 14);
  return exif;
}

function parseChunks(buf) {
  if (buf.length < 12 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') {
    throw new Error('Bukan file WebP yang valid');
  }
  const chunks = [];
  let pos = 12;
  while (pos + 8 <= buf.length) {
    const fourcc = buf.toString('ascii', pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    const end = pos + 8 + size;
    if (end > buf.length) throw new Error('File WebP terpotong');
    chunks.push({ fourcc, data: buf.subarray(pos + 8, end) });
    pos = end + (size & 1);
  }
  return chunks;
}

function makeChunk(fourcc, data) {
  const head = Buffer.alloc(8);
  head.write(fourcc, 0, 'ascii');
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data, Buffer.alloc(data.length & 1)]);
}

function dimensions(chunk) {
  if (chunk.fourcc === 'VP8 ') {
    const d = chunk.data;
    return { w: d.readUInt16LE(6) & 0x3fff, h: d.readUInt16LE(8) & 0x3fff, alpha: false };
  }
  if (chunk.fourcc === 'VP8L') {
    const v = chunk.data.readUInt32LE(1);
    return { w: (v & 0x3fff) + 1, h: ((v >>> 14) & 0x3fff) + 1, alpha: ((v >>> 28) & 1) === 1 };
  }
  throw new Error(`Format WebP tidak dikenali (${chunk.fourcc})`);
}

function vp8xPayload(flags, w, h) {
  const b = Buffer.alloc(10);
  b[0] = flags;
  b.writeUIntLE(w - 1, 4, 3);
  b.writeUIntLE(h - 1, 7, 3);
  return b;
}

/** Kembalikan Buffer WebP baru yang sudah berisi nama paket & pembuat. */
function addStickerExif(webp, { pack = '', author = '' }) {
  const all = parseChunks(webp);
  const chunks = all.filter((c) => c.fourcc !== 'EXIF');
  if (!chunks.length) throw new Error('WebP kosong');

  // Nama paket dan pembuat sama-sama kosong: jangan tulis metadata apa pun (dan buang yang lama, mis. dari stiker orang lain).
  if (!pack && !author) {
    if (chunks.length === all.length) return webp;
    if (chunks[0].fourcc === 'VP8X') { const d = Buffer.from(chunks[0].data); d[0] &= ~0x08; chunks[0] = { fourcc: 'VP8X', data: d }; }
    const body = Buffer.concat(chunks.map((c) => makeChunk(c.fourcc, c.data)));
    const head = Buffer.alloc(12);
    head.write('RIFF', 0, 'ascii'); head.writeUInt32LE(4 + body.length, 4); head.write('WEBP', 8, 'ascii');
    return Buffer.concat([head, body]);
  }

  if (chunks[0].fourcc === 'VP8X') {
    const data = Buffer.from(chunks[0].data);
    data[0] |= 0x08; // flag EXIF
    chunks[0] = { fourcc: 'VP8X', data };
  } else {
    const { w, h, alpha } = dimensions(chunks[0]);
    chunks.unshift({ fourcc: 'VP8X', data: vp8xPayload((alpha ? 0x10 : 0) | 0x08, w, h) });
  }
  chunks.push({ fourcc: 'EXIF', data: buildExif({ pack, author }) });

  const body = Buffer.concat(chunks.map((c) => makeChunk(c.fourcc, c.data)));
  const head = Buffer.alloc(12);
  head.write('RIFF', 0, 'ascii');
  head.writeUInt32LE(4 + body.length, 4);
  head.write('WEBP', 8, 'ascii');
  return Buffer.concat([head, body]);
}

/** Baca kembali nama dari WebP (dipakai untuk tes). */
function readStickerExif(webp) {
  const c = parseChunks(webp).find((x) => x.fourcc === 'EXIF');
  if (!c) return null;
  const len = c.data.readUInt32LE(14);
  return JSON.parse(c.data.subarray(22, 22 + len).toString('utf8'));
}

/** Info singkat WebP: animasi atau bukan, dan durasinya (ms). Melempar error kalau bukan WebP. */
function webpInfo(webp) {
  const anmf = parseChunks(webp).filter((c) => c.fourcc === 'ANMF');
  return {
    animated: anmf.length > 0,
    durationMs: anmf.reduce((sum, c) => sum + c.data.readUIntLE(12, 3), 0),
  };
}

module.exports = {
  webpInfo, addStickerExif, readStickerExif, buildExif, parseChunks, makeChunk };
