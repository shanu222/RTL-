import { useEffect, useState } from "react";
import { agentOfJob } from "./team.js";
import { JobTools, Where, Computers, StopAll } from "./JobTools.jsx";
import { isActive } from "./machines.js";

// 🔔 One place for everything happening: tasks running now (stop or change them), finished updates, and the
// team's daily update with each member's suggestions.
const SEEN = "cc.bellSeen";
const RUN = /Running|Waiting for PC runner|Needs your yes/;
const ago = (t) => { const m = Math.round((Date.now() - Date.parse(t || 0)) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };

export function Bell({ cc, setCC, notify }) {
  const [open, setOpen] = useState(false), [tab, setTab] = useState("run");
  const [seen, setSeen] = useState(() => { try { return localStorage.getItem(SEEN) || ""; } catch { return ""; } });
  const q = cc.queue || [];
  const running = q.filter((x) => RUN.test(x.status)).sort((a, b) => isActive(b) - isActive(a) || String(a.notBefore || "").localeCompare(String(b.notBefore || "")));
  const alerts = (cc.alerts || []).filter((x) => !x.jobId).slice(0, 15);
  const updates = q.filter((x) => !RUN.test(x.status)).sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt))).slice(0, 40);
  const fresh = updates.filter((x) => String(x.updatedAt || x.createdAt) > seen).length;
  const badge = running.length + fresh;
  useEffect(() => { if (open && tab === "upd" && updates[0]) { const t = String(updates[0].updatedAt || updates[0].createdAt); try { localStorage.setItem(SEEN, t); } catch {} setSeen(t); } }, [open, tab, updates[0]?.updatedAt]);
  return (
    <>
      <button className="ghost sm bell" aria-label={`Notifications${badge ? `, ${badge} new` : ""}`} onClick={() => setOpen((o) => !o)}>🔔{badge > 0 && <span className="bell-badge">{badge}</span>}</button>
      {open && <div className="bell-panel" role="dialog" aria-label="Notifications">
        <div className="bell-tabs">
          <button className={tab === "run" ? "on" : ""} onClick={() => setTab("run")}>Tasks ({running.length})</button>
          <button className={tab === "upd" ? "on" : ""} onClick={() => setTab("upd")}>Updates{fresh ? ` (${fresh})` : ""}</button>
          <button className={tab === "day" ? "on" : ""} onClick={() => setTab("day")}>Daily</button>
          <button className="ghost xs" aria-label="Close" onClick={() => setOpen(false)}>✕</button>
        </div>
        <div className="bell-list">
          {tab === "run" && <><Computers cc={cc} /><StopAll cc={cc} setCC={setCC} notify={notify} /></>}
          {tab === "run" && (running.length ? running.map((x) => <RunItem key={x.id} x={x} cc={cc} setCC={setCC} notify={notify} />) : <p className="muted small">Nothing running. Say or type a task and it shows here.</p>)}
          {tab === "upd" && alerts.map((x) => <div className="bell-item" key={x.id}><div className="bell-head">{x.kind === "security" ? "🛡" : x.kind === "mail" ? "📬" : "📣"} <b>{x.title}</b> <small className="muted">{ago(x.at)}</small></div><p className="small muted">{x.text}</p></div>)}
          {tab === "upd" && (updates.length ? updates.map((x) => <UpdItem key={x.id} x={x} />) : <p className="muted small">No updates yet.</p>)}
          {tab === "day" && <Daily cc={cc} setCC={setCC} notify={notify} />}
        </div>
      </div>}
    </>
  );
}

// Stop: a waiting task is cancelled straight away; a running one is stopped by the PC within seconds and
// reports what it finished. Change: the PC stops it and starts the updated task from where it got to.
export async function stopJob(setCC, id) {
  return setCC((c) => ({ queue: (c.queue || []).map((x) => x.id !== id ? x : isActive(x) ? { ...x, stopRequest: new Date().toISOString() } : RUN.test(x.status) ? { ...x, status: "Stopped", result: "Stopped before it started.", updatedAt: new Date().toISOString() } : x) }));
}
export async function changeJob(setCC, id, text) {
  return setCC((c) => {
    const old = (c.queue || []).find((x) => x.id === id);
    if (!old) return {};
    if (old.status === "Running") return { queue: c.queue.map((x) => (x.id === id ? { ...x, change: text } : x)) };
    return { queue: c.queue.map((x) => (x.id === id ? { ...x, text, status: "Waiting for PC runner", question: null, approval: null, updatedAt: new Date().toISOString() } : x)) };
  });
}

