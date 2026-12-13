'use strict';

/** Error yang pesannya memang untuk ditampilkan ke pengguna apa adanya. */
class UserError extends Error {
  constructor(message) { super(message); this.name = 'UserError'; }
}

/** Ubah error teknis jadi pesan ramah dan spesifik (detail teknis tetap ada di log terminal). */
function explain(err) {
  if (err instanceof UserError) return `❌ ${err.message}`;

  const msg = String(err?.message || err || '');
  const status = err?.output?.statusCode || err?.statusCode || err?.status;

  if (/terlalu lama/i.test(msg)) {
    return '⏱️ Prosesnya terlalu lama dan dihentikan (HP kewalahan). Coba video yang lebih pendek atau resolusinya lebih kecil.';
  }
  if (/masih lebih dari \d+KB/i.test(msg)) {
    return '📦 Hasil stikernya terlalu besar walau sudah dikompres. Coba video yang lebih pendek atau lebih sederhana (sedikit gerakan dan detail).';
  }
  if (/bukan file webp|webp terpotong|format webp tidak dikenali|webp kosong/i.test(msg)) {
    return '🖼️ Format stiker ini tidak didukung. Coba stiker biasa atau animasi.';
  }
  if (status === 404 || status === 410 || /status code (404|410)|empty media key|media.*(expired|not found)/i.test(msg)) {
    return '🕘 File ini sudah tidak tersedia di server WhatsApp (kedaluwarsa). Kirim ulang file-nya, lalu balas dengan perintahnya lagi.';
  }
  if (/ENOSPC|no space left/i.test(msg)) {
    return '💾 Penyimpanan HP penuh. Kosongkan ruang dulu, lalu coba lagi.';
  }
  if (/ffmpeg gagal|ffprobe gagal|Invalid data found|moov atom|does not contain any stream/i.test(msg)) {
    return '🎞️ File-nya tidak bisa dibaca (rusak atau formatnya tidak didukung). Coba kirim ulang atau pakai file lain.';
  }
  if (/timed out|connection closed|connection failure|connection lost|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up|stream errored|not connected/i.test(msg) ||
      [408, 428, 503].includes(status)) {
    return '📡 Koneksi bot ke WhatsApp sedang tidak stabil. Tunggu sebentar lalu coba lagi.';
  }
  return '⚠️ Terjadi kesalahan yang tidak terduga. Coba lagi; kalau terus begitu, kabari pemilik bot (detailnya ada di log).';
}

module.exports = { UserError, explain };
