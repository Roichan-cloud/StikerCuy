'use strict';
/**
 * Membuat bot terasa wajar: indikator "sedang mengetik" + jeda acak sebelum membalas.
 * Matikan dengan HUMAN_DELAY=0.
 */
const enabled = () => process.env.HUMAN_DELAY !== '0';
const rand = (min, max) => min + Math.random() * (max - min);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function typing(sock, jid, minMs = 700, maxMs = 1600) {
  if (!enabled() || !sock) return;
  try {
    await sock.presenceSubscribe?.(jid);
    await sock.sendPresenceUpdate?.('composing', jid);
    await sleep(rand(minMs, maxMs));
    await sock.sendPresenceUpdate?.('paused', jid);
  } catch { /* indikator hanya pemanis, jangan sampai mengganggu balasan */ }
}

/** Kirim teks dengan jeda mengetik yang sebanding panjang teksnya (maks ~3 detik). */
async function sendText(sock, jid, text, quoted) {
  const base = Math.min(400 + text.length * 12, 2200);
  await typing(sock, jid, base, base + 500);
  return sock.sendMessage(jid, { text }, quoted ? { quoted } : undefined);
}

module.exports = { typing, sendText, sleep };
