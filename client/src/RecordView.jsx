import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Badge, LinkValue, Row, SecretValue, sevTone, statusTone, copyText } from "./ui.jsx";
const fmtPct = (x) => (x == null ? "—" : `${(x * 100).toFixed(2)}%`);
import Icon from "./icons.jsx";
import { sevRank, isAccount } from "./schema.js";
import { downloadFile, deleteFile, formatSize, storageStatus } from "./files.js";
import * as uploads from "./uploads.js";
import { downloadReport } from "./report.js";
import { fixGuide } from "./fixguide.js";

// Collapsible cards: closed by default; click the heading to open. Open/closed state is kept while you
// move between records (in memory only), and "Expand all / Collapse all" sets every card at once.
const FoldCtx = createContext(null);
const openCards = new Set();
function Fold({ id, className, children }) {
  const { open, toggle } = useContext(FoldCtx);
  const isOpen = open.has(id);
  const ref = useRef(null);
  useEffect(() => {
    const head = ref.current?.firstElementChild; if (!head) return;
    head.tabIndex = 0; head.setAttribute("role", "button"); head.setAttribute("aria-expanded", String(isOpen));
  });
  const onClick = (e) => {
    const head = e.currentTarget.firstElementChild;
    if (head?.contains(e.target) && !e.target.closest("button, a, label, input, select")) toggle(id);
  };
  const onKey = (e) => { if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget.firstElementChild) { e.preventDefault(); toggle(id); } };
  return <section className={`${className} fold ${isOpen ? "open" : "closed"}`} onClick={onClick} onKeyDown={onKey} data-fold={id} ref={ref}>{children}</section>;
}

function FilesCard({ r, notify, onUpdate }) {
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(null); // { label, pct }
  useEffect(() => { storageStatus().then(setStatus).catch(() => setStatus({ enabled: false })); }, []);

  const [jobs, setJobs] = useState([]);
  useEffect(() => uploads.subscribe((all) => setJobs(all.filter((j) => j.recId === r.id && ["queued", "uploading", "saving", "error"].includes(j.state)))), [r.id]);
  // Uploads run in the background queue: you can pick more files any time and leave this page.
  function onPick(e) {
    const files = [...(e.target.files || [])];
    e.target.value = "";
    if (!files.length) return;
    uploads.enqueue(r.id, r.name, files);
    notify(files.length === 1 ? `Uploading ${files[0].name} — you can leave this page.` : `Uploading ${files.length} files — you can leave this page.`);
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
    if (await uploads.mutate(r.id, (cur) => ({ ...cur, attachments: cur.attachments.filter((x) => x.id !== a.id), updatedAt: new Date().toISOString() }))) { await deleteFile(a).catch(() => {}); notify("File deleted."); }
  }

  return (
    <Fold id="Files" className="card">
      <div className="card-head"><h3>Files <span className="count">{r.attachments.length || ""}</span></h3>
        {status?.enabled !== false && <label className="ghost sm filebtn"><Icon name="upload" size={14} />Upload files<input type="file" multiple hidden onChange={onPick} /></label>}</div>
      {!r.attachments.length && <p className="muted small">Encrypted keystores, archives and documents.</p>}
      {r.attachments.map((a) => (
        <div key={a.id} className="hist">
          <span><b>{a.name}</b></span><span className="muted">{formatSize(a.size)} · {new Date(a.uploadedAt).toLocaleDateString()}</span>
          <div className="spacer" />
          <button className="ghost sm" disabled={!!busy} onClick={() => onDownload(a)}>Download</button>
          <button className="ghost sm danger" disabled={!!busy} onClick={() => onRemove(a)}>Delete</button>
        </div>
      ))}

      {jobs.map((j) => (
        <div key={j.key} className="progress">
          <span>{j.state === "error" ? <span className="error">{j.name} — {j.error}</span> : `${j.state === "queued" ? "Waiting" : j.state === "saving" ? "Saving" : "Encrypting & uploading"} ${j.name} — ${Math.round(j.pct * 100)}%`}
            {j.state !== "error" && j.state !== "saving" && <button className="ghost sm" style={{ marginLeft: 8 }} onClick={() => uploads.cancel(j.key)}>Cancel</button>}</span>
          {j.state !== "error" && <div className="meter"><div className="good" style={{ width: `${j.pct * 100}%` }} /></div>}
        </div>
      ))}
      {busy && <div className="progress"><span>{busy.label} — {Math.round(busy.pct * 100)}%</span><div className="meter"><div className="good" style={{ width: `${busy.pct * 100}%` }} /></div></div>}
      {status?.enabled === false
        ? <p className="error small">File storage is not configured.</p>
        : null}
    </Fold>
  );
}

