// Voice control: speak to the team by name ("Hira, make the pricing page responsive", "Bilal aa jao").
// Android uses the phone's own speech recognition and text-to-speech (Capacitor plugins); a browser falls back
// to the Web Speech API where it exists. Nothing is recorded or stored — only the recognised text is used.
import { Capacitor } from "@capacitor/core";
import { SpeechRecognition } from "@capacitor-community/speech-recognition";
import { TextToSpeech } from "@capacitor-community/text-to-speech";

const native = Capacitor.isNativePlatform();

// Other ways the phone heard the same sentence — sent to Claude so it can pick the right meaning.
export let lastAlternatives = [];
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
  "play-health": ["nadia", "نادیہ", "नादिया"], guard: ["shayan", "شایان", "शायान"], "social-builder": ["laiba", "لائبہ", "लाइबा"], funding: ["kashif", "کاشف", "काशिफ"],
  market: ["zunaira", "زنیرہ", "ज़ुनैरा", "जुनैरा"], indexing: ["sarim", "صارم", "सारिम"], costs: ["fahad", "فہد", "फहद"], infra: ["rizwan", "رضوان", "रिज़वान", "रिजवान"], docs: ["junaid", "جنید", "जुनैद"],
  whatsapp: ["tayyab", "طیب", "तैयब"], expenses: ["arslan", "ارسلان", "अरसलान"], jobs: ["sadia", "سعدیہ", "सादिया"], news: ["talha", "طلحہ", "तलहा"], css: ["imran", "عمران", "इमरान"],
  tutor: ["mehwish", "مہوش", "महविश"], coach: ["sobia", "ثوبیہ", "صوبیہ", "सोबिया"],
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

// A direct request to the PC runner (read or send a mail, test an inbox): the answer comes back sealed.
export async function rpc(op, args = {}, ms = 60000) {
  const rid = globalThis.crypto.randomUUID();
  let { cursor } = await api("/api/relay?box=phone");
  await api("/api/relay", { method: "POST", body: { box: "runner", data: await vault.seal({ type: "rpc", rid, op, args, at: Date.now() }) } });
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const r = await api(`/api/relay?box=phone&after=${cursor}&wait=${Math.max(1, Math.min(20, Math.ceil((end - Date.now()) / 1000)))}`);
    for (const m of r.messages) { cursor = Math.max(cursor, m.id); const o = await vault.openSealed(m.data).catch(() => null); if (o?.re === rid) { if (o.error) throw new Error(o.error); return o.result; } }
  }
  throw new Error("The runner didn't answer. Is the PC or the cloud server on, and is the runner updated?");
}

