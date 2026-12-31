import { useEffect, useState } from "react";
import { Native, registerCalls } from "./calls.js";
import { SCHEDULES, BACKGROUND, scheduleOf } from "./desks.js";
import { api } from "@rb/api.js";

export const LOCK_TIMES = [[5, "5 minutes"], [15, "15 minutes"], [30, "30 minutes"], [60, "1 hour"], [120, "2 hours"], [240, "4 hours"], [480, "8 hours (longest)"]];
export function LockTime({ cc, setCC, notify }) {
  const v = Number(cc.autoLock || 5), list = LOCK_TIMES.some(([m]) => m === v) ? LOCK_TIMES : [...LOCK_TIMES, [v, `${v} minutes`]].sort((a, b) => a[0] - b[0]);
  return <><label>Lock the app after
    <select value={v} onChange={(e) => setCC({ autoLock: Number(e.target.value) }).then((ok) => ok && notify("Saved. It applies on the phone and the web."))}>{list.map(([m, t]) => <option key={m} value={m}>{t}</option>)}</select></label>
    <p className="muted small">Counted from the last time you used it, also when you switch to another app and come back. After 8 hours the server always asks again. If someone else can pick up your phone or sit at this computer, choose a shorter time.</p></>;
}

const KINDS = [["done", "A task is finished"], ["problem", "A task has a problem"], ["yes", "The team needs my yes"], ["mail", "Urgent mail"], ["security", "Security alert"]];
export function CallsCard({ cc, setCC, notify }) {
  const r = cc.ring || {}, [st, setSt] = useState(null), set = (p) => setCC((c) => ({ ring: { ...(c.ring || {}), ...p } })), load = () => Native?.status().then(setSt).catch(() => {});
  useEffect(() => { load(); document.addEventListener("visibilitychange", load); return () => document.removeEventListener("visibilitychange", load); }, []);
  const hours = [["", "Never"], ...Array.from({ length: 24 }, (_, h) => [h, `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`])];
  return <div className="card form"><b>Calls from the team</b>
    <p className="muted small">Your phone and the open web page ring like a call. Answer it and the team tells you what happened.</p>
    {KINDS.map(([k, t]) => <label key={k} className="chk"><input type="checkbox" checked={r[k] !== false} onChange={(e) => set({ [k]: e.target.checked })} /> {t}</label>)}
    <label className="chk"><input type="checkbox" checked={!cc.callTalkOff} onChange={(e) => setCC({ callTalkOff: !e.target.checked })} /> Talk on the call screen without opening the app</label>
    {!cc.callTalkOff && <p className="muted small">Whoever holds the phone when it rings can then answer, hear the message and give work, also when it is locked. A yes to publishing, paying or deleting always needs the opened app.</p>}
    <div className="inline"><label>Quiet from<select value={r.quietFrom ?? ""} onChange={(e) => set({ quietFrom: e.target.value === "" ? "" : Number(e.target.value) })}>{hours.map(([v, t]) => <option key={t} value={v}>{t}</option>)}</select></label><label>until<select value={r.quietTo ?? ""} disabled={(r.quietFrom ?? "") === ""} onChange={(e) => set({ quietTo: e.target.value === "" ? "" : Number(e.target.value) })}>{hours.map(([v, t]) => <option key={t} value={v}>{t}</option>)}</select></label></div>
    <p className="muted small">Security alerts ring at any hour.</p>
    {Native && st && <><p className="small">{st.running ? "✓ Listening for calls, also when the app is closed." : "The call service is off."}</p>
      {!st.mic && <button className="primary sm" onClick={() => Native.askMic().then(load)}>Allow the microphone (to talk in a call)</button>}
      {!st.notifications && <button className="primary sm" onClick={() => Native.askNotifications().then(load)}>Allow notifications (needed to ring)</button>}
      {!st.battery && <button className="primary sm" onClick={() => Native.askBattery().then(load)}>Let it run in the background</button>}
      {!st.fullScreen && <button className="ghost sm" onClick={() => Native.askFullScreen().then(load)}>Show calls on the lock screen</button>}</>}
    {!Native && globalThis.Notification && Notification.permission !== "granted" && <button className="ghost sm" onClick={() => Notification.requestPermission().then((p) => notify(p === "granted" ? "Allowed." : "The browser didn't allow it."))}>Also show a browser notification</button>}
    <button className="ghost sm" onClick={async () => { try { await registerCalls(); await api("/api/ring/call", { method: "POST", body: { id: `test-${Date.now()}`, kind: "test" } }); notify("Calling your devices…"); } catch (e) { notify(e.message); } }}>Make a test call</button>
  </div>;
}

export function PlanCard({ cc, setCC }) {
  const set = (id, p) => setCC((c) => ({ schedules: { ...(c.schedules || {}), [id]: { ...((c.schedules || {})[id] || {}), ...p } } }));
  return <div className="card form"><b>Work the team does by itself</b>
    {SCHEDULES.map((s) => { const v = scheduleOf(cc, s); return <div key={s.id} className="bg-row"><label className="chk grow"><input type="checkbox" checked={v.on} onChange={(e) => set(s.id, { on: e.target.checked })} /> {s.title}{s.every ? ` (every ${s.every} days)` : ""}</label>
      <select aria-label={`${s.title}: time`} value={v.hour} onChange={(e) => set(s.id, { hour: Number(e.target.value) })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h % 12 || 12} {h < 12 ? "am" : "pm"}</option>)}</select></div>; })}
    <label className="chk"><input type="checkbox" checked={!cc.slowOff} onChange={(e) => setCC({ slowOff: !e.target.checked })} /> Prepare long jobs in the background ({BACKGROUND.length})</label>
    <label>How fast<select value={cc.slowPace || "idle"} onChange={(e) => setCC({ slowPace: e.target.value })}><option value="idle">One after another, whenever nobody else is working</option><option value="gentle">One part of each a day (saves your Claude usage)</option><option value="fast">A part every 2 hours (finishes sooner, uses more)</option></select></label>
    <p className="muted small">Switch single jobs on or off on the Desks page. When Claude's limit is reached, every job waits and carries on by itself.</p></div>;
}
