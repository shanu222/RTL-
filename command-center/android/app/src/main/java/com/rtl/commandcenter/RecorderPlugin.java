package com.rtl.commandcenter;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;

/** The record button: start, stop, and how much is waiting on the phone. */
@CapacitorPlugin(name = "Recorder", permissions = { @Permission(alias = "mic", strings = { Manifest.permission.RECORD_AUDIO }) })
public class RecorderPlugin extends Plugin {
    /** Gives the key once, when the vault has none for this phone. */
    @PluginMethod
    public void pair(PluginCall call) {
        try { JSObject o = new JSObject(); if (call.getBoolean("renew", false) || !RecKey.has()) o.put("key", RecKey.make()); call.resolve(o); }
        catch (Exception e) { call.reject("Couldn't make the recording key: " + e.getMessage()); }
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("mic") != PermissionState.GRANTED) { requestPermissionForAlias("mic", call, "asked"); return; }
        begin(call);
    }

    @PermissionCallback
    private void asked(PluginCall call) { if (getPermissionState("mic") == PermissionState.GRANTED) begin(call); else call.reject("Allow the microphone for this app first (phone Settings, Apps, RTL Command Center, Permissions)."); }

    private void begin(PluginCall call) {
        if (!RecKey.has()) { call.reject("The recording key is missing. Open the app again and try."); return; }
        try { ContextCompat.startForegroundService(getContext(), new Intent(getContext(), RecordService.class).setAction("start")); call.resolve(); }
        catch (Exception e) { call.reject("Couldn't start recording: " + e.getMessage()); }
    }

    @PluginMethod
    public void stop(PluginCall call) { getContext().stopService(new Intent(getContext(), RecordService.class)); call.resolve(); }

    @PluginMethod
    public void status(PluginCall call) {
        Context c = getContext(); File[] l = RecordService.ready(c); long b = 0; for (File f : l) b += f.length();
        call.resolve(new JSObject().put("since", RecordService.since).put("waiting", l.length).put("bytes", b));
    }

    @PluginMethod
    public void send(PluginCall call) { RecordService.kick(getContext()); call.resolve(); }
}
