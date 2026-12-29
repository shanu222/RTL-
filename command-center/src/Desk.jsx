// A team member at their desk: typing at a glowing screen while a job runs, waiting with a coffee when awake,
// asleep (zzz) when resting. Shows what they're working on and for how long.
import { useEffect, useState } from "react";

export function since(t) {
  const s = Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}

export function Desk({ a, state, job, small }) {
  const [, tick] = useState(0);
  useEffect(() => { if (state !== "working") return; const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, [state]);
  return (
    <div className={`desk ${state} ${small ? "sm" : ""}`} style={{ "--c": a.color }} aria-label={`${a.name} is ${state}`}>
      <div className="desk-scene">
        <div className="person"><span className="head">{a.name[0]}</span><span className="torso" /></div>
        <div className="monitor"><div className="screen">{state === "working" ? <><i /><i /><i /><i /><i /></> : state === "awake" ? <b>{a.name}</b> : null}</div><span className="stand" /></div>
        <div className="table" />
        {state === "awake" && <span className="cup">☕</span>}
        {state === "asleep" && <span className="zzz"><i>z</i><i>z</i><i>Z</i></span>}
      </div>
      {!small && <div className="desk-status">
        {state === "working" && job ? <>
          <span className="live">● Working now · {since(job.startedAt || job.updatedAt || job.createdAt)}</span>
          <b className="on">{job.text}</b>
          {job.progress && <small className="prog">{job.progress}</small>}
        </> : state === "awake" ? <span className="idle">Ready — give me a job</span> : <span className="idle">Resting</span>}
      </div>}
    </div>
  );
}
