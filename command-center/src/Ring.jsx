import { useEffect, useRef, useState } from "react";
import { waitForCalls, answered, startTone, stopTone, Native } from "./calls.js";

const KIND = { done: "A task is finished", problem: "A task needs you", yes: "The team needs your yes", security: "Security alert", mail: "Urgent mail", test: "Test call" };

// The incoming call screen, in the web page and in the open app. Works on the lock screen too: it then only says what
// kind of call it is; the message itself opens after unlocking.
export function Ring({ find, onAnswer, locked }) {
  const [call, setCall] = useState(null), props = useRef({}); props.current = { onAnswer };
  useEffect(() => {
    const show = (e) => { if (Native && document.hidden) return; // the phone's own call screen rings then
      setCall({ id: e.id, kind: e.kind }); };
    const stop = waitForCalls(show, (id) => setCall((c) => (c?.id === id ? null : c)));
    // The phone's own call screen was answered while the app was closed or in the background.
    const pending = () => Native?.getPending().then((r) => { if (r?.id) { answered(r.id); setCall(null); props.current.onAnswer(r.id); } }).catch(() => {});
    pending(); const sub = Native?.addListener("callAnswered", pending); document.addEventListener("visibilitychange", pending);
    return () => { stop(); sub?.then?.((s) => s.remove()); document.removeEventListener("visibilitychange", pending); };
  }, []);
  useEffect(() => {
    if (!call) return stopTone();
    startTone();
    let n = null; if (document.hidden && globalThis.Notification?.permission === "granted") { try { n = new Notification("RTL team is calling", { body: KIND[call.kind] || "", icon: "./icon-192.png", requireInteraction: true }); n.onclick = () => { window.focus(); n.close(); }; } catch {} }
    const t = setTimeout(() => setCall(null), 45000); // missed: it stays in the bell
    return () => { clearTimeout(t); stopTone(); n?.close?.(); };
  }, [call?.id]);
  if (!call) return null;
  const a = !locked && find(call.id), id = call.id;
  return (
    <div className="ring-screen" role="alertdialog" aria-label="Incoming call from your team">
      <div className="ring-card">
        <span className="ring-face">{a?.who?.[0] || "R"}</span>
        <h2>{a?.who ? `${a.who} is calling` : "RTL team is calling"}</h2>
        <p>{a?.title || KIND[call.kind] || "A message for you"}</p>
        <div className="ring-acts">
          <button className="ring-no" onClick={() => { answered(id); setCall(null); }}><span>✕</span>Later</button>
          <button className="ring-yes" autoFocus onClick={() => { answered(id); setCall(null); onAnswer(id); }}><span>📞</span>Answer</button>
        </div>
      </div>
    </div>
  );
}
