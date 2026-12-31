import { useEffect, useState } from "react";
import { api } from "@rb/api.js";

// Cloud server (Google Cloud): live status, Start / Stop by hand, and the automatic switch
// (on when the PC runner has been off for 5 minutes, off again when the PC is back).
const SIZE = { "e2-standard-2": "e2-standard-2 — 2 CPU, 8 GB (cheaper, about $0.08/hour)", "e2-standard-4": "e2-standard-4 — 4 CPU, 16 GB (app builds, about $0.16/hour)", "e2-standard-8": "e2-standard-8 — 8 CPU, 32 GB (heavy work, about $0.33/hour)" };
const LABEL = { RUNNING: "On", TERMINATED: "Off", STOPPED: "Off", STOPPING: "Switching off…", PROVISIONING: "Switching on…", STAGING: "Switching on…", SUSPENDED: "Off" };

export function CloudCard({ cc, setCC, notify }) {
  const [s, setS] = useState(null), [busy, setBusy] = useState("");
  const load = () => api("/api/relay/cloud").then(setS).catch(() => setS({ enabled: false }));
  useEffect(() => { load(); const t = setInterval(load, 20000); return () => clearInterval(t); }, []);
  const act = async (action, msg) => {
    setBusy(action);
    try { setS(await api("/api/relay/cloud", { method: "POST", body: { action } })); notify(msg); } catch (e) { notify(e.message); }
    setBusy("");
  };
  const auto = cc.cloudAuto !== false, on = s?.vmState === "RUNNING", useCloud = cc.preferRunner === "cloud";
  return (
    <div className="card"><b>Cloud server</b>
      {!s ? <p className="small muted">Checking…</p> : !s.enabled ? <p className="small muted">Not connected yet. When the Google Cloud server is set up and its key is added on the Record Book server, its controls show here.</p> : <>
        <p className="small">Status: <b>{LABEL[s.vmState] || s.vmState || "unknown"}</b>{cc.runner?.cloud ? " · working now (your PC is off)" : ""}</p>
        <label className="small">Server size {s.resizing ? "(changing… takes 1–3 minutes)" : ""}
          <select value={s.machineType || ""} disabled={!!busy || s.resizing} onChange={(e) => act(`size:${e.target.value}`, `Changing the server to ${e.target.value}. It switches off, changes and switches back on if it was on.`)}>
            {(s.sizes || []).map((m) => <option key={m} value={m}>{SIZE[m] || m}</option>)}
            {s.machineType && !(s.sizes || []).includes(s.machineType) && <option value={s.machineType}>{s.machineType}</option>}
          </select></label>
        <p className="small">Working now: <b>{cc.runner?.cloud ? "Cloud server" : (cc.runner?.host || "PC")}</b>{useCloud && !cc.runner?.cloud ? " · switching to the cloud server…" : ""}{!useCloud && cc.runner?.cloud ? " · your PC is off" : ""}</p>
        <div className="row">
          {!useCloud ? <button className="primary xs" disabled={!!busy} onClick={async () => { if (await setCC({ preferRunner: "cloud" })) { if (!on) await act("start", "Switching to the cloud server — it starts in 1–2 minutes and takes over; the PC waits."); else notify("Switching to the cloud server — the PC waits."); } }}>Use cloud server</button>
            : <button className="primary xs" disabled={!!busy} onClick={async () => { if (await setCC({ preferRunner: "auto" })) notify(auto ? "Switching back to the PC — the cloud server switches itself off in about 5 minutes." : "Switching back to the PC."); }}>Use PC</button>}
          <button className="ghost xs" disabled={!!busy || on} onClick={() => act("start", "Switching the cloud server on — it takes 1–2 minutes.")}>{busy === "start" ? "Starting…" : "Start"}</button>
          <button className="ghost xs" disabled={!!busy || !on} onClick={async () => { await setCC({ preferRunner: "auto" }); act("stop", "Switching the cloud server off — the PC works."); }}>{busy === "stop" ? "Stopping…" : "Stop"}</button>
        </div>
      </>}
      <label className="small" style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
        <input type="checkbox" style={{ width: "auto" }} checked={auto} onChange={async (e) => { const v = e.target.checked; if (await setCC({ cloudAuto: v })) { if (s?.enabled) act(v ? "auto" : "manual", v ? "Automatic on." : "Automatic off — only Start / Stop."); else notify("Saved."); } }} />
        Automatic: switch on when the PC runner has been off for 5 minutes, off when the PC is back</label>
      <p className="muted small">While the PC is on, the cloud server stays off (you pay only for its disk). When you Start it by hand while the PC is on, it waits and switches itself off after 5 minutes if Automatic is on.</p>
    </div>
  );
}
