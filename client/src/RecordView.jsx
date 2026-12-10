import { useEffect, useState } from "react";
import { Badge, LinkValue, Row, SecretValue, sevTone, statusTone } from "./ui.jsx";
import { sevRank } from "./schema.js";
import { uploadFile, downloadFile, deleteFile, formatSize, storageStatus } from "./files.js";
import { downloadReport } from "./report.js";

function FilesCard({ r, notify, onUpdate }) {
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(null); // { label, pct }
  useEffect(() => { storageStatus().then(setStatus).catch(() => setStatus({ enabled: false })); }, []);

  async function onPick(e) {
    const files = [...(e.target.files || [])];
    e.target.value = "";
    let rec = r;
    for (const f of files) {
      try {
        setBusy({ label: `Encrypting & uploading ${f.name}`, pct: 0 });
        const meta = await uploadFile(f, (p) => setBusy({ label: `Encrypting & uploading ${f.name}`, pct: p }));
        rec = { ...rec, attachments: [...rec.attachments, meta], updatedAt: new Date().toISOString() };
        if (!(await onUpdate(rec))) { await deleteFile(meta).catch(() => {}); break; }
        notify(`${f.name} uploaded (encrypted).`);
      } catch (ex) { notify(ex.message); break; }
    }
    setBusy(null);
  }
  async function onDownload(a) {
    try {
      setBusy({ label: `Downloading & decrypting ${a.name}`, pct: 0 });
      const blob = await downloadFile(a, (p) => setBusy({ label: `Downloading & decrypting ${a.name}`, pct: p }));
      const url = URL.createObjectURL(blob);
      Object.assign(document.createElement("a"), { href: url, download: a.name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (ex) { notify(ex.message); } finally { setBusy(null); }
  }
  async function onRemove(a) {
    if (!window.confirm(`Delete ${a.name} permanently from storage?`)) return;
    const rec = { ...r, attachments: r.attachments.filter((x) => x.id !== a.id), updatedAt: new Date().toISOString() };
    if (await onUpdate(rec)) { await deleteFile(a).catch(() => {}); notify("File deleted."); }
  }

  return (
    <section className="card">
      <h3>Files <span className="count">{r.attachments.length} · encrypted in Cloudflare R2</span></h3>
      {r.attachments.map((a) => (
        <div key={a.id} className="hist">
          <span>📦 <b>{a.name}</b></span><span className="muted">{formatSize(a.size)} · {new Date(a.uploadedAt).toLocaleDateString()}</span>
          <div className="spacer" />
          <button className="ghost sm" disabled={!!busy} onClick={() => onDownload(a)}>Download</button>
          <button className="ghost sm danger" disabled={!!busy} onClick={() => onRemove(a)}>Delete</button>
        </div>
      ))}
      {!r.attachments.length && <p className="muted small">Upload project zips, keystores, service-account JSON, documents. Encrypted in your browser before upload — Cloudflare only stores scrambled chunks.</p>}
      {busy && <div className="progress"><span>{busy.label} — {Math.round(busy.pct * 100)}%</span><div className="meter"><div className="good" style={{ width: `${busy.pct * 100}%` }} /></div></div>}
      {status?.enabled === false
        ? <p className="error small">File storage is off: add the R2_* variables on Railway.</p>
        : <label className={`ghost filebtn ${busy ? "disabled" : ""}`}>+ Upload files<input type="file" multiple hidden disabled={!!busy} onChange={onPick} /></label>}
    </section>
  );
}

const roleOf = (s, r) => /postgres/i.test(`${s.image} ${s.service}`) ? "Database (Postgres)" : /redis/i.test(`${s.image} ${s.service}`) ? "Redis" : /mongo/i.test(`${s.image} ${s.service}`) ? "MongoDB" : /mysql/i.test(`${s.image} ${s.service}`) ? "MySQL" : /worker|cron|job/i.test(s.service) ? "Worker" : r.sync?.vercel?.length ? "API" : "Web + API";

export default function RecordView({ r, notify, onEdit, onDelete, onBack, onUpdate, onScan, checking }) {
  const findings = [...r.findings].sort((a, b) => sevRank(a.severity) - sevRank(b.severity));
  return (
    <div className="detail">
      <div className="detail-head">
        <button className="ghost" onClick={onBack}>← All records</button>
        <div className="spacer" />
        <button className="ghost" disabled={checking || !r.repo.url} onClick={onScan}>{checking ? "Scanning…" : "Scan this repo"}</button>
        <button className="ghost" onClick={() => downloadReport([r], { title: `${r.name} report` })}>Download report</button>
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

      {r.sync && (r.sync.vercel?.length || r.sync.railway?.length || r.sync.github || r.sync.cloudflare) && (
        <section className="card live-card">
          <h3>Live infrastructure <span className="count">auto-synced {r.sync.lastSync ? new Date(r.sync.lastSync).toLocaleString() : ""}</span></h3>
          {r.sync.scan && <Row label="Last code scan">{new Date(r.sync.scan.at).toLocaleString()} · {r.sync.scan.files} files · {r.sync.scan.open} issue(s)</Row>}
          {r.sync.github && <Row label="GitHub">{r.sync.github.fullName} · {r.sync.github.private ? "private" : "public"}{r.sync.github.archived ? " · archived" : ""}{r.sync.github.language ? ` · ${r.sync.github.language}` : ""} · last push {new Date(r.sync.github.pushedAt).toLocaleDateString()}</Row>}
          {(r.sync.vercel || []).map((v) => (
            <Row key={v.id} label={`Vercel · ${v.name}`}><LinkValue url={v.url} notify={notify} /> <Badge tone={v.state === "READY" ? "ok" : v.state === "ERROR" ? "danger" : "neutral"}>{v.state || "no deploys"}</Badge>
              {v.deployedAt && <span className="muted tiny"> deployed {new Date(v.deployedAt).toLocaleString()}</span>}
              {v.domains?.length > 0 && <div className="muted tiny">Domains: {v.domains.join(", ")}{v.rootDirectory ? ` · root: ${v.rootDirectory}` : ""}</div>}</Row>
          ))}
          {(r.sync.railway || []).map((v) => (
            <Row key={v.serviceId} label={<>Railway · {r.name} – {roleOf(v, r)}<div className="muted tiny">Railway name: {v.service}</div></>}>{v.domains?.[0] ? <LinkValue url={`https://${v.domains[0]}`} notify={notify} /> : <span className="muted">no public domain</span>} <Badge tone={v.status === "SUCCESS" ? "ok" : /FAIL|CRASH/.test(v.status) ? "danger" : "neutral"}>{v.status || "—"}</Badge>
              <div className="muted tiny">Project {v.project} · {v.environment}{v.repo ? ` · ${v.repo}` : v.image ? ` · ${v.image}` : ""}{v.rootDirectory ? ` · root: ${v.rootDirectory}` : ""}</div></Row>
          ))}
          {r.sync.cloudflare && <>
            <Row label="R2 buckets">{r.sync.cloudflare.buckets.map((b) => b.name).join(", ") || "—"}</Row>
            <Row label="Domains (DNS)">{r.sync.cloudflare.zones.map((z) => `${z.name} (${z.status})`).join(", ") || "—"}</Row>
          </>}
        </section>
      )}

      <section className="card admin-card">
        <h3>Admin system</h3>
        {r.admin.has ? (<>
          <Row label="Admin URL"><LinkValue url={r.admin.url} notify={notify} /></Row>
          <Row label="Username / email">{r.admin.username ? <SecretValue value={r.admin.username} notify={notify} /> : "—"}</Row>
          <Row label="Password"><SecretValue value={r.admin.password} notify={notify} /></Row>
          {r.admin.notes && <Row label="Notes"><span className="pre">{r.admin.notes}</span></Row>}
        </>) : <p className="muted">This product has no admin panel.</p>}
      </section>

      {r.socials.length > 0 && (
        <section className="card">
          <h3>Social media accounts <span className="count">{r.socials.length}</span></h3>
          {r.socials.map((x) => (
            <div className="cred" key={x.id}>
              <b>{x.platform}</b> {x.handle && <code>{x.handle}</code>}
              <Row label="Profile link"><LinkValue url={x.url} notify={notify} /></Row>
              <Row label="Login email"><SecretValue value={x.email} notify={notify} /></Row>
              {x.phone && <Row label="Login phone"><SecretValue value={x.phone} notify={notify} /></Row>}
              <Row label="Password"><SecretValue value={x.password} notify={notify} /></Row>
              <Row label="2FA / recovery">{x.twoFA ? <span className="pre">{x.twoFA}</span> : <span className="muted">not recorded</span>}</Row>
              {x.notes && <Row label="Notes"><span className="pre">{x.notes}</span></Row>}
            </div>
          ))}
        </section>
      )}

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
              <tr key={e.id} className={e.stale ? "stale" : ""}><td><code>{e.key}</code>{e.stale && <Badge tone="warn" title="No longer present on the platform">removed</Badge>}</td><td>{e.value ? <SecretValue value={e.value} notify={notify} /> : <span className="muted">{e.hidden ? "sensitive — not readable via API" : "not recorded"}</span>}</td><td>{e.where}</td></tr>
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

      <FilesCard r={r} notify={notify} onUpdate={onUpdate} />

      {r.notes && <section className="card"><h3>Notes</h3><p className="pre">{r.notes}</p></section>}
      <p className="muted tiny">Created {new Date(r.createdAt).toLocaleString()} · Updated {new Date(r.updatedAt).toLocaleString()}</p>
    </div>
  );
}
