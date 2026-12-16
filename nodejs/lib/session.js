'use strict';
/** Satu sesi WhatsApp (Baileys) yang dikendalikan lewat web: tautkan, status, daftar chat, putus. */
const fs = require('node:fs');
const path = require('node:path');
const baileys = require('@whiskeysockets/baileys');
const pino = require('pino');
const QRCode = require('qrcode');
const { Backoff, classifyClose } = require('./reconnect');

const makeWASocket = baileys.default?.default || baileys.default || baileys.makeWASocket;
const { useMultiFileAuthState, fetchLatestBaileysVersion } = baileys;
const SKIP = /@(broadcast|newsletter)$/;
const CLOSE = { 401: 'Perangkat dikeluarkan dari WhatsApp', 403: 'Akun ditolak atau dibatasi WhatsApp', 408: 'Koneksi kehabisan waktu', 411: 'Versi multi-perangkat tidak cocok', 428: 'Koneksi ditutup', 440: 'Sesi dipakai di perangkat lain', 500: 'Sesi rusak', 503: 'Layanan WhatsApp tidak tersedia', 515: 'WhatsApp meminta koneksi dimulai ulang' };

class WaSession {
  constructor({ authDir = path.join(process.cwd(), 'auth') } = {}) {
    this.authDir = authDir;
    this.sock = null;
    this.state = 'idle'; // idle | connecting | pairing | connected | closed
    this.qr = null; // data URL gambar QR
    this.code = null; // kode pairing
    this.message = '';
    this.pairingNumber = '';
    this.stopped = false;
    this.backoff = new Backoff({ base: 2000, max: 60000 });
    this.reconnectTimer = null;
    this.stableTimer = null;
    this.names = new Map();
    this.groups = { at: 0, list: [] };
    this.codeAt = null;
    this.lastClose = null;
    this.avatars = new Map();
    this.avPending = new Map();
    this.avChain = Promise.resolve();
    this.checks = new Map();
    this.chkChain = Promise.resolve();
  }

  hasSavedLogin() {
    try { return JSON.parse(fs.readFileSync(path.join(this.authDir, 'creds.json'), 'utf8')).registered === true; } catch { return false; }
  }

  async autoStart() {
    if (!this.hasSavedLogin()) return;
    this.pairingNumber = '';
    this.state = 'connecting';
    await this.connect();
  }

  async start({ method, phone }) {
    if (this.state === 'connected') return;
    this.stopped = false;
    this.qr = null; this.code = null; this.codeAt = null; this.message = '';
    this.pairingNumber = method === 'code' ? String(phone || '').replace(/\D/g, '') : '';
    if (method === 'code' && this.pairingNumber.length < 8) {
      throw new Error('Nomor telepon tidak valid. Pakai kode negara, contoh 628123456789.');
    }
    this.state = 'connecting';
    await this.connect();
  }

  status() {
    return { state: this.state, qr: this.qr, code: this.code, codeAt: this.codeAt, message: this.message, lastClose: this.lastClose, me: this.sock?.user?.id || null };
  }

  put(id, name) {
    if (!id || SKIP.test(id) || id === 'status@broadcast') return;
    const cur = this.names.get(id);
    if (name || cur === undefined) this.names.set(id, name || cur || '');
  }

  async chats() {
    const sock = this.sock;
    if (this.state !== 'connected' || !sock) throw new Error('WhatsApp belum terhubung.');
    if (Date.now() - this.groups.at > 60000) {
      try {
        const g = await sock.groupFetchAllParticipating();
        this.groups = { at: Date.now(), list: Object.values(g).map((x) => ({ id: x.id, name: x.subject || x.id, type: 'group' })) };
      } catch (e) { console.error('[chats] gagal ambil grup:', e.message); }
    }
    const people = [...this.names].filter(([id]) => /@(s\.whatsapp\.net|lid)$/.test(id))
      .map(([id, name]) => ({ id, name: name || id.split('@')[0], type: 'chat' }));
    const byName = (a, b) => a.name.localeCompare(b.name, 'id');
    const out = [...this.groups.list.sort(byName), ...people.sort(byName)];
    const meRaw = sock.user?.id;
    if (meRaw) {
      const me = `${meRaw.split(':')[0].split('@')[0]}@s.whatsapp.net`;
      out.unshift({ id: me, name: 'Saya (pesan untuk diri sendiri)', type: 'chat' });
    }
    return out;
  }

  /** URL foto profil (ukuran kecil) atau null. Diantre satu per satu dan di-cache supaya tidak membanjiri WhatsApp. */
  avatar(jid) {
    const c = this.avatars.get(jid);
    if (c && Date.now() - c.at < (c.url ? 3600e3 : 600e3)) return Promise.resolve(c.url);
    if (this.state !== 'connected' || !this.sock) return Promise.reject(new Error('WhatsApp belum terhubung.'));
    if (this.avPending.has(jid)) return this.avPending.get(jid);
    const job = this.avChain.then(async () => {
      let url = null;
      try { url = (await this.sock.profilePictureUrl(jid, 'preview')) || null; } catch { url = null; }
      this.avatars.set(jid, { url, at: Date.now() });
      await new Promise((r) => setTimeout(r, 250));
      return url;
    }).finally(() => this.avPending.delete(jid));
    this.avChain = job.catch(() => {});
    this.avPending.set(jid, job);
    return job;
  }

