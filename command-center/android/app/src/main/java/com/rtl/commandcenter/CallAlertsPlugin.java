package com.rtl.commandcenter;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** Starts the call service and hands an answered call to the app. */
@CapacitorPlugin(name = "CallAlerts", permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }), @Permission(alias = "mic", strings = { Manifest.permission.RECORD_AUDIO }) })
public class CallAlertsPlugin extends Plugin {
    private static String pending;
    private static CallAlertsPlugin self;

    @Override
    public void load() { self = this; }

    static synchronized void answered(String id) {
        pending = id;
        if (self != null) self.notifyListeners("callAnswered", new JSObject().put("id", id), true);
    }

    @PluginMethod
    public void start(PluginCall call) {
        String url = call.getString("url", ""), token = call.getString("token", "");
        if (!url.startsWith("https://") || token.isEmpty()) { call.reject("Bad address."); return; }
        SharedPreferences p = CallService.prefs(getContext());
        p.edit().putString("url", url).putString("token", token).apply();
        try { ContextCompat.startForegroundService(getContext(), new Intent(getContext(), CallService.class)); call.resolve(); }
        catch (Exception e) { call.reject("Couldn't start: " + e.getMessage()); }
    }

    /** Talking on the call screen: on or off, the language, and a new key when the vault has none for this phone. */
    @PluginMethod
    public void talkSetup(PluginCall call) {
        try {
            if (call.getBoolean("forget", false)) CallKey.forget();
            JSObject o = new JSObject();
            boolean on = call.getBoolean("on", true);
            if (on && (call.getBoolean("renew", false) || !CallKey.has())) o.put("key", CallKey.make());
            CallService.prefs(getContext()).edit().putBoolean("talk", on).putString("lang", call.getString("lang", "ur-PK")).apply();
            call.resolve(o);
        } catch (Exception e) { call.reject("Couldn't set up talking on the call screen: " + e.getMessage()); }
    }

    @PluginMethod
    public void askMic(PluginCall call) {
        PermissionState s = getPermissionState("mic");
        if (s == PermissionState.DENIED) { open(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()))); call.resolve(); }
        else if (s != PermissionState.GRANTED) requestPermissionForAlias("mic", call, "asked"); else call.resolve();
    }

    @PluginMethod
    public void getPending(PluginCall call) {
        synchronized (CallAlertsPlugin.class) { JSObject o = new JSObject(); if (pending != null) o.put("id", pending); pending = null; call.resolve(o); }
    }

    @PluginMethod
    public void stopRinging(PluginCall call) { CallService.stopRinging(getContext()); call.resolve(); }

    @PluginMethod
    public void status(PluginCall call) {
        Context c = getContext();
        boolean full = Build.VERSION.SDK_INT < 34 || c.getSystemService(NotificationManager.class).canUseFullScreenIntent();
        call.resolve(new JSObject().put("running", CallService.running).put("notifications", NotificationManagerCompat.from(c).areNotificationsEnabled())
            .put("battery", c.getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(c.getPackageName())).put("fullScreen", full).put("mic", getPermissionState("mic") == PermissionState.GRANTED));
    }

    @PluginMethod
    public void askNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED && getPermissionState("notifications") != PermissionState.DENIED) { requestPermissionForAlias("notifications", call, "asked"); return; }
        if (!NotificationManagerCompat.from(getContext()).areNotificationsEnabled()) open(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName()));
        call.resolve();
    }

    @PermissionCallback
    private void asked(PluginCall call) { call.resolve(); }

    @PluginMethod
    public void askBattery(PluginCall call) { open(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getContext().getPackageName()))); call.resolve(); }

    @PluginMethod
    public void askFullScreen(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 34) open(new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + getContext().getPackageName())));
        call.resolve();
    }

    private void open(Intent i) { try { getContext().startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception ignored) {} }
}
