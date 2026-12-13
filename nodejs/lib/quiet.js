'use strict';
/**
 * libsignal (bawaan Baileys) mencetak stack trace lewat console.* setiap kali
 * ada pesan yang belum bisa didekripsi (wajar setelah login baru / dari Status).
 * Filter ini menyembunyikan log berisik tersebut. Set SHOW_NOISE=1 untuk melihatnya.
 */
const NOISE = [
  'Failed to decrypt message with any known session',
  'Session error',
  'Bad MAC',
  'Closing open session',
  'Closing session',
  'Removing old closed session',
  'Migrating session',
  'Decrypted message with closed session',
];

function isNoise(args) {
  const first = args[0];
  const text = typeof first === 'string' ? first : (first && first.message) || '';
  return NOISE.some((n) => text.includes(n));
}

function install() {
  if (process.env.SHOW_NOISE === '1') return;
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    const original = console[level].bind(console);
    console[level] = (...args) => { if (!isNoise(args)) original(...args); };
  }
}

module.exports = { install, isNoise };
