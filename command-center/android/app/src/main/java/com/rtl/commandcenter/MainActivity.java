package com.rtl.commandcenter;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    /** True while the app is on screen: then the web part rings by itself. */
    static volatile boolean visible = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(CallAlertsPlugin.class);
        registerPlugin(RecorderPlugin.class);
        super.onCreate(savedInstanceState);
        take(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        take(intent);
    }

    private void take(Intent i) {
        String id = i == null ? null : i.getStringExtra("callId");
        if (id == null) return;
        i.removeExtra("callId");
        CallService.stopRinging(this);
        CallAlertsPlugin.answered(id);
    }

    @Override
    public void onStart() { super.onStart(); visible = true; }

    @Override
    public void onStop() { super.onStop(); visible = false; }
}
