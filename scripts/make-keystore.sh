#!/usr/bin/env bash
# Membuat kunci tanda tangan APK (SEKALI SAJA) dan menyiapkan isinya untuk GitHub Secrets.
# Di Termux: pkg install openjdk-17
set -euo pipefail
command -v keytool >/dev/null || { echo "keytool tidak ada. Di Termux jalankan: pkg install openjdk-17"; exit 1; }
[ ! -e stikercuy-release.jks ] || { echo "stikercuy-release.jks sudah ada. Jangan dibuat ulang (kunci baru = tidak bisa update). Hapus manual kalau memang yakin."; exit 1; }
read -rsp "Buat kata sandi kunci (minimal 6 karakter): " PASS; echo
read -rsp "Ulangi kata sandi: " PASS2; echo
[ "$PASS" = "$PASS2" ] && [ "${#PASS}" -ge 6 ] || { echo "Kata sandi tidak sama atau kurang dari 6 karakter."; exit 1; }
keytool -genkeypair -keystore stikercuy-release.jks -alias stikercuy -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass "$PASS" -keypass "$PASS" -dname "CN=StikerCuy, O=IAN STUDIO LOCALIZE, C=ID"
base64 -w0 stikercuy-release.jks > keystore.b64
cat <<MSG

Selesai. Dua file dibuat di folder ini:
  stikercuy-release.jks  -> CADANGKAN (mis. ke Google Drive). Jika hilang, aplikasi tidak bisa di-update lagi.
  keystore.b64           -> isinya ditempel ke GitHub Secrets

Buka GitHub -> repo -> Settings -> Secrets and variables -> Actions -> New repository secret, buat 4 secret:
  KEYSTORE_BASE64    = isi file keystore.b64   (cat keystore.b64, salin semuanya)
  KEYSTORE_PASSWORD  = kata sandi yang tadi kamu ketik
  KEY_ALIAS          = stikercuy
  KEY_PASSWORD       = kata sandi yang sama

JANGAN commit file .jks / .b64 ke repo (sudah ada di .gitignore).
MSG
