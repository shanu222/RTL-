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
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * "Record my day": starts only when the owner presses the button, keeps going with the screen off and without internet, and
 * always shows a notification with a Stop button. Pieces of five minutes are locked with RecKey and kept in the app's own
 * "recordings" folder until they are sent; quiet pieces are thrown away.
 */
public class RecordService extends Service {
    static final String CH = "rtl_record";
    static final int ID = 44, PIECE = 5 * 60000, LOUD = 1100;
    static volatile long since = 0;
    private static final ExecutorService work = Executors.newSingleThreadExecutor();
    private static final AtomicBoolean sending = new AtomicBoolean();
    private final Handler ui = new Handler(Looper.getMainLooper());
    private MediaRecorder rec;
    private File part;
    private long started;
    private int heard, fails;
    private PowerManager.WakeLock lock;

    static File dir(Context c) { File d = new File(c.getNoBackupFilesDir(), "recordings"); d.mkdirs(); return d; }
    static File[] ready(Context c) { File[] l = dir(c).listFiles((d, n) -> n.endsWith(".rec")); if (l == null) return new File[0]; Arrays.sort(l); return l; }

    @Override
    public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent i, int flags, int startId) {
        if (i == null || "stop".equals(i.getAction())) { if (since == 0) { try { ServiceCompat.startForeground(this, ID, note(), 0); } catch (Exception ignored) {} } stopSelf(); return START_NOT_STICKY; }
        NotificationChannel ch = new NotificationChannel(CH, "Recording", NotificationManager.IMPORTANCE_LOW);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        getSystemService(NotificationManager.class).createNotificationChannel(ch);
        if (since == 0) since = System.currentTimeMillis();
        try { ServiceCompat.startForeground(this, ID, note(), Build.VERSION.SDK_INT >= 30 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE : 0); }
        catch (Exception e) { since = 0; stopSelf(); return START_NOT_STICKY; }
        if (lock == null) { lock = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "rtl:record"); lock.acquire(18 * 3600000L); }
        if (rec == null) { next(); ui.postDelayed(tick, 500); }
        return START_NOT_STICKY;
    }

    private Notification note() {
        PendingIntent stop = PendingIntent.getService(this, 8, new Intent(this, RecordService.class).setAction("stop"), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        PendingIntent open = PendingIntent.getActivity(this, 9, new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new NotificationCompat.Builder(this, CH).setSmallIcon(R.drawable.ic_call_rtl).setContentTitle("Recording your day").setContentText("The microphone is on. Tap Stop to end.").setOngoing(true)
            .setWhen(since).setUsesChronometer(since > 0).setShowWhen(true).setVisibility(NotificationCompat.VISIBILITY_PUBLIC).setContentIntent(open).addAction(0, "Stop", stop).setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE).build();
    }

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            if (since == 0) return;
            try { if (rec != null && rec.getMaxAmplitude() > LOUD) heard++; } catch (Exception ignored) {}
            if (rec == null || System.currentTimeMillis() - started >= PIECE) { finish(); next(); }
            if (since > 0) ui.postDelayed(this, rec == null ? 5000 : 500);
        }
    };

    private void next() {
        if (dir(this).getUsableSpace() < 300L * 1024 * 1024) { stopSelf(); return; }
        part = new File(dir(this), System.currentTimeMillis() + ".part"); started = System.currentTimeMillis(); heard = 0;
        try {
            rec = Build.VERSION.SDK_INT >= 31 ? new MediaRecorder(this) : new MediaRecorder();
            rec.setAudioSource(MediaRecorder.AudioSource.MIC); rec.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4); rec.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
            rec.setAudioChannels(1); rec.setAudioSamplingRate(16000); rec.setAudioEncodingBitRate(32000); rec.setOutputFile(part.getAbsolutePath());
            rec.setOnErrorListener((r, a, b) -> { finish(); });
            rec.prepare(); rec.start(); rec.getMaxAmplitude(); fails = 0;
        } catch (Exception e) { drop(); if (++fails > 60) stopSelf(); }
    }

    private void drop() { try { if (rec != null) rec.release(); } catch (Exception ignored) {} rec = null; if (part != null) part.delete(); part = null; }

    private void finish() {
        MediaRecorder r = rec; File f = part; long at = started; int loud = heard, secs = (int) ((System.currentTimeMillis() - at) / 1000);
        rec = null; part = null; if (r == null) return;
        try { r.stop(); } catch (Exception e) { loud = 0; } finally { r.release(); }
        if (loud < 6) { f.delete(); return; } // about three seconds of voices at least
        Context c = getApplicationContext();
        work.execute(() -> { lockPiece(c, f, at, secs); send(c); });
    }

    private static void lockPiece(Context c, File f, long at, int secs) {
        String id = UUID.randomUUID().toString(); File out = new File(dir(c), at + "_" + secs + "_" + id + ".rec"), tmp = new File(dir(c), id + ".tmp");
        try (OutputStream o = new FileOutputStream(tmp)) { o.write(RecKey.seal(Files.readAllBytes(f.toPath()), id)); o.close(); if (tmp.renameTo(out)) f.delete(); }
        catch (Exception e) { tmp.delete(); }
    }

    /** Sends what is waiting; called after each piece, when the internet is back (see CallService) and when the app opens. */
    static void kick(Context c) { Context a = c.getApplicationContext(); if (ready(a).length > 0 || since == 0) work.execute(() -> { leftovers(a); send(a); }); }

    /** A piece left open by a crash or an empty battery can't be played: remove it. */
    private static void leftovers(Context c) { if (since > 0) return; File[] l = dir(c).listFiles((d, n) -> !n.endsWith(".rec")); if (l != null) for (File f : l) if (System.currentTimeMillis() - f.lastModified() > 10 * 60000) f.delete(); }

    private static void send(Context c) {
        if (!sending.compareAndSet(false, true)) return;
        try {
            SharedPreferences p = CallService.prefs(c); String url = p.getString("url", ""), token = p.getString("token", "");
            if (!url.startsWith("https://") || token.isEmpty()) return;
            for (File f : ready(c)) {
                String[] n = f.getName().replace(".rec", "").split("_"); if (n.length != 3) { f.delete(); continue; }
                HttpURLConnection h = (HttpURLConnection) new URL(url + "/api/ring/rec?id=" + n[2] + "&at=" + n[0] + "&secs=" + n[1]).openConnection();
                try {
                    h.setRequestMethod("POST"); h.setDoOutput(true); h.setConnectTimeout(20000); h.setReadTimeout(60000); h.setFixedLengthStreamingMode(f.length());
                    h.setRequestProperty("Authorization", "Bearer " + token); h.setRequestProperty("Content-Type", "application/octet-stream");
                    try (OutputStream o = h.getOutputStream()) { Files.copy(f.toPath(), o); }
                    int code = h.getResponseCode(); if (code == 200) f.delete(); else if (code != 400) return; else f.delete();
                } finally { h.disconnect(); }
            }
        } catch (Exception ignored) { /* no internet: the pieces stay and go later */ }
        finally { sending.set(false); }
    }

    @Override
    public void onDestroy() { since = 0; ui.removeCallbacks(tick); finish(); if (lock != null && lock.isHeld()) lock.release(); lock = null; super.onDestroy(); }
}