export function RunItem({ x, cc, setCC, notify }) {
  const a = agentOfJob(x), [edit, setEdit] = useState(null);
  return (
    <div className="bell-item">
      <div className="bell-head"><b>{a?.name}</b> <span className={`pill ${x.status === "Running" ? "run" : ""}`}>{x.stopRequest ? "Stopping" : x.change ? "Updating" : x.status === "Waiting for PC runner" ? (x.notBefore && Date.parse(x.notBefore) > Date.now() ? "Scheduled" : "In line") : x.status}</span> <small className="muted">#{String(x.id).slice(0, 6)}</small></div>
      <p className="small">{String(x.title || x.text).slice(0, 220)}</p>
      <p className="small"><Where cc={cc} q={x} /></p>
      {x.progress && <p className="small muted">Now: {x.progress}</p>}
      {x.question && <p className="small">❓ {x.question}</p>}
      {edit === null ? <JobTools cc={cc} setCC={setCC} notify={notify} q={x} onChange={() => setEdit(x.text)} /> : <div className="form">
        <textarea rows={3} value={edit} onChange={(e) => setEdit(e.target.value)} aria-label="Updated task" />
        <div className="row"><button className="primary xs" disabled={!edit.trim()} onClick={async () => { if (await changeJob(setCC, x.id, edit.trim())) { notify(x.status === "Running" ? "Stopping it and starting the updated task from where it got to." : "Task updated."); setEdit(null); } }}>Update task</button>
          <button className="ghost xs" onClick={() => setEdit(null)}>Cancel</button></div>
      </div>}
    </div>
  );
}

export function UpdItem({ x, open }) {
  const a = agentOfJob(x), icon = x.status === "Done" ? "✅" : x.status === "Stopped" ? "■" : x.status === "Cancelled" ? "↩" : "⚠️";
  return (
    <div className="bell-item">
      <div className="bell-head">{icon} <b>{a?.name}</b> <span className="pill">{x.status}</span> <small className="muted">{ago(x.updatedAt || x.createdAt)}</small></div>
      <p className="small">{String(x.title || x.text).slice(0, 160)}</p>
      {x.result && <p className="small muted">{String(x.result).slice(0, 400)}</p>}
      {x.outputs?.length > 0 && <p className="small">📎 {x.outputs.map((o) => o.name).join(", ")} (in the member's page)</p>}
      {open && <button className="link small" onClick={open}>Open {a?.name}'s page</button>}
    </div>
  );
}

function Daily({ cc, setCC, notify }) {
  const s = cc.standup, asked = cc.standupRequest && (!s?.at || cc.standupRequest > s.at);
  return (
    <div>
      <div className="row"><button className="primary xs" disabled={asked} onClick={async () => { if (await setCC({ standupRequest: new Date().toISOString() })) notify("Asking everyone — the update shows here in about a minute."); }}>{asked ? "Asking everyone…" : "Ask everyone for today's update"}</button>
        {s?.at && <small className="muted">Last: {ago(s.at)} · automatic every evening</small>}</div>
      {s?.error && <p className="small">⚠ Last try failed: {s.error}</p>}
      {(s?.items || []).map((i) => (
        <div className="bell-item" key={i.id || i.name}>
          <div className="bell-head"><b>{i.name}</b></div>
          <p className="small"><b>Did:</b> {i.did}</p>
          <p className="small"><b>Now:</b> {i.doing}</p>
          {i.suggestions?.length > 0 && <ul className="small">{i.suggestions.map((t, k) => <li key={k}>💡 {t}</li>)}</ul>}
        </div>
      ))}
      {!s?.items?.length && !asked && <p className="muted small">No daily update yet. Tap the button, or say “daily update”.</p>}
    </div>
  );
}
