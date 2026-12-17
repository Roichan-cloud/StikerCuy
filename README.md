# StikerCuy — APK (Tahap 3, tes kecil / spike)

Tujuan tes ini: membuktikan dua hal sebelum aplikasi penuh dikerjakan.
1. Node.js (server + Baileys) bisa jalan di dalam aplikasi Android.
2. ffmpeg bisa dijalankan di Android lewat layanan native (karena `child_process` tidak didukung nodejs-mobile).

## Cara membangun
1. Buat repo GitHub baru, lalu unggah seluruh isi folder ini (termasuk folder tersembunyi `.github`).
   Di Termux: `git init && git add -A && git commit -m init && git branch -M main`, lalu
   `git remote add origin https://github.com/USER/REPO.git && git push -u origin main` (pakai token akses pribadi sebagai kata sandi).
2. Buka tab **Actions** → **Build StikerCuy APK** → **Run workflow**.
3. Build pertama lama (±20–40 menit) karena ffmpeg dikompilasi. Hasilnya di-cache untuk build berikutnya.
4. Unduh artifact **StikerCuy-debug-apk**, ekstrak, pasang `StikerCuy-debug.apk` (izinkan pasang dari sumber tidak dikenal).

## Cara tes di HP
Buka aplikasi → tunggu "Siap." → tekan **Tes ffmpeg**. Semua baris harus berawalan `OK`.
Kalau ada `GAGAL` atau layar berhenti di "Gagal memulai", kirim screenshot-nya (dan log langkah Actions yang merah, kalau build gagal).

## Logo & nama
`logo.png` (root) adalah logo asli. Ikon aplikasi (adaptive icon) dibuat dari logo itu di `app/resources/android-res/` dan dipasang otomatis saat build. Nama aplikasi: **StikerCuy** (`app/capacitor.config.json`).

## UI baru
UI ditulis dengan React (UMD, tanpa bundler) di `nodejs/public/app.js` + `app.css`. Saat build, `scripts/prepare-ui.sh` menyalin React dan font (Sora, Inter) dari npm ke `nodejs/public/vendor` dan `fonts`. Jika file font tidak ditemukan, aplikasi memakai font sistem.
`branding/ian-studio-localize.jpg` adalah gambar asli tim; versi 512px dipakai aplikasi di `nodejs/public/ian-studio.jpg`.

## Struktur
- `nodejs/` server + UI web (sama seperti versi Termux) dan `mobile.js` sebagai titik masuk.
- `app/` proyek Capacitor; `app/native/` kode Java (layanan ffmpeg).
- `scripts/` pembangun ffmpeg, penambal proyek Android, dan pembangun APK.
- `.github/workflows/build.yml` alur GitHub Actions.

## Belum ada di tes ini
Layanan latar belakang (agar tidak dimatikan Android), ikon aplikasi, tanda tangan rilis, dan izin notifikasi.

## Update tanpa hapus aplikasi (rilis bertanda tangan tetap)
Android hanya mau meng-update jika kunci tanda tangan sama. Siapkan sekali:
1. Di Termux: `pkg install openjdk-17`, lalu `bash scripts/make-keystore.sh`.
2. **Cadangkan `stikercuy-release.jks`** (mis. ke Google Drive). Jika hilang, aplikasi tidak bisa di-update lagi.
3. GitHub → repo → Settings → Secrets and variables → Actions → buat 4 secret: `KEYSTORE_BASE64` (isi `keystore.b64`), `KEYSTORE_PASSWORD`, `KEY_ALIAS` (= `stikercuy`), `KEY_PASSWORD`.
4. Jalankan build. Jika secret lengkap, APK ditandatangani kunci tetap, `versionCode` naik otomatis (nomor run), dan APK diterbitkan di **Releases** (tag `build-N`).
5. Pemasangan pertama setelah ini tetap perlu menghapus aplikasi lama sekali (kuncinya beda). Setelah itu cukup pasang APK baru di atasnya.

Naikkan angka di file `VERSION` untuk mengganti nomor versi yang tampil (mis. 0.2.0 → 0.3.0). Tanpa secret, build tetap jalan tetapi menghasilkan APK debug.
Di aplikasi: Pengaturan → Cek pembaruan (butuh repo publik; repo privat tetap bisa diunduh manual dari Releases).

