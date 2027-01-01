package com.rtl.commandcenter;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import androidx.core.app.NotificationCompat;
import androidx.core.app.Person;
import androidx.core.app.ServiceCompat;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Waits for "ring" from the Record Book server, also when the app is closed, and rings like a call. It holds only this
 * phone's ring key: it never sees what the call is about (that is in the encrypted vault, opened after unlocking).
 */
public class CallService extends Service {
    static final String WAIT = "rtl_wait", CALL = "rtl_call", MISSED = "rtl_missed";
    static final int ID_WAIT = 41, ID_CALL = 42, ID_MISSED = 43;
    static volatile boolean running = false;
    static volatile String ringingId;
    private static MediaPlayer player;
    private static Vibrator vibrator;
    private static final Handler ui = new Handler(Looper.getMainLooper());
    private volatile Thread loop;

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("rtl_calls", MODE_PRIVATE); }

    @Override
    public IBinder onBind(Intent i) { return null; }

    @Override
    public void onCreate() {
        super.onCreate();
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel w = new NotificationChannel(WAIT, "Waiting for calls", NotificationManager.IMPORTANCE_MIN);
        w.setShowBadge(false);
        NotificationChannel c = new NotificationChannel(CALL, "Calls from the team", NotificationManager.IMPORTANCE_HIGH);
        c.setSound(null, null); // the service plays the phone's ringtone itself, so it can stop when you answer
        c.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        NotificationChannel m = new NotificationChannel(MISSED, "Missed calls from the team", NotificationManager.IMPORTANCE_DEFAULT);
        nm.createNotificationChannel(w); nm.createNotificationChannel(c); nm.createNotificationChannel(m);
    }

    @Override
    public int onStartCommand(Intent i, int flags, int startId) {
        Notification n = new NotificationCompat.Builder(this, WAIT).setSmallIcon(R.drawable.ic_call_rtl).setContentTitle("RTL Command Center").setContentText("Ready for calls from your team")
            .setOngoing(true).setPriority(NotificationCompat.PRIORITY_MIN).setContentIntent(open(null, 1)).build();
        try { ServiceCompat.startForeground(this, ID_WAIT, n, Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE : 0); }
        catch (Exception e) { stopSelf(); return START_NOT_STICKY; }
        if (i != null && "decline".equals(i.getAction())) { String id = i.getStringExtra("callId"); stopRinging(this); new Thread(() -> tellAnswered(id)).start(); }
        if (loop == null || !loop.isAlive()) { loop = new Thread(this::listen, "rtl-calls"); loop.start(); }
        running = true;
        return START_STICKY;
    }

    @Override
    public void onDestroy() { running = false; Thread t = loop; loop = null; if (t != null) t.interrupt(); stopRinging(this); super.onDestroy(); }

    private void listen() {
        SharedPreferences p = prefs(this);
        long pause = 15000;
        while (loop == Thread.currentThread()) {
            HttpURLConnection h = null;
            try {
                long cursor = p.getLong("cursor", 0);
                h = (HttpURLConnection) new URL(p.getString("url", "") + "/api/ring/wait?after=" + cursor + "&wait=" + (cursor == 0 ? 0 : 50)).openConnection();
                h.setRequestProperty("Authorization", "Bearer " + p.getString("token", ""));
                h.setConnectTimeout(20000); h.setReadTimeout(75000);
                int code = h.getResponseCode();
                if (code == 401) { Thread.sleep(10 * 60000); continue; } // the key was replaced: the app gives a new one when opened
                if (code != 200) throw new Exception("HTTP " + code);
                StringBuilder sb = new StringBuilder();
                try (BufferedReader r = new BufferedReader(new InputStreamReader(h.getInputStream(), StandardCharsets.UTF_8))) { String l; while ((l = r.readLine()) != null) sb.append(l); }
                JSONObject j = new JSONObject(sb.toString());
                p.edit().putLong("cursor", j.optLong("cursor", cursor)).apply();
                if (RecordService.ready(this).length > 0) RecordService.kick(this); // the internet is there: send waiting recordings
                JSONArray ev = j.optJSONArray("events");
                String call = null, kind = "";
                for (int k = 0; ev != null && k < ev.length(); k++) {
                    JSONObject e = ev.getJSONObject(k);
                    if ("answered".equals(e.optString("type"))) { if (e.optString("id").equals(ringingId)) stopRinging(this); if (e.optString("id").equals(call)) call = null; }
                    else { call = e.optString("id"); kind = e.optString("kind"); }
                }
                if (call != null && !MainActivity.visible && !CallActivity.talking) ring(call, kind);
                pause = 15000;
            } catch (InterruptedException e) { return; }
            catch (Exception e) { try { Thread.sleep(pause); } catch (InterruptedException x) { return; } pause = Math.min(pause * 2, 5 * 60000); }
            finally { if (h != null) h.disconnect(); }
        }
    }

    /** Answering then stays on the call screen: the app isn't opened. */
    static boolean canTalk(Context c) { return prefs(c).getBoolean("talk", false) && CallKey.has(); }

    static String words(String kind) {
        switch (kind) {
            case "done": return "A task is finished";
            case "problem": return "A task needs you";
            case "yes": return "The team needs your yes";
            case "security": return "Security alert";
            case "mail": return "Urgent mail";
            default: return "Test call";
        }
    }

    private PendingIntent open(String callId, int code) {
        Intent i = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (callId != null) i.putExtra("callId", callId);
        return PendingIntent.getActivity(this, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private void ring(String id, String kind) {
        PowerManager.WakeLock wl = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "rtl:call");
        wl.acquire(50000);
        ringingId = id;
        PendingIntent answer = canTalk(this) ? PendingIntent.getActivity(this, 2, new Intent(this, CallActivity.class).putExtra("callId", id).putExtra("kind", kind).putExtra("answer", true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE) : open(id, 2);
        PendingIntent decline = PendingIntent.getService(this, 3, new Intent(this, CallService.class).setAction("decline").putExtra("callId", id), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        PendingIntent full = PendingIntent.getActivity(this, 4, new Intent(this, CallActivity.class).putExtra("callId", id).putExtra("kind", kind).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Person team = new Person.Builder().setName("RTL team").setImportant(true).build();
        Notification n = new NotificationCompat.Builder(this, CALL).setSmallIcon(R.drawable.ic_call_rtl).setContentTitle("RTL team is calling").setContentText(words(kind)).setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_MAX).setVisibility(NotificationCompat.VISIBILITY_PUBLIC).setOngoing(true).setFullScreenIntent(full, true).setContentIntent(full)
            .setStyle(NotificationCompat.CallStyle.forIncomingCall(team, decline, answer)).build();
        ui.post(() -> {
            try { getSystemService(NotificationManager.class).notify(ID_CALL, n); } catch (Exception ignored) {}
            sound();
            ui.postDelayed(() -> { if (id.equals(ringingId)) { stopRinging(this); missed(kind, id); } }, 45000);
        });
    }

    private void sound() {
        AudioManager am = getSystemService(AudioManager.class);
        try {
            if (am.getRingerMode() == AudioManager.RINGER_MODE_NORMAL) {
                if (player != null) player.release();
                player = new MediaPlayer();
                player.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
                player.setDataSource(this, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE));
                player.setLooping(true); player.prepare(); player.start();
            }
        } catch (Exception ignored) {}
        try { if (am.getRingerMode() != AudioManager.RINGER_MODE_SILENT) { vibrator = getSystemService(Vibrator.class); vibrator.vibrate(VibrationEffect.createWaveform(new long[] { 0, 700, 900 }, 0)); } } catch (Exception ignored) {}
    }

    private void missed(String kind, String id) {
        Notification n = new NotificationCompat.Builder(this, MISSED).setSmallIcon(R.drawable.ic_call_rtl).setContentTitle("Missed call from the RTL team").setContentText(words(kind)).setAutoCancel(true).setContentIntent(open(id, 5)).build();
        try { getSystemService(NotificationManager.class).notify(ID_MISSED, n); } catch (Exception ignored) {}
    }

    static void stopRinging(Context c) {
        ringingId = null;
        ui.post(() -> {
            try { if (player != null) { player.stop(); player.release(); } } catch (Exception ignored) {} player = null;
            try { if (vibrator != null) vibrator.cancel(); } catch (Exception ignored) {} vibrator = null;
            try { c.getSystemService(NotificationManager.class).cancel(ID_CALL); } catch (Exception ignored) {}
            CallActivity.closeRinging();
        });
    }

    private void tellAnswered(String id) { tellAnswered(this, id); }

    static void tellAnswered(Context c, String id) {
        try {
            SharedPreferences p = prefs(c);
            HttpURLConnection h = (HttpURLConnection) new URL(p.getString("url", "") + "/api/ring/answered").openConnection();
            h.setRequestMethod("POST"); h.setDoOutput(true); h.setConnectTimeout(15000); h.setReadTimeout(15000);
            h.setRequestProperty("Authorization", "Bearer " + p.getString("token", "")); h.setRequestProperty("Content-Type", "application/json");
            try (OutputStream o = h.getOutputStream()) { o.write(new JSONObject().put("id", id).toString().getBytes(StandardCharsets.UTF_8)); }
            h.getResponseCode(); h.disconnect();
        } catch (Exception ignored) {}
    }
}
