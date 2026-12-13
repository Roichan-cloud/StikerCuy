#!/usr/bin/env bash
# Membangun APK debug. Dijalankan dari root repo (lihat .github/workflows/build.yml).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FFOUT="${FFMPEG_OUT:-$ROOT/ffmpeg-out}"
[ -f "$FFOUT/libffmpeg.so" ] && [ -f "$FFOUT/libffprobe.so" ] || { echo "libffmpeg.so/libffprobe.so tidak ada di $FFOUT"; exit 1; }

cd "$ROOT/app"
npm install --no-audit --no-fund

echo "== Proyek Node.js =="
rm -rf www/nodejs && mkdir -p www/nodejs
cp -r "$ROOT/nodejs/." www/nodejs/
rm -rf www/nodejs/test
( cd www/nodejs && npm install --omit=dev --omit=optional --no-audit --no-fund )

echo "== Proyek Android =="
rm -rf android
npx cap add android
python3 "$ROOT/scripts/patch-android.py" android
PKG=android/app/src/main/java/app/stikersuara
mkdir -p "$PKG"
rm -f "$PKG"/MainActivity.*
cp native/*.java "$PKG"/
mkdir -p android/app/src/main/jniLibs/arm64-v8a
cp "$FFOUT/libffmpeg.so" "$FFOUT/libffprobe.so" android/app/src/main/jniLibs/arm64-v8a/
cp -r "$ROOT/app/resources/android-res/." android/app/src/main/res/
npx cap sync android

echo "== Gradle =="
cd android
chmod +x gradlew
./gradlew assembleDebug --no-daemon --stacktrace
mkdir -p "$ROOT/dist"
cp app/build/outputs/apk/debug/app-debug.apk "$ROOT/dist/StikerCuy-debug.apk"
ls -lh "$ROOT/dist"
