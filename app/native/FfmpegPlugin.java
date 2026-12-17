package app.stikersuara;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Node.js di dalam aplikasi tidak bisa menjalankan child_process, jadi ffmpeg/ffprobe
 * (disimpan sebagai libffmpeg.so / libffprobe.so di folder library native) dijalankan di sini.
 * Node memanggil lewat HTTP ke 127.0.0.1:<port> dengan header X-Token (token acak tiap peluncuran).
 */
@CapacitorPlugin(name = "Ffmpeg")
public class FfmpegPlugin extends Plugin {
  private static final String TAG = "FfmpegService";
  private static final int CAP = 65536;
  private volatile ServerSocket server;
  private volatile String token;
  private volatile File binDir;
  private final CountDownLatch ready = new CountDownLatch(1);
  private final ExecutorService pool = Executors.newCachedThreadPool();

  @Override
  public void load() {
    binDir = new File(getContext().getApplicationInfo().nativeLibraryDir);
    token = UUID.randomUUID().toString().replace("-", "");
    Thread t = new Thread(() -> {
      try {
        server = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"));
      } catch (IOException e) {
        Log.e(TAG, "gagal membuka soket", e);
        ready.countDown();
        return;
      }
      ready.countDown();
      while (!server.isClosed()) {
        try {
          final Socket s = server.accept();
          pool.execute(() -> handle(s));
        } catch (IOException e) {
          break;
        }
      }
    }, "ffmpeg-service");
    t.setDaemon(true);
    t.start();
  }

  /** Meminta izin notifikasi (Android 13+) agar "Mengirim 2/3" terlihat. Layanan tetap jalan walau izin ditolak. */
  @PluginMethod
  public void ensureNotif(PluginCall call) {
    try {
      if (Build.VERSION.SDK_INT >= 33 && getActivity() != null
          && getContext().checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
        getActivity().runOnUiThread(() -> getActivity().requestPermissions(new String[] {"android.permission.POST_NOTIFICATIONS"}, 4242));
      }
    } catch (Exception ignored) {
    }
    call.resolve();
  }

  @PluginMethod
  public void getInfo(PluginCall call) {
    try {
      ready.await(5, TimeUnit.SECONDS);
    } catch (InterruptedException ignored) {
    }
    if (server == null) {
      call.reject("Layanan ffmpeg gagal dimulai");
      return;
    }
    JSObject o = new JSObject();
    o.put("port", server.getLocalPort());
    o.put("token", token);
    o.put("binDir", binDir.getAbsolutePath());
    o.put("cacheDir", getContext().getCacheDir().getAbsolutePath());
    call.resolve(o);
  }

  private void handle(Socket s) {
    try (Socket sock = s) {
      sock.setSoTimeout(30000);
      InputStream in = new BufferedInputStream(sock.getInputStream());
      String reqLine = readLine(in);
      if (reqLine == null) return;
      String[] rp = reqLine.split(" ");
      String path = rp.length > 1 ? rp[1] : "/run";
      Map<String, String> h = new HashMap<>();
      String l;
      while ((l = readLine(in)) != null && !l.isEmpty()) {
        int i = l.indexOf(':');
        if (i > 0) h.put(l.substring(0, i).trim().toLowerCase(Locale.ROOT), l.substring(i + 1).trim());
      }
      int len = h.containsKey("content-length") ? Integer.parseInt(h.get("content-length")) : 0;
      if (len < 0 || len > 1 << 20) return;
      byte[] body = new byte[len];
      int off = 0;
      while (off < len) {
        int r = in.read(body, off, len - off);
        if (r < 0) break;
        off += r;
      }
      if (!token.equals(h.get("x-token"))) {
        respond(sock, 403, new JSONObject().put("error", "token salah"));
        return;
      }
      JSONObject req = new JSONObject(new String(body, StandardCharsets.UTF_8));
      if ("/fg".equals(path)) { respond(sock, 200, fg(req)); return; }
      if ("/install".equals(path)) { respond(sock, 200, install(req)); return; }
      respond(sock, 200, run(req));
    } catch (Exception e) {
      Log.e(TAG, "permintaan gagal", e);
    }
  }

  /** Menyalakan/mematikan layanan latar belakang (notifikasi "Mengirim 2/3"). */
  private JSONObject fg(JSONObject req) throws Exception {
    JSONObject out = new JSONObject();
    try {
      Context ctx = getContext();
      Intent it = new Intent(ctx, SendService.class);
      String action = req.optString("action");
      if ("show".equals(action)) {
        it.putExtra("text", req.optString("text", "Mengirim stiker…"));
        ctx.startForegroundService(it);
      } else if ("stop".equals(action)) {
        ctx.stopService(it);
      }
      return out.put("ok", true);
    } catch (Exception e) {
      Log.e(TAG, "layanan latar belakang gagal", e);
      return out.put("ok", false).put("error", String.valueOf(e.getMessage()));
    }
  }

