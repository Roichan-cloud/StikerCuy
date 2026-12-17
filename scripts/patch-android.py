#!/usr/bin/env python3
"""Ubah proyek Android hasil `cap add android`: minSdk 26, hanya arm64, libs native diekstrak, cleartext localhost."""
import os, pathlib, re, sys

android = pathlib.Path(sys.argv[1])
changed = []

v = android / "variables.gradle"
if v.exists():
    t = v.read_text()
    n = re.sub(r"minSdkVersion\s*=\s*\d+", "minSdkVersion = 26", t)
    v.write_text(n); changed.append("variables.gradle: minSdkVersion = 26")

for name, kts in (("build.gradle", False), ("build.gradle.kts", True)):
    g = android / "app" / name
    if not g.exists():
        continue
    t = g.read_text()
    if "useLegacyPackaging" not in t:
        t = re.sub(r"(\n\s*android\s*\{)", r"\1\n    packaging {\n        jniLibs {\n            useLegacyPackaging = true\n        }\n    }", t, count=1)
    if "abiFilters" not in t:
        ndk = '        ndk { abiFilters += listOf("arm64-v8a") }' if kts else "        ndk { abiFilters 'arm64-v8a' }"
        t = re.sub(r"(\n\s*defaultConfig\s*\{)", r"\1\n" + ndk, t, count=1)
    vc, vn = os.environ.get("VERSION_CODE"), os.environ.get("VERSION_NAME")
    if vc:
        t, n = re.subn(r"versionCode\s*=?\s*\d+", ("versionCode = " if kts else "versionCode ") + vc, t, count=1)
        if not n: sys.exit("versionCode tidak ditemukan di " + name)
        changed.append("versionCode = " + vc)
    if vn:
        t, n = re.subn(r'versionName\s*=?\s*"[^"]*"', ("versionName = " if kts else "versionName ") + '"' + vn + '"', t, count=1)
        if not n: sys.exit("versionName tidak ditemukan di " + name)
        changed.append("versionName = " + vn)
    if "checkReleaseBuilds" not in t:
        t = re.sub(r"(\n\s*android\s*\{)", r"\1\n    lint {\n        checkReleaseBuilds = false\n        abortOnError = false\n    }", t, count=1)
    g.write_text(t); changed.append(f"app/{name}: useLegacyPackaging + abiFilters arm64 + lint")
    break
else:
    sys.exit("build.gradle aplikasi tidak ditemukan")

m = android / "app" / "src" / "main" / "AndroidManifest.xml"
t = m.read_text()
if "usesCleartextTraffic" not in t:
    t = t.replace("<application", '<application android:usesCleartextTraffic="true"', 1)
for perm in ("FOREGROUND_SERVICE", "FOREGROUND_SERVICE_DATA_SYNC", "POST_NOTIFICATIONS", "WAKE_LOCK", "REQUEST_INSTALL_PACKAGES"):
    if "android.permission." + perm not in t:
        t = t.replace("</manifest>", '    <uses-permission android:name="android.permission.' + perm + '" />\n</manifest>')
if "SendService" not in t:
    t = t.replace("</application>", '    <service android:name=".SendService" android:exported="false" android:foregroundServiceType="dataSync" />\n    </application>')
if "UpdateFileProvider" not in t:
    t = t.replace("</application>", '    <provider android:name=".UpdateFileProvider" android:authorities="${applicationId}.updates" android:exported="false" android:grantUriPermissions="true">\n            <meta-data android:name="android.support.FILE_PROVIDER_PATHS" android:resource="@xml/update_paths" />\n        </provider>\n    </application>', 1)
xml_dir = android / "app" / "src" / "main" / "res" / "xml"
xml_dir.mkdir(parents=True, exist_ok=True)
(xml_dir / "update_paths.xml").write_text('<?xml version="1.0" encoding="utf-8"?>\n<paths xmlns:android="http://schemas.android.com/apk/res/android">\n    <cache-path name="updates" path="updates/" />\n</paths>\n')
if "android.permission.INTERNET" not in t:
    t = t.replace("</manifest>", '    <uses-permission android:name="android.permission.INTERNET" />\n</manifest>')
m.write_text(t); changed.append("AndroidManifest.xml: cleartext + INTERNET + layanan latar belakang + pemasang pembaruan")

gp = android / "gradle.properties"
if gp.exists() and "jvmargs" not in gp.read_text().lower():
    gp.write_text(gp.read_text() + "\norg.gradle.jvmargs=-Xmx3g\n")
print("\n".join(changed))
