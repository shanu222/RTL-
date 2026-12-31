import { useState } from "react";
import { teamWith } from "./team.js";

// Every RTL app in one list: live Play version, real project + signing key found on the PC, admin panel connected
// through its API, and the team member who manages it. Admin logins are typed here by Shahnawaz and kept in the
// encrypted vault; the PC uses them to call the app's admin API directly.
export const SCAN_JOB = `Scan all RTL apps and fill the apps registry (tools apps_list / apps_update). Do not change any app's code or data.
1) List every RTL project with find_project("*") (Play apps, web apps, websites).
2) Google Play: for every app on RTL's Play Console get the package name and the version live on each track (production, closed, internal) — use the Play Developer API with the service account (GOOGLE_APPLICATION_CREDENTIALS: edits.insert, edits.tracks.list, then edits.delete — never commit an edit); if the API refuses, read it in Play Console in the browser.
3) Real project folders — FIRST from the RTL Record Book: find_project(app) lists the files Shahnawaz uploaded for each app (zips with source, signing key, release AABs). Download them with get_project_file(fileId, saveTo "D:\\RTL-Apps\\<App name>") and extract there. Only if an app has nothing usable in the Record Book, search this PC — D:\\RTL-App-Zips (and "Web apps"), the other D:\\ folders, and the user's Downloads, Documents, Desktop, RTL-Work and Resilience360 folders (extract any zip to D:\\RTL-Apps\\<App name>; never change the original files). Keep ONLY the project whose AAB / build.gradle versionCode equals the version live on Play; ignore older copies. Save with apps_update: kind "play", package, liveVersion, projectDir, keystore, signingNotes (the file where its passwords are written — do not copy the passwords), aab, repo, and source ("Record Book" or the PC path it came from).
4) Admin panels: for each app or web app that has an admin panel (Record Book admin link, or admin routes in its repo — clone it read-only), read the backend to see how the admin API signs in (login path and fields, token field, or an admin key header) and list its main admin endpoints with what each does. Save adminUrl and adminApi {base, auth, loginPath, userField, passField, tokenField, tokenHeader, endpoints}. Web-only apps: kind "web" with webUrl.
5) Report a short table: app | live version | project found | signing key | admin API | what Shahnawaz must add (e.g. the admin login in Connect → Apps & admin panels).`;

export function AppsCard({ cc, setCC, notify, queue }) {
  const list = cc.apps || [], team = teamWith(cc.customAgents || []);
  const owners = cc.appOwners || {}, logins = cc.adminLogins || {};
  const scanning = (cc.queue || []).some((q) => /Scan all RTL apps/.test(q.text) && /Running|Waiting/.test(q.status));
  const assign = async (app, id) => {
    if (id === "__new") {
      const nid = `c-${Math.random().toString(36).slice(2, 10)}`;
      const ok = await setCC((c) => ({ customAgents: [...(c.customAgents || []), { id: nid, name: `${app} Manager`, role: `${app} Admin & App Manager`, keywords: `${app} admin` }], appOwners: { ...(c.appOwners || {}), [app]: nid } }));
      if (ok) notify(`${app} Manager added to the team.`); return;
    }
    if (await setCC((c) => ({ appOwners: { ...(c.appOwners || {}), [app]: id || undefined } }))) notify("Saved.");
  };
  return (
    <section className="card">
      <h3>Apps & admin panels</h3>
      <p className="muted small">Project files come from the Record Book (the PC only as a fallback). The team changes each app's data through its admin API (no logging in to admin pages), builds signed AAB/APK from the real project with its own key, and publishes to Play only after your yes.</p>
      <button className="primary sm" disabled={scanning} onClick={() => queue("app-lead", SCAN_JOB).then((ok) => ok && notify("Zara is scanning your apps on the PC — the list fills in here."))}>{scanning ? "Scanning your apps…" : list.length ? "Scan my apps again" : "Scan my apps now"}</button>
      {!list.length && <p className="muted small">No apps yet. Tap Scan: the PC finds each app's live Play version, its real project and key, and its admin API.</p>}
      {list.map((a) => <AppRow key={a.name} a={a} owner={owners[a.name]} login={logins[a.name]} team={team} assign={assign} setCC={setCC} notify={notify} />)}
    </section>
  );
}

function AppRow({ a, owner, login, team, assign, setCC, notify }) {
  const [edit, setEdit] = useState(false), [f, setF] = useState({ user: "", password: "", token: "" });
  const ok = (b, t) => <span className={`pill ${b ? "run" : ""}`}>{b ? "✓" : "✗"} {t}</span>;
  return (
    <div className="bell-item">
      <div className="bell-head"><b>{a.name}</b> <small className="muted">{a.kind === "web" ? "Web app" : "Play app"}{a.live ? ` · live ${a.live}` : ""}</small></div>
      <div className="bell-head" style={{ marginTop: 6 }}>{a.kind !== "web" && ok(a.project, "project")}{a.kind !== "web" && ok(a.signing, "key")}{ok(a.admin, "admin API")}{a.admin && ok(!!login, "admin login")}</div>
      <label className="small">Manager
        <select value={owner || ""} onChange={(e) => assign(a.name, e.target.value)}>
          <option value="">— nobody yet —</option>
          {team.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.role})</option>)}
          <option value="__new">+ New team member just for {a.name}</option>
        </select></label>
      {a.admin && (!edit ? <button className="ghost xs" onClick={() => setEdit(true)}>{login ? "Change admin login" : "Add admin login"}</button> : <div className="form">
        <input value={f.user} onChange={(e) => setF({ ...f, user: e.target.value })} placeholder="Admin email / username" autoCapitalize="off" />
        <input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} placeholder="Admin password" />
        <input type="password" value={f.token} onChange={(e) => setF({ ...f, token: e.target.value })} placeholder="…or admin API key (if the app uses one)" />
        <div className="row"><button className="primary xs" disabled={!(f.user && f.password) && !f.token} onClick={async () => { if (await setCC((c) => ({ adminLogins: { ...(c.adminLogins || {}), [a.name]: f.token ? { token: f.token.trim() } : { user: f.user.trim(), password: f.password } } }))) { notify(`${a.name} admin login saved (encrypted).`); setEdit(false); setF({ user: "", password: "", token: "" }); } }}>Save</button>
          <button className="ghost xs" onClick={() => setEdit(false)}>Cancel</button></div>
      </div>)}
    </div>
  );
}
