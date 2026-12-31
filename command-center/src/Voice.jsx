import { useEffect, useRef, useState } from "react";
import { isShutdown, lastAlternatives, listenCloud, stopRecording, listen, speak, stopListening, stopSpeaking, findAgent, isYes, isNo, isStatus, isGoodbye, ttsSupports, askBrain, installVoices } from "./voice.js";
import { checkScope, agentOfJob } from "./team.js";
import { Desk } from "./Desk.jsx";
import { Capacitor } from "@capacitor/core";
import { placeFrom } from "./places.js";
import { WEB } from "./boot.js";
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

export function VoiceStage({ open, startWith, greet, onClose, team, items, custom, settings, queue, wake, updateFrom, summary, openAgent, brainOnline, context, refresh, requestCheck, addChannel, requestSync, approveJob, onShutdown, findJob, stopJob, changeJob, requestStandup }) {
  const [phase, setPhase] = useState("idle"); // idle | listening | thinking | speaking
  const [started, setStarted] = useState([]), [needVoice, setNeedVoice] = useState(false);
  const online = useRef(false);
  const [agent, setAgent] = useState(null), [said, setSaid] = useState(""), [heard, setHeard] = useState(""), [pending, setPending] = useState(null);
  // The conversation, like a chat: what you said or typed, and every reply (also spoken).
  const [log, setLog] = useState([]), [typed, setTyped] = useState("");
  const listRef = useRef(null);
  const [live, setLive] = useState("");
  useEffect(() => { const f = (e) => setLive(e.detail); window.addEventListener("cc-hearing", f); return () => window.removeEventListener("cc-hearing", f); }, []);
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
      setAgent(first); setPending(null); setHeard(""); setStarted([]); setLog([]); st.current = { agent: first, pending: null, awaiting: first ? "task" : null, alive: true };
      setSaid(first ? (urdu ? `${first.name} سن رہا ہے — بتائیں کیا کرنا ہے۔` : `${first.name} is listening — what should I do?`) : urdu ? "کسی کا نام لیں یا سیدھا کام بتائیں — جیسے “حرا آ جاؤ” یا “ابھی کون کس کام پر ہے؟”" : "Say a name — for example “Hira”, “Bilal aa jao”, or “Hira, make the pricing page responsive”.");
      (async () => {
        online.current = brainOnline;
        try { const fresh = await refresh(); online.current = fresh; } catch {}
        if (urdu && !(await ttsSupports("ur-PK"))) { tts.current = { lang: "hi-IN", alt: true }; setNeedVoice(true); }
        if (greet && !first) await say(urdu ? "جی، کمانڈ سینٹر حاضر ہے۔ بتائیں کیا کرنا ہے؟" : "Command Center here. What should we do?", urdu ? "जी, कमांड सेंटर हाज़िर है। बताइए क्या करना है?" : null);
        talk();
      })(); }
    else { stopListening(); stopSpeaking(); }
    return () => { stopListening(); stopSpeaking(); };
  }, [open]);

  const choose = (a) => { st.current.agent = a; setAgent(a); if (a) wake(a); };
  const ask = (job) => { st.current.pending = { agent: st.current.agent, job }; setPending(st.current.pending); st.current.awaiting = "confirm"; };

  async function say(text, alt) {
    if (!st.current.alive) return; setSaid(text); setPhase("speaking");
    add({ who: st.current.agent ? `${st.current.agent.name} · ${st.current.agent.role}` : "Command Center", color: st.current.agent?.color, text, note: st.current.note }); st.current.note = null;
    const ok = tts.current.alt && alt ? await speak(alt, "hi-IN") : await speak(text, tts.current.lang, alt ? { text: alt, lang: "hi-IN" } : null);
    if (!ok && urdu) setNeedVoice(true);
    setPhase("idle");
  }
  // Claude on the PC understands free speech (Urdu, Hindi, English) and answers as the right team member.
  async function brain(t, ms, mode = "voice") {
    setPhase("thinking");
    const o = await askBrain(t, { mode, lang, wantAlt: urdu, alternatives: mode === "voice" ? lastAlternatives : [], agent: st.current.agent ? `${st.current.agent.name} (${st.current.agent.id})` : "", ...context() }, ms);
    const a = o.agent && team.find((x) => x.id === o.agent);
    if (a) choose(a);
    if (o.action === "job" && o.job && (a || st.current.agent)) {
      const who = a || st.current.agent;
      if (!(await queue(who.id, o.job, o.continues ? { continues: o.continues } : undefined))) { await say(urdu ? "معاف کیجیے، کام محفوظ نہیں ہو سکا — ایک بار پھر بولیں۔" : "Sorry, I couldn't save that job — please say it again.", urdu ? "माफ़ कीजिए, काम सेव नहीं हो सका — एक बार फिर बोलिए।" : null); return true; }
      setStarted((x) => [...x, `${who.name}: ${o.job}`]); st.current.note = `✓ Job saved for ${who.name} — your PC starts it next.`;
    }
    if (o.action === "approve" && approveJob) {
      const r = await approveJob(o.approve, o.answer);
      st.current.note = r === "ok" ? `✓ ${o.answer === "no" ? "Told the team: no" : "Yes sent — the team carries on now"}` : r === "tap" ? "This one involves money or deleting — please tap Yes on the card yourself." : r === "none" ? "No job is waiting for a yes right now." : "Couldn't save your answer — tap it on the card.";
    }
    if ((o.action === "stop" || o.action === "change") && findJob) {
      const j = findJob(o.target);
      if (!j) st.current.note = "Couldn't find that running task — open 🔔 and tap Stop / Change there.";
      else if (o.action === "stop") st.current.note = (await stopJob(j.id)) ? "■ Stopping — you'll get what was done so far (🔔 → Updates)." : "Couldn't stop it — use 🔔.";
      else if (o.job) st.current.note = (await changeJob(j.id, o.job)) ? "✎ Updating the task — it carries on from where it got to." : "Couldn't update it — use 🔔.";
    }
    if (o.action === "standup" && requestStandup && (await requestStandup())) st.current.note = "📋 Asking everyone for today's update — 🔔 → Daily in about a minute.";
    if (o.action === "sync" && requestSync && (await requestSync())) st.current.note = "✓ Your PC is syncing all data now.";
    if (o.action === "add_channel" && o.channel && addChannel && (await addChannel(o.channel))) st.current.note = `✓ Saved YouTube channel: ${o.channel}`;
    if (o.action === "check" && requestCheck && (await requestCheck())) st.current.note = "✓ Checking every connection on your PC — results in about a minute (Connect tab).";
    await say(o.say || "…", o.say_alt || null);
    return !o.end && !o.error;
  }
  async function hear() {
    if (!st.current.alive) return null;
    window.dispatchEvent(new Event("cc-activity"));
    setPhase("listening"); setHeard("");
    try {
      let t;
      if (settings.openai?.apiKey && !st.current.cloudOff) {
        try { t = await listenCloud(settings.openai.apiKey, { onLevel: (v) => setLive(v > 6 ? "🎙 …" : "") }); }
        catch (e) { if (/key|credit|OpenAI/i.test(e.message)) { add({ who: "Command Center", text: `${e.message} Using the phone's own recogniser for now.` }); st.current.cloudOff = true; } else if (/Permission|NotAllowed/i.test(e.name + e.message)) throw e; }
      }
      if (t === undefined) t = (await listen(settings.hearLang || (lang.startsWith("ur") ? "hi-IN" : lang))) || ""; setHeard(t); setPhase("idle"); if (t.trim() && !st.current.paused) add({ me: true, text: t.trim() }); return st.current.paused ? null : t;
    }
    catch (e) {
      setPhase("idle");
      if (/understand|no match|match|timeout|speech|busy|client/i.test(e.message || "") && !/allow|permission|available/i.test(e.message || "")) return "";
      const m = /not-allowed|permission|allow/i.test(e.message || "") ? "Allow the microphone (browser or phone settings) to talk — or just type below." : e.message || "I couldn't hear you.";
      setSaid(m); add({ who: "Command Center", text: m }); return null;
    }
  }
  // One conversation: listen → act → (if a question is open) listen again, up to a few turns.
  async function talk() {
    // Like a phone call: keeps listening until you say bye or close it. A long silence pauses it (tap the mic to go on).
    let quiet = 0; st.current.paused = false;
    while (st.current.alive && !st.current.paused) {
      const t = await hear();
      if (t === null) return;
      if (!t.trim()) { if (++quiet >= 6) { setSaid(urdu ? "میں یہیں ہوں — بات کرنی ہو تو مائیک دبائیں۔" : "I'm here — tap the mic to talk."); return; } continue; }
      quiet = 0;
      if (await shutdownIf(t.trim())) return;
      if (await goPlace(t.trim())) continue;
      let more;
      // Always ask Claude on the PC first (the heartbeat on this phone can be a few minutes old); simple replies only if it doesn't answer.
      try { more = await brain(t.trim(), online.current ? 35000 : 15000); online.current = true; }
      catch {
        try { more = await brain(t.trim(), 30000); online.current = true; } // one more try: the PC may have been busy
        catch { online.current = false; setPhase("idle"); more = await act(t.trim()); }
      }
      if (!more) return;
    }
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
  // Typing works in the same conversation: the reply shows here and is spoken too.
  async function sendTyped() {
    const t = typed.trim(); if (!t || phase === "thinking") return;
    setTyped(""); st.current.paused = true; await stopListening(); stopRecording(); stopSpeaking();
    add({ me: true, text: t });
    if (await shutdownIf(t)) return;
    if (await goPlace(t)) return;
    try { await brain(t, online.current ? 60000 : 15000, "chat"); online.current = true; }
    catch { online.current = false; setPhase("idle"); await act(t); }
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

  if (!open) return null;
  const a = agent;
  const running = (x) => items.find((q) => q.status === "Running" && agentOfJob(q, custom)?.id === x.id);
  const all = () => copyText(log.map((m) => `${m.me ? "Me" : m.who}: ${m.text}${m.note ? `\n${m.note}` : ""}`).join("\n\n"));
  return (
    <div className={`duet ${phase}`} style={{ "--c": a?.color || "#2dd4bf" }}>
      <header className="duet-head">
        <span className={`duet-orb ${phase}`}><span className="orb-in">{a ? a.name[0] : "◆"}</span></span>
        <div className="duet-who"><b>{a ? a.name : "Your team"}</b><small>{phase === "listening" ? "Listening…" : phase === "thinking" ? "Thinking…" : phase === "speaking" ? "Speaking…" : a ? a.role : online.current ? "PC online — speak or type" : "PC offline — simple replies only"}</small></div>
        {log.length > 0 && <button className="ghost xs" onClick={all}>Copy</button>}
        {a && <button className="ghost xs" onClick={() => { onClose(); openAgent(a.id); }}>Page</button>}
        <button className="duet-x" aria-label="Close" onClick={onClose}>✕</button>
      </header>
      {a && running(a) && <div className="duet-desk"><Desk a={a} state="working" job={running(a)} small /><span>Working: {running(a).text}</span></div>}
      <div className="duet-list" ref={listRef} aria-live="polite">
        {!log.length && <p className="duet-hint" dir="auto">{said}</p>}
        {log.map((m, i) => (
          <div key={i} className={`msg ${m.me ? "me" : ""}`} style={m.color ? { "--mc": m.color } : null}>
            {!m.me && <small className="who">{m.who}</small>}
            <div className="msg-text" dir="auto"><Linkify text={m.text} /></div>
            {m.note && <small className="msg-note">{m.note}</small>}
            {!m.me && <button className="link msg-copy" onClick={() => copyText(m.text)}>Copy</button>}
          </div>))}
        {phase === "listening" && heard === "" && <div className="msg me ghosted">{live ? <span dir="auto">{live}</span> : <span className="bars sm"><i /><i /><i /><i /></span>}</div>}
        {phase === "thinking" && <div className="msg"><p className="stage-think"><i /><i /><i /></p></div>}
        {pending && phase !== "listening" && <div className="actions center-a"><button className="primary sm" onClick={() => act("yes")}>Yes, start</button><button className="ghost sm" onClick={() => act("no")}>No</button></div>}
        {needVoice && Capacitor.isNativePlatform() && <button className="link" onClick={installVoices}>Phone has no Urdu voice — tap to install it (Google → Urdu)</button>}
      </div>
      <form className="duet-bar" onSubmit={(e) => { e.preventDefault(); sendTyped(); }}>
        <button type="button" className={`duet-mic ${phase}`} aria-label={phase === "listening" ? "Stop listening" : phase === "speaking" ? "Stop speaking" : "Speak"} disabled={phase === "thinking"}
          onClick={() => phase === "listening" ? (st.current.paused = true, stopListening(), stopRecording()) : phase === "speaking" ? (stopSpeaking(), setPhase("idle")) : talk()}>
          {phase === "listening" ? <span className="bars"><i /><i /><i /><i /></span> : phase === "speaking" ? "■" : "🎙"}
        </button>
        <textarea rows={1} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Type or tap the mic and speak…" dir="auto"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendTyped(); } }} />
        <button className="primary sm" disabled={!typed.trim() || phase === "thinking"}>Send</button>
      </form>
    </div>
  );
}
