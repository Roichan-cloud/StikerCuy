#!/usr/bin/env python3
"""Ubah proyek Android hasil `cap add android`: minSdk 26, hanya arm64, libs native diekstrak, cleartext localhost."""
import pathlib, re, sys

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
    g.write_text(t); changed.append(f"app/{name}: useLegacyPackaging + abiFilters arm64")
    break
else:
    sys.exit("build.gradle aplikasi tidak ditemukan")

m = android / "app" / "src" / "main" / "AndroidManifest.xml"
t = m.read_text()
if "usesCleartextTraffic" not in t:
    t = t.replace("<application", '<application android:usesCleartextTraffic="true"', 1)
if "android.permission.INTERNET" not in t:
    t = t.replace("</manifest>", '    <uses-permission android:name="android.permission.INTERNET" />\n</manifest>')
m.write_text(t); changed.append("AndroidManifest.xml: cleartext + INTERNET")

gp = android / "gradle.properties"
if gp.exists() and "jvmargs" not in gp.read_text().lower():
    gp.write_text(gp.read_text() + "\norg.gradle.jvmargs=-Xmx3g\n")
print("\n".join(changed))
