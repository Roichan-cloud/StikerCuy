#!/usr/bin/env bash
# Menyalin React (UMD) dan font ke nodejs/public. Dijalankan sebelum membangun APK.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PUB="$ROOT/nodejs/public"
cd "$ROOT/ui"
npm install --no-audit --no-fund
mkdir -p "$PUB/vendor" "$PUB/fonts"
cp node_modules/react/umd/react.production.min.js "$PUB/vendor/react.js"
cp node_modules/react-dom/umd/react-dom.production.min.js "$PUB/vendor/react-dom.js"
[ -s "$PUB/vendor/react.js" ] && [ -s "$PUB/vendor/react-dom.js" ] || { echo "React UMD gagal disalin"; exit 1; }
for w in 600 700 800; do cp "node_modules/@fontsource/sora/files/sora-latin-$w-normal.woff2" "$PUB/fonts/sora-$w.woff2" || echo "peringatan: font Sora $w tidak ditemukan (pakai font sistem)"; done
for w in 400 600; do cp "node_modules/@fontsource/inter/files/inter-latin-$w-normal.woff2" "$PUB/fonts/inter-$w.woff2" || echo "peringatan: font Inter $w tidak ditemukan (pakai font sistem)"; done
ls -l "$PUB/vendor" "$PUB/fonts"
