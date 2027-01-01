import { useEffect, useRef, useState } from "react";
import { isShutdown, lastAlternatives, listenLong, finishListening, cancelListening, interruptIfQuiet, speak, stopSpeaking, findAgent, isYes, isNo, isStatus, isGoodbye, ttsSupports, askBrain, installVoices } from "./voice.js";
import { checkScope, agentOfJob } from "./team.js";
import { Desk } from "./Desk.jsx";
import { Capacitor } from "@capacitor/core";
import { placeFrom } from "./places.js";
import { WEB } from "./boot.js";
import { uploadFile, formatSize } from "@rb/files.js";
import { FileActions } from "./FileActions.jsx";
import { Linkify, copyText } from "./Chat.jsx";

// Talk to the team: tap the mic, say a name ("Hira", "Bilal aa jao") and that member steps forward,
// says what they do and where their work stands, and takes the job by voice ("…shall I start?" → "yes").
export function Intro({ team, onDone, greet }) {
  useEffect(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (greet) speak("Welcome back. Your team is ready.");
    const t = setTimeout(onDone, reduce ? 300 : 2600);
    return () => clearTimeout(t);
  }, []);
  const faces = team.filter((a) => a.lead).concat(team.filter((a) => !a.lead)).slice(0, 9);
  return (
    <div className="intro" onClick={onDone} role="status" aria-label="Opening Command Center">
      <div className="intro-core"><span className="ring r1" /><span className="ring r2" /><div className="logo big rtl-logo"><img className="logo-img" src="./rtl-logo.png" alt="RTL — Resilience Technologies Labs" /></div></div>
      <h1 className="intro-title">RTL Command Center</h1>
      <p className="intro-sub">{team.length} team members coming online</p>
      <div className="intro-faces">{faces.map((a, i) => <span key={a.id} className="face" style={{ "--c": a.color, "--d": `${0.9 + i * 0.09}s` }}>{a.name[0]}</span>)}</div>
    </div>
  );
}

