package app.stikersuara;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  private OnBackPressedCallback backCallback;

  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(FfmpegPlugin.class);
    super.onCreate(savedInstanceState);
    installBackHandler();
  }

  @Override
  public void onStart() {
    super.onStart();
    installBackHandler(); // dipasang ulang agar selalu menjadi penangan terbaru (didahulukan)
  }

  /**
   * Tombol Back diserahkan ke halaman (window.__scBack): halaman menjawab "handled" jika sudah
   * menanganinya (mis. kembali ke layar sebelumnya), selain itu aplikasi ditutup.
   * Tidak bergantung pada riwayat browser, yang bisa dilewati WebView.
   */
  private void installBackHandler() {
    if (backCallback != null) backCallback.remove();
    backCallback = new OnBackPressedCallback(true) {
      @Override
      public void handleOnBackPressed() {
        WebView wv = getBridge() != null ? getBridge().getWebView() : null;
        if (wv == null) {
          finish();
          return;
        }
        wv.evaluateJavascript(
            "(function(){try{return window.__scBack?window.__scBack():'exit'}catch(e){return 'exit'}})()",
            value -> {
              if (value != null && value.contains("handled")) return;
              finish();
            });
      }
    };
    getOnBackPressedDispatcher().addCallback(this, backCallback);
  }
}
