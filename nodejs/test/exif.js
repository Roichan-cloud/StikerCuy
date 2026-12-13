'use strict';
// Metadata stiker: kolom kosong tidak ditulis; teks panjang & baris baru utuh.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { addStickerExif, readStickerExif } = require('../lib/exif');
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ex-'));
const mk = (name, args) => { const f = path.join(d, name); execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=64x64:rate=5:duration=1', ...args, f]); return fs.readFileSync(f); };
const still = mk('a.webp', ['-frames:v', '1']);
const anim = mk('b.webp', ['-c:v', 'libwebp', '-loop', '0']);
for (const [label, src] of [['statis', still], ['animasi', anim]]) {
  // keduanya kosong: tidak ada EXIF sama sekali
  const none = addStickerExif(src, { pack: '', author: '' });
  assert.strictEqual(readStickerExif(none), null, label + ': EXIF harus tidak ada');
  // hanya nama paket
  const onlyPack = readStickerExif(addStickerExif(src, { pack: 'Koleksi', author: '' }));
  assert.strictEqual(onlyPack['sticker-pack-name'], 'Koleksi'); assert.ok(!('sticker-pack-publisher' in onlyPack), label + ': publisher harus tidak ada');
  // hanya pembuat
  const onlyAuthor = readStickerExif(addStickerExif(src, { pack: '', author: 'Budi' }));
  assert.strictEqual(onlyAuthor['sticker-pack-publisher'], 'Budi'); assert.ok(!('sticker-pack-name' in onlyAuthor), label + ': nama paket harus tidak ada');
  // teks sangat panjang + baris baru + emoji, tidak dipotong
  const long = ('Baris panjang ' + 'x'.repeat(300) + '\nBaris dua 😀').repeat(3);
  const full = readStickerExif(addStickerExif(src, { pack: long, author: long }));
  assert.strictEqual(full['sticker-pack-name'], long); assert.strictEqual(full['sticker-pack-publisher'], long);
  // metadata lama (dari stiker orang lain) dibuang kalau kedua kolom kosong
  const withOld = addStickerExif(src, { pack: 'Milik orang', author: 'Orang' });
  assert.strictEqual(readStickerExif(addStickerExif(withOld, { pack: '', author: '' })), null, label + ': EXIF lama harus dibuang');
  // hasil tetap WebP yang bisa dibaca ffprobe
  const f = path.join(d, 'cek.webp'); fs.writeFileSync(f, addStickerExif(withOld, { pack: '', author: '' }));
  execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width', '-of', 'csv=p=0', f]);
  console.log('OK  exif', label);
}
console.log('Semua tes exif lolos.');
