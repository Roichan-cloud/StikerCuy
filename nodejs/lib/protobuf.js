'use strict';
/**
 * Helper protobuf tingkat rendah + patch encoder Baileys untuk "sound sticker".
 *
 * Struktur pesan (berdasarkan PR #101 di flextofc804/proyects-bot-, BELUM
 * diverifikasi sendiri ke server WhatsApp):
 *
 *   Message.audioStickerMessage   (field 134)  -> FutureProofMessage
 *     FutureProofMessage.message  (field 1)    -> Message
 *       Message.stickerMessage    (field 26)   -> StickerMessage
 *         StickerMessage.audioMessage (field 26) -> AudioMessage (oneof baru)
 */

const AUDIO_STICKER_FIELD = 134; // Message.audioStickerMessage
const STICKER_FIELD = 26; // Message.stickerMessage
const STICKER_AUDIO_FIELD = 26; // StickerMessage.audioMessage
const FUTURE_PROOF_INNER_FIELD = 1; // FutureProofMessage.message

function varint(n) {
  const out = [];
  while (n > 127) {
    out.push((n % 128) | 128);
    n = Math.floor(n / 128);
  }
  out.push(n);
  return Buffer.from(out);
}

const tag = (field, wire) => varint(field * 8 + wire);

/** field bertipe length-delimited (wire type 2) */
const lenField = (field, buf) =>
  Buffer.concat([tag(field, 2), varint(buf.length), Buffer.from(buf)]);

/**
 * Bangun payload untuk Message field 134 dari bytes StickerMessage dan
 * AudioMessage yang sudah di-encode.
 */
function buildAudioStickerPayload(stickerBytes, audioBytes) {
  const stickerWithAudio = Buffer.concat([
    Buffer.from(stickerBytes),
    lenField(STICKER_AUDIO_FIELD, audioBytes),
  ]);
  const innerMessage = lenField(STICKER_FIELD, stickerWithAudio);
  return lenField(FUTURE_PROOF_INNER_FIELD, innerMessage);
}

/**
 * Patch proto.Message.encode: kalau objek pesan membawa `__audioSticker`
 * (Buffer), field 134 ditulis manual dan `stickerMessage` biasa dilewati.
 * Properti `stickerMessage` tetap ada di objek supaya logika Baileys
 * (mis. deteksi tipe media) masih mengenali ini sebagai stiker.
 */
function installPatch(proto) {
  if (proto.Message.__soundStickerPatched) return;
  const original = proto.Message.encode;
  proto.Message.encode = function patchedEncode(message, writer) {
    if (message && message.__audioSticker) {
      const { __audioSticker, stickerMessage, ...rest } = message; // eslint-disable-line no-unused-vars
      const w = original.call(this, rest, writer);
      w.uint32(((AUDIO_STICKER_FIELD << 3) | 2) >>> 0).bytes(__audioSticker);
      return w;
    }
    return original.call(this, message, writer);
  };
  proto.Message.__soundStickerPatched = true;
}

module.exports = {
  AUDIO_STICKER_FIELD,
  varint,
  tag,
  lenField,
  buildAudioStickerPayload,
  installPatch,
};
