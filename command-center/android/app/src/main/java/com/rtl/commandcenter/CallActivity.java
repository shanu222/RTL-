package com.rtl.commandcenter;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.lang.ref.WeakReference;

/** The incoming call screen, also over the lock screen. Answering opens the app (which asks for your lock if it is locked). */
public class CallActivity extends Activity {
    private static WeakReference<CallActivity> current = new WeakReference<>(null);

    static void closeAll() { CallActivity a = current.get(); if (a != null) a.finish(); }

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
        String id = getIntent().getStringExtra("callId"), kind = getIntent().getStringExtra("kind");
        if (id == null || !id.equals(CallService.ringingId)) { finish(); return; }
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setGravity(Gravity.CENTER_HORIZONTAL); root.setBackgroundColor(Color.rgb(7, 21, 33)); root.setPadding(dp(24), dp(120), dp(24), dp(80));
        ImageView logo = new ImageView(this); logo.setImageResource(R.mipmap.ic_launcher_round); root.addView(logo, new LinearLayout.LayoutParams(dp(112), dp(112)));
        TextView name = text("RTL team is calling", 26, Color.WHITE); name.setPadding(0, dp(26), 0, dp(8)); root.addView(name);
        root.addView(text(CallService.words(kind == null ? "" : kind), 17, Color.rgb(160, 190, 205)));
        root.addView(new View(this), new LinearLayout.LayoutParams(1, 0, 1));
        LinearLayout row = new LinearLayout(this); row.setGravity(Gravity.CENTER);
        row.addView(button("\u2715", "Later", Color.rgb(71, 85, 105), () -> { startService(new Intent(this, CallService.class).setAction("decline").putExtra("callId", id)); finish(); }));
        row.addView(button("\u260E", "Answer", Color.rgb(22, 163, 74), () -> { CallService.stopRinging(this); startActivity(new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("callId", id)); finish(); }));
        root.addView(row);
        setContentView(root);
    }
}
