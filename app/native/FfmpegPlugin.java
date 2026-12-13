package app.stikersuara;

import android.util.Log;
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
import java.util.HashMap;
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
    call.resolve(o);
  }

  private void handle(Socket s) {
    try (Socket sock = s) {
      sock.setSoTimeout(30000);
      InputStream in = new BufferedInputStream(sock.getInputStream());
      if (readLine(in) == null) return;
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
      respond(sock, 200, run(req));
    } catch (Exception e) {
      Log.e(TAG, "permintaan gagal", e);
    }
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
