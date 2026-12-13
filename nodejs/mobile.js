'use strict';
// Titik masuk di dalam aplikasi Android (nodejs-mobile).
const fs = require('node:fs');
const path = require('node:path');
const { app } = require('bridge'); // wajib di-require: menandai runtime siap
const data = app.datadir();
const tmp = path.join(data, 'tmp');
fs.rmSync(tmp, { recursive: true, force: true });
fs.mkdirSync(tmp, { recursive: true });
process.env.TMPDIR = tmp; // folder sementara yang bisa ditulis (juga dipakai ffmpeg native)
process.chdir(data); // folder "auth" (sesi WhatsApp) tersimpan di sini
app.on('pause', (lock) => lock.release());
process.on('unhandledRejection', (e) => console.error('[unhandledRejection]', e));
process.on('uncaughtException', (e) => console.error('[uncaughtException]', e));
require('./server').main().catch((e) => console.error('[main]', e));
