'use strict';
const assert = require('node:assert');
const http = require('node:http');
const calls = [];
const svc = http.createServer((req, res) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => { calls.push({ path: req.url, token: req.headers['x-token'], body: JSON.parse(Buffer.concat(c).toString()) }); res.end('{"ok":true}'); }); });
svc.listen(0, '127.0.0.1', async () => {
  try {
    const fg = require('../lib/fg');
    delete process.env.FFMPEG_PORT; delete process.env.FFMPEG_TOKEN;
    assert.strictEqual(await fg.show('x'), false); console.log('OK  tanpa layanan native: tidak melakukan apa-apa');
    process.env.FFMPEG_PORT = String(svc.address().port); process.env.FFMPEG_TOKEN = 'tok';
    assert.strictEqual(await fg.show('Mengirim 2/3'), true); assert.strictEqual(await fg.stop(), true);
    assert.deepStrictEqual(calls.map((c) => [c.path, c.token, c.body.action, c.body.text]), [['/fg', 'tok', 'show', 'Mengirim 2/3'], ['/fg', 'tok', 'stop', undefined]]);
    console.log('OK  notifikasi: show/stop dikirim ke layanan dengan token');
  } catch (e) { console.error(e); process.exitCode = 1; } finally { svc.close(); }
});