// Better hearing (optional): record your voice and let OpenAI's speech model (Whisper / gpt-4o-transcribe) turn it
// into text — it understands mixed Urdu / Hindi / English far better than the phone's built-in recogniser.
// Uses your own OpenAI API key (Connect page); audio goes straight from this device to OpenAI, nothing is stored.
const NAMES = "RTL, Resilience Technologies Labs, Shahnawaz, Bilal, Hira, Faisal, Nida, Omar, Kamran, Saad, Zara, Ahmed, Mahnoor, Rehan, Ayesha, Hamza, Usama, Danish, Iqbal, Fatima, Zain, Areeba, Waqas, Mariam, Sana, Rabia, Ali, Noor, Hassan, Adeel, Usman, Huma, Vercel, Railway, GitHub, Facebook, Instagram, YouTube, Canva, Google Drive, NET360, Spendly, SHE360, deploy";
async function transcribe(apiKey, blob) {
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

// ── Long listening ──────────────────────────────────────────────────────────────────────────
// Keeps listening through every pause until YOU finish (tap "Done", or say "over" / "اوور" at the end), joining all the
// pieces into one message. autoSend = seconds of silence after which it finishes by itself (0 = only when you say so).
const OVER = /(^|[\s,.])(over|اوور|اوور اینڈ آؤٹ|ओवर|baat khatam|بات ختم|बात (ख़त्म|खत्म))[\s.!۔।]*$/i;
export const endsWithOver = (t) => OVER.test(String(t || ""));
export const stripOver = (t) => String(t || "").replace(OVER, "").trim();
let session = null;
export const finishListening = () => session?.finish();
export const cancelListening = () => session?.cancel();
// Stops listening only if nothing is being said right now, so an answer never cuts him off.
export const interruptIfQuiet = () => (session?.quiet() ? (session.cancel(), true) : false);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function listenLong({ key, lang = "en-IN", autoSend = 0, onText = () => {}, onLevel = () => {}, idleStop = 300, onNotice = () => {} }) {
  if (session) { session.cancel(); await wait(250); }
  const parts = []; let live = "", done = false, cancelled = false, last = Date.now(), wake = () => {}, stopNow = () => {};
  const me = session = { finish() { if (!done) { done = true; stopNow(); wake(); } }, quiet: () => !parts.length && !live && Date.now() - last > 1200, cancel() { cancelled = true; if (!done) { done = true; stopNow(); wake(); } } };
  const show = () => onText([...parts, live].filter(Boolean).join(" "));
  const heard = (t) => { t = String(t || "").trim(); live = ""; if (t) { last = Date.now(); parts.push(t); window.dispatchEvent(new Event("cc-activity")); } show(); if (endsWithOver(parts.join(" "))) me.finish(); };
  const tick = setInterval(() => {
    window.dispatchEvent(new Event("cc-activity")); // listening counts as using the app (no auto-lock in the middle)
    const quiet = (Date.now() - last) / 1000;
    if ((autoSend && parts.length && !live && quiet > autoSend) || (!parts.length && !live && quiet > idleStop)) me.finish();
  }, 700);
  try {
    if (key) await cloudLoop({ key, isDone: () => done, setStop: (f) => { stopNow = f; }, heard, touch: () => { last = Date.now(); }, onLevel, onNotice });
    else if (native) await nativeLoop({ lang, isDone: () => done, setStop: (f) => { stopNow = f; }, heard, partial: (t) => { live = t; if (t) last = Date.now(); show(); } });
    else await webLoop({ lang, isDone: () => done, setStop: (f) => { stopNow = f; }, heard, partial: (t) => { live = t; if (t) last = Date.now(); show(); } });
  } finally { clearInterval(tick); if (session === me) session = null; }
  if (cancelled) return null;
  if (live) parts.push(live);
  return stripOver(parts.join(" "));
}

// The phone's recogniser hears one sentence at a time, so it is started again after each one until you finish.
async function nativeLoop({ lang, isDone, setStop, heard, partial }) {
  const { available } = await SpeechRecognition.available();
  if (!available) throw new Error("Speech recognition isn't available on this phone (install or update the Google app).");
  let p = await SpeechRecognition.checkPermissions();
  if (p.speechRecognition !== "granted") p = await SpeechRecognition.requestPermissions();
  if (p.speechRecognition !== "granted") throw new Error("Allow the microphone for RTL Command Center to talk to the team.");
  let quick = 0; setStop(() => { SpeechRecognition.stop().catch(() => {}); });
  while (!isDone()) {
    const at = Date.now();
    try {
      const one = SpeechRecognition.start({ language: lang, maxResults: 3, partialResults: false, popup: false });
      const r = await Promise.race([one, (async () => { while (!isDone()) await wait(150); await wait(2500); return null; })()]);
      if (r === null) { one.then(() => {}, () => {}); break; }
      lastAlternatives = (r?.matches || []).slice(1, 3); heard(r?.matches?.[0]);
    } catch (e) {
      if (/permission|allow|insufficient/i.test(e.message || "")) throw new Error("Allow the microphone for RTL Command Center to talk to the team.");
      if (/network/i.test(e.message || "") && ++quick > 6) throw new Error("The phone's speech service needs the internet. Check the connection.");
    }
    if (Date.now() - at < 400) { if (++quick > 12) throw new Error("The phone's microphone is busy. Close other apps that use it and try again."); await wait(350); } else quick = 0;
  }
  partial("");
}

async function webLoop({ lang, isDone, setStop, heard, partial }) {
  const SR = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  if (!SR) throw new Error("This browser can't listen by itself. Use Chrome or Edge, add the OpenAI key on the Connect page, or type.");
  let fails = 0;
  while (!isDone()) await new Promise((resolve, reject) => {
    const r = new SR(), at = Date.now(); r.lang = lang; r.continuous = true; r.interimResults = true; r.maxAlternatives = 3; webRec = r;
    let rest = "";
    setStop(() => { try { r.stop(); } catch {} setTimeout(resolve, 1500); });
    r.onresult = (e) => {
      rest = "";
      for (let i = e.resultIndex; i < e.results.length; i++) { if (e.results[i].isFinal) { lastAlternatives = [...e.results[i]].slice(1).map((x) => x.transcript); heard(e.results[i][0].transcript); } else rest += e.results[i][0].transcript; }
      partial(rest.trim());
    };
    r.onerror = (e) => { if (/not-allowed|service-not-allowed|audio-capture/.test(e.error)) reject(new Error("not-allowed: allow the microphone for this page.")); };
    r.onend = async () => { if (rest.trim()) heard(rest); if (!isDone() && Date.now() - at < 500) { if (++fails > 10) return reject(new Error("The browser's speech service isn't answering. Check the internet, or type.")); await wait(400); } else fails = 0; resolve(); };
    try { r.start(); } catch { setTimeout(resolve, 500); }
  });
}

// OpenAI hearing: the microphone stays open the whole time; each piece is sent when you pause, so nothing is cut.
async function cloudLoop({ key, isDone, setStop, heard, touch, onLevel, onNotice }) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const ctx = new (window.AudioContext || window.webkitAudioContext)(), an = ctx.createAnalyser(); an.fftSize = 1024; ctx.createMediaStreamSource(stream).connect(an);
  const buf = new Uint8Array(an.fftSize), type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => window.MediaRecorder?.isTypeSupported?.(t)) || "";
  let chain = Promise.resolve(), error = null, failedPieces = 0;
  setStop(() => {});
  try {
    while (!isDone() && !error) {
      const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined), chunks = []; rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      const stopped = new Promise((r) => { rec.onstop = r; }); rec.start(250);
      let loud = 0, quiet = Date.now(); const at = Date.now();
      while (!isDone() && !error) {
        await wait(60); an.getByteTimeDomainData(buf); let sum = 0; for (const v of buf) sum += (v - 128) ** 2; const rms = Math.sqrt(sum / buf.length), now = Date.now(); onLevel(rms);
        if (rms > 5) { loud++; quiet = now; touch(); }
        if (loud > 2 && now - quiet > 1400) break; // you paused: send this piece, keep listening
        if (loud > 2 && now - at > 50000 && now - quiet > 250) break;
        if (now - at > 90000 || (loud <= 2 && now - at > 20000)) break;
      }
      rec.stop(); await stopped;
      if (loud > 2) { const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" }); chain = chain.then(async () => { try { heard(await transcribe(key, blob)); } catch (e) { if (/key|credit/i.test(e.message)) error = e; else { try { heard(await transcribe(key, blob)); } catch (e2) { failedPieces++; onNotice(`One piece couldn't be written down (${e2.message}). Please say it again.`); if (failedPieces > 3) error = e2; } } } }); }
    }
    await chain; if (error) throw error;
  } finally { stream.getTracks().forEach((t) => t.stop()); ctx.close().catch(() => {}); }
}

// "Shut down" / "بند ہو جاؤ" / "शटडाउन" — closes the app.
export const isShutdown = (t) => /\b(shut ?down|close the app|app band|band ho ?ja(o|ao)?)\b|شٹ ?ڈاؤن|بند ہو جا|ایپ بند|शट ?डाउन|बंद हो जा|ऐप बंद/i.test(String(t || ""));