  /** Pembaruan dalam aplikasi: izin "pasang aplikasi tidak dikenal", verifikasi APK, lalu buka pemasang Android. */
  private JSONObject install(JSONObject req) throws Exception {
    JSONObject out = new JSONObject();
    try {
      Context ctx = getContext();
      String action = req.optString("action");
      if ("settings".equals(action)) {
        Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(i);
        return out.put("ok", true);
      }
      if (!"install".equals(action)) return out.put("ok", false).put("error", "aksi tidak dikenal");
      if (Build.VERSION.SDK_INT >= 26 && !ctx.getPackageManager().canRequestPackageInstalls()) return out.put("ok", false).put("needPermission", true);
      File base = new File(ctx.getCacheDir(), "updates");
      File f = new File(req.optString("path"));
      if (!f.exists() || !f.getCanonicalPath().startsWith(base.getCanonicalPath() + File.separator)) return out.put("ok", false).put("code", "no_file");
      String problem = verifyApk(ctx, f);
      if (problem != null) return out.put("ok", false).put("code", problem);
      Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".updates", f);
      Intent i = new Intent(Intent.ACTION_VIEW);
      i.setDataAndType(uri, "application/vnd.android.package-archive");
      i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
      ctx.startActivity(i);
      return out.put("ok", true);
    } catch (Exception e) {
      Log.e(TAG, "pemasangan gagal dibuka", e);
      return out.put("ok", false).put("error", String.valueOf(e.getMessage()));
    }
  }

  /** null = layak dipasang; selain itu kode masalah. Jika pemeriksaan itu sendiri gagal, biarkan pemasang Android yang memutuskan. */
  private String verifyApk(Context ctx, File f) {
    try {
      PackageManager pm = ctx.getPackageManager();
      int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
      PackageInfo apk = pm.getPackageArchiveInfo(f.getAbsolutePath(), flags);
      if (apk == null || !ctx.getPackageName().equals(apk.packageName)) return "bad_package";
      PackageInfo cur = pm.getPackageInfo(ctx.getPackageName(), flags);
      long apkCode = Build.VERSION.SDK_INT >= 28 ? apk.getLongVersionCode() : apk.versionCode;
      long curCode = Build.VERSION.SDK_INT >= 28 ? cur.getLongVersionCode() : cur.versionCode;
      if (apkCode <= curCode) return "not_newer";
      Signature[] a = signers(apk);
      Signature[] b = signers(cur);
      if (a != null && b != null && !new HashSet<>(Arrays.asList(a)).equals(new HashSet<>(Arrays.asList(b)))) return "signer_mismatch";
      return null;
    } catch (Exception e) {
      Log.e(TAG, "verifikasi APK gagal", e);
      return null;
    }
  }

  private Signature[] signers(PackageInfo p) {
    if (Build.VERSION.SDK_INT >= 28) return p.signingInfo == null ? null : p.signingInfo.getApkContentsSigners();
    return p.signatures;
  }

  private JSONObject run(JSONObject req) throws Exception {
    String bin = req.optString("bin");
    String file = "ffprobe".equals(bin) ? "libffprobe.so" : "ffmpeg".equals(bin) ? "libffmpeg.so" : null;
    JSONObject out = new JSONObject();
    if (file == null) return out.put("error", "program tidak dikenal");
    File exe = new File(binDir, file);
    if (!exe.exists()) return out.put("error", file + " tidak ada di " + binDir);

    List<String> cmd = new ArrayList<>();
    cmd.add(exe.getAbsolutePath());
    JSONArray a = req.optJSONArray("args");
    if (a != null) for (int i = 0; i < a.length(); i++) cmd.add(a.getString(i));
    long timeout = req.optLong("timeoutMs", 90000);

    final Process p;
    try {
      p = new ProcessBuilder(cmd).start();
    } catch (IOException e) {
      return out.put("error", "gagal menjalankan " + file + ": " + e.getMessage());
    }
    p.getOutputStream().close();
    final ByteArrayOutputStream so = new ByteArrayOutputStream();
    final ByteArrayOutputStream se = new ByteArrayOutputStream();
    Thread t1 = pump(p.getInputStream(), so);
    Thread t2 = pump(p.getErrorStream(), se);
    Thread w = new Thread(() -> {
      try {
        p.waitFor();
      } catch (InterruptedException ignored) {
      }
    });
    w.start();
    w.join(timeout);
    boolean killed = w.isAlive();
    if (killed) {
      p.destroy();
      w.join(3000);
      if (w.isAlive()) p.destroyForcibly();
    }
    t1.join(2000);
    t2.join(2000);
    out.put("code", killed ? -1 : p.exitValue());
    out.put("killed", killed);
    synchronized (so) { out.put("stdout", new String(so.toByteArray(), StandardCharsets.UTF_8)); }
    synchronized (se) { out.put("stderr", new String(se.toByteArray(), StandardCharsets.UTF_8)); }
    return out;
  }

  /** Menguras aliran proses; hanya menyimpan ekor terakhir supaya memori aman. */
  private static Thread pump(final InputStream in, final ByteArrayOutputStream buf) {
    Thread t = new Thread(() -> {
      byte[] tmp = new byte[8192];
      try {
        int n;
        while ((n = in.read(tmp)) > 0) {
          synchronized (buf) {
            buf.write(tmp, 0, n);
            if (buf.size() > CAP * 4) {
              byte[] all = buf.toByteArray();
              buf.reset();
              buf.write(all, all.length - CAP, CAP);
            }
          }
        }
      } catch (IOException ignored) {
      }
    });
    t.setDaemon(true);
    t.start();
    return t;
  }

  private static String readLine(InputStream in) throws IOException {
    StringBuilder sb = new StringBuilder();
    int c;
    while ((c = in.read()) != -1) {
      if (c == '\n') return sb.toString();
      if (c != '\r') sb.append((char) c);
      if (sb.length() > 16384) break;
    }
    return sb.length() == 0 ? null : sb.toString();
  }

  private static void respond(Socket s, int code, JSONObject o) throws IOException {
    byte[] b = o.toString().getBytes(StandardCharsets.UTF_8);
    OutputStream os = s.getOutputStream();
    String head = "HTTP/1.1 " + code + " OK\r\nContent-Type: application/json\r\nContent-Length: " + b.length + "\r\nConnection: close\r\n\r\n";
    os.write(head.getBytes(StandardCharsets.UTF_8));
    os.write(b);
    os.flush();
  }
}
