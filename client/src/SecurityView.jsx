import { Badge, sevTone } from "./ui.jsx";
import { SEVERITIES, openFindings, sevRank } from "./schema.js";

export default function SecurityView({ records, onOpen }) {
  const open = records.flatMap((r) => openFindings(r).map((f) => ({ r, f }))).sort((a, b) => sevRank(a.f.severity) - sevRank(b.f.severity));
  const counts = Object.fromEntries(SEVERITIES.map((s) => [s, open.filter((x) => x.f.severity === s).length]));
  const makePrivate = records.filter((r) => r.repo.url && r.repo.visibility === "Public" && r.repo.shouldBePrivate);
  const noAdminPw = records.filter((r) => r.admin.has && !r.admin.password);

  return (
    <div className="detail">
      <h1>Security overview</h1>
      <div className="stats">
        {SEVERITIES.map((s) => (
          <div key={s} className={`stat stat-${sevTone(s)}`}><b>{counts[s]}</b><span>{s}</span></div>
        ))}
        <div className="stat stat-warn"><b>{makePrivate.length}</b><span>Repos to make private</span></div>
      </div>

      <section className="card">
        <h3>Open findings</h3>
        {open.length ? open.map(({ r, f }) => (
          <button key={f.id} className="finding-row" onClick={() => onOpen(r.id)}>
            <Badge tone={sevTone(f.severity)}>{f.severity}</Badge>
            <span className="fr-name">{r.name}</span>
            <span className="fr-title">{f.title}</span>
            <Badge>{f.status}</Badge>
          </button>
        )) : <p className="muted">Nothing open. 🎉</p>}
      </section>

      <section className="card">
        <h3>Public repositories that should be private</h3>
        <p className="muted small">Making a repo private on GitHub does not break Vercel or Railway deploys — they keep access through the GitHub app connected to your account. Check each project's deploy still runs after switching.</p>
        {makePrivate.length ? makePrivate.map((r) => (
          <button key={r.id} className="finding-row" onClick={() => onOpen(r.id)}>
            <Badge tone="warn">Public</Badge><span className="fr-name">{r.name}</span><span className="fr-title">{r.repo.url}</span>
          </button>
        )) : <p className="muted">None.</p>}
      </section>

      {noAdminPw.length > 0 && (
        <section className="card">
          <h3>Admin panels without a saved password</h3>
          {noAdminPw.map((r) => (
            <button key={r.id} className="finding-row" onClick={() => onOpen(r.id)}>
              <Badge tone="info">Admin</Badge><span className="fr-name">{r.name}</span><span className="fr-title">{r.admin.url || "URL not recorded"}</span>
            </button>
          ))}
        </section>
      )}
    </div>
  );
}
