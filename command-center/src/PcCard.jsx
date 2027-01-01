// The PCs that have the runner open: what each does now, which one leads, and whether all of them share the tasks.
const ALIVE = 6 * 60000, WHAT = { lead: "Working (main)", help: "Working too", wait: "Waiting" };
export function PcCard({ cc, setCC, notify }) {
  const known = { ...(cc.runners || {}) }, cur = cc.runner;
  if (cur?.id && !known[cur.id]) known[cur.id] = { host: cur.host, cloud: cur.cloud, at: cur.lastSeen, role: "lead" }; // a runner from before this screen
  const on = (r) => Date.now() - Date.parse(r.at || 0) < ALIVE, pcs = Object.entries(known).filter(([, r]) => !r.cloud).sort(([, a], [, b]) => on(b) - on(a) || String(a.host).localeCompare(b.host));
  const pref = cc.preferRunner || "auto", picked = pref.startsWith("pc:") ? pref.slice(3) : "", awake = pcs.filter(([, r]) => on(r)).length;
  const pick = async (v, msg) => { if (await setCC({ preferRunner: v })) notify(msg); };
  return (
    <div className="card"><b>Which PC works</b>
      {!pcs.length && <p className="small muted">No PC has the runner open yet.</p>}
      {pcs.map(([id, r]) => <div key={id} className="item-head"><div className="grow"><b>💻 {r.host}</b><small>{on(r) ? `${WHAT[r.role] || "On"}${r.jobs ? ` · ${r.jobs} task${r.jobs > 1 ? "s" : ""}` : ""}${r.claude === "none" ? " · not logged in to Claude" : ""}` : `Off · last seen ${new Date(r.at).toLocaleString()}`}</small></div>
        {picked === id ? <span className="badge ok">Chosen</span> : <button className="ghost xs" onClick={() => pick(`pc:${id}`, on(r) ? `${r.host} takes over in about half a minute.` : `${r.host} is off. It takes over as soon as its runner is open.`)}>Use this PC</button>}</div>)}
      {picked && <div className="row"><button className="ghost xs" onClick={() => pick("auto", "Automatic: the PC that is on works.")}>Choose automatically</button></div>}
      <label className="chk"><input type="checkbox" checked={!!cc.sharePcs} onChange={async (e) => { const v = e.target.checked; if (await setCC({ sharePcs: v })) notify(v ? (awake > 1 ? "All PCs that are on now share the tasks." : "Saved. Open the runner on the other PC too, then they share the tasks.") : "Only one PC works now."); }} /> All PCs work together (share the tasks)</label>
      <p className="muted small">The main PC also reads mail, answers calls and posts to social pages; the others take tasks from the same line. Each PC does its own number of jobs at the same time, so more of your Claude plan is used. The app can't switch on a PC that is off or has no runner open.</p>
    </div>
  );
}
