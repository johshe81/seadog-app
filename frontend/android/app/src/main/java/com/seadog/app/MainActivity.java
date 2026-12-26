package com.seadog.app;

import android.os.Bundle;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ApkInstallerPlugin.class);
        registerPlugin(ScreenCapturePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Blocked until the web app reads the user's setting, so nothing leaks before JS loads.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }
}
