// The computers that do the work: which are on and how busy, which one leads, and how tasks are shared.
import { machines, perMachine, totalCap } from "./machines.js";
export function PcCard({ cc, setCC, notify }) {
  const list = machines(cc), pcs = list.filter((m) => !m.cloud), share = cc.sharePcs !== false;
  const save = async (patch, msg) => { if (await setCC(patch)) notify(msg); };
  return (
    <div className="card"><b>How tasks are shared</b>
      {!pcs.length && <p className="small muted">No PC has the runner open yet.</p>}
      {pcs.map((m) => <div key={m.id} className="item-head"><div className="grow"><b>💻 {m.name}</b><small>{m.on ? `${m.lead ? "Main" : share ? "Helps" : "Waiting"} · ${m.jobs.length} of ${perMachine(cc)} tasks${m.cpu != null ? ` · CPU ${m.cpu}% · memory ${m.mem}%` : ""}${m.ready ? "" : " · not logged in to Claude"}` : `Off · last seen ${new Date(m.at).toLocaleString()}`}</small></div></div>)}
      <label className="chk"><input type="checkbox" checked={share} onChange={(e) => save({ sharePcs: e.target.checked }, e.target.checked ? "Tasks go to the least busy PC." : "Only the main PC works now.")} /> Share tasks between PCs: each goes to the least busy PC</label>
      <label className="chk"><input type="checkbox" checked={cc.cloudHelp !== false} onChange={(e) => save({ cloudHelp: e.target.checked }, e.target.checked ? "When every PC is full, the cloud server switches on and helps." : "The cloud server works only when the PCs are off or you send a task there.")} /> Cloud server helps when all PCs are busy (paid by the hour)</label>
      <label>Most tasks at once, all computers together
        <select value={String(totalCap(cc))} onChange={(e) => save({ totalJobs: Number(e.target.value) }, "Saved.")}>{[1, 2, 3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>{n}{n === 4 ? " (recommended)" : ""}</option>)}</select></label>
      <p className="muted small">The main PC also reads mail, answers calls and posts to social pages. The app can't switch on a PC that is off or has no runner open.</p>
    </div>
  );
}
