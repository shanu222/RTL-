// Voice control: speak to the team by name ("Hira, make the pricing page responsive", "Bilal aa jao").
// Android uses the phone's own speech recognition and text-to-speech (Capacitor plugins); a browser falls back
// to the Web Speech API where it exists. Nothing is recorded or stored — only the recognised text is used.
import { Capacitor } from "@capacitor/core";
import { SpeechRecognition } from "@capacitor-community/speech-recognition";
import { TextToSpeech } from "@capacitor-community/text-to-speech";

const native = Capacitor.isNativePlatform();

// Other ways the phone heard the same sentence — sent to Claude so it can pick the right meaning.
export let lastAlternatives = [];
export async function listen(lang = "en-IN") {
  lastAlternatives = [];
  if (native) {
    const { available } = await SpeechRecognition.available();
    if (!available) throw new Error("Speech recognition isn't available on this phone (install or update the Google app).");
    let p = await SpeechRecognition.checkPermissions();
    if (p.speechRecognition !== "granted") p = await SpeechRecognition.requestPermissions();
    if (p.speechRecognition !== "granted") throw new Error("Allow the microphone for RTL Command Center to talk to the team.");
    const r = await SpeechRecognition.start({ language: lang, maxResults: 5, partialResults: false, popup: false });
    lastAlternatives = (r?.matches || []).slice(1, 5);
    return r?.matches?.[0] || "";
  }
  const SR = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  if (!SR) throw new Error("Voice isn't supported in this browser.");
  // Browser (web version): keep listening through pauses in a long sentence, finish ~1.6 s after you stop talking.
  return new Promise((resolve, reject) => {
    const r = new SR(); r.lang = lang; r.continuous = true; r.interimResults = true; r.maxAlternatives = 4;
    let finals = [], alts = [], timer = null, done = false;
    const finish = () => { if (done) return; done = true; clearTimeout(timer); try { r.stop(); } catch {} lastAlternatives = alts; resolve(finals.join(" ").trim()); };
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) { finals.push(res[0].transcript.trim()); alts = [...res].slice(1).map((x) => x.transcript); }
      }
      clearTimeout(timer); timer = setTimeout(finish, 1600);
      window.dispatchEvent(new CustomEvent("cc-hearing", { detail: [...e.results].map((x) => x[0].transcript).join(" ") }));
    };
    r.onerror = (e) => { if (done) return; done = true; clearTimeout(timer); e.error === "no-speech" ? resolve("") : reject(new Error(e.error)); };
    r.onend = () => finish();
    webRec = r; r.start();
  });
}
let webRec = null;
export async function stopListening() { if (native) { try { await SpeechRecognition.stop(); } catch {} } else { try { webRec?.stop(); } catch {} } }

// Speaks; if the phone has no voice for that language, tries the fallback (e.g. the same sentence in Hindi script).
export async function speak(text, lang = "en-IN", fallback = null) {
  if (!text) return true;
  try {
    if (native) { await TextToSpeech.stop().catch(() => {}); await TextToSpeech.speak({ text, lang, rate: 1.08, pitch: 1.0, volume: 1.0, category: "playback" }); return true; }
    if (globalThis.speechSynthesis) { await new Promise((res, rej) => { const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.onend = res; u.onerror = rej; speechSynthesis.cancel(); speechSynthesis.speak(u); }); return true; }
  } catch {
    if (fallback?.text) return speak(fallback.text, fallback.lang);
  }
  return false;
}
export const installVoices = () => (native ? TextToSpeech.openInstall().catch(() => {}) : Promise.resolve());
export async function stopSpeaking() { try { native ? await TextToSpeech.stop() : globalThis.speechSynthesis?.cancel(); } catch {} }