  /** Apakah nomor terdaftar di WhatsApp? Mengembalikan { exists, jid }. Di-cache dan dijeda supaya tidak membanjiri WhatsApp. */
  check(number) {
    const key = String(number).replace(/\D/g, '');
    const c = this.checks.get(key);
    if (c && Date.now() - c.at < 600e3) return Promise.resolve(c.res);
    if (this.state !== 'connected' || !this.sock) return Promise.reject(new Error('WhatsApp belum terhubung.'));
    const job = this.chkChain.then(async () => {
      let res = { exists: false, jid: null };
      try {
        const r = await this.sock.onWhatsApp(`${key}@s.whatsapp.net`);
        const x = Array.isArray(r) ? r[0] : null;
        res = { exists: !!(x && x.exists), jid: x && x.exists ? x.jid : null };
      } catch (e) { await new Promise((r2) => setTimeout(r2, 800)); throw e; }
      this.checks.set(key, { res, at: Date.now() });
      await new Promise((r2) => setTimeout(r2, 800));
      return res;
    });
    this.chkChain = job.catch(() => {});
    return job;
  }

  dispose(old) {
    if (!old) return;
    for (const ev of ['connection.update', 'messages.upsert', 'creds.update']) { try { old.ev.removeAllListeners(ev); } catch { /* sudah mati */ } }
    try { old.end(undefined); } catch { /* sudah mati */ }
  }

  async logout() {
    this.stopped = true;
    clearTimeout(this.reconnectTimer); clearTimeout(this.stableTimer);
    try { await this.sock?.logout(); } catch { /* sudah terputus */ }
    this.dispose(this.sock);
    this.sock = null;
    fs.rmSync(this.authDir, { recursive: true, force: true });
    this.state = 'idle'; this.qr = null; this.code = null; this.message = '';
    this.names.clear(); this.groups = { at: 0, list: [] }; this.avatars.clear();
  }

  scheduleReconnect(reason) {
    if (this.stopped || this.reconnectTimer) return;
    const delay = this.backoff.next();
    console.log(`Terputus (${reason}). Konek ulang dalam ${Math.round(delay / 1000)} detik...`);
    this.state = 'connecting';
    this.reconnectTimer = setTimeout(() => { this.reconnectTimer = null; this.connect(); }, delay);
  }

  async connect() {
    if (this.stopped) return;
    try {
      const { state, saveCreds } = await useMultiFileAuthState(this.authDir);
      const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));
      this.dispose(this.sock);
      const s = makeWASocket({
        version,
        auth: state,
        logger: pino({ level: 'silent' }),
        markOnlineOnConnect: false,
        shouldIgnoreJid: (jid) => SKIP.test(jid || ''),
        browser: baileys.Browsers ? baileys.Browsers.ubuntu('Chrome') : ['Ubuntu', 'Chrome', '22.04.4'],
      });
      this.sock = s;
      let pairingRequested = false;
      s.ev.on('creds.update', saveCreds);

      s.ev.on('messaging-history.set', ({ chats = [], contacts = [] }) => {
        chats.forEach((c) => this.put(c.id, c.name));
        contacts.forEach((c) => this.put(c.id, c.name || c.notify));
      });
      s.ev.on('chats.upsert', (cs) => cs.forEach((c) => this.put(c.id, c.name)));
      s.ev.on('contacts.upsert', (cs) => cs.forEach((c) => this.put(c.id, c.name || c.notify)));
      s.ev.on('contacts.update', (cs) => cs.forEach((c) => this.put(c.id, c.name || c.notify)));
      s.ev.on('messages.upsert', ({ messages }) => messages.forEach((m) => {
        const jid = m.key?.remoteJid;
        if (jid && !jid.endsWith('@g.us')) this.put(jid, m.key.fromMe ? '' : m.pushName);
      }));

      s.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
        if (s !== this.sock) return;
        if (qr) {
          if (this.pairingNumber) {
            if (!pairingRequested) {
              pairingRequested = true;
              try {
                const code = await s.requestPairingCode(this.pairingNumber);
                this.code = code.match(/.{1,4}/g).join('-');
                this.codeAt = Date.now();
                this.state = 'pairing';
              } catch (e) {
                this.state = 'idle';
                this.message = `Gagal meminta kode pairing: ${e.message}`;
              }
            }
          } else {
            this.qr = await QRCode.toDataURL(qr, { margin: 1, width: 280 });
            this.state = 'pairing';
          }
        }
        if (connection === 'open') {
          this.state = 'connected'; this.qr = null; this.code = null; this.message = '';
          clearTimeout(this.stableTimer);
          this.stableTimer = setTimeout(() => this.backoff.reset(), 15000);
        }
        if (connection === 'close') {
          clearTimeout(this.stableTimer);
          const status = lastDisconnect?.error?.output?.statusCode;
          this.lastClose = { code: status ?? null, label: CLOSE[status] || 'Koneksi terputus', at: Date.now() };
          switch (classifyClose(status)) {
            case 'logout':
              this.stopped = true;
              fs.rmSync(this.authDir, { recursive: true, force: true });
              this.state = 'idle'; this.qr = null; this.code = null;
              this.message = 'Tautan dicabut dari HP. Tautkan ulang kalau ingin lanjut.';
              break;
            case 'replaced':
              this.stopped = true; this.state = 'closed';
              this.message = 'Sesi dipakai di tempat lain, jadi dihentikan di sini.';
              break;
            case 'forbidden':
              this.stopped = true; this.state = 'closed';
              this.message = 'WhatsApp menolak atau membatasi akun ini (403). Jangan dipaksa konek ulang.';
              break;
            case 'restart':
              setImmediate(() => this.connect());
              break;
            default:
              this.scheduleReconnect(`kode ${status ?? 'tidak diketahui'}`);
          }
        }
      });
    } catch (err) {
      console.error('Gagal membuat koneksi:', err.message);
      this.scheduleReconnect('gagal membuat koneksi');
    }
  }
}

module.exports = { WaSession };
