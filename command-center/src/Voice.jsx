import { useEffect, useRef, useState } from "react";
import { listen, speak, stopListening, stopSpeaking, findAgent, isYes, isNo, isStatus, isGoodbye, ttsSupports, askBrain, installVoices } from "./voice.js";
import { checkScope, agentOfJob } from "./team.js";
import { Desk } from "./Desk.jsx";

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
      <div className="intro-core"><span className="ring r1" /><span className="ring r2" /><div className="logo big">◆</div></div>
      <h1 className="intro-title">RTL Command Center</h1>
      <p className="intro-sub">{team.length} team members coming online</p>
      <div className="intro-faces">{faces.map((a, i) => <span key={a.id} className="face" style={{ "--c": a.color, "--d": `${0.9 + i * 0.09}s` }}>{a.name[0]}</span>)}</div>
    </div>
  );
}

export function VoiceStage({ open, startWith, greet, onClose, team, items, custom, settings, queue, wake, updateFrom, summary, openAgent, brainOnline, context, refresh, requestCheck }) {
  const [phase, setPhase] = useState("idle"); // idle | listening | thinking | speaking
  const [started, setStarted] = useState([]), [needVoice, setNeedVoice] = useState(false);
  const online = useRef(false);
  const [agent, setAgent] = useState(null), [said, setSaid] = useState(""), [heard, setHeard] = useState(""), [pending, setPending] = useState(null);
  const st = useRef({ agent: null, pending: null, awaiting: null, alive: true });
  const lang = settings.voiceLang || "ur-PK";
  const urdu = lang.startsWith("ur") || lang.startsWith("hi");
  const tts = useRef({ lang: urdu ? "ur-PK" : "en-IN", alt: false });

  useEffect(() => {
    st.current.alive = open;
    if (open) { const first = startWith ? team.find((x) => x.id === startWith) || null : null;
      setAgent(first); setPending(null); setHeard(""); setStarted([]); st.current = { agent: first, pending: null, awaiting: first ? "task" : null, alive: true };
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
    const ok = tts.current.alt && alt ? await speak(alt, "hi-IN") : await speak(text, tts.current.lang, alt ? { text: alt, lang: "hi-IN" } : null);
    if (!ok && urdu) setNeedVoice(true);
    setPhase("idle");
  }
  // Claude on the PC understands free speech (Urdu, Hindi, English) and answers as the right team member.
  async function brain(t, ms) {
    setPhase("thinking");
    const o = await askBrain(t, { lang, wantAlt: urdu, agent: st.current.agent ? `${st.current.agent.name} (${st.current.agent.id})` : "", ...context() }, ms);
    const a = o.agent && team.find((x) => x.id === o.agent);
    if (a) choose(a);
    if (o.action === "job" && o.job && (a || st.current.agent)) {
      const who = a || st.current.agent;
      if (!(await queue(who.id, o.job))) { await say(urdu ? "معاف کیجیے، کام محفوظ نہیں ہو سکا — ایک بار پھر بولیں۔" : "Sorry, I couldn't save that job — please say it again.", urdu ? "माफ़ कीजिए, काम सेव नहीं हो सका — एक बार फिर बोलिए।" : null); return true; }
      setStarted((x) => [...x, `${who.name}: ${o.job}`]);
    }
    if (o.action === "check" && requestCheck) await requestCheck();
    await say(o.say || "…", o.say_alt || null);
    return !o.end && !o.error;
  }
  async function hear() {
    if (!st.current.alive) return null;
    window.dispatchEvent(new Event("cc-activity"));
    setPhase("listening"); setHeard("");
    try { const t = (await listen(lang)) || ""; setHeard(t); setPhase("idle"); return t; }
    catch (e) {
      setPhase("idle");
      if (/understand|no match|match|timeout|speech|busy|client/i.test(e.message || "") && !/allow|permission|available/i.test(e.message || "")) return "";
      setSaid(e.message || "I couldn't hear you."); return null;
    }
  }
  // One conversation: listen → act → (if a question is open) listen again, up to a few turns.
  async function talk() {
    // Like a phone call: keeps listening until you say bye or close it. A long silence pauses it (tap the mic to go on).
    let quiet = 0;
    while (st.current.alive) {
      const t = await hear();
      if (t === null) return;
      if (!t.trim()) { if (++quiet >= 6) { setSaid(urdu ? "میں یہیں ہوں — بات کرنی ہو تو مائیک دبائیں۔" : "I'm here — tap the mic to talk."); return; } continue; }
      quiet = 0;
      let more;
      // Always ask Claude on the PC first (the heartbeat on this phone can be a few minutes old); simple replies only if it doesn't answer.
      try { more = await brain(t.trim(), online.current ? 30000 : 10000); online.current = true; }
      catch { online.current = false; setPhase("idle"); more = await act(t.trim()); }
      if (!more) return;
    }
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
      await say(`Hi, I'm ${a.name}, your ${a.role}. ${a.steps?.[0] ? `I ${a.steps[0].charAt(0).toLowerCase()}${a.steps[0].slice(1)}, then ${a.steps[1]?.toLowerCase() || "do the work"}.` : ""} ${updateFrom(a, items)} What should I do?`);
      return true;
    }
    if (s.awaiting === "task" && s.agent) return propose(s.agent, t);
    if (isStatus(t)) { await say(summary()); return false; }
    const guess = team.find((a) => a.skills?.test?.(t));
    if (guess) { choose(guess); return propose(guess, t); }
    await say("Say a team member's name first — for example: Hira, make the pricing page responsive.");
    return false;
  }

  if (!open) return null;
  const a = agent;
  const running = (x) => items.find((q) => q.status === "Running" && agentOfJob(q, custom)?.id === x.id);
  return (
    <div className={`stage ${phase}`} style={{ "--c": a?.color || "#2dd4bf" }}>
      <button className="stage-x" aria-label="Close" onClick={onClose}>✕</button>
      {a && running(a) && phase !== "speaking" ? <div className="stage-desk"><Desk a={a} state="working" job={running(a)} /></div> :
      <div className="stage-face" key={a?.id || "team"}>
        <span className="halo" /><span className="halo h2" />
        <span className="face-xl">{a ? a.name[0] : "◆"}</span>
      </div>}
      <h2 className="stage-name">{a ? a.name : "Your team"}</h2>
      <p className="stage-role">{a ? a.role : urdu ? "آپ کی ٹیم سن رہی ہے" : "Listening for a name"}</p>
      <div className="stage-bubble" dir="auto" aria-live="polite">{said}</div>
      {heard && <p className="stage-heard">You: “{heard}”</p>}
      {phase === "thinking" && <p className="stage-think"><i /><i /><i /></p>}
      {started.length > 0 && <div className="stage-started">{started.map((x, i) => <span key={i}>✓ Job started — {x}</span>)}</div>}
      {pending && phase !== "listening" && <div className="actions center-a">
        <button className="primary" onClick={() => act("yes")}>Yes, start</button><button className="ghost" onClick={() => act("no")}>No</button></div>}
      <div className="stage-bottom">
        <button className={`mic-xl ${phase}`} aria-label={phase === "listening" ? "Stop listening" : "Talk"} disabled={phase === "thinking"} onClick={() => phase === "listening" ? stopListening() : phase === "speaking" ? (stopSpeaking(), setPhase("idle")) : talk()}>
          {phase === "listening" ? <span className="bars"><i /><i /><i /><i /></span> : "🎙"}
        </button>
        <small>{phase === "listening" ? "Listening…" : phase === "thinking" ? "Thinking…" : phase === "speaking" ? "Tap to stop" : "Tap and speak"}</small>
        {!online.current && phase === "idle" && <small className="warn-t">PC runner didn't answer — simple replies only. Keep the runner window open on the PC.</small>}
        {needVoice && <button className="link" onClick={installVoices}>Phone has no Urdu voice — tap to install it (Google → Urdu)</button>}
        {a && <button className="link" onClick={() => { onClose(); openAgent(a.id); }}>Open {a.name}'s page</button>}
      </div>
    </div>
  );
}