// How each name may come back from recognition: English, Urdu script and Hindi script.
const ALIASES = {
  "web-lead": ["bilal", "بلال", "बिलाल"], frontend: ["hira", "heera", "حرا", "ہیرا", "हिरा", "हीरा"],
  backend: ["faisal", "فیصل", "फैसल"], database: ["nida", "ندا", "निदा"], auth: ["omar", "umar", "عمر", "उमर"],
  domain: ["kamran", "کامران", "कामरान"], deploy: ["saad", "sad", "سعد", "साद"], "app-lead": ["zara", "zahra", "زارا", "ज़ारा", "जारा"],
  android: ["ahmed", "ahmad", "احمد", "अहमद"], ui: ["mahnoor", "ماہنور", "माहनूर"], admob: ["rehan", "raihan", "ریحان", "रेहान"],
  publisher: ["ayesha k", "aisha k", "ayesha kay"], security: ["hamza", "حمزہ", "हमज़ा", "हमजा"], bugs: ["usama", "osama", "اسامہ", "उसामा", "ओसामा"],
  deps: ["danish", "دانش", "दानिश"], monitor: ["iqbal", "اقبال", "इकबाल", "इक़बाल"], "video-lead": ["ayesha", "aisha", "عائشہ", "आयशा"],
  script: ["fatima", "فاطمہ", "फातिमा"], prompt: ["zain", "زین", "ज़ैन", "जैन"], generator: ["areeba", "عریبہ", "अरीबा"],
  voice: ["waqas", "وقاص", "वक़ास", "वकास"], editor: ["mariam", "maryam", "مریم", "मरियम"], social: ["sana", "ثنا", "सना"],
  content: ["rabia", "رابعہ", "राबिया"], planner: ["hassan", "hasan", "حسن", "हसन"], analytics: ["noor", "nur", "نور", "नूर"], "company-mail": ["zoya", "zoha", "زویا", "ज़ोया", "जोया"], graphics: ["ali", "علی", "अली"], secp: ["adeel", "عدیل", "अदील"],
  office: ["usman", "عثمان", "उस्मान"], mail: ["huma", "ہما", "हुमा"],
};
// Words that only call someone ("come", "aa jao", "bulao") — removed before the rest is taken as the job.
const CALL = /\b(hey|hi|hello|ok|okay|please|come( here)?|aa ?jao|aao|idhar|yahan|bulao|ko|se|zara|ji|sahab|sahib)\b|آ ?جاؤ|آؤ|بلاؤ|ادھر|یہاں|کو|جی|आ ?जाओ|आओ|बुलाओ|इधर|यहाँ|को|जी|[,.!?،۔]/gi;

const norm = (s) => ` ${String(s).toLowerCase().replace(/[\u064B-\u065F]/g, "").replace(/[,.!?،۔:;"']/g, " ").replace(/\s+/g, " ").trim()} `;

export function findAgent(text, team) {
  const t = norm(text);
  let best = null;
  for (const a of team) for (const n of [...(ALIASES[a.id] || []), a.name.toLowerCase().replace(/\./g, "")]) {
    const i = t.indexOf(` ${n} `);
    if (i < 0) continue;
    if (!best || i < best.i || (i === best.i && n.length > best.n.length)) best = { i, n, a };
  }
  if (!best) return null;
  const rest = (t.slice(0, best.i) + " " + t.slice(best.i + best.n.length + 1)).replace(CALL, " ").replace(/\s+/g, " ").trim();
  return { agent: best.a, rest };
}

export const isYes = (t) => /^\s*(yes|yeah|yep|haan|han|ha|haa|ji|jee|ok|okay|sure|send|start|kar ?do|bhej ?do|theek|thik|ہاں|جی|ٹھیک|بھیج|کر دو|हाँ|हां|जी|ठीक|भेज|कर दो)/i.test(t);
export const isNo = (t) => /^\s*(no|nope|nahi|nahin|cancel|ruk|mat|نہیں|رک|مت|नहीं|रुको|मत)/i.test(t);
export const isStatus = (t) => /update|status|report|who is working|kaun|kis kaam|kya (ho )?raha|kaam kahan|اپڈیٹ|اپ ڈیٹ|کون|کس کام|کیا ہو رہا|کیا چل رہا|رپورٹ|अपडेट|कौन|किस काम|क्या हो रहा|क्या चल रहा|रिपोर्ट/i.test(t);
export const isGoodbye = (t) => /^\s*(bye|that'?s all|bas|khuda hafiz|allah hafiz|بس|خدا حافظ|अल्लाह हाफ़िज़|बस)\b/i.test(t);

export async function ttsSupports(lang) {
  try {
    if (native) return (await TextToSpeech.isLanguageSupported({ lang })).supported;
    return (globalThis.speechSynthesis?.getVoices() || []).some((v) => v.lang?.toLowerCase().startsWith(lang.slice(0, 2)));
  } catch { return false; }
}

// Ask the PC runner's Claude (through the server's encrypted relay). Resolves with its reply or throws on timeout.
import { api } from "@rb/api.js";
import * as vault from "@rb/vault.js";
let phoneCursor = null; // kept between turns, so each turn is one send + one wait (faster replies)
export async function askBrain(text, ctx, ms = 45000) {
  const id = globalThis.crypto.randomUUID();
  if (phoneCursor === null) phoneCursor = (await api("/api/relay?box=phone")).cursor;
  let cursor = phoneCursor;
  await api("/api/relay", { method: "POST", body: { box: "runner", data: await vault.seal({ id, at: Date.now(), text, ...ctx }) } });
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const r = await api(`/api/relay?box=phone&after=${cursor}&wait=${Math.min(20, Math.ceil((end - Date.now()) / 1000))}`);
    for (const m of r.messages) {
      cursor = Math.max(cursor, m.id); phoneCursor = cursor;
      const o = await vault.openSealed(m.data).catch(() => null);
      if (o?.re === id) return o;
    }
  }
  throw new Error("The PC didn't answer in time.");
}

