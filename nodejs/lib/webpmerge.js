'use strict';
/**
 * Menyambung beberapa WebP animasi (hasil encode paralel per potongan waktu)
 * menjadi satu WebP animasi. Hanya menyusun ulang chunk RIFF, tanpa decode ulang.
 */
const { parseChunks, makeChunk } = require('./exif');

const ANMF_FLAGS_OFFSET = 15; // X(3) Y(3) W(3) H(3) Durasi(3) lalu byte flags
const NO_BLEND = 0x02;

function mergeAnimatedWebp(buffers) {
  let vp8x = null;
  let anim = null;
  let alpha = false;
  const frames = [];

  buffers.forEach((buf, i) => {
    const chunks = parseChunks(buf);
    const hx = chunks.find((c) => c.fourcc === 'VP8X');
    if (!hx || !chunks.some((c) => c.fourcc === 'ANMF')) {
      throw new Error('potongan bukan WebP animasi');
    }
    if (i === 0) {
      vp8x = Buffer.from(hx.data);
      anim = chunks.find((c) => c.fourcc === 'ANIM');
    } else if (!hx.data.subarray(4, 10).equals(vp8x.subarray(4, 10))) {
      throw new Error('ukuran kanvas antar potongan berbeda');
    }
    if (hx.data[0] & 0x10) alpha = true;

    chunks.filter((c) => c.fourcc === 'ANMF').forEach((c, j) => {
      const data = Buffer.from(c.data);
      // Frame pertama tiap potongan (selain yang pertama) menimpa kanvas, tidak dicampur dengan frame sebelumnya
      if (i > 0 && j === 0) data[ANMF_FLAGS_OFFSET] |= NO_BLEND;
      frames.push({ fourcc: 'ANMF', data });
    });
  });

  if (!anim || !frames.length) throw new Error('tidak ada frame untuk disambung');
  vp8x[0] = (vp8x[0] | 0x02 | (alpha ? 0x10 : 0)) & ~0x08; // animasi (+alpha), EXIF ditambah belakangan

  const body = Buffer.concat([
    makeChunk('VP8X', vp8x),
    makeChunk('ANIM', anim.data),
    ...frames.map((f) => makeChunk(f.fourcc, f.data)),
  ]);
  const head = Buffer.alloc(12);
  head.write('RIFF', 0, 'ascii');
  head.writeUInt32LE(4 + body.length, 4);
  head.write('WEBP', 8, 'ascii');
  return Buffer.concat([head, body]);
}

module.exports = { mergeAnimatedWebp };
