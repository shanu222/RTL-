import { useState } from "react";
import { Field, SecretInput } from "./ui.jsx";
import Icon from "./icons.jsx";
import { defaultSyncSettings, reportSummary } from "./sync.js";

export default function SyncView({ book, setBook, persist, notify, runSync, syncing, syncLog, undoInfo, onUndo }) {
  const [s, setS] = useState(() => { const d = defaultSyncSettings(), c = book.settings.sync || {}; return { ...d, ...c, google: { ...d.google, ...(c.google || {}) }, cloudflare: { ...d.cloudflare, ...(c.cloudflare || {}) } }; });
  const set = (path, v) => setS((p) => { const n = structuredClone(p); const k = path.split("."); let o = n; for (const x of k.slice(0, -1)) o = o[x]; o[k.at(-1)] = v; return n; });
  const rep = book.settings.sync?.lastReport;
  const [editSa, setEditSa] = useState(false);

  async function save() {
    const next = { ...book, settings: { ...book.settings, sync: { ...s, lastRun: book.settings.sync?.lastRun || null, lastReport: rep || null } } };
    if (await persist(next)) { setBook(next); notify("Sync settings saved (encrypted)."); return next; }
    return null;
  }

  return (
    <div className="detail">
      <div className="page-head"><h1>Sync</h1>{book.settings.sync?.lastRun && <span className="muted small">Last sync {new Date(book.settings.sync.lastRun).toLocaleString()}</span>}</div>

      <section className="card">
        <h3>GitHub</h3>
        <div className="fields">
          <Field label="Fine-grained token (read-only)" hint="Read-only: Metadata, Contents, Dependabot alerts"><SecretInput value={s.github.token} onChange={(v) => set("github.token", v)} placeholder="github_pat_…" /></Field>
          <Field label="Account"><input value={s.github.owner} onChange={(e) => set("github.owner", e.target.value)} /></Field>
        </div>
      </section>
      <section className="card">
        <h3>Vercel</h3>
        <div className="fields">
          <Field label="Access token" ><SecretInput value={s.vercel.token} onChange={(v) => set("vercel.token", v)} /></Field>
        </div>
      </section>
      <section className="card">
        <h3>Railway</h3>
        <div className="fields">
          <Field label="Account token" hint="Account token (no workspace)"><SecretInput value={s.railway.token} onChange={(v) => set("railway.token", v)} /></Field>
        </div>
      </section>
      <section className="card">
        <h3>Cloudflare</h3>
        <div className="fields">
          <Field label="API token (read-only)" hint="Read: R2, Pages, Workers, Zone"><SecretInput value={s.cloudflare.token} onChange={(v) => set("cloudflare.token", v)} /></Field>
          <Field label="Account ID"><input value={s.cloudflare.accountId} onChange={(e) => set("cloudflare.accountId", e.target.value.trim())} placeholder="df11a2675ea1cd1802e49eab8310b35d" /></Field>
        </div>
      </section>
      <section className="card">
        <h3>Google Play Console {(() => { try { return s.google.serviceAccountJson ? <span className="badge badge-ok">{JSON.parse(s.google.serviceAccountJson).client_email}</span> : null; } catch { return <span className="badge badge-danger">Invalid JSON</span>; } })()}</h3>
        {s.google.serviceAccountJson && !editSa ? (
          <div className="btnrow"><button className="ghost sm" onClick={() => setEditSa(true)}>Replace key</button><button className="ghost sm danger" onClick={() => set("google.serviceAccountJson", "")}>Remove</button></div>
        ) : (
          <Field label="Service account key (JSON)" hint="Stored encrypted. The private key never leaves this browser.">
            <textarea rows={4} className="mono" placeholder='{ "type": "service_account", "client_email": "…", "private_key": "…" }' value=""
              onChange={(e) => { set("google.serviceAccountJson", e.target.value.trim()); setEditSa(false); }} spellCheck={false} />
          </Field>
        )}
        <label className="filebtn ghost sm" style={{ marginTop: 10 }}><Icon name="upload" size={14} />Upload JSON file<input type="file" accept=".json,application/json" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { set("google.serviceAccountJson", (await f.text()).trim()); setEditSa(false); } }} /></label>
      </section>

      <section className="card">
        <h3>Options</h3>
        <label className="check"><input type="checkbox" checked={s.importValues} onChange={(e) => set("importValues", e.target.checked)} /> Import variable values</label>
        <label className="check"><input type="checkbox" checked={s.autoOnUnlock} onChange={(e) => set("autoOnUnlock", e.target.checked)} /> Sync on sign-in</label>
        <label className="check"><input type="checkbox" checked={s.createNew} onChange={(e) => set("createNew", e.target.checked)} /> Add new projects automatically</label>
        <div className="btnrow" style={{ marginTop: 14 }}>
          <button className="ghost" onClick={save}>Save settings</button>
          <button className="primary" disabled={syncing} onClick={async () => { const b = await save(); if (b) runSync(b); }}>{syncing ? "Syncing…" : "Save and sync"}</button>
          {undoInfo && !syncing && <button className="ghost danger" onClick={onUndo}>Undo last sync</button>}
        </div>
      </section>

      {book.records.some((r) => r.sync?.railway?.length) && (
        <section className="card">
          <h3>Railway service names</h3>
          <p className="muted small">Before renaming on Railway, update any <code>{"${{old-name.…}}"}</code> variable references.</p>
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
          <h3>Last sync <span className="count">{reportSummary(rep)}</span></h3>
          {rep.errors.length > 0 && <><h4>Errors</h4>{rep.errors.map((e, i) => <p key={i} className="error small">{e}</p>)}</>}
          {rep.conflicts.length > 0 && <><h4>Conflicts — saved value kept</h4>{rep.conflicts.map((c, i) => <div key={i} className="small">{c}</div>)}</>}
          {rep.created.length > 0 && <><h4>New records</h4>{rep.created.map((c, i) => <div key={i} className="small">+ {c}</div>)}</>}
          {Object.keys(rep.updated).length > 0 && <><h4>Updated</h4>{Object.entries(rep.updated).map(([n, ch]) => (
            <details key={n} className="small"><summary><b>{n}</b> — {ch.length} change(s)</summary>{ch.slice(0, 60).map((c, i) => <div key={i} className="muted mono">{c}</div>)}</details>
          ))}</>}
        </section>
      )}
    </div>
  );
}