// Better hearing (optional): record your voice and let OpenAI's speech model (Whisper / gpt-4o-transcribe) turn it
// into text — it understands mixed Urdu / Hindi / English far better than the phone's built-in recogniser.
// Uses your own OpenAI API key (Connect page); audio goes straight from this device to OpenAI, nothing is stored.
const NAMES = "RTL, Resilience Technologies Labs, Shahnawaz, Bilal, Hira, Faisal, Nida, Omar, Kamran, Saad, Zara, Ahmed, Mahnoor, Rehan, Ayesha, Hamza, Usama, Danish, Iqbal, Fatima, Zain, Areeba, Waqas, Mariam, Sana, Rabia, Ali, Noor, Hassan, Adeel, Usman, Huma, Vercel, Railway, GitHub, Facebook, Instagram, YouTube, Canva, Google Drive, NET360, Spendly, SHE360, deploy";
let recStop = null;
export function stopRecording() { try { recStop?.(); } catch {} }
export async function listenCloud(apiKey, { onLevel } = {}) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const Ctx = window.AudioContext || window.webkitAudioContext, ctx = new Ctx(), src = ctx.createMediaStreamSource(stream), an = ctx.createAnalyser();
  an.fftSize = 1024; src.connect(an); const buf = new Uint8Array(an.fftSize);
  const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => window.MediaRecorder?.isTypeSupported?.(t)) || "";
  const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined), chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const blob = await new Promise((resolve) => {
    let spoke = false, quietSince = Date.now(), started = Date.now(), raf;
    const end = () => { cancelAnimationFrame(raf); if (rec.state !== "inactive") rec.stop(); };
    recStop = end;
    rec.onstop = () => resolve(spoke ? new Blob(chunks, { type: rec.mimeType || "audio/webm" }) : null);
    const tick = () => {
      an.getByteTimeDomainData(buf); let sum = 0; for (const v of buf) sum += (v - 128) ** 2;
      const rms = Math.sqrt(sum / buf.length); onLevel?.(rms);
      const now = Date.now();
      if (rms > 6) { spoke = true; quietSince = now; }
      if ((spoke && now - quietSince > 1500) || (!spoke && now - started > 8000) || now - started > 45000) return end();
      raf = requestAnimationFrame(tick);
    };
    rec.start(250); tick();
  });
  stream.getTracks().forEach((t) => t.stop()); ctx.close().catch(() => {}); recStop = null;
  if (!blob) return "";
  const fd = new FormData();
  fd.append("file", blob, `speech.${(blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm")}`);
  fd.append("model", "gpt-4o-transcribe");
  fd.append("prompt", `Pakistani speaker mixing Urdu, Hindi and English. Write Urdu in Urdu script and English words in English. Names: ${NAMES}.`);
  let r = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${apiKey}` }, body: fd });
  if (r.status === 404 || r.status === 400) { fd.set("model", "whisper-1"); r = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${apiKey}` }, body: fd }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(r.status === 401 ? "OpenAI key not accepted — check it on the Connect page." : r.status === 429 ? "OpenAI: no credit left or too many requests." : j.error?.message || `OpenAI error ${r.status}`);
  lastAlternatives = [];
  return (j.text || "").trim();
}

// "Shut down" / "بند ہو جاؤ" / "शटडाउन" — closes the app.
export const isShutdown = (t) => /\b(shut ?down|close the app|app band|band ho ?ja(o|ao)?)\b|شٹ ?ڈاؤن|بند ہو جا|ایپ بند|शट ?डाउन|बंद हो जा|ऐप बंद/i.test(String(t || ""));
