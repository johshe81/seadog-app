package com.seadog.app;

import android.view.WindowManager;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// FLAG_SECURE blocks screenshots, screen recording and the recent-apps thumbnail.
@CapacitorPlugin(name = "ScreenCapture")
public class ScreenCapturePlugin extends Plugin {
    @PluginMethod
    public void setAllowed(PluginCall call) {
        boolean allowed = Boolean.TRUE.equals(call.getBoolean("allowed", false));
        getActivity().runOnUiThread(() -> {
            if (allowed) getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            else getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            call.resolve();
        });
    }
}
