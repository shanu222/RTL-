// One place for "where does the work run" and "with which Claude". A tap is saved at once and every app and computer follows.
import { useState } from "react";
import { machines, perMachine, totalCap, pickedOne, nowLine, choiceProblem, claudeOn } from "./machines.js";
import { wakeCloud } from "./JobTools.jsx";
const MODES = [["auto", "Automatic", "Plan first, then API key"], ["plan", "My Claude plan", "No extra bill"], ["api", "API key", "Pay per use"]];

export function RunCard({ cc, setCC, notify }) {
  const [busy, setBusy] = useState(""), [no, setNo] = useState("");
  const list = machines(cc), pref = cc.preferRunner || "auto", mode = cc.claudeMode || "auto", one = pickedOne(cc, list);
  const choose = async (key, patch, p, m, done) => {
    const why = choiceProblem(cc, p, m); setNo(why); if (why) return notify(why);
    setBusy(key); try { if (await setCC(patch)) notify((await done?.()) || "Changed."); } finally { setBusy(""); }
  };
  const run = (id, m) => choose(id, { preferRunner: id }, id, mode, async () => id === "auto" ? "Automatic: PCs first, the cloud server when they are full or off." : id === "cloud" ? (m.on ? "All work moves to the cloud server now." : `${await wakeCloud() || "The cloud server is on."} Until then the PCs carry on.`) : m.on ? `All work moves to ${m.name} now.` : `${m.name} is off. Open START HERE.bat there; until then it goes on as in Automatic.`);
  const pick = one ? list.find((m) => m.id === one.id) : null, o = pick && claudeOn(cc, pick);
  return <div className="card run-card"><strong>Where work runs</strong>
    <p className="now"><span className="dot" /> Now: {nowLine(cc)}</p>
    <div className="opts" role="radiogroup" aria-label="Where work runs">
      <button role="radio" aria-checked={pref === "auto"} className={pref === "auto" ? "on" : ""} disabled={!!busy} onClick={() => run("auto")}><b>Automatic</b><small>PCs first, then cloud</small></button>
      {list.map((m) => { const id = m.cloud ? "cloud" : `pc:${m.id}`; const sel = pref === id || (!m.cloud && pref.startsWith("pc:") && !!m.ids?.includes(pref.slice(3))); return <button key={id} role="radio" aria-checked={sel} className={sel ? "on" : ""} disabled={!!busy} onClick={() => run(id, m)}><b>{m.cloud ? "☁" : "💻"} {m.name}</b><small>{m.on ? `On · ${m.jobs.length} of ${perMachine(cc)} tasks` : m.cloud ? "Off · starts in 1–2 min" : "Off"}</small></button>; })}
    </div>
    <strong className="sub">Claude</strong>
    <div className="opts" role="radiogroup" aria-label="Which Claude">
      {MODES.map(([id, t, d]) => { const why = choiceProblem(cc, pref, id); return <button key={id} role="radio" aria-checked={mode === id} className={`${mode === id ? "on" : ""} ${why ? "cant" : ""}`} disabled={!!busy} onClick={() => choose(id, { claudeMode: id, ...(id === "plan" ? { planOut: null } : {}) }, pref, id, () => `${t}. Running tasks change over too and carry on from where they are.`)}><b>{t}</b><small>{why ? "Not possible here" : d}</small></button>; })}
    </div>
    {no && <p className="small why bad-t" role="alert">{no}</p>}
    {mode !== "plan" && o?.api.why && <p className="small why bad-t">{o.api.why}</p>}
  </div>;
}

// The steps for another PC; the runner comes straight from this web app.
export function NewPcCard({ cc, web, server }) {
  return <details className="card"><summary><b>Add another PC</b></summary>
    <ol className="steps small">
      <li>On that PC, open this web app and download the runner. {web ? <a className="primary xs btn" href="./RTL-PC-Runner.zip" download>Download PC runner</a> : <span>Address: {server}/command/</span>}</li>
      <li>Right-click the zip, choose Extract All, and open the PC Runner folder.</li>
      <li>Double-click <b>START HERE.bat</b>. It installs what it needs (a few minutes the first time).</li>
      <li>Type your Record Book username and secret code, once.</li>
      <li>{cc.claudeToken ? "Claude: nothing to do, your Claude account is saved and used there too." : "Sign in to Claude in the browser that opens. (With an account saved under Claude accounts, this step isn't needed on any PC.)"}</li>
    </ol>
    <p className="small muted">The PC then shows above by itself and takes tasks. Everything else you do here in the app. It starts again with Windows.</p>
  </details>;
}
