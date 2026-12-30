import { useEffect, useRef, useState } from "react";
import { askBrain } from "./voice.js";

// Text with links you can tap to open, plus a one-tap Copy for each link.
export function copyText(t) {
  const done = () => window.dispatchEvent(new CustomEvent("cc-toast", { detail: "Copied ✓" }));
  try { if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(t).then(done, () => fallback(t, done)); } catch {}
  fallback(t, done);
}
function fallback(t, done) {
  const a = document.createElement("textarea"); a.value = t; a.setAttribute("readonly", ""); a.style.position = "fixed"; a.style.opacity = "0";
  document.body.appendChild(a); a.select(); try { document.execCommand("copy"); done(); } catch {} a.remove();
}
const URL_RE = /(https?:\/\/[^\s<>"')\]]+[^\s<>"')\].,;:!?])/g;
export function Linkify({ text }) {
  const parts = String(text || "").split(URL_RE);
  return <>{parts.map((p, i) => i % 2 ? (
    <span key={i} className="lnk"><a href={p} target="_blank" rel="noopener noreferrer">{p}</a>
      <button className="copy-chip" aria-label={`Copy ${p}`} onClick={(e) => { e.preventDefault(); e.stopPropagation(); copyText(p); }}>Copy</button></span>
  ) : <span key={i}>{p}</span>)}</>;
}

// Chat with the team coordinator (Claude on your PC): ask anything, give jobs, get results explained,
// ask it to check every connection. Each message can be copied.
export default function Chat({ team, context, queue, requestCheck, online }) {
  const [msgs, setMsgs] = useState(() => { try { return JSON.parse(sessionStorage.getItem("cc.chat") || "[]"); } catch { return []; } });
  const [text, setText] = useState(""), [busy, setBusy] = useState(false);
  const end = useRef(null);
  useEffect(() => { try { sessionStorage.setItem("cc.chat", JSON.stringify(msgs.slice(-60))); } catch {} end.current?.scrollIntoView({ block: "end" }); }, [msgs]);

  async function send(t = text) {
    t = t.trim(); if (!t || busy) return;
    setText(""); setBusy(true);
    const history = msgs.slice(-8).map((m) => `${m.me ? "Shahnawaz" : m.who || "Coordinator"}: ${m.text.slice(0, 500)}`).join("\n");
    setMsgs((x) => [...x, { me: true, text: t, at: Date.now() }]);
    try {
      const o = await askBrain(t, { mode: "chat", lang: "en", history, ...context() }, online ? 60000 : 15000);
      const a = o.agent && team.find((x) => x.id === o.agent);
      let note = "";
      if (o.action === "job" && o.job && a) note = (await queue(a.id, o.job)) ? `✓ Job saved for ${a.name} — your PC starts it next.` : "✗ Couldn't save the job — try again.";
      if (o.action === "check") note = (await requestCheck()) ? "✓ Asked your PC to check every connection — results in about a minute (Access page)." : "";
      setMsgs((x) => [...x, { who: a ? `${a.name} · ${a.role}` : "Coordinator", text: o.say || "…", note, at: Date.now() }]);
    } catch (e) {
      setMsgs((x) => [...x, { who: "Coordinator", text: online ? "Your PC didn't answer in time — is the runner window open? Try again." : "Your PC runner is offline. Turn on the PC (the runner starts by itself), then ask again.", err: true, at: Date.now() }]);
    } finally { setBusy(false); }
  }
  const all = () => copyText(msgs.map((m) => `${m.me ? "Me" : m.who || "Coordinator"}: ${m.text}${m.note ? `\n${m.note}` : ""}`).join("\n\n"));
  const SUGGEST = ["Who is working on what?", "Explain the last result", "Check all accounts and links", "Give Hassan: business plan for RTL"];
  return (
    <div className="chat">
      <div className="chat-head"><h2 className="title">Chat <span className="count">{online ? "PC online" : "PC offline"}</span></h2>
        {msgs.length > 0 && <div className="actions"><button className="ghost xs" onClick={all}>Copy chat</button><button className="ghost xs" onClick={() => setMsgs([])}>Clear</button></div>}</div>
      {!msgs.length && <div className="card"><p className="muted">Ask the team anything — give a job, ask what a result means, or ask it to check all your accounts. Replies come from Claude on your PC.</p>
        <div className="chips">{SUGGEST.map((s) => <button key={s} className="ghost xs" onClick={() => send(s)}>{s}</button>)}</div></div>}
      <div className="chat-list" aria-live="polite">
        {msgs.map((m, i) => (
          <div key={i} className={`msg ${m.me ? "me" : ""} ${m.err ? "err" : ""}`}>
            {!m.me && <small className="who">{m.who}</small>}
            <div className="msg-text" dir="auto"><Linkify text={m.text} /></div>
            {m.note && <small className="msg-note">{m.note}</small>}
            <button className="link msg-copy" onClick={() => copyText(m.text)}>Copy</button>
          </div>))}
        {busy && <div className="msg"><small className="who">Coordinator</small><p className="stage-think"><i /><i /><i /></p></div>}
        <div ref={end} />
      </div>
      <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <textarea rows={1} value={text} onChange={(e) => setText(e.target.value)} placeholder="Message your team…" dir="auto"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <button className="primary sm" disabled={!text.trim() || busy}>Send</button>
      </form>
    </div>
  );
}