const roleOf = (s, r) => /postgres/i.test(`${s.image} ${s.service}`) ? "Database (Postgres)" : /redis/i.test(`${s.image} ${s.service}`) ? "Redis" : /mongo/i.test(`${s.image} ${s.service}`) ? "MongoDB" : /mysql/i.test(`${s.image} ${s.service}`) ? "MySQL" : /worker|cron|job/i.test(s.service) ? "Worker" : r.sync?.vercel?.length ? "API" : "Web + API";

function MergeBox({ r, others, onMerge, onClose }) {
  const [pick, setPick] = useState("");
  const list = [...others].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <section className="card merge-box">
      <h3>Merge with another record</h3>
      <p className="muted small">Use this when the app and the web app of one product are two records. Everything from the other record (links, logins, variables, files, notes, sync data) is added to <b>{r.name}</b>, then the other record is removed. A second repo or URL is kept in Notes. You can undo from version history in Settings.</p>
      <div className="btnrow">
        <select value={pick} onChange={(e) => setPick(e.target.value)}><option value="">Choose a record…</option>{list.map((x) => <option key={x.id} value={x.id}>{x.name} — {x.kind}</option>)}</select>
        <button className="primary" disabled={!pick} onClick={() => onMerge(pick)}>Merge into {r.name}</button>
        <button className="ghost" onClick={onClose}>Cancel</button>
      </div>
    </section>
  );
}

