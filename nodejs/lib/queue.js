'use strict';
/**
 * Antrean pekerjaan FIFO dengan batas paralel.
 * Satu stiker = satu pekerjaan, supaya ffmpeg tidak jalan berkali-kali bersamaan di HP.
 */
class JobQueue {
  constructor({ concurrency = 1, maxWaiting = 8 } = {}) {
    this.concurrency = Math.max(1, concurrency);
    this.maxWaiting = Math.max(0, maxWaiting);
    this.running = 0;
    this.waiting = [];
  }

  /** Jumlah pekerjaan yang sedang jalan + menunggu. */
  get length() { return this.running + this.waiting.length; }

  /** Job baru harus menunggu (semua slot terpakai atau sudah ada yang mengantre)? */
  get willWait() { return this.running >= this.concurrency || this.waiting.length > 0; }

  /** Antrean menunggu sudah penuh? */
  get isFull() { return this.willWait && this.waiting.length >= this.maxWaiting; }

  /** Nomor antrean yang akan didapat job baru (1 = giliran langsung). */
  get nextPosition() { return this.length + 1; }

  /**
   * Tambahkan pekerjaan. Mengembalikan Promise hasil task().
   * onStart dipanggil tepat saat giliran tiba (errornya diabaikan).
   */
  add(task, { onStart } = {}) {
    return new Promise((resolve, reject) => {
      this.waiting.push({ task, onStart, resolve, reject });
      this._pump();
    });
  }

  _pump() {
    while (this.running < this.concurrency && this.waiting.length) {
      const job = this.waiting.shift();
      this.running++;
      (async () => {
        try {
          try { await job.onStart?.(); } catch { /* abaikan */ }
          job.resolve(await job.task());
        } catch (err) {
          job.reject(err);
        } finally {
          this.running--;
          this._pump();
        }
      })();
    }
  }
}

module.exports = { JobQueue };
