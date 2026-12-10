import { useState } from "react";
import { Field, SecretInput } from "./ui.jsx";
import { defaultSyncSettings, reportSummary } from "./sync.js";

export default function SyncView({ book, setBook, persist, notify, runSync, syncing, syncLog, undoInfo, onUndo }) {
  const [s, setS] = useState(() => ({ ...defaultSyncSettings(), ...(book.settings.sync || {}) }));
  const set = (path, v) => setS((p) => { const n = structuredClone(p); const k = path.split("."); let o = n; for (const x of k.slice(0, -1)) o = o[x]; o[k.at(-1)] = v; return n; });
  const rep = book.settings.sync?.lastReport;

  async function save() {
    const next = { ...book, settings: { ...book.settings, sync: { ...s, lastRun: book.settings.sync?.lastRun || null, lastReport: rep || null } } };
    if (await persist(next)) { setBook(next); notify("Sync settings saved (encrypted)."); return next; }
    return null;
  }

  return (
    <div className="detail">
      <h1>Auto-sync</h1>
      <p className="muted">Reads your GitHub, Vercel, Railway and Cloudflare accounts and fills the record book: repos, visibility, live URLs, domains, deploy status, services, databases, R2 buckets, environment variables and Dependabot alerts. It <b>only reads</b> — it never changes anything on those services. Your tokens are stored inside the encrypted record book, pass through the server only for each request, and are never saved there. Sync runs only while you're unlocked.</p>

      <section className="card">
        <h3>GitHub</h3>
        <div className="fields">
          <Field label="Fine-grained token (read-only)" hint="Fine-grained token, All repositories, read-only: Metadata, Contents, Dependabot alerts"><SecretInput value={s.github.token} onChange={(v) => set("github.token", v)} placeholder="github_pat_…" /></Field>
          <Field label="Account"><input value={s.github.owner} onChange={(e) => set("github.owner", e.target.value)} /></Field>
        </div>
      </section>
      <section className="card">
        <h3>Vercel</h3>
        <div className="fields">
          <Field label="Access token" hint="vercel.com → Account Settings → Tokens"><SecretInput value={s.vercel.token} onChange={(v) => set("vercel.token", v)} /></Field>
        </div>
      </section>
      <section className="card">
        <h3>Railway</h3>
        <div className="fields">
          <Field label="Account token" hint="railway.com → Account Settings → Tokens (No workspace = all your projects)"><SecretInput value={s.railway.token} onChange={(v) => set("railway.token", v)} /></Field>
        </div>
      </section>
      <section className="card">
        <h3>Cloudflare</h3>
        <div className="fields">
          <Field label="API token (read-only)" hint="dash.cloudflare.com → My Profile → API Tokens"><SecretInput value={s.cloudflare.token} onChange={(v) => set("cloudflare.token", v)} /></Field>
          <Field label="Account ID"><input value={s.cloudflare.accountId} onChange={(e) => set("cloudflare.accountId", e.target.value.trim())} placeholder="df11a2675ea1cd1802e49eab8310b35d" /></Field>
        </div>
      </section>
      <section className="card">
        <h3>Options</h3>
        <label className="check"><input type="checkbox" checked={s.importValues} onChange={(e) => set("importValues", e.target.checked)} /> Import environment variable <b>values</b> (off = names only)</label>
        <label className="check"><input type="checkbox" checked={s.autoOnUnlock} onChange={(e) => set("autoOnUnlock", e.target.checked)} /> Sync automatically every time I unlock</label>
        <label className="check"><input type="checkbox" checked={s.createNew} onChange={(e) => set("createNew", e.target.checked)} /> Create records for new repos / projects</label>
        <div className="btnrow" style={{ marginTop: 14 }}>
          <button className="ghost" onClick={save}>Save settings</button>
          <button className="primary" disabled={syncing} onClick={async () => { const b = await save(); if (b) runSync(b); }}>{syncing ? "Syncing…" : "Save & sync now"}</button>
          {undoInfo && !syncing && <button className="ghost danger" onClick={onUndo}>Undo last sync</button>}
        </div>
      </section>

      {book.records.some((r) => r.sync?.railway?.length) && (
        <section className="card">
          <h3>Railway service names</h3>
          <p className="muted small">The record book shows every Railway service under its product name. If you also want to rename them on Railway: service → Settings → Service Name. <b>Before renaming</b>, search that project's Variables for <code>{"${{old-name."}</code> — reference variables use the service name and must be updated to the new name, or the app loses its database/URL settings. Private networking addresses (<code>name.railway.internal</code>) may also change.</p>
          <table className="env"><thead><tr><th>Project</th><th>Railway name now</th><th>Suggested name</th></tr></thead><tbody>
            {book.records.flatMap((r) => (r.sync?.railway || []).map((s) => {
              const role = /postgres/i.test(`${s.image} ${s.service}`) ? "db" : /redis/i.test(`${s.image} ${s.service}`) ? "redis" : /worker|cron/i.test(s.service) ? "worker" : "api";
              const slug = r.name.toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24);
              return <tr key={s.serviceId}><td>{s.project}</td><td><code>{s.service}</code></td><td><code>{`${slug}-${role}`}</code></td></tr>;
            }))}
          </tbody></table>
        </section>
      )}

      {(syncing || syncLog.length > 0) && (
        <section className="card"><h3>Progress</h3>{syncLog.map((l, i) => <div key={i} className="small mono">{l}</div>)}</section>
      )}
      {rep && (
        <section className="card">
          <h3>Last sync <span className="count">{book.settings.sync?.lastRun && new Date(book.settings.sync.lastRun).toLocaleString()} · {reportSummary(rep)}</span></h3>
          {rep.errors.length > 0 && <><h4>Errors</h4>{rep.errors.map((e, i) => <p key={i} className="error small">{e}</p>)}</>}
          {rep.conflicts.length > 0 && <><h4>Conflicts (your saved value kept)</h4>{rep.conflicts.map((c, i) => <div key={i} className="small">{c}</div>)}</>}
          {rep.created.length > 0 && <><h4>New records</h4>{rep.created.map((c, i) => <div key={i} className="small">+ {c}</div>)}</>}
          {Object.keys(rep.updated).length > 0 && <><h4>Updated</h4>{Object.entries(rep.updated).map(([n, ch]) => (
            <details key={n} className="small"><summary><b>{n}</b> — {ch.length} change(s)</summary>{ch.slice(0, 60).map((c, i) => <div key={i} className="muted mono">{c}</div>)}</details>
          ))}</>}
        </section>
      )}
    </div>
  );
}
