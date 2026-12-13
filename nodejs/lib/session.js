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
    this.qr = null; this.code = null; this.message = '';
    this.pairingNumber = method === 'code' ? String(phone || '').replace(/\D/g, '') : '';
    if (method === 'code' && this.pairingNumber.length < 8) {
      throw new Error('Nomor telepon tidak valid. Pakai kode negara, contoh 628123456789.');
    }
    this.state = 'connecting';
    await this.connect();
  }

  status() {
    return { state: this.state, qr: this.qr, code: this.code, message: this.message, me: this.sock?.user?.id || null };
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
    this.names.clear(); this.groups = { at: 0, list: [] };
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
