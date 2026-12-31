package com.rtl.commandcenter;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import androidx.core.content.ContextCompat;

/** After the phone restarts (or the app is updated) calls keep working without opening the app. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        String a = i.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(a) && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) return;
        if (CallService.prefs(c).getString("token", "").isEmpty()) return;
        try { ContextCompat.startForegroundService(c, new Intent(c, CallService.class)); } catch (Exception ignored) {}
    }
}