export default function RecordView({ r, notify, onEdit, onDelete, onBack, onUpdate, onScan, checking, backLabel = "Records", onFindingStatus, others = [], onMerge }) {
  const [merging, setMerging] = useState(false);
  const grp = (f) => (f.status === "Open" || f.status === "In progress" ? 0 : f.status === "Fixed" ? 2 : 1);
  const findings = [...r.findings].sort((a, b) => grp(a) - grp(b) || sevRank(a.severity) - sevRank(b.severity));
  const nOpen = r.findings.filter((f) => grp(f) === 0).length, nMuted = r.findings.filter((f) => grp(f) === 1).length;
  const hasFront = !!(r.frontend.url || r.frontend.stack || r.frontend.project || r.domains);
  const empty = [!r.repo.url && "Repository", !hasFront && "Frontend", !r.backend.has && "Backend", !(r.android.packageId || r.android.playStatus) && /android|game/i.test(r.kind) && "Google Play", !r.credentials.length && "Credentials", !r.env.length && "Variables"].filter(Boolean);
  const [open, setOpenState] = useState(() => new Set(openCards));
  const setOpen = (next) => { openCards.clear(); next.forEach((x) => openCards.add(x)); setOpenState(new Set(next)); };
  const toggle = (id) => { const n = new Set(open); n.has(id) ? n.delete(id) : n.add(id); setOpen(n); };
  const allIds = () => [...document.querySelectorAll(".detail [data-fold]")].map((el) => el.dataset.fold);
  const anyOpen = open.size > 0;
  return (
    <FoldCtx.Provider value={{ open, toggle }}>
    <div className="detail">
      <nav className="crumbs"><button onClick={onBack}>{backLabel}</button><Icon name="chevron" size={14} /><span>{r.name || "Untitled"}</span></nav>
      <div className="detail-title">
        <span className={`dot lg k-${r.kind.split(" ")[0].toLowerCase()}`}>{(r.name || "?").slice(0, 1)}</span>
        <div className="dt-main">
          <h1>{r.name || "Untitled"}</h1>
          <div className="badges">
            <Badge tone={statusTone(r.status)}>{r.status}</Badge>
            <Badge>{r.kind}</Badge>
            {r.owner && <Badge>{r.owner}</Badge>}
            {r.repo.url && <Badge tone={r.repo.visibility === "Public" ? "warn" : "neutral"}>{r.repo.visibility} repo</Badge>}
            {r.tags.map((t) => <Badge key={t} tone="neutral">#{t}</Badge>)}
          </div>
        </div>
        <div className="dt-actions">
          <button className="ghost" disabled={checking || !r.repo.url} onClick={onScan} title="Security scan"><Icon name="scan" size={16} /><span className="hide-mobile">{checking ? "Scanning…" : "Scan"}</span></button>
          <button className="ghost" onClick={() => downloadReport([r], { title: `${r.name} report` })} title="Download report"><Icon name="download" size={16} /><span className="hide-mobile">Report</span></button>
          {onMerge && <button className="ghost" onClick={() => setMerging((m) => !m)} title="Merge with another record"><Icon name="copy" size={16} /><span className="hide-mobile">Merge</span></button>}
          <button className="ghost danger" onClick={onDelete} title="Delete record" aria-label="Delete record"><Icon name="trash" size={16} /></button>
          <button className="primary" onClick={onEdit}><Icon name="edit" size={16} />Edit</button>
        </div>
      </div>
      {r.summary && <p className="summary">{r.summary}</p>}
      {merging && <MergeBox r={r} others={others} onMerge={(id) => { setMerging(false); onMerge(id); }} onClose={() => setMerging(false)} />}
      <div className="fold-bar"><button className="ghost sm" onClick={() => setOpen(anyOpen ? new Set() : new Set(allIds()))}>{anyOpen ? "Collapse all" : "Expand all"}</button></div>

      <div className="grid2">
        {r.repo.url && <Fold id="Source code" className="card">
          <h3>Source code</h3>
          <Row label="Repository"><LinkValue url={r.repo.url} notify={notify} /></Row>
          <Row label="Visibility">{r.repo.visibility}</Row>
          <Row label="Branch">{r.repo.branch || "—"}</Row>
        </Fold>}
        {hasFront && <Fold id="Frontend" className="card">
          <h3>Frontend</h3>
          {r.frontend.stack && <Row label="Stack">{r.frontend.stack}</Row>}
          {r.frontend.host && r.frontend.host !== "None" && <Row label="Host">{r.frontend.host}</Row>}
          {r.frontend.url && <Row label="Live URL"><LinkValue url={r.frontend.url} notify={notify} /></Row>}
          {r.frontend.project && <Row label="Project">{r.frontend.project}</Row>}
          {r.domains && <Row label="Domains">{r.domains}</Row>}
        </Fold>}
        {r.backend.has && <Fold id="Backend" className="card">
          <h3>Backend</h3>
          {r.backend.stack && <Row label="Stack">{r.backend.stack}</Row>}
          {r.backend.host && <Row label="Host">{r.backend.host}</Row>}
          {r.backend.url && <Row label="API URL"><LinkValue url={r.backend.url} notify={notify} /></Row>}
          {r.backend.project && <Row label="Project">{r.backend.project}</Row>}
          {r.backend.database && <Row label="Database">{r.backend.database}</Row>}
        </Fold>}
        {(r.android.packageId || r.android.playStatus) && <Fold id="Google Play" className="card">
          <h3>Google Play</h3>
          {r.android.packageId && <Row label="Package"><code>{r.android.packageId}</code></Row>}
          {r.android.playStatus && <Row label="Status">{r.android.playStatus}</Row>}
          {r.android.playUrl && <Row label="Store"><LinkValue url={r.android.playUrl} notify={notify} /></Row>}
        </Fold>}
        {r.admin.has && <Fold id="Admin panel" className="card">
          <h3>Admin panel</h3>
          <Row label="URL"><LinkValue url={r.admin.url} notify={notify} /></Row>
          <Row label="Username"><SecretValue value={r.admin.username} notify={notify} /></Row>
          <Row label="Password"><SecretValue value={r.admin.password} notify={notify} /></Row>
          {r.admin.notes && <Row label="Notes"><span className="pre">{r.admin.notes}</span></Row>}
        </Fold>}
        {!r.admin.has && !isAccount(r) && <Fold id="Admin panel" className="card">
          <h3>Admin panel</h3>
          <p className="no-admin">No admin panel for this project.</p>
        </Fold>}
      </div>
      {empty.length > 0 && <p className="not-set">Not set: {empty.join(" · ")}</p>}

      {r.tasks.length > 0 && (
        <Fold id="Setup" className="card setup-card">
          <h3>Setup <span className="count">{r.tasks.filter((t) => t.done).length}/{r.tasks.length}</span></h3>
          <div className="meter"><div className="good" style={{ width: `${(100 * r.tasks.filter((t) => t.done).length) / r.tasks.length}%` }} /></div>
          {r.tasks.map((t) => (
            <label key={t.id} className={`task ${t.done ? "done" : ""}`}>
              <input type="checkbox" checked={t.done} onChange={() => onUpdate({ ...r, tasks: r.tasks.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)), updatedAt: new Date().toISOString() })} />
              <span>{t.label}</span>
            </label>
          ))}
        </Fold>
      )}

      {r.sync?.play && (
        <Fold id="Google Play stats" className="card">
          <h3>Google Play <span className="count">{r.android.packageId}</span></h3>
          <div className="kpis mini">
            <div className="kpi"><span>Crash rate (28d)</span><b className={r.sync.play.crash?.userPerceived > 0.0109 ? "bad-text" : ""}>{fmtPct(r.sync.play.crash?.userPerceived)}</b></div>
            <div className="kpi"><span>ANR rate (28d)</span><b className={r.sync.play.anr?.userPerceived > 0.0047 ? "bad-text" : ""}>{fmtPct(r.sync.play.anr?.userPerceived)}</b></div>
            <div className="kpi"><span>Daily users</span><b>{r.sync.play.crash?.users != null ? Math.round(r.sync.play.crash.users).toLocaleString() : "—"}</b></div>
            <div className="kpi"><span>Rating (recent)</span><b>{r.sync.play.reviews?.avg ? `${r.sync.play.reviews.avg.toFixed(1)} ★` : "—"}</b></div>
          </div>
          {r.sync.play.tracks?.length > 0 && (
            <table className="env"><thead><tr><th>Track</th><th>Release</th><th>Status</th><th>Version code</th></tr></thead><tbody>
              {r.sync.play.tracks.flatMap((t) => (t.releases.length ? t.releases : [{ name: "—", status: "—", versionCodes: [] }]).map((x, i) => (
                <tr key={t.track + i}><td>{t.track}</td><td>{x.name || "—"}</td><td><Badge tone={x.status === "completed" ? "ok" : x.status === "draft" ? "neutral" : "info"}>{x.status}</Badge></td><td>{x.versionCodes.join(", ") || "—"}</td></tr>
              )))}
            </tbody></table>
          )}
        </Fold>
      )}

      {r.sync && (r.sync.vercel?.length || r.sync.railway?.length || r.sync.github || r.sync.cloudflare || r.sync.pages?.length) && (
        <Fold id="Live infrastructure" className="card live-card">
          <h3>Live infrastructure <span className="count">{r.sync.lastSync ? `Synced ${new Date(r.sync.lastSync).toLocaleString()}` : ""}</span></h3>
          {r.sync.scan && <Row label="Last code scan">{new Date(r.sync.scan.at).toLocaleString()} · {r.sync.scan.files} files · {r.sync.scan.open} issue(s)</Row>}
          {r.sync.github && <Row label="GitHub">{r.sync.github.fullName} · {r.sync.github.private ? "private" : "public"}{r.sync.github.archived ? " · archived" : ""}{r.sync.github.empty ? " · empty (no code)" : ""}{r.sync.github.language ? ` · ${r.sync.github.language}` : ""} · last push {new Date(r.sync.github.pushedAt).toLocaleDateString()}</Row>}
          {(r.sync.vercel || []).map((v) => (
            <Row key={v.id} label={`Vercel · ${v.name}`}><LinkValue url={v.url} notify={notify} /> <Badge tone={v.state === "READY" ? "ok" : v.state === "ERROR" ? "danger" : "neutral"}>{v.state || "no deploys"}</Badge>
              {v.deployedAt && <span className="muted tiny"> deployed {new Date(v.deployedAt).toLocaleString()}</span>}
              {v.domains?.length > 0 && <div className="muted tiny">Domains: {v.domains.join(", ")}{v.rootDirectory ? ` · root: ${v.rootDirectory}` : ""}</div>}</Row>
          ))}
          {(r.sync.railway || []).map((v) => (
            <Row key={v.serviceId} label={<>Railway · {r.name} – {roleOf(v, r)}<div className="muted tiny">Railway name: {v.service}</div></>}>{v.domains?.[0] ? <LinkValue url={`https://${v.domains[0]}`} notify={notify} /> : <span className="muted">no public domain</span>} <Badge tone={v.status === "SUCCESS" ? "ok" : /FAIL|CRASH/.test(v.status) ? "danger" : "neutral"}>{v.status || "—"}</Badge>
              <div className="muted tiny">Project {v.project} · {v.environment}{v.repo ? ` · ${v.repo}` : v.image ? ` · ${v.image}` : ""}{v.rootDirectory ? ` · root: ${v.rootDirectory}` : ""}</div></Row>
          ))}
          {(r.sync.pages || []).map((p) => (
            <Row key={p.name} label={`Cloudflare Pages · ${p.name}`}><LinkValue url={`https://${p.domains?.[0] || p.subdomain}`} notify={notify} /> <Badge tone={p.status === "success" ? "ok" : p.status === "failure" ? "danger" : "neutral"}>{p.status || "—"}</Badge></Row>
          ))}
          {r.sync.cloudflare && <>
            <Row label="R2 buckets">{r.sync.cloudflare.buckets.map((b) => b.name).join(", ") || "—"}</Row>
            <Row label="Domains">{r.sync.cloudflare.zones.map((z) => z.name).join(", ") || "—"}</Row>
            {r.sync.cloudflare.pages?.length > 0 && <Row label="Pages projects">{r.sync.cloudflare.pages.map((p) => p.name).join(", ")}</Row>}
            {r.sync.cloudflare.workers?.length > 0 && <Row label="Workers">{r.sync.cloudflare.workers.map((w) => w.name).join(", ")}</Row>}
          </>}
        </Fold>
      )}

      {r.socials.length > 0 && (
        <Fold id="Social media accounts" className="card">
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
        </Fold>
      )}

      {r.credentials.length > 0 && <Fold id="Accounts & credentials" className="card">
        <h3>Accounts & credentials <span className="count">{r.credentials.length}</span></h3>
        {r.credentials.length ? r.credentials.map((c) => (
          <div className="cred" key={c.id}>
            <b>{c.label || "Account"}</b>
            <Row label="URL"><LinkValue url={c.url} notify={notify} /></Row>
            <Row label="Username"><SecretValue value={c.username} notify={notify} /></Row>
            <Row label="Password"><SecretValue value={c.password} notify={notify} /></Row>
            {c.notes && <Row label="Notes"><span className="pre">{c.notes}</span></Row>}
          </div>
        )) : null}
      </Fold>}

      {r.env.length > 0 && <Fold id="Environment variables" className="card">
        <h3>Environment variables <span className="count">{r.env.length}</span></h3>
        {r.env.length > 0 && <div className="btnrow env-copy">{[...new Set(r.env.map((e) => e.where || "Other"))].map((w) => (
          <button key={w} className="ghost sm" onClick={() => copyText(r.env.filter((e) => (e.where || "Other") === w && !e.stale).map((e) => `${e.key}=${/[\s#"'$]/.test(e.value) ? JSON.stringify(e.value) : e.value}`).join("\n"), notify, true)}><Icon name="copy" size={14} />{w}</button>
        ))}</div>}
        {r.env.length ? (
          <table className="env">
            <thead><tr><th>Name</th><th>Value</th><th>Set on</th></tr></thead>
            <tbody>{r.env.map((e) => (
              <tr key={e.id} className={e.stale ? "stale" : ""}><td><code>{e.key}</code>{e.stale && <Badge tone="warn" title="No longer present on the platform">removed</Badge>}</td><td>{e.value ? <SecretValue value={e.value} notify={notify} /> : <span className="muted">{e.hidden ? "sensitive — not readable via API" : "not recorded"}</span>}</td><td>{e.where}</td></tr>
            ))}</tbody>
          </table>
        ) : null}
      </Fold>}

      {findings.length > 0 && <Fold id="Security findings" className="card">
        <h3>Security findings <span className="count">{nOpen} open{nMuted ? ` · ${nMuted} accepted or ignored` : ""}</span></h3>
        {findings.map((f) => {
          const g = grp(f);
          return (
            <div key={f.id} className={`finding ${g === 2 ? "fixed" : g === 1 ? "muted-f" : ""}`}>
              <div className="finding-head">
                <div className="fh-title"><Badge tone={g === 0 ? sevTone(f.severity) : "neutral"}>{f.severity}</Badge> <b>{f.title}</b> {f.status !== "Open" && <Badge tone={g === 2 ? "ok" : "neutral"}>{f.status === "Accepted risk" ? "Accepted" : f.status}</Badge>}</div>
                {onFindingStatus && g !== 2 && <div className="fh-actions">
                  {g === 0 ? <>
                    <button className="ghost sm" onClick={() => onFindingStatus(f.id, "Accepted risk")} title="Known and accepted — stop counting it">Accept</button>
                    <button className="ghost sm" onClick={() => onFindingStatus(f.id, "Ignored")} title="Not relevant — stop counting it">Ignore</button>
                  </> : <button className="ghost sm" onClick={() => onFindingStatus(f.id, "Open")}>Reopen</button>}
                </div>}
              </div>
              {g !== 2 && (() => { const fg = fixGuide(f, r); return (
                <div className="fixguide"><Badge tone={fg.tone}>{fg.label}</Badge>{fg.safe && <Badge tone="ok">{fg.privacy === "safe" ? "Safe to make private" : "Safe — no effect on live"}</Badge>}{fg.privacy === "not-safe" && <Badge tone="danger">Not safe to make private yet</Badge>}
                  <p className="small"><b>Effect:</b> {fg.effect}</p><p className="small"><b>How to fix:</b> {fg.steps}</p>{fg.note && <p className="small muted">{fg.note}</p>}</div>); })()}
              {f.detail && <p className="pre">{f.detail}</p>}
            </div>
          );
        })}
      </Fold>}

      <FilesCard r={r} notify={notify} onUpdate={onUpdate} />

      {r.notes && <Fold id="Notes" className="card"><h3>Notes</h3><p className="pre">{r.notes}</p></Fold>}
      <p className="muted tiny meta-foot">Created {new Date(r.createdAt).toLocaleString()} · Updated {new Date(r.updatedAt).toLocaleString()}</p>
    </div>
    </FoldCtx.Provider>
  );
}
