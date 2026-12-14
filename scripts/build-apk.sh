#!/usr/bin/env bash
# Membangun APK. Jika secret keystore ada: APK rilis bertanda tangan tetap (bisa di-update tanpa hapus aplikasi); jika tidak: APK debug. Dijalankan dari root repo (lihat .github/workflows/build.yml).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FFOUT="${FFMPEG_OUT:-$ROOT/ffmpeg-out}"
[ -f "$FFOUT/libffmpeg.so" ] && [ -f "$FFOUT/libffprobe.so" ] || { echo "libffmpeg.so/libffprobe.so tidak ada di $FFOUT"; exit 1; }

cd "$ROOT/app"
echo "== Capacitor + plugin Node.js =="
# Versi plugin dipilih otomatis (yang terbit di npm), lalu Capacitor disamakan dengan syarat plugin itu.
npm view @capawesome/capacitor-nodejs versions --json || true
npm install --no-audit --no-fund --save @capawesome/capacitor-nodejs@latest
PLUGIN_VER="$(node -p "require('./node_modules/@capawesome/capacitor-nodejs/package.json').version")"
PEER="$(node -p "((require('./node_modules/@capawesome/capacitor-nodejs/package.json').peerDependencies)||{})['@capacitor/core']||'latest'")"
echo "Plugin $PLUGIN_VER meminta @capacitor/core $PEER"
npm install --no-audit --no-fund --save "@capacitor/core@$PEER" "@capacitor/android@$PEER" "@capacitor/cli@$PEER"
npm ls @capacitor/core @capacitor/android @capacitor/cli @capawesome/capacitor-nodejs || true

echo "== UI (React + font) =="
bash "$ROOT/scripts/prepare-ui.sh"

echo "== Versi =="
VERSION="$(tr -d '[:space:]' < "$ROOT/VERSION")"
BUILD="${GITHUB_RUN_NUMBER:-1}"
printf '{"version":"%s","build":%s,"repo":"%s"}\n' "$VERSION" "$BUILD" "${GITHUB_REPOSITORY:-}" > "$ROOT/nodejs/version.json"
cat "$ROOT/nodejs/version.json"
export VERSION_CODE="$BUILD" VERSION_NAME="$VERSION"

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
mkdir -p "$ROOT/dist"
SIGNED=false
if [ -n "${KEYSTORE_BASE64:-}" ] && [ -n "${KEYSTORE_PASSWORD:-}" ] && [ -n "${KEY_ALIAS:-}" ] && [ -n "${KEY_PASSWORD:-}" ]; then
  echo "Secret keystore ditemukan: membangun APK rilis bertanda tangan tetap."
  KS="$(mktemp --suffix=.jks)"
  echo "$KEYSTORE_BASE64" | base64 -d > "$KS"
  ./gradlew assembleRelease --no-daemon --stacktrace
  UNSIGNED="$(ls app/build/outputs/apk/release/*.apk | head -1)"
  BT="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)"
  OUT="$ROOT/dist/StikerCuy-$VERSION-build$BUILD.apk"
  "$BT/zipalign" -p -f 4 "$UNSIGNED" "$ROOT/dist/aligned.apk"
  "$BT/apksigner" sign --ks "$KS" --ks-key-alias "$KEY_ALIAS" --ks-pass env:KEYSTORE_PASSWORD --key-pass env:KEY_PASSWORD --out "$OUT" "$ROOT/dist/aligned.apk"
  "$BT/apksigner" verify --print-certs "$OUT" | grep -E "Signer #1 certificate (SHA-256|DN)" || true
  rm -f "$KS" "$ROOT/dist/aligned.apk" "$OUT.idsig"
  SIGNED=true
else
  echo "PERINGATAN: secret keystore belum diatur. Membangun APK debug (tidak bisa di-update tanpa hapus aplikasi lama)."
  ./gradlew assembleDebug --no-daemon --stacktrace
  OUT="$ROOT/dist/StikerCuy-debug.apk"
  cp app/build/outputs/apk/debug/app-debug.apk "$OUT"
fi
ls -lh "$ROOT/dist"
if [ -n "${GITHUB_OUTPUT:-}" ]; then
  { echo "signed=$SIGNED"; echo "apk=dist/$(basename "$OUT")"; echo "version=$VERSION"; echo "build=$BUILD"; } >> "$GITHUB_OUTPUT"
fi
