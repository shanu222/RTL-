package com.rtl.commandcenter;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.lang.ref.WeakReference;

/** The incoming call screen, also over the lock screen. After answering he talks here, without opening the app (see CallTalk). */
public class CallActivity extends Activity {
    private static WeakReference<CallActivity> current = new WeakReference<>(null);

    /** True while he talks on this screen. */
    static volatile boolean talking = false;
    private CallTalk talk;
    private String id, kind;

    static void closeRinging() { CallActivity a = current.get(); if (a != null && a.talk == null) a.finish(); }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    private TextView text(String t, int sp, int color) { TextView v = new TextView(this); v.setText(t); v.setTextSize(sp); v.setTextColor(color); v.setGravity(Gravity.CENTER); return v; }

    private View button(String sign, String label, int color, Runnable run) {
        LinearLayout l = new LinearLayout(this); l.setOrientation(LinearLayout.VERTICAL); l.setGravity(Gravity.CENTER); l.setPadding(dp(26), 0, dp(26), 0);
        TextView b = text(sign, 28, Color.WHITE); GradientDrawable g = new GradientDrawable(); g.setShape(GradientDrawable.OVAL); g.setColor(color); b.setBackground(g);
        l.addView(b, new LinearLayout.LayoutParams(dp(76), dp(76)));
        TextView t = text(label, 15, Color.WHITE); t.setPadding(0, dp(10), 0, 0); l.addView(t);
        l.setContentDescription(label); l.setClickable(true); l.setFocusable(true); l.setOnClickListener(v -> run.run());
        return l;
    }

    @Override
    protected void onCreate(Bundle s) {
        super.onCreate(s);
        current = new WeakReference<>(this);
        if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true); }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        show(getIntent());
    }

    @Override
    protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); if (talk == null) show(i); }

    private LinearLayout page() {
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setGravity(Gravity.CENTER_HORIZONTAL); root.setBackgroundColor(Color.rgb(7, 21, 33)); root.setPadding(dp(24), dp(96), dp(24), dp(64));
        ImageView logo = new ImageView(this); logo.setImageResource(R.mipmap.ic_launcher_round); root.addView(logo, new LinearLayout.LayoutParams(dp(104), dp(104)));
        return root;
    }

    private void show(Intent i) {
        id = i.getStringExtra("callId"); kind = i.getStringExtra("kind");
        if (id == null) { finish(); return; }
        if (i.getBooleanExtra("answer", false)) { i.removeExtra("answer"); if (id.equals(CallService.ringingId)) { answer(); return; } finish(); return; }
        if (!id.equals(CallService.ringingId)) { finish(); return; }
        LinearLayout root = page();
        TextView name = text("RTL team is calling", 26, Color.WHITE); name.setPadding(0, dp(26), 0, dp(8)); root.addView(name);
        root.addView(text(CallService.words(kind == null ? "" : kind), 17, Color.rgb(160, 190, 205)));
        root.addView(new View(this), new LinearLayout.LayoutParams(1, 0, 1));
        TextView hint = text("Swipe up to answer", 15, Color.rgb(160, 190, 205)); hint.setPadding(0, 0, 0, dp(24)); root.addView(hint);
        LinearLayout row = new LinearLayout(this); row.setGravity(Gravity.CENTER);
        row.addView(button("\u2715", "Later", Color.rgb(185, 28, 28), () -> { startService(new Intent(this, CallService.class).setAction("decline").putExtra("callId", id)); finish(); }));
        row.addView(button("\u260E", "Answer", Color.rgb(22, 163, 74), this::answer));
        root.addView(row);
        setContentView(root);
    }

    private float downY;
    @Override
    public boolean dispatchTouchEvent(MotionEvent e) {
        if (talk == null && id != null) {
            if (e.getAction() == MotionEvent.ACTION_DOWN) downY = e.getRawY();
            else if (e.getAction() == MotionEvent.ACTION_UP && downY - e.getRawY() > dp(120)) { answer(); return true; }
        }
        return super.dispatchTouchEvent(e);
    }

    private void openApp() { startActivity(new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("callId", id)); finish(); }

    private void answer() {
        if (talk != null || isFinishing()) return;
        if (!CallService.canTalk(this)) { CallService.stopRinging(this); openApp(); return; }
        LinearLayout root = page();
        TextView title = text("", 22, Color.WHITE), body = text("", 19, Color.rgb(200, 220, 230)); title.setPadding(0, dp(22), 0, dp(14)); body.setLineSpacing(0, 1.25f);
        root.addView(title);
        ScrollView sc = new ScrollView(this); sc.addView(body); root.addView(sc, new LinearLayout.LayoutParams(-1, 0, 1));
        LinearLayout row = new LinearLayout(this); row.setGravity(Gravity.CENTER); row.setPadding(0, dp(20), 0, 0);
        row.addView(button("\u2715", "End", Color.rgb(185, 28, 28), this::finish));
        row.addView(button("\u2197", "Open app", Color.rgb(71, 85, 105), this::openApp));
        root.addView(row);
        talking = true;
        talk = new CallTalk(this, id, new CallTalk.View() {
            @Override public void state(String t, String x, boolean canTap) { title.setText(t); body.setText(x); }
            @Override public void ended() { finish(); }
        });
        CallTalk k = talk; body.setOnClickListener(v -> k.tap()); title.setOnClickListener(v -> k.tap());
        setContentView(root);
        CallService.stopRinging(this); // the screen stays: closeRinging leaves a running talk alone
        String done = id; android.content.Context app = getApplicationContext(); new Thread(() -> CallService.tellAnswered(app, done)).start();
        talk.start();
    }

    /** Leaving the screen ends the call, so the microphone never stays on out of sight. */
    @Override
    protected void onStop() { super.onStop(); if (talk != null && !isChangingConfigurations()) getWindow().getDecorView().postDelayed(() -> { if (!started) finish(); }, 1500); started = false; }

    private boolean started = false;
    @Override
    protected void onStart() { super.onStart(); started = true; }

    @Override
    protected void onDestroy() { if (talk != null) { talk.stop(); talk = null; talking = false; } super.onDestroy(); }
}
