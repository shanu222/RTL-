// Every task in one place, sorted by where it stands: running, in line, needs his yes, failed, stopped, done.
import { useState } from "react";
import { isActive, isWaiting } from "./machines.js";
import { RunItem, UpdItem } from "./Bell.jsx";
import { StopAll } from "./JobTools.jsx";
import { agentOfJob } from "./team.js";

const at = (q) => String(q.finishedAt || q.updatedAt || q.createdAt || ""), newest = (a, b) => at(b).localeCompare(at(a));
const soonest = (a, b) => String(a.notBefore || "").localeCompare(String(b.notBefore || "")) || String(a.createdAt || "").localeCompare(String(b.createdAt || ""));
export const KINDS = [
  ["run", "Running", (q) => q.status === "Running", newest, "Nobody is working on a task right now."],
  ["line", "In line", isWaiting, soonest, "Nothing is waiting in line."],
  ["yes", "Needs my yes", (q) => q.status === "Needs your yes", newest, "Nothing needs your yes."],
  ["fail", "Failed", (q) => !isActive(q) && !isWaiting(q) && !/^(Done|Stopped|Cancelled)$/.test(q.status), newest, "No failed tasks."],
  ["stop", "Stopped", (q) => /^(Stopped|Cancelled)$/.test(q.status), newest, "No stopped tasks."],
  ["done", "Done", (q) => q.status === "Done", newest, "No finished tasks yet."],
];
export const inLine = (cc) => (cc.queue || []).filter(isWaiting).length;

export function Tasks({ cc, setCC, notify, back, openAgent }) {
  const all = cc.queue || [], groups = KINDS.map(([id, title, is, sort, none]) => ({ id, title, none, list: all.filter(is).sort(sort) }));
  const [pick, setPick] = useState(() => (groups.find((g) => g.list.length && g.id === "line") || groups.find((g) => g.list.length) || groups[1]).id), [more, setMore] = useState(30);
  const g = groups.find((x) => x.id === pick), live = ["run", "line", "yes"].includes(pick);
  return <>
    <h2 className="title">Tasks</h2>
    <button className="link" onClick={back}>‹ Home</button>
    <div className="tiles task-kinds" role="group" aria-label="Which tasks">{groups.map((x) => <button key={x.id} aria-pressed={x.id === pick} className={`tile ${x.id === pick ? "on" : ""} ${!x.list.length ? "" : x.id === "fail" ? "danger" : x.id === "yes" ? "warn" : x.id === "done" ? "ok" : ""}`} onClick={() => { setPick(x.id); setMore(30); }}><b>{x.list.length}</b><span>{x.title}</span></button>)}</div>
    {live && <StopAll cc={cc} setCC={setCC} notify={notify} />}
    <h3 className="sec">{g.title} <span className="count">{g.list.length}</span></h3>
    {g.list.slice(0, more).map((q) => live ? <RunItem key={q.id} x={q} cc={cc} setCC={setCC} notify={notify} /> : <div key={q.id}><UpdItem x={q} open={() => openAgent(agentOfJob(q)?.id)} /></div>)}
    {!g.list.length && <p className="muted small">{g.none}</p>}
    {g.list.length > more && <button className="ghost wide" onClick={() => setMore(more + 30)}>Show more</button>}
  </>;
}
