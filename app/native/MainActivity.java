package app.stikersuara;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(FfmpegPlugin.class);
    super.onCreate(savedInstanceState);
  }
}
