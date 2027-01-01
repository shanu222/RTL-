// "Record my day" on the phone: one button. It records with the screen off and without internet; see RecordService.java.
import { useEffect, useState } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { ringToken } from "./calls.js";
const Rec = Capacitor.isNativePlatform() ? registerPlugin("Recorder") : null;
export const canRecord = !!Rec;
const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600); return `${h ? `${h}:` : ""}${String(Math.floor(s / 60) % 60).padStart(h ? 2 : 1, "0")}:${String(s % 60).padStart(2, "0")}`; };
const devOf = async () => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ringToken())))].map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 16);

export function useRecorder(cc, setCC, notify) {
  const [st, setSt] = useState({ since: 0, waiting: 0 }), [, tick] = useState(0), [busy, setBusy] = useState(false);
  const look = async () => { if (Rec) setSt(await Rec.status().catch(() => ({ since: 0, waiting: 0 }))); };
  useEffect(() => { if (!Rec) return; look(); Rec.send().catch(() => {}); const a = setInterval(look, 5000), b = setInterval(() => tick((n) => n + 1), 1000); return () => { clearInterval(a); clearInterval(b); }; }, []);
  const toggle = async () => {
    if (busy) return; setBusy(true);
    try {
      if (st.since) { await Rec.stop(); notify("Recording stopped. It is sorted when your phone has internet."); }
      else {
        if (!ringToken()) throw new Error("Open the app with internet once first, then recording also works without it.");
        const dev = await devOf(), r = await Rec.pair({ renew: !cc.recKeys?.[dev] });
        if (r.key && !(await setCC((c) => ({ recKeys: { ...(c.recKeys || {}), [dev]: { key: r.key, at: new Date().toISOString() } } })))) { throw new Error("The first time needs internet, to save the recording key. Please try again."); }
        await Rec.start(); notify(cc.openai?.apiKey ? "Recording. It goes on with the screen off; stop it here or in the notification." : "Recording. To write it down, add the OpenAI key in Connect, Better hearing.");
      }
    } catch (e) { notify(e.message); }
    setTimeout(look, 600); setBusy(false);
  };
  return { ...st, busy, toggle, time: st.since ? clock(Date.now() - st.since) : "" };
}
export function RecordButton({ cc, setCC, notify }) {
  const r = useRecorder(cc, setCC, notify); if (!Rec) return null;
  return <button className={`ghost sm rec-btn ${r.since ? "on" : ""}`} disabled={r.busy} aria-pressed={!!r.since} aria-label={r.since ? "Stop recording" : "Record my day"} onClick={r.toggle}><span className="rec-dot" />{r.since ? r.time : "Rec"}</button>;
}
export function RecordCard({ cc, setCC, notify }) {
  const r = useRecorder(cc, setCC, notify), w = cc.recWait;
  return <div className="card"><b>Record my day</b>
    {Rec ? <><div className="row"><button className={`sm ${r.since ? "ghost" : "primary"}`} disabled={r.busy} onClick={r.toggle}>{r.since ? `■ Stop (${r.time})` : "● Start recording"}</button>{r.waiting > 0 && <small className="muted">{r.waiting} pieces saved on the phone, waiting for internet</small>}</div></> : <p className="small">The record button is in the phone app.</p>}
    {w?.n > 0 && <p className={`small ${w.why ? "bad-t" : "muted"}`}>{w.n} pieces waiting to be written down. {w.why}</p>}
    <p className="muted small">It starts only when you press it and keeps going with the screen off and without internet. Pieces are locked on the phone, sent when the internet is back, written down, and sorted into notes, health and spending. Then the sound is deleted. Phone calls aren't recorded. Tell the people around you that you are recording.</p></div>;
}
