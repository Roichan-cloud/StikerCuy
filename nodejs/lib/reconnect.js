'use strict';
/**
 * Jeda konek ulang yang makin lama (exponential backoff + sedikit acak),
 * dan penentuan tindakan berdasarkan kode putus koneksi dari WhatsApp.
 */
class Backoff {
  constructor({ base = 2000, max = 60000, factor = 2, jitter = 0.2, random = Math.random } = {}) {
    Object.assign(this, { base, max, factor, jitter, random });
    this.attempts = 0;
  }

  /** Jeda (ms) untuk percobaan berikutnya: ~2s, 4s, 8s, 16s, ... maksimal `max`. */
  next() {
    const raw = Math.min(this.base * this.factor ** this.attempts, this.max);
    this.attempts++;
    const jitter = 1 + (this.random() * 2 - 1) * this.jitter;
    return Math.min(this.max, Math.round(raw * jitter));
  }

  reset() { this.attempts = 0; }
}

/**
 * logout    : sesi dicabut dari HP -> berhenti, perlu login ulang
 * replaced  : sesi dipakai di tempat lain -> berhenti (jangan rebutan)
 * forbidden : akun ditolak/dibatasi WhatsApp -> berhenti, jangan dipaksa
 * restart   : WhatsApp minta konek ulang (normal setelah pairing) -> langsung
 * retry     : gangguan biasa -> konek ulang dengan jeda bertahap
 */
function classifyClose(statusCode) {
  switch (statusCode) {
    case 401: return 'logout';
    case 440: return 'replaced';
    case 403: return 'forbidden';
    case 515: return 'restart';
    default: return 'retry';
  }
}

module.exports = { Backoff, classifyClose };
