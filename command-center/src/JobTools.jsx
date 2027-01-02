import { useState } from "react";
import { api } from "@rb/api.js";
import { machines, whereIs, moveJob, laterJob, startNow, isActive, isWaiting, perMachine, totalCap, holdAll, goOn } from "./machines.js";
import { stopJob } from "./Bell.jsx";

// Where a task is, and what he can do with it: stop, start now, plan for a time, or move to another computer.
export const Where = ({ cc, q }) => <span className="where">{/cloud/i.test(whereIs(cc, q)) ? "☁" : "💻"} {whereIs(cc, q)}</span>;

// The cloud server is off: a task sent there switches it on.
export async function wakeCloud() { try { const s = await api("/api/relay/cloud"); if (!s.enabled) return "The cloud server isn't connected yet, so the task waits."; if (s.vmState !== "RUNNING") await api("/api/relay/cloud", { method: "POST", body: { action: "start" } }); return s.vmState === "RUNNING" ? "" : "The cloud server is switching on (1–2 minutes)."; } catch (e) { return `The cloud server couldn't be switched on: ${e.message}`; } }

export function JobTools({ cc, setCC, notify, q, onChange }) {
  const [plan, setPlan] = useState(false), [at, setAt] = useState(""), [busy, setBusy] = useState(false);
  if (!isActive(q) && !isWaiting(q)) return null;
  const list = machines(cc), going = q.stopRequest || q.moveRequest || q.pauseRequest, later = q.notBefore && Date.parse(q.notBefore) > Date.now();
  const run = async (fn, msg) => { setBusy(true); try { if (await fn()) notify(msg); } finally { setBusy(false); } };
  const pad = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const move = async (to) => {
    const m = list.find((x) => x.id === to || (to === "cloud" && x.cloud)); setBusy(true);
    if (await setCC((c) => moveJob(c, q.id, to))) { const note = to === "cloud" && !m?.on ? await wakeCloud() : ""; notify(!to ? "It goes to the least busy computer." : `${isActive(q) ? "Moving it" : "It goes"} to ${m?.name || "that computer"}. ${note || (m?.on ? "" : "It waits until that one is on.")}`.trim()); }
    setBusy(false);
  };
  return <div className="job-tools" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
    <div className="row">
      <button className="ghost xs" disabled={busy || !!q.stopRequest} onClick={() => run(() => stopJob(setCC, q.id), isActive(q) ? "Stopping. You'll get what was done so far." : "Stopped.")}>■ Stop</button>
      {later && <button className="ghost xs" disabled={busy} onClick={() => run(() => setCC((c) => startNow(c, q.id)), "It starts as soon as a computer is free.")}>▶ Start now</button>}
      <button className="ghost xs" disabled={busy || !!going} aria-expanded={plan} onClick={() => { setPlan(!plan); setAt(pad(new Date(later ? q.notBefore : Date.now() + 3600000))); }}>🕒 {isActive(q) ? "Pause until" : later ? "Change time" : "Schedule"}</button>
      {onChange && <button className="ghost xs" disabled={busy || !!going} onClick={onChange}>✎ Change</button>}
      <select className="move" aria-label="Move to another computer" disabled={busy || !!going} value="" onChange={(e) => e.target.value && move(e.target.value === "any" ? "" : e.target.value)}>
        <option value="">⇄ Move to</option>
        {list.filter((m) => !(isActive(q) && m.id === q.pc)).map((m) => <option key={m.id} value={m.cloud ? "cloud" : m.id}>{m.name} ({m.on ? `${m.jobs.length} of ${perMachine(cc)} tasks` : m.cloud ? "off, switches on" : "off"})</option>)}
        {q.on && <option value="any">Any free computer</option>}
      </select>
    </div>
    {plan && <div className="row"><input type="datetime-local" aria-label="Start time" value={at} min={pad(new Date())} onChange={(e) => setAt(e.target.value)} />
      <button className="primary xs" disabled={busy || !at || Date.parse(at) < Date.now()} onClick={() => run(() => setCC((c) => laterJob(c, q.id, new Date(at).toISOString())), isActive(q) ? "It pauses now and carries on at that time." : "Scheduled.").then(() => setPlan(false))}>Save time</button></div>}
  </div>;
}

// One button for everybody: stops all running tasks and holds the line, or starts the work again.
export function StopAll({ cc, setCC, notify }) {
  const [sure, setSure] = useState(false), [busy, setBusy] = useState(false), run = (cc.queue || []).filter(isActive).length, held = !!cc.workHold;
  const save = async (patch, msg) => { setBusy(true); try { if (await setCC(patch)) notify(msg); } finally { setBusy(false); setSure(false); } };
  if (held) return <div className="card stop-all" role="status"><b>All work is stopped</b><small>{run ? `${run} ${run === 1 ? "task is" : "tasks are"} stopping now…` : "Nobody in the team is working on a task. Nothing new starts."}</small>
    <button className="primary sm" disabled={busy} onClick={() => save(goOn, "The team works again. Stopped tasks carry on from where they were.")}>▶ Start work again</button></div>;
  return <div className="stop-all-line">{sure ? <><small>{run ? `Stop ${run} running ${run === 1 ? "task" : "tasks"}?` : "Nothing is running now. Keep new tasks from starting?"} Their place is saved.</small><button className="ghost sm danger" disabled={busy} onClick={() => save(holdAll, "Stopping everyone. It takes a few seconds.")}>■ Yes, stop all</button><button className="ghost sm" disabled={busy} onClick={() => setSure(false)}>No</button></>
    : <button className="ghost sm danger" onClick={() => setSure(true)}>■ Stop all tasks{run ? ` (${run} running)` : ""}</button>}</div>;
}

// All computers in one glance: on or off, how many tasks, how busy.
export function Computers({ cc }) {
  const list = machines(cc), n = list.reduce((a, m) => a + m.jobs.length, 0);
  return <div className="computers">{list.map((m) => <span key={m.id} className={`pc-chip ${m.on ? "on" : ""}`}><b>{m.cloud ? "☁" : "💻"} {m.name}</b><small>{m.on ? `${m.jobs.length} of ${perMachine(cc)} tasks${m.cpu != null ? ` · CPU ${m.cpu}%` : ""}${m.ready ? "" : " · no Claude login"}` : "Off"}</small></span>)}<small className="muted">{n} of {totalCap(cc)} at once</small></div>;
}
