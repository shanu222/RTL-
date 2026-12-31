import { useState } from "react";
import { teamWith } from "./team.js";
import { APP_PREP } from "./desks.js";

// Every RTL app in one list: live Play version, real project + signing key found on the PC, admin panel connected
// through its API, and the team member who manages it. Admin logins are typed here by Shahnawaz and kept in the
// encrypted vault; the PC uses them to call the app's admin API directly.
export function AppsCard({ cc, setCC, notify, queue }) {
  const list = cc.apps || [], team = teamWith(cc.customAgents || []);
  const owners = cc.appOwners || {}, logins = cc.adminLogins || {};
  const scanning = cc.appScanRequest && cc.appScanRequest > (cc.appScanDone || "");
  const assign = async (app, id) => {
    if (id === "__new") {
      const nid = `c-${Math.random().toString(36).slice(2, 10)}`;
      const ok = await setCC((c) => ({ customAgents: [...(c.customAgents || []), { id: nid, name: `${app} Manager`, role: `${app} Admin & App Manager`, keywords: `${app} admin` }], appOwners: { ...(c.appOwners || {}), [app]: nid } }));
      if (ok) notify(`${app} Manager added to the team.`); return;
    }
    if (await setCC((c) => ({ appOwners: { ...(c.appOwners || {}), [app]: id || "" } }))) notify("Saved.");
  };
  return (
    <section className="card">
      <h3>Apps & admin panels</h3>
      <p className="muted small">Project files come from the Record Book (the PC only as a fallback). The team changes each app's data through its admin API (no logging in to admin pages), builds signed AAB/APK from the real project with its own key, and publishes to Play only after your yes.</p>
      <button className="primary sm" disabled={scanning} onClick={() => setCC({ appScanRequest: new Date().toISOString() }).then((ok) => ok && notify("Reading the list from the Record Book: a few seconds."))}>{scanning ? "Reading your apps…" : list.length ? "Update the list" : "Make the list"}</button>
      {!list.length && <p className="muted small">No apps yet. The runner makes the list by itself and gives every app its own manager, whom you can change here. It comes straight from the Record Book in seconds. Getting each app ready (project folder, key, admin API) runs in the background, one app at a time.</p>}
      {list.map((a) => <AppRow key={a.name} a={a} owner={owners[a.name]} login={logins[a.name]} team={team} assign={assign} setCC={setCC} notify={notify} queue={queue} />)}
    </section>
  );
}

function AppRow({ a, owner, login, team, assign, setCC, notify, queue }) {
  const [edit, setEdit] = useState(false), [f, setF] = useState({ user: "", password: "", token: "" });
  const ok = (b, t) => <span className={`pill ${b ? "run" : ""}`}>{b ? "✓" : "✗"} {t}</span>;
  return (
    <div className="bell-item">
      <div className="bell-head"><b>{a.name}</b> <small className="muted">{a.kind === "web" ? "Web app" : "Play app"}{a.live ? ` · live ${a.live}` : ""}</small></div>
      <div className="bell-head" style={{ marginTop: 6 }}>{a.kind !== "web" && ok(a.project || a.file, a.project ? "project" : a.file ? "project in Record Book" : "project")}{a.kind !== "web" && ok(a.signing, "key")}{a.hasAdmin !== false && ok(a.admin, "admin API")}{a.admin && ok(!!login || a.adminSaved, a.adminSaved && !login ? "admin login from Record Book" : "admin login")}</div>
      {(!a.admin || (a.kind !== "web" && !a.project)) && <button className="ghost xs" onClick={() => queue("app-lead", APP_PREP(a.name), { title: `Get ${a.name} ready` })}>Get this app ready now</button>}
      <label className="small">Manager
        <select value={owner || ""} onChange={(e) => assign(a.name, e.target.value)}>
          <option value="">— nobody yet —</option>
          {team.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.role})</option>)}
          <option value="__new">+ New team member just for {a.name}</option>
        </select></label>
      {a.admin && !login && a.adminSaved && !edit && <p className="muted small">Its admin login comes from the Record Book. Nothing to type.</p>}
      {a.admin && (!edit ? <button className="ghost xs" onClick={() => setEdit(true)}>{login || a.adminSaved ? "Use another admin login" : "Add admin login"}</button> : <div className="form">
        <input value={f.user} onChange={(e) => setF({ ...f, user: e.target.value })} placeholder="Admin email / username" autoCapitalize="off" />
        <input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} placeholder="Admin password" />
        <input type="password" value={f.token} onChange={(e) => setF({ ...f, token: e.target.value })} placeholder="…or admin API key (if the app uses one)" />
        <div className="row"><button className="primary xs" disabled={!(f.user && f.password) && !f.token} onClick={async () => { if (await setCC((c) => ({ adminLogins: { ...(c.adminLogins || {}), [a.name]: f.token ? { token: f.token.trim() } : { user: f.user.trim(), password: f.password } } }))) { notify(`${a.name} admin login saved (encrypted).`); setEdit(false); setF({ user: "", password: "", token: "" }); } }}>Save</button>
          <button className="ghost xs" onClick={() => setEdit(false)}>Cancel</button></div>
      </div>)}
    </div>
  );
}
