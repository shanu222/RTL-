package com.rtl.commandcenter;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/** The conversation of an answered call, on the call screen: the team speaks on the loudspeaker, then listens, in turns. */
class CallTalk {
    interface View { void state(String title, String text, boolean canTap); void ended(); }

    private final Activity act;
    private final View view;
    private final String callId, lang;
    private final SharedPreferences p;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ExecutorService net = Executors.newSingleThreadExecutor();
    private TextToSpeech tts;
    private SpeechRecognizer ears;
    private boolean alive = true, hindi = false, voice = false, ttsReady = false, endAfter = false, listening = false;
    private int quiet = 0;
    private String[] waiting;

    CallTalk(Activity act, String callId, View view) {
        this.act = act; this.callId = callId; this.view = view;
        p = CallService.prefs(act); lang = p.getString("lang", "ur-PK");
    }

    private boolean urdu() { return !lang.startsWith("en"); }
    private String t(String ur, String en) { return urdu() ? ur : en; }

    void start() {
        view.state(t("کال مل گئی", "Connected"), t("ایک لمحہ…", "One moment…"), false);
        tts = new TextToSpeech(act, s -> ui.post(() -> {
            if (!alive) return;
            ttsReady = true;
            if (s == TextToSpeech.SUCCESS) {
                tts.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
                voice = tts.setLanguage(Locale.forLanguageTag(lang)) >= TextToSpeech.LANG_AVAILABLE;
                if (!voice && urdu()) { hindi = tts.setLanguage(new Locale("hi", "IN")) >= TextToSpeech.LANG_AVAILABLE; voice = hindi; }
                tts.setSpeechRate(1.05f);
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String id) {}
                    @Override public void onDone(String id) { ui.post(CallTalk.this::spoken); }
                    @Override public void onError(String id) { ui.post(CallTalk.this::spoken); }
                });
            }
            if (waiting != null) { String[] w = waiting; waiting = null; speak(w[0], w[1]); }
        }));
        send("start", "", null);
    }

    void stop() {
        if (!alive) return;
        alive = false; ui.removeCallbacksAndMessages(null);
        try { if (ears != null) ears.destroy(); } catch (Exception ignored) {} ears = null;
        try { if (tts != null) { tts.stop(); tts.shutdown(); } } catch (Exception ignored) {}
        net.shutdownNow();
    }

    /** A tap while it speaks stops the voice and listens; a tap while it waits listens again. */
    void tap() { if (!alive || listening || busy) return; quiet = 0; try { tts.stop(); } catch (Exception ignored) {} ui.removeCallbacks(this::listen); listen(); }

    private boolean busy = false;

    private void speak(String say, String alt) {
        if (!alive) return;
        if (!ttsReady) { waiting = new String[] { say, alt }; return; }
        view.state(who, say, true);
        String text = hindi && alt != null && !alt.isEmpty() ? alt : say;
        if (!voice || tts.speak(text.length() > 3500 ? text.substring(0, 3500) : text, TextToSpeech.QUEUE_FLUSH, null, "say") != TextToSpeech.SUCCESS) ui.postDelayed(this::spoken, 2500 + say.length() * 50L); // no voice installed: time to read it
    }

    private void spoken() {
        if (!alive || listening || busy) return;
        if (endAfter) { view.ended(); return; }
        listen();
    }

    private void listen() {
        if (!alive || listening || busy) return;
        if (act.checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != android.content.pm.PackageManager.PERMISSION_GRANTED || !SpeechRecognizer.isRecognitionAvailable(act)) {
            view.state(t("بولنے کے لیے مائیک کی اجازت چاہیے", "The microphone isn't allowed yet"), t("ایپ کھول کر سیٹنگز میں مائیک کی اجازت دیں۔", "Open the app and allow it in Settings."), false); return;
        }
        listening = true;
        view.state(t("سن رہی ہوں", "Listening"), t("بولیں…", "Speak now…"), false);
        if (ears == null) {
            ears = SpeechRecognizer.createSpeechRecognizer(act);
            ears.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle b) {}
                @Override public void onBeginningOfSpeech() {}
                @Override public void onRmsChanged(float v) {}
                @Override public void onBufferReceived(byte[] b) {}
                @Override public void onEndOfSpeech() {}
                @Override public void onEvent(int i, Bundle b) {}
                @Override public void onPartialResults(Bundle b) { ArrayList<String> l = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION); if (alive && listening && l != null && !l.isEmpty() && !l.get(0).isEmpty()) view.state(t("سن رہی ہوں", "Listening"), l.get(0), false); }
                @Override public void onResults(Bundle b) {
                    if (!alive || !listening) return; listening = false;
                    ArrayList<String> l = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    if (l == null || l.isEmpty() || l.get(0).trim().isEmpty()) { again(); return; }
                    quiet = 0; send("say", l.get(0), l);
                }
                @Override public void onError(int e) { if (!alive || !listening) return; listening = false; again(); }
            });
        }
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang).putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true).putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
            .putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, act.getPackageName())
            .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2500L).putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 2500L);
        try { ears.startListening(i); } catch (Exception e) { listening = false; again(); }
    }

    private void again() {
        if (++quiet < 5) { ui.postDelayed(this::listen, 500); return; }
        view.state(t("میں یہیں ہوں", "Still here"), t("بولنے کے لیے یہاں دبائیں۔", "Tap here to talk."), true);
    }

    private String who = "RTL team";

    private void send(String op, String text, ArrayList<String> alts) {
        busy = true;
        if (!"start".equals(op)) view.state(t("سوچ رہی ہوں", "Thinking"), text, false);
        net.execute(() -> {
            String say = null, alt = ""; boolean end = false;
            try {
                String id = UUID.randomUUID().toString();
                JSONObject m = new JSONObject().put("id", id).put("at", System.currentTimeMillis()).put("op", op).put("callId", callId).put("text", text).put("lang", lang);
                if (alts != null) m.put("alternatives", new JSONArray(alts));
                JSONObject r = http("POST", "/api/ring/talk", new JSONObject().put("data", CallKey.seal(m.toString())));
                long cursor = r.getLong("cursor"), until = System.currentTimeMillis() + 70000;
                while (alive && say == null && System.currentTimeMillis() < until) {
                    JSONObject g = http("GET", "/api/ring/talk?wait=20&after=" + cursor, null);
                    cursor = g.optLong("cursor", cursor);
                    JSONArray l = g.getJSONArray("messages");
                    for (int k = 0; k < l.length(); k++) {
                        JSONObject o; try { o = new JSONObject(CallKey.open(l.getString(k))); } catch (Exception e) { continue; }
                        if (id.equals(o.optString("re"))) { say = o.optString("say"); alt = o.optString("say_alt"); end = o.optBoolean("end"); if (!o.optString("who").isEmpty()) who = o.optString("who"); }
                    }
                }
            } catch (Exception ignored) {}
            final String s = say != null ? say : t("ابھی جواب نہیں آیا۔ ایک بار پھر بولیں، یا ایپ کھول لیں۔", "No answer came. Please say it again, or open the app."), a = say != null ? alt : "अभी जवाब नहीं आया। एक बार फिर बोलिए, या ऐप खोल लें।";
            final boolean e = end;
            ui.post(() -> { busy = false; endAfter = e; speak(s, a); });
        });
    }

    private JSONObject http(String method, String path, JSONObject body) throws Exception {
        HttpURLConnection h = (HttpURLConnection) new URL(p.getString("url", "") + path).openConnection();
        try {
            h.setRequestMethod(method); h.setConnectTimeout(15000); h.setReadTimeout(40000);
            h.setRequestProperty("Authorization", "Bearer " + p.getString("token", ""));
            if (body != null) { h.setDoOutput(true); h.setRequestProperty("Content-Type", "application/json"); try (OutputStream o = h.getOutputStream()) { o.write(body.toString().getBytes(StandardCharsets.UTF_8)); } }
            if (h.getResponseCode() != 200) throw new Exception("HTTP " + h.getResponseCode());
            StringBuilder sb = new StringBuilder();
            try (BufferedReader r = new BufferedReader(new InputStreamReader(h.getInputStream(), StandardCharsets.UTF_8))) { String l; while ((l = r.readLine()) != null) sb.append(l); }
            return new JSONObject(sb.toString());
        } finally { h.disconnect(); }
    }
}