## Paket tersimpan
Paket yang sudah terkirim disimpan di penyimpanan aplikasi (IndexedDB): metadata + file media asli + pengaturan crop/durasi/suara. Di beranda, **Pakai lagi** langsung membuka pemilih chat (tujuan terakhir sudah terpilih) tanpa upload ulang, dan **Edit** membuka layar edit paket (nama, pembuat, ganti/tambah/hapus media, crop, durasi, suara, lalu Simpan). Menghapus data aplikasi menghapus semua paket tersimpan.

## Fitur 0.3.0
- **Pengiriman di latar belakang:** saat mengirim, layanan latar (`SendService.java`) menampilkan notifikasi "Mengirim 2/3" dan menahan CPU tetap aktif. Node memintanya lewat layanan lokal (`/fg`); jeda antar stiker dikerjakan di server Node, bukan di layar.
- **Potong audio & pratinjau suara:** titik mulai `.mp3` bisa digeser (`audioStart`), bagian itu bisa diputar sebelum kirim.
- **Cek ukuran:** `/api/estimate` membuat stikernya tanpa mengirim, lalu melaporkan ukuran terhadap batas (500 KB animasi / 100 KB statis).
- **Efek video:** kecepatan 0.5–2×, putar balik, maju-mundur (boomerang), ulangi 1–3×.
- **Urutan & duplikat:** geser kiri/kanan, duplikat stiker, duplikat paket.
- **Bantuan & tutorial:** Pengaturan → Bantuan & tutorial.

## Fitur 0.4.0
- **Tutorial pertama kali:** Splash → Sambutan → Tutorial 3 langkah → Tautkan. Gambarnya ada di `nodejs/public/tutorial/step1.png`, `step2.png`, `step3.png` (ganti file ini untuk mengubah tutorial). Bisa dibuka lagi dari layar Tautkan dan Pengaturan.
- **Kode pairing:** tab ditandai "Direkomendasikan"; kode bisa disalin (tanpa tanda hubung, supaya mudah ditempel).
- **Tombol Back:** navigasi memakai tumpukan layar sendiri; Back selalu kembali ke layar sebelumnya. Keluar hanya dari Beranda dengan menekan Back dua kali.
- **Kirim ke nomor sendiri:** "Ketik nomor sendiri" di pemilih tujuan, dengan pengecekan terdaftar atau tidak di WhatsApp dan 5 nomor terakhir.
- **Kirim ke diri sendiri:** jika alamat pertama ditolak (bad-request), alamat alternatif (nomor ↔ LID) dicoba otomatis.
- **Splash tidak ganda:** layar pembuka hijau (HTML) dan splash di dalam aplikasi dibuat identik dan tanpa animasi masuk; saat dibuka dari layar pembuka, splash kedua langsung dilewati.

## 0.4.1
- **Back:** `MainActivity.java` kini menangkap tombol Back dan menanyakannya ke halaman (`window.__scBack`). Tidak lagi bergantung pada riwayat browser (yang bisa dilewati WebView karena entri dibuat tanpa sentuhan pengguna).
- **Kedipan hijau:** latar hijau awal (`body.boot`) dilepas begitu aplikasi tampil; tema gelap/terang diterapkan sebelum CSS dimuat.

## 0.5.0 — Pembaruan di dalam aplikasi (WAJIB)
- Saat dibuka (dan saat kembali ke aplikasi setelah >5 menit), aplikasi memeriksa GitHub Releases. Jika ada build yang lebih baru, layar **Pembaruan wajib** muncul dan aplikasi tidak bisa dipakai sampai diperbarui. Server Node juga menolak kirim/tautkan (kode 426) selama pembaruan wajib belum dipasang.
- Pengecualian: tulis `[opsional]` di catatan rilis (atau centang "opsional" saat Run workflow) → rilis itu tidak memblokir.
- Jika pemeriksaan gagal (offline, GitHub membatasi, repo privat), aplikasi **tidak** diblokir (tidak bisa memblokir tanpa informasi).
- Unduhan: hanya dari github.com / *.githubusercontent.com lewat HTTPS, diperiksa ukuran dan sha256 (jika ada), lalu `FfmpegPlugin.install()` memeriksa nama paket, versionCode, dan tanda tangan APK sebelum membuka pemasang Android (FileProvider `${applicationId}.updates`, izin `REQUEST_INSTALL_PACKAGES`).
- Jika rilis bermasalah: hapus rilisnya di GitHub atau edit catatannya dengan `[opsional]`; berlaku pada pemeriksaan berikutnya.
- Versi lama (sebelum 0.5.0) tidak punya fitur ini, jadi tidak akan diblokir otomatis; pasang 0.5.0 sekali secara manual.
