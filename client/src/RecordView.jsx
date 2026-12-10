import { Badge, LinkValue, Row, SecretValue, sevTone, statusTone } from "./ui.jsx";
import { sevRank } from "./schema.js";

export default function RecordView({ r, notify, onEdit, onDelete, onBack }) {
  const findings = [...r.findings].sort((a, b) => sevRank(a.severity) - sevRank(b.severity));
  return (
    <div className="detail">
      <div className="detail-head">
        <button className="ghost" onClick={onBack}>← All records</button>
        <div className="spacer" />
        <button className="ghost danger" onClick={onDelete}>Delete</button>
        <button className="primary" onClick={onEdit}>Edit</button>
      </div>
      <h1>{r.name || "Untitled"}</h1>
      <div className="badges">
        <Badge>{r.kind}</Badge>
        <Badge tone={statusTone(r.status)}>{r.status}</Badge>
        <Badge>{r.owner}</Badge>
        {r.repo.url && <Badge tone={r.repo.visibility === "Public" ? (r.repo.shouldBePrivate ? "danger" : "warn") : "ok"}>
          Repo {r.repo.visibility.toLowerCase()}{r.repo.shouldBePrivate && r.repo.visibility === "Public" ? " → make private" : ""}</Badge>}
        {r.admin.has && <Badge tone="info">Has admin panel</Badge>}
        {r.tags.map((t) => <Badge key={t} tone="neutral">#{t}</Badge>)}
      </div>
      {r.summary && <p className="summary">{r.summary}</p>}

      <div className="grid2">
        <section className="card">
          <h3>Source code</h3>
          <Row label="Repository"><LinkValue url={r.repo.url} notify={notify} /></Row>
          <Row label="Visibility">{r.repo.visibility}{r.repo.shouldBePrivate ? " (should be private)" : ""}</Row>
          <Row label="Branch">{r.repo.branch || "—"}</Row>
        </section>
        <section className="card">
          <h3>Frontend</h3>
          <Row label="Stack">{r.frontend.stack || "—"}</Row>
          <Row label="Host">{r.frontend.host || "—"}</Row>
          <Row label="Live URL"><LinkValue url={r.frontend.url} notify={notify} /></Row>
          <Row label="Project">{r.frontend.project || "—"}</Row>
          <Row label="Domains">{r.domains || "—"}</Row>
        </section>
        <section className="card">
          <h3>Backend</h3>
          {r.backend.has ? (<>
            <Row label="Stack">{r.backend.stack || "—"}</Row>
            <Row label="Host">{r.backend.host || "—"}</Row>
            <Row label="API URL"><LinkValue url={r.backend.url} notify={notify} /></Row>
            <Row label="Project">{r.backend.project || "—"}</Row>
            <Row label="Database">{r.backend.database || "—"}</Row>
          </>) : <p className="muted">No separate backend.</p>}
        </section>
        <section className="card">
          <h3>Android / Google Play</h3>
          {r.android.packageId || r.android.playStatus ? (<>
            <Row label="Package">{r.android.packageId ? <code>{r.android.packageId}</code> : "—"}</Row>
            <Row label="Play status">{r.android.playStatus || "—"}</Row>
            <Row label="Store link"><LinkValue url={r.android.playUrl} notify={notify} /></Row>
          </>) : <p className="muted">Not on Google Play.</p>}
        </section>
      </div>

      <section className="card admin-card">
        <h3>Admin system</h3>
        {r.admin.has ? (<>
          <Row label="Admin URL"><LinkValue url={r.admin.url} notify={notify} /></Row>
          <Row label="Username / email">{r.admin.username ? <SecretValue value={r.admin.username} notify={notify} /> : "—"}</Row>
          <Row label="Password"><SecretValue value={r.admin.password} notify={notify} /></Row>
          {r.admin.notes && <Row label="Notes"><span className="pre">{r.admin.notes}</span></Row>}
        </>) : <p className="muted">This product has no admin panel.</p>}
      </section>

      <section className="card">
        <h3>Accounts & credentials <span className="count">{r.credentials.length}</span></h3>
        {r.credentials.length ? r.credentials.map((c) => (
          <div className="cred" key={c.id}>
            <b>{c.label || "Account"}</b>
            <Row label="URL"><LinkValue url={c.url} notify={notify} /></Row>
            <Row label="Username"><SecretValue value={c.username} notify={notify} /></Row>
            <Row label="Password"><SecretValue value={c.password} notify={notify} /></Row>
            {c.notes && <Row label="Notes"><span className="pre">{c.notes}</span></Row>}
          </div>
        )) : <p className="muted">None saved. Add Railway, Vercel, Firebase, database, email or API accounts here.</p>}
      </section>

      <section className="card">
        <h3>Environment variables <span className="count">{r.env.length}</span></h3>
        {r.env.length ? (
          <table className="env">
            <thead><tr><th>Name</th><th>Value</th><th>Set on</th></tr></thead>
            <tbody>{r.env.map((e) => (
              <tr key={e.id}><td><code>{e.key}</code></td><td>{e.value ? <SecretValue value={e.value} notify={notify} /> : <span className="muted">not recorded</span>}</td><td>{e.where}</td></tr>
            ))}</tbody>
          </table>
        ) : <p className="muted">None recorded.</p>}
      </section>

      <section className="card">
        <h3>Security findings <span className="count">{r.findings.filter((f) => f.status !== "Fixed").length} open</span></h3>
        {findings.length ? findings.map((f) => (
          <div key={f.id} className={`finding ${f.status === "Fixed" ? "fixed" : ""}`}>
            <div><Badge tone={sevTone(f.severity)}>{f.severity}</Badge> <b>{f.title}</b> <Badge tone={f.status === "Fixed" ? "ok" : "neutral"}>{f.status}</Badge></div>
            {f.detail && <p className="pre">{f.detail}</p>}
          </div>
        )) : <p className="muted">No findings recorded.</p>}
      </section>

      {r.notes && <section className="card"><h3>Notes</h3><p className="pre">{r.notes}</p></section>}
      <p className="muted tiny">Created {new Date(r.createdAt).toLocaleString()} · Updated {new Date(r.updatedAt).toLocaleString()}</p>
    </div>
  );
}
