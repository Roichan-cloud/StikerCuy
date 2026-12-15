'use strict';
// Efek video (kecepatan, putar balik, maju-mundur, ulang) dengan ffmpeg asli.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const prep = require('../lib/prep');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fx-'));
const ffm = (...a) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...a], { stdio: 'ignore' });
const probe = (f, args) => execFileSync('ffprobe', ['-v', 'error', ...args, '-of', 'csv=p=0', f]).toString().trim();
const durOf = (buf, name = 'o.mp4') => { const f = path.join(dir, name); fs.writeFileSync(f, buf); return parseFloat(probe(f, ['-show_entries', 'format=duration'])); };
const hasAudio = (buf) => { const f = path.join(dir, 'a.mp4'); fs.writeFileSync(f, buf); return probe(f, ['-select_streams', 'a', '-show_entries', 'stream=codec_name']) !== ''; };
const V = path.join(dir, 'v.mp4'); const SIL = path.join(dir, 's.mp4');
ffm('-f', 'lavfi', '-i', 'testsrc=duration=4:size=320x240:rate=15', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', V);
ffm('-f', 'lavfi', '-i', 'testsrc=duration=4:size=320x240:rate=15', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', SIL);
const src = fs.readFileSync(V), sil = fs.readFileSync(SIL);
const near = (a, b, tol, label) => assert.ok(Math.abs(a - b) <= tol, `${label}: ${a} bukan ~${b}`);

(async () => {
  const none = await prep.prepare({ buf: src, kind: 'video', speed: '1', reverse: '0', boomerang: '0', repeat: '1' });
  assert.strictEqual(none.buf.length, src.length); console.log('OK  tanpa efek: file dipakai apa adanya');
  let r = await prep.prepare({ buf: src, kind: 'video', speed: '2' }); near(durOf(r.buf), 2, 0.4, 'kecepatan 2x'); assert.ok(hasAudio(r.buf)); console.log('OK  kecepatan 2x: ~2 dtk, suara tetap ada');
  r = await prep.prepare({ buf: src, kind: 'video', speed: '0.5' }); near(durOf(r.buf), 8, 0.6, 'kecepatan 0.5x'); console.log('OK  kecepatan 0.5x: ~8 dtk');
  r = await prep.prepare({ buf: src, kind: 'video', reverse: '1' }); near(durOf(r.buf), 4, 0.5, 'reverse'); assert.ok(hasAudio(r.buf)); console.log('OK  putar balik: durasi sama, suara ikut dibalik');
  r = await prep.prepare({ buf: src, kind: 'video', boomerang: '1' }); near(durOf(r.buf), 8, 0.7, 'boomerang'); console.log('OK  maju-mundur: ~2x durasi');
  r = await prep.prepare({ buf: src, kind: 'video', repeat: '3' }); near(durOf(r.buf), 12, 1, 'ulang 3x'); console.log('OK  ulang 3x: ~3x durasi');
  r = await prep.prepare({ buf: src, kind: 'video', start: 1, end: 3, speed: '2', repeat: '2', crop: { x: 0, y: 0, w: 0.5, h: 0.5 } }); near(durOf(r.buf), 2, 0.5, 'gabungan');
  assert.strictEqual(probe(path.join(dir, 'o.mp4'), ['-select_streams', 'v', '-show_entries', 'stream=width,height']).split('\n')[0], '160,120'); console.log('OK  gabungan trim+crop+2x+ulang: ukuran & durasi benar');
  r = await prep.prepare({ buf: sil, kind: 'video', speed: '2', boomerang: '1', repeat: '2' }); near(durOf(r.buf), 8, 1, 'tanpa audio'); assert.ok(!hasAudio(r.buf)); console.log('OK  video tanpa audio + efek lengkap');
  const img = await prep.prepare({ buf: src, kind: 'image', speed: '2' }).catch(() => null); // efek tidak berlaku untuk foto
  assert.ok(img === null || img.buf.length > 0);
  assert.strictEqual(prep.normFx({ speed: '1' }), null); assert.deepStrictEqual({ ...prep.normFx({ speed: '9', repeat: '99' }) }, { speed: 4, reverse: false, boomerang: false, repeat: 4 }); console.log('OK  batas nilai efek dijaga');
  console.log('Semua tes efek lolos.');
})().catch((e) => { console.error(e); process.exit(1); });
