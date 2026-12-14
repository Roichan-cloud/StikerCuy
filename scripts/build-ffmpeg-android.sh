#!/usr/bin/env bash
# Membangun ffmpeg + ffprobe untuk Android arm64 (LGPL: tanpa x264/GPL), dengan libwebp + libopus.
# Hasil: ffmpeg-out/libffmpeg.so dan libffprobe.so (executable PIE yang diberi nama lib*.so agar ikut dikemas APK).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${OUT:-$ROOT/ffmpeg-out}"
WORK="${WORK:-$ROOT/_ffbuild}"
API=26
FFMPEG_VER=7.1.1
WEBP_VER=1.5.0
OPUS_VER=1.5.2

NDK="${ANDROID_NDK_LATEST_HOME:-${ANDROID_NDK_HOME:-${ANDROID_NDK_ROOT:-}}}"
[ -d "$NDK" ] || { echo "NDK Android tidak ditemukan"; exit 1; }
TC="$NDK/toolchains/llvm/prebuilt/linux-x86_64"
TRIPLE=aarch64-linux-android
CC="$TC/bin/${TRIPLE}${API}-clang"
PREFIX="$WORK/prefix"
mkdir -p "$WORK" "$PREFIX" "$OUT"
cd "$WORK"
echo "NDK: $NDK"

fetch() { # url file
  [ -f "$2" ] || curl -fL --retry 3 -o "$2" "$1"
}
CMAKE_COMMON=(
  -DCMAKE_TOOLCHAIN_FILE="$NDK/build/cmake/android.toolchain.cmake"
  -DANDROID_ABI=arm64-v8a -DANDROID_PLATFORM="android-$API"
  -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX="$PREFIX"
  -DBUILD_SHARED_LIBS=OFF -DCMAKE_POSITION_INDEPENDENT_CODE=ON
)

echo "== libwebp $WEBP_VER =="
fetch "https://storage.googleapis.com/downloads.webmproject.org/releases/webp/libwebp-$WEBP_VER.tar.gz" webp.tgz
rm -rf "libwebp-$WEBP_VER" && tar xf webp.tgz
cmake -S "libwebp-$WEBP_VER" -B build-webp "${CMAKE_COMMON[@]}" \
  -DWEBP_BUILD_ANIM_UTILS=OFF -DWEBP_BUILD_CWEBP=OFF -DWEBP_BUILD_DWEBP=OFF -DWEBP_BUILD_GIF2WEBP=OFF \
  -DWEBP_BUILD_IMG2WEBP=OFF -DWEBP_BUILD_VWEBP=OFF -DWEBP_BUILD_WEBPINFO=OFF -DWEBP_BUILD_WEBPMUX=OFF \
  -DWEBP_BUILD_EXTRAS=OFF -DWEBP_BUILD_LIBWEBPMUX=ON
cmake --build build-webp --target install -j"$(nproc)"

echo "== opus $OPUS_VER =="
fetch "https://downloads.xiph.org/releases/opus/opus-$OPUS_VER.tar.gz" opus.tgz
rm -rf "opus-$OPUS_VER" && tar xf opus.tgz
cmake -S "opus-$OPUS_VER" -B build-opus "${CMAKE_COMMON[@]}" \
  -DOPUS_BUILD_PROGRAMS=OFF -DOPUS_BUILD_TESTING=OFF -DOPUS_DISABLE_INTRINSICS=ON \
  -DOPUS_INSTALL_PKG_CONFIG_MODULE=ON -DOPUS_INSTALL_CMAKE_CONFIG_MODULE=OFF
cmake --build build-opus --target install -j"$(nproc)"

PCDIRS="$(find "$PREFIX" -type d -name pkgconfig | paste -sd: -)"
echo "pkg-config dirs: $PCDIRS"
export PKG_CONFIG_LIBDIR="$PCDIRS" PKG_CONFIG_PATH=
pkg-config --static --libs libwebp libwebpmux opus

echo "== ffmpeg $FFMPEG_VER =="
fetch "https://ffmpeg.org/releases/ffmpeg-$FFMPEG_VER.tar.xz" ffmpeg.txz
rm -rf "ffmpeg-$FFMPEG_VER" && tar xf ffmpeg.txz
cd "ffmpeg-$FFMPEG_VER"
./configure \
  --prefix="$WORK/ffout" \
  --enable-cross-compile --target-os=android --arch=aarch64 --cpu=armv8-a \
  --cc="$CC" --cxx="${CC}++" --ar="$TC/bin/llvm-ar" --nm="$TC/bin/llvm-nm" \
  --ranlib="$TC/bin/llvm-ranlib" --strip="$TC/bin/llvm-strip" --sysroot="$TC/sysroot" \
  --pkg-config=pkg-config --pkg-config-flags="--static" \
  --disable-autodetect --disable-shared --enable-static --enable-pic \
  --disable-doc --disable-debug --disable-ffplay --disable-network \
  --enable-libwebp --enable-libopus --enable-zlib \
  --extra-cflags="-O2 -fPIE -I$PREFIX/include" \
  --extra-ldflags="-pie -L$PREFIX/lib -Wl,-z,max-page-size=16384" \
  --extra-libs="-lm"

for opt in LIBWEBP_ENCODER LIBWEBP_ANIM_ENCODER LIBOPUS_ENCODER AAC_ENCODER MPEG4_ENCODER; do
  grep -q "^CONFIG_${opt}=yes" ffbuild/config.mak || { echo "GAGAL: $opt tidak aktif di konfigurasi"; exit 1; }
done
make -j"$(nproc)" ffmpeg ffprobe

"$TC/bin/llvm-strip" -o "$OUT/libffmpeg.so" ffmpeg
"$TC/bin/llvm-strip" -o "$OUT/libffprobe.so" ffprobe
"$TC/bin/llvm-readelf" -h "$OUT/libffmpeg.so" | grep -E "Class|Machine|Type"
"$TC/bin/llvm-readelf" -d "$OUT/libffmpeg.so" | grep NEEDED
ls -l "$OUT"