export function VoiceStage({ open, startWith, greet, onClose, team, items, custom, settings, queue, wake, updateFrom, summary, openAgent, brainOnline, context, refresh, requestCheck, addChannel, requestSync, approveJob, onShutdown, findJob, stopJob, changeJob, planJob, placeJob, whereJob, requestStandup, call, saveItem, findFiles, onAnswered }) {
  const [phase, setPhase] = useState("idle"); // idle | listening | thinking | speaking
  const [started, setStarted] = useState([]), [needVoice, setNeedVoice] = useState(false);
  const online = useRef(false);
  const [agent, setAgent] = useState(null), [said, setSaid] = useState(""), [heard, setHeard] = useState(""), [pending, setPending] = useState(null);
  // The conversation, like a chat: what you said or typed, and every reply (also spoken).
  const [log, setLog] = useState([]), [typed, setTyped] = useState("");
  const fns = useRef({}), listRef = useRef(null), boxRef = useRef(null);
  useEffect(() => { const b = boxRef.current; if (b) { b.style.height = "auto"; b.style.height = `${Math.min(b.scrollHeight, 180)}px`; } }, [typed]);
  const [live, setLive] = useState(""), [level, setLevel] = useState(0), [secs, setSecs] = useState(0);
  // Like Claude: type, dictate a voice note into the box, or start a call. Nothing waits: you can go on talking, typing or
  // adding files while earlier messages are being answered and while the team works.
  const [inCall, setInCall] = useState(false), [muted, setMuted] = useState(false), [dictating, setDictating] = useState(false), [waitingN, setWaitingN] = useState(0), [callAt, setCallAt] = useState(0), [now, setNow] = useState(0);
  useEffect(() => { if (!inCall) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [inCall]);
  const [files, setFiles] = useState([]), [upl, setUpl] = useState("");
  const filesRef = useRef([]); filesRef.current = files;
  useEffect(() => { if (phase !== "listening") return setSecs(0); const t = setInterval(() => setSecs((x) => x + 1), 1000); return () => clearInterval(t); }, [phase]);
  useEffect(() => { if (phase !== "listening") setLive(""); }, [phase]);
  const add = (m) => setLog((x) => [...x, { at: Date.now(), ...m }].slice(-80));
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" }); }, [log, phase]);
  // Mirror the conversation on the big screen in the CEO office (web 3D view).
  useEffect(() => { window.dispatchEvent(new CustomEvent("cc-log", { detail: { log: log.slice(-10), phase, who: agent?.name || "Your team" } })); }, [log, phase, agent]);
  const st = useRef({ agent: null, pending: null, awaiting: null, alive: true });
  const lang = settings.voiceLang || "ur-PK";
  const urdu = lang.startsWith("ur") || lang.startsWith("hi");
  const tts = useRef({ lang: urdu ? "ur-PK" : "en-IN", alt: false });

  useEffect(() => {
    st.current.alive = open;
    if (open) { const first = startWith ? team.find((x) => x.id === startWith) || null : null;
      setAgent(first); setPending(null); setHeard(""); setStarted([]); setLog([]); st.current = { agent: first, pending: null, awaiting: first ? "task" : null, alive: true, replies: [], jobs: new Set() };
      setSaid(first ? (urdu ? `${first.name} سن رہا ہے — بتائیں کیا کرنا ہے۔` : `${first.name} is listening — what should I do?`) : urdu ? "لکھیں، مائیک سے وائس نوٹ بولیں، یا کال شروع کریں۔ جیسے “حرا آ جاؤ” یا “ابھی کون کس کام پر ہے؟”" : "Type, dictate with the mic, or start a call. For example: “Hira, make the pricing page responsive”.");
      (async () => {
        online.current = brainOnline;
        try { const fresh = await refresh(); online.current = fresh; } catch {}
        if (urdu && !(await ttsSupports("ur-PK"))) { tts.current = { lang: "hi-IN", alt: true }; setNeedVoice(true); }
        if (call) { startCall(call); return; }
        if (greet || first) startCall();
      })(); }
    else hangUp();
    return () => { st.current.alive = false; hangUp(); };
  }, [open]);

  const choose = (a) => { st.current.agent = a; setAgent(a); if (a) wake(a); };
  const ask = (job) => { st.current.pending = { agent: st.current.agent, job }; setPending(st.current.pending); st.current.awaiting = "confirm"; };

  const show = (text, x = {}) => add({ who: st.current.agent ? `${st.current.agent.name} · ${st.current.agent.role}` : "Command Center", color: st.current.agent?.color, text, note: x.note, job: x.job, found: x.found });
  // Shows an answer; in a call it is also spoken.
  async function say(text, alt, x) {
    const s = st.current; if (!s.alive) return; setSaid(text); show(text, x);
    if (!s.inCall) return;
    s.cutOff = false; setPhase("speaking");
    const ok = tts.current.alt && alt ? await speak(alt, "hi-IN") : await speak(text, tts.current.lang, alt ? { text: alt, lang: "hi-IN" } : null);
    if (!ok && urdu && !s.cutOff) setNeedVoice(true);
    if (s.alive) setPhase("idle");
  }
  // ── The call: it listens, sends what you said after a short pause, and listens again at once. Answers are spoken as soon
  // as you are quiet. A task you gave runs on its own and is reported in the call when it is finished.
  async function startCall(c) {
    const s = st.current; if (s.inCall) return;
    cancelListening(); s.inCall = true; s.muted = false; s.replies = []; setMuted(false); setInCall(true); setCallAt(Date.now()); setNow(Date.now());
    if (c) { // he picked up a call from the team: tell him what it is about first
      const who = team.find((x) => x.id === c.agent); if (who) choose(who);
      turn(`(You called him and he just picked up. In 2–3 short sentences tell him this, in plain words, then ask what he wants next. Don't start a job.) ${c.title}. ${c.text}`, "voice", { say: `${c.title}. ${c.text}`.slice(0, 700) });
      onAnswered?.(c);
    } else if (!log.length) s.replies.push({ say: urdu ? "جی، بتائیں۔" : "Yes, I'm listening.", alt: urdu ? "जी, बताइए।" : null });
    const mine = (s.callNo = (s.callNo || 0) + 1);
    while (s.alive && s.inCall && s.callNo === mine) {
      const r = s.replies.shift();
      if (r) { if (r.act) { const more = await fns.current.act(r.act); if (more === false && isGoodbye(r.act)) break; } else { await say(r.say, r.alt, r); if (r.end) break; } continue; }
      if (s.muted) { await new Promise((z) => setTimeout(z, 250)); continue; }
      const t = await hear(true);
      if (!s.alive || !s.inCall || s.callNo !== mine) return;
      if (t === false) break; // the microphone doesn't work: the reason is on the screen
      if (t === null) continue; // an answer is ready, or muted
      if (!t.trim()) { show(urdu ? "کافی دیر خاموشی رہی، اس لیے کال بند کر دی۔" : "It was quiet for a long time, so I ended the call."); break; }
      if (await shutdownIf(t.trim())) return;
      if (await fns.current.goPlace(t.trim())) continue;
      fns.current.turn(t.trim(), "voice"); // the newest version, so it knows the current status
    }
    if (s.callNo === mine) hangUp();
  }
  function hangUp() { const s = st.current; s.inCall = false; s.cutOff = true; s.replies = []; cancelListening(); stopSpeaking(); setInCall(false); setDictating(false); setPhase("idle"); setLevel(0); }
  const mute = () => { const s = st.current; s.muted = !s.muted; setMuted(s.muted); if (s.muted) cancelListening(); };
  // An answer is ready while the microphone is open: speak it when you aren't in the middle of a sentence.
  useEffect(() => { if (!inCall) return; const t = setInterval(() => { if (st.current.replies?.length) interruptIfQuiet(); }, 300); return () => clearInterval(t); }, [inCall]);
  // One message, answered on its own: several can be on the way at the same time.
  async function turn(t, mode, fallback) {
    const s = st.current; setWaitingN((n) => n + 1);
    let r;
    try { r = await brain(t, online.current ? 75000 : 20000, mode); online.current = true; }
    catch { online.current = false; r = fallback || { act: t }; }
    finally { setWaitingN((n) => Math.max(0, n - 1)); }
    if (!s.alive || s !== st.current) return;
    if (s.inCall) s.replies.push(r); else if (r.act) await act(r.act); else { setSaid(r.say); show(r.say, r); }
  }
  // Work given here that is finished, or needs your yes, is told in the call.
  useEffect(() => {
    const s = st.current; if (!s.jobs?.size) return;
    for (const id of [...s.jobs]) {
      const j = items.find((x) => x.id === id); if (!j || /Running|Waiting/.test(j.status)) continue;
      const mark = `${id}:${j.status}`; if (s.told === mark) continue; s.told = mark; if (j.status !== "Needs your yes") s.jobs.delete(id);
      if (s.inCall) turn(`(The task "${String(j.title || j.text).slice(0, 200)}" he gave in this call is now: ${j.status}. ${String(j.question || j.result || "").slice(0, 900)} Tell him in 1–2 short sentences. Don't start a job.)`, "voice", { say: `${j.title || "Your task"}: ${j.status}.` });
    }
  }, [items]);
  async function pick(list) {
    for (const f of [...list].slice(0, 10)) {
      try { setUpl(`Uploading ${f.name}…`); const m = await uploadFile(f, (x) => setUpl(`Uploading ${f.name}… ${Math.round(x * 100)}%`)); setFiles((x) => [...x, m]); }
      catch (e) { add({ who: "Command Center", text: `${f.name}: ${e.message}` }); }
    }
    setUpl("");
  }
  // Claude on the PC understands free speech (Urdu, Hindi, English) and answers as the right team member.
  async function brain(t, ms, mode = "voice") {
    const sent = filesRef.current, x = {}; if (sent.length) { setFiles([]); filesRef.current = []; st.current.files = [...(st.current.files || []), ...sent].slice(-10); ms = Math.max(ms, 150000); }
    const o = await askBrain(t, { mode, files: sent, lang, wantAlt: urdu, alternatives: mode === "voice" ? lastAlternatives : [], agent: st.current.agent ? `${st.current.agent.name} (${st.current.agent.id})` : "", ...context() }, ms);
    const a = o.agent && team.find((x) => x.id === o.agent);
    if (a) choose(a);
    if (o.action === "job" && o.job && (a || st.current.agent)) {
      const who = a || st.current.agent;
      const id = await queue(who.id, o.job, { ...(o.continues ? { continues: o.continues } : {}), ...(st.current.files?.length ? { files: st.current.files } : {}), ...(o.slow === true ? { slow: true } : {}), ...(placeJob ? placeJob(o) : {}) });
      if (!id) return { say: urdu ? "معاف کیجیے، کام محفوظ نہیں ہو سکا — ایک بار پھر بولیں۔" : "Sorry, I couldn't save that job — please say it again.", alt: urdu ? "माफ़ कीजिए, काम सेव नहीं हो सका — एक बार फिर बोलिए।" : null };
      st.current.files = []; x.job = id; st.current.jobs.add(id);
      setStarted((x) => [...x, `${who.name}: ${o.job}`]); x.note = o.slow === true ? `✓ ${who.name} does this in the background, part by part.` : `✓ Saved for ${who.name}. ${whereJob?.(id) || ""}`.trim();
    }
    if (o.action === "approve" && approveJob) {
      const r = await approveJob(o.approve, o.answer);
      x.note = r === "ok" ? `✓ ${o.answer === "no" ? "Told the team: no" : "Yes sent — the team carries on now"}` : r === "tap" ? "This one involves money or deleting — please tap Yes on the card yourself." : r === "none" ? "No job is waiting for a yes right now." : "Couldn't save your answer — tap it on the card.";
    }
    if ((o.action === "stop" || o.action === "change") && findJob) {
      const j = findJob(o.target);
      if (!j) x.note = "Couldn't find that running task — open 🔔 and tap Stop / Change there.";
      else if (o.action === "stop") x.note = (await stopJob(j.id)) ? "■ Stopping — you'll get what was done so far (🔔 → Updates)." : "Couldn't stop it — use 🔔.";
      else if (o.job) x.note = (await changeJob(j.id, o.job)) ? "✎ Updating the task — it carries on from where it got to." : "Couldn't update it — use 🔔.";
    }
    if (["move", "later", "now"].includes(o.action) && findJob && planJob) { const j = findJob(o.target); x.note = j ? await planJob(o, j) : "I couldn't find that task. Open 🔔 to see them all."; }
    if (o.action === "save" && saveItem) x.note = (await saveItem(o.section, o.item || {})) || "Couldn't save that. Please say it again.";
    if (o.action === "file" && findFiles) {
      const hits = findFiles(o.find || t);
      if (hits.length) { x.found = hits.slice(0, 5); x.note = "Found in our storage. Tap to download."; }
      else { const id = await queue("docs", findFiles.job(o.find || t)); if (id) { x.job = id; x.note = "✓ Not in our storage yet. Junaid is looking in Google Drive and the mails."; } }
    }
    if (o.action === "standup" && requestStandup && (await requestStandup())) x.note = "📋 Asking everyone for today's update — 🔔 → Daily in about a minute.";
    if (o.action === "sync" && requestSync && (await requestSync())) x.note = "✓ Your PC is syncing all data now.";
    if (o.action === "add_channel" && o.channel && addChannel && (await addChannel(o.channel))) x.note = `✓ Saved YouTube channel: ${o.channel}`;
    if (o.action === "check" && requestCheck && (await requestCheck())) x.note = "✓ Checking every connection on your PC — results in about a minute (Connect tab).";
    return { ...x, say: o.say || "…", alt: o.say_alt || null, end: mode === "voice" && !!o.end };
  }
  // Returns the text, null when it was interrupted, false when the microphone doesn't work.
  async function hear(inTheCall) {
    if (!st.current.alive) return null;
    window.dispatchEvent(new Event("cc-activity"));
    setPhase("listening"); setHeard(""); setLive("");
    const pause = settings.callPause === undefined || settings.callPause === "" ? null : Number(settings.callPause);
    const long = (key) => listenLong({ key, lang: settings.hearLang || (lang.startsWith("ur") ? "hi-IN" : lang), autoSend: inTheCall ? pause ?? (key ? 1 : 2) : 0,
      onText: setLive, onLevel: (v) => setLevel(v > 5 ? Math.min(1, v / 30) : 0), onNotice: (m) => add({ who: "Command Center", text: m }) });
    try {
      let t;
      if (settings.openai?.apiKey && !st.current.cloudOff) {
        try { t = await long(settings.openai.apiKey); }
        catch (e) { if (/Permission|NotAllowed/i.test(e.name + e.message)) throw e; add({ who: "Command Center", text: `${e.message} Using the phone's own recogniser for now.` }); st.current.cloudOff = true; }
      }
      if (t === undefined) t = await long(null);
      setPhase("idle"); setLive(""); setLevel(0);
      if (t === null) return null;
      setHeard(t); if (t.trim() && inTheCall) add({ me: true, text: t.trim(), files: filesRef.current.map((f) => f.name) });
      return t;
    } catch (e) {
      setPhase("idle"); setLevel(0);
      const m = /not-?allowed|permission|allow/i.test(`${e.name} ${e.message}`) ? "Allow the microphone (browser or phone settings) to talk — or just type below." : /notfound|device not found/i.test(`${e.name} ${e.message}`) ? "No microphone was found on this device. Connect one, or type below." : e.message || "I couldn't hear you.";
      setSaid(m); add({ who: "Command Center", text: m }); return false;
    }
  }
  // Voice note: speak as long as you like; the text comes into the box, so you can check it and send.
  async function note() {
    stopSpeaking(); setDictating(true);
    const t = await hear(false); setDictating(false); if (t && t.trim()) { setTyped((x) => (x ? `${x} ${t.trim()}` : t.trim())); setTimeout(() => boxRef.current?.focus(), 50); }
  }
  // "Take me to the web department / to Bilal / my office" — walks you there in the 3D building (web version).
  async function shutdownIf(t) {
    if (!onShutdown || !isShutdown(t)) return false;
    await say(urdu ? "ٹھیک ہے، ایپ بند کر رہا ہوں۔ اللہ حافظ۔" : "Okay, shutting down. Goodbye.", urdu ? "ठीक है, ऐप बंद कर रहा हूँ। अल्लाह हाफ़िज़।" : null);
    onShutdown(); return true;
  }
  async function goPlace(t) {
    const pl = WEB && placeFrom(t, team, findAgent);
    if (!pl) return false;
    window.dispatchEvent(new CustomEvent("cc-goto", { detail: pl.id }));
    const f = team.find((x) => x.id === pl.id); if (f) choose(f);
    await say(urdu ? `جی، آپ کو ${pl.label} لے چلتا ہوں۔` : `Taking you to ${pl.label}.`, urdu ? `जी, आपको ${pl.label} ले चलता हूँ।` : null);
    if (innerWidth < 1000) setTimeout(onClose, 600);
    return true;
  }
  // Typing works at any time, also in a call and while earlier messages are being answered.
  async function sendTyped() {
    const t = typed.trim() || (files.length ? "Read these files and tell me what is in them." : ""); if (!t || upl) return;
    setTyped(""); add({ me: true, text: t, files: files.map((f) => f.name) });
    if (await shutdownIf(t)) return;
    if (await goPlace(t)) return;
    turn(t, "chat");
  }
  async function propose(a, job) {
    const sc = checkScope(a, job, custom);
    if (sc.none) { st.current.awaiting = null; await say(`Sorry, I only do ${a.role} work, and nobody in the team does this yet. You can add a new team member for it in the Team page.`); return false; }
    if (sc.other) { await say(`That's not my work — it's for ${sc.other.name}, our ${sc.other.role}. I'm passing it to ${sc.other.name}.`); choose(sc.other); a = sc.other; }
    ask(job);
    await say(`${a.name} here. Got it: ${job}. Shall I start? Say yes or no.`);
    return true;
  }
  async function act(t) {
    const s = st.current;
    if (isGoodbye(t)) { s.awaiting = null; await say(s.agent ? `Okay. ${s.agent.name} will be here when you need me.` : "Okay."); return false; }
    if (s.awaiting === "confirm" && s.pending) {
      if (isYes(t)) { const { agent: a, job } = s.pending; await queue(a.id, job); s.pending = null; setPending(null); s.awaiting = null;
        await say(`On it. ${a.name} will start as soon as your PC runner is online, and you'll see the progress in the app.`); return false; }
      if (isNo(t)) { s.pending = null; setPending(null); s.awaiting = null; await say("Okay, I won't do it."); return false; }
      return propose(s.pending.agent, t); // a corrected job
    }
    const f = findAgent(t, team);
    if (f) {
      choose(f.agent);
      if (f.rest && isStatus(f.rest)) { await say(updateFrom(f.agent, items)); return false; }
      if (f.rest && f.rest.length >= 8) return propose(f.agent, f.rest);
      const a = f.agent;
      s.awaiting = "task";
      await say(`Hi, I'm ${a.name}, your ${a.role}. ${a.can ? `I can ${a.can}.` : ""} ${updateFrom(a, items)} What should I do?`);
      return true;
    }
    if (s.awaiting === "task" && s.agent) return propose(s.agent, t);
    if (isStatus(t)) { await say(summary()); return false; }
    const guess = team.find((a) => a.skills?.test?.(t));
    if (guess) { choose(guess); return propose(guess, t); }
    await say(urdu ? "آپ کا PC ابھی جواب نہیں دے رہا، اس لیے میں پوری بات نہیں سمجھ سکا۔ PC پر رنر کھلا رکھیں — یا کسی ٹیم ممبر کا نام لے کر کام بتائیں۔" : "Your PC isn't answering right now, so I can't understand everything. Keep the runner open on the PC — or say a team member's name and the job.",
      urdu ? "आपका PC अभी जवाब नहीं दे रहा, इसलिए मैं पूरी बात नहीं समझ सका। PC पर रनर खुला रखें — या किसी टीम मेंबर का नाम लेकर काम बताएं।" : null);
    return false;
  }

  fns.current = { turn, act, goPlace };
  if (!open) return null;
  const a = agent;
  const running = (x) => items.find((q) => q.status === "Running" && agentOfJob(q, custom)?.id === x.id);
  const all = () => copyText(log.map((m) => `${m.me ? "Me" : m.who}: ${m.text}${m.note ? `\n${m.note}` : ""}`).join("\n\n"));
  return (
    <div className={`duet ${phase}`} style={{ "--c": a?.color || "#2dd4bf" }}>
      <header className="duet-head">
        <span className={`duet-orb ${phase}`}><span className="orb-in">{a ? a.name[0] : "◆"}</span></span>
        <div className="duet-who"><b>{a ? a.name : "Your team"}</b><small>{phase === "speaking" ? "Speaking…" : phase === "listening" ? (waitingN ? "Listening · answering you" : "Listening…") : waitingN ? "Thinking…" : a ? a.role : online.current ? "PC online — speak or type" : "PC offline — simple replies only"}</small></div>
        {log.length > 0 && <button className="ghost xs" onClick={all}>Copy</button>}
        {a && <button className="ghost xs" onClick={() => { onClose(); openAgent(a.id); }}>Page</button>}
        <button className="duet-x" aria-label="Close" onClick={onClose}>✕</button>
      </header>
      {a && running(a) && <div className="duet-desk"><Desk a={a} state="working" job={running(a)} small /><span>Working: {running(a).title || running(a).text}</span></div>}
      <div className="duet-list" ref={listRef} aria-live="polite">
        {!log.length && <p className="duet-hint" dir="auto">{said}</p>}
        {log.map((m, i) => (
          <div key={i} className={`msg ${m.me ? "me" : ""}`} style={m.color ? { "--mc": m.color } : null}>
            {!m.me && <small className="who">{m.who}</small>}
            <div className="msg-text" dir="auto"><Linkify text={m.text} /></div>
            {m.files?.length > 0 && <small className="msg-files">📎 {m.files.join(", ")}</small>}
            {m.note && <small className="msg-note">{m.note}</small>}
            {m.found?.map((f) => <div key={f.id} className="found"><b>{f.name}</b><FileActions file={f} /></div>)}
            {m.job && <JobLine job={items.find((x) => x.id === m.job)} where={whereJob?.(m.job)} />}
            {!m.me && <button className="link msg-copy" onClick={() => copyText(m.text)}>Copy</button>}
          </div>))}
        {inCall && phase === "listening" && live && <div className="msg me ghosted">{live ? <span dir="auto">{live}</span> : <span className="bars sm"><i /><i /><i /><i /></span>}</div>}
        {waitingN > 0 && <div className="msg"><p className="stage-think"><i /><i /><i /></p></div>}
        {pending && phase !== "listening" && <div className="actions center-a"><button className="primary sm" onClick={() => act("yes")}>Yes, start</button><button className="ghost sm" onClick={() => act("no")}>No</button></div>}
        {needVoice && Capacitor.isNativePlatform() && <button className="link" onClick={installVoices}>Phone has no Urdu voice — tap to install it (Google → Urdu)</button>}
      </div>
      {inCall && <div className="call-strip" role="status"><span className="hear-dot" style={{ transform: `scale(${1 + (phase === "listening" ? level : 0)})` }} /><span className="grow">{muted ? "Microphone off" : phase === "speaking" ? "Speaking" : phase === "listening" ? "Listening, just talk" : "One moment"} · {clock(Math.max(0, Math.floor((now - callAt) / 1000)))}</span>
        {phase === "listening" && live && <button type="button" className="ghost xs" onClick={finishListening}>Send now</button>}
        {phase === "speaking" && <button type="button" className="ghost xs" onClick={() => { st.current.cutOff = true; stopSpeaking(); }}>Skip</button>}</div>}
      {(files.length > 0 || upl) && <div className="duet-files">{files.map((f) => <span key={f.id} className="file-chip">{f.name} <small>{formatSize(f.size)}</small><button type="button" className="link" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((x) => x.id !== f.id))}>✕</button></span>)}{upl && <small className="muted">{upl}</small>}</div>}
      <form className={`composer ${dictating ? "rec" : ""}`} onSubmit={(e) => { e.preventDefault(); sendTyped(); }} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files.length) pick([...e.dataTransfer.files]); }}>
        {dictating ? <div className="dictate" dir="auto">{live || "Speak now. Pauses are fine."}</div>
          : <textarea ref={boxRef} rows={1} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={inCall ? "Talk, or type here" : "Message your team"} aria-label="Message" dir="auto"
            onPaste={(e) => { const f = [...(e.clipboardData?.files || [])]; if (f.length) { e.preventDefault(); pick(f); } }}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); sendTyped(); } }} />}
        <div className="composer-row">
          <label className="cbtn" title="Add files or photos"><Icon d="M12 5v14M5 12h14" /><span className="sr">Add files or photos</span><input type="file" multiple hidden onChange={(e) => { pick([...e.target.files]); e.target.value = ""; }} /></label>
          <span className="grow">{dictating && <span className="rec-time"><span className="hear-dot" style={{ transform: `scale(${1 + level})` }} />{clock(secs)}</span>}</span>
          {dictating ? <><button type="button" className="cbtn" aria-label="Cancel the voice note" onClick={cancelListening}><Icon d="M6 6l12 12M18 6L6 18" /></button><button type="button" className="cbtn go" aria-label="Finish the voice note" onClick={finishListening}><Icon d="M5 13l4 4L19 7" /></button></>
            : <>{inCall ? <button type="button" className={`cbtn ${muted ? "off" : ""}`} aria-pressed={muted} aria-label={muted ? "Turn the microphone on" : "Turn the microphone off"} onClick={mute}><Icon d={muted ? `${MIC} M4 4l16 16` : MIC} /></button>
              : <button type="button" className="cbtn" aria-label="Voice note" title="Voice note" onClick={note}><Icon d={MIC} /></button>}
              {typed.trim() || files.length ? <button className="cbtn go" aria-label="Send" disabled={!!upl}><Icon d="M12 19V5M5 12l7-7 7 7" /></button> : null}
              {inCall ? <button type="button" className="cbtn end" onClick={hangUp}><Icon d="M7 7h10v10H7z" /><b>End</b></button>
                : !(typed.trim() || files.length) && <button type="button" className="cbtn go call" title="Start a call" onClick={() => startCall()}><Icon d="M4 10v4M8 6v12M12 9v6M16 5v14M20 10v4" /><b>Call</b></button>}</>}
        </div>
      </form>
    </div>
  );
}

const MIC = "M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4";
const Icon = ({ d }) => <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const clock = (n) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;

// A job started from this conversation: where it stands, and its files to download or send on.
function JobLine({ job, where }) {
  if (!job) return null;
  const done = job.status === "Done";
  return (
    <div className="job-line"><small>{done ? "✅ Finished" : job.status === "Waiting for PC runner" ? `⏳ ${where || "In line"}` : job.status === "Running" ? `⚙ ${where ? `${where}: ` : ""}${job.progress || "Working"}` : `${job.status}`}</small>
      {done && job.result && <p className="small" dir="auto"><Linkify text={job.result} /></p>}
      {job.outputs?.map((f) => <div key={f.id || f.name} className="found"><b>{f.name}</b><FileActions file={f} /></div>)}
    </div>);
}
