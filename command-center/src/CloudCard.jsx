import { useEffect, useState } from "react";
import { api } from "@rb/api.js";

// Cloud server (Google Cloud): live status, Start / Stop by hand, and the automatic switch
// (on when the PC runner has been off for 5 minutes, off again when the PC is back).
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
  const auto = cc.cloudAuto !== false, on = s?.vmState === "RUNNING";
  return (
    <div className="card"><b>Cloud server</b>
      {!s ? <p className="small muted">Checking…</p> : !s.enabled ? <p className="small muted">Not connected yet. When the Google Cloud server is set up and its key is added on the Record Book server, its controls show here.</p> : <>
        <p className="small">Status: <b>{LABEL[s.vmState] || s.vmState || "unknown"}</b>{cc.runner?.cloud ? " · working now (your PC is off)" : ""}</p>
        <div className="row">
          <button className="primary xs" disabled={!!busy || on} onClick={() => act("start", "Switching the cloud server on — it takes 1–2 minutes.")}>{busy === "start" ? "Starting…" : "Start"}</button>
          <button className="ghost xs" disabled={!!busy || !on} onClick={() => act("stop", "Switching the cloud server off.")}>{busy === "stop" ? "Stopping…" : "Stop"}</button>
        </div>
      </>}
      <label className="small" style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
        <input type="checkbox" style={{ width: "auto" }} checked={auto} onChange={async (e) => { const v = e.target.checked; if (await setCC({ cloudAuto: v })) { if (s?.enabled) act(v ? "auto" : "manual", v ? "Automatic on." : "Automatic off — only Start / Stop."); else notify("Saved."); } }} />
        Automatic: switch on when the PC runner has been off for 5 minutes, off when the PC is back</label>
      <p className="muted small">While the PC is on, the cloud server stays off (you pay only for its disk). When you Start it by hand while the PC is on, it waits and switches itself off after 5 minutes if Automatic is on.</p>
    </div>
  );
}
