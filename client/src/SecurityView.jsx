import { fixGuide } from "./fixguide.js";
import { useEffect, useState } from "react";
import { api } from "./api.js";
import { Badge, sevTone, copyText } from "./ui.jsx";
import Icon from "./icons.jsx";
import { SEVERITIES, openFindings, mutedFindings, sevRank } from "./schema.js";
import { downloadReport } from "./report.js";
import { repoKey, openSecurityFindings, ensureMonitorKey } from "./security.js";
import { storageStatus } from "./files.js";

export default function SecurityView({ onFindingStatus, book, setBook, persist, notify, onOpen, runCheck, checking, checkLog }) {
  const records = book.records;
  const [mon, setMon] = useState(null);
  const [account, setAccount] = useState(null);
  const [files, setFiles] = useState(null);
  const refresh = () => {
    api("/api/monitor/status").then(setMon).catch(() => setMon(null));
    api("/api/account").then(setAccount).catch(() => {});
    storageStatus().then(setFiles).catch(() => setFiles({ enabled: false }));
  };
  useEffect(refresh, []);

  const open = records.flatMap((r) => openFindings(r).map((f) => ({ r, f }))).sort((a, b) => sevRank(a.f.severity) - sevRank(b.f.severity));
  const muted = records.flatMap((r) => mutedFindings(r).map((f) => ({ r, f }))).sort((a, b) => sevRank(a.f.severity) - sevRank(b.f.severity));
  const counts = Object.fromEntries(SEVERITIES.map((s) => [s, open.filter((x) => x.f.severity === s).length]));
  const publicRepos = records.filter((r) => r.repo.url && r.repo.visibility === "Public");
  const sync = book.settings.sync || {};
  const day = 86_400_000;
  const checks = [
    { ok: Boolean(account?.totpEnabled), label: "Two-factor sign-in", fix: "Settings" },
    { ok: Boolean(sync.github?.token && sync.lastRun && Date.now() - Date.parse(sync.lastRun) < 7 * day), label: "Sync up to date", fix: "Sync" },
    { ok: Boolean(mon?.configured?.githubToken && mon?.configured?.email && mon?.status?.lastOk && Date.now() - Date.parse(mon.status.lastOk) < 2 * day), label: "Daily monitoring", fix: "Railway variables" },
    { ok: Boolean(mon?.hasPubKey && book.settings.monitor?.privateKey), label: "Encrypted monitoring reports", fix: "Connect reports" },
    { ok: Boolean(files?.enabled), label: "Encrypted file storage", fix: "R2 variables" },
    { ok: publicRepos.length === 0, label: "All repositories private", fix: `${publicRepos.length} public` },
    { ok: counts.Critical === 0 && counts.High === 0, label: "No critical or high issues", fix: `${counts.Critical} critical, ${counts.High} high` },
    { ok: Boolean(book.settings.lastBackupAt && Date.now() - Date.parse(book.settings.lastBackupAt) < 30 * day), label: "Backup in the last 30 days", fix: "Settings" },
  ];
  const allGood = checks.every((c) => c.ok);
  // GitHub Pages stops on a private repo (free plan): those repos are left out of the commands and listed separately.
  const pagesRepos = publicRepos.filter((r) => r.sync?.github?.hasPages);
  const safeRepos = publicRepos.filter((r) => !r.sync?.github?.hasPages);
  const makePrivateScript = safeRepos.map((r) => `gh repo edit ${repoKey(r.repo.url)} --visibility private --accept-visibility-change-consequences`).join("\n");

  async function connectKey() {
    try {
      const next = await ensureMonitorKey(book);
      if (next && (await persist(next))) setBook(next);
      notify("Encrypted monitoring reports connected."); refresh();
    } catch (e) { notify(e.message); }
  }
  async function act(path, msg) { try { await api(path, { method: "POST" }); notify(msg); setTimeout(refresh, 1500); } catch (e) { notify(e.message); } }
  async function emailReport() {
    const list = openSecurityFindings(records).sort((a, b) => sevRank(a.severity) - sevRank(b.severity)).slice(0, 300)
      .map((f) => ({ repo: f.record, severity: f.severity, title: f.title, file: (/Where: (.*)/.exec(f.detail || "") || [])[1] || "", fix: (/Fix: (.*)/.exec(f.detail || "") || [])[1] || "" }));
    try { await api("/api/monitor/email-report", { method: "POST", body: { subject: `RTL security report — ${counts.Critical} critical, ${counts.High} high open`, scope: `${records.length} records checked.`, counts, findings: list } }); notify("Report e-mailed."); }
    catch (e) { notify(e.message); }
  }
  function download(includeSecrets) {
    if (includeSecrets && !window.confirm("This file will contain passwords and secret values in plain text. Continue?")) return;
    downloadReport(records, { title: "RTL full security and project report", includeSecrets });
  }

  return (
    <div className="detail">
      <h1>Security</h1>
      <section className={`card ${allGood ? "allgood" : ""}`}>
        <h3>{allGood ? "Everything is set up and secure" : "Setup checklist"} <span className="count">{checks.filter((c) => c.ok).length}/{checks.length}</span></h3>
        {checks.map((c) => <div key={c.label} className="check-row"><span className={`tick ${c.ok ? "on" : ""}`}>{c.ok && <Icon name="check" size={12} />}</span><span>{c.label}</span>{!c.ok && <span className="muted small">{c.fix}</span>}</div>)}
      </section>

      <div className="stats">
        {SEVERITIES.map((s) => <div key={s} className={`stat stat-${sevTone(s)}`}><b>{counts[s]}</b><span>{s}</span></div>)}
        <div className="stat stat-warn"><b>{publicRepos.length}</b><span>Public repos</span></div>
      </div>

      <section className="card">
        <h3>Security check {book.settings.lastSecurityCheck && <span className="count">Last run {new Date(book.settings.lastSecurityCheck).toLocaleString()}</span>}</h3>
        <div className="btnrow">
          <button className="primary" disabled={checking} onClick={() => runCheck()}><Icon name="scan" size={16} className={checking ? "spin" : ""} />{checking ? "Checking…" : "Run check"}</button>
          <button className="ghost" onClick={emailReport}><Icon name="mail" size={16} />Email report</button>
          <button className="ghost" onClick={() => download(false)}><Icon name="download" size={16} />Download report</button>
          <button className="ghost danger" onClick={() => download(true)}>Include secrets</button>
        </div>
        {checkLog.length > 0 && <div className="log">{checkLog.map((l, i) => <div key={i} className="small mono">{l}</div>)}</div>}
      </section>

      <section className="card">
        <h3>Monitoring {mon?.configured?.githubToken && mon?.configured?.email ? <Badge tone="ok">Active</Badge> : <Badge tone="warn">Not configured</Badge>}</h3>
        {mon && <>
          <div className="small muted">Daily at {String(mon.configured.hourPk).padStart(2, "0")}:00 PKT{mon.configured.email ? ` · Alerts to ${mon.configured.alertEmail}` : ""}</div>
          {mon.status && <div className="small">Last run: {mon.status.lastRun ? new Date(mon.status.lastRun).toLocaleString() : "never"}{mon.status.lastOk ? ` · ${mon.status.repos} repos · ${mon.status.counts?.Critical ?? 0} critical, ${mon.status.counts?.High ?? 0} high · ${mon.status.newCount ?? 0} new` : ""}{mon.status.lastError ? ` · error: ${mon.status.lastError}` : ""}{mon.running ? " · running now…" : ""}</div>}
          <div className="btnrow" style={{ marginTop: 10 }}>
            <button className="ghost" onClick={() => act("/api/monitor/test-email", "Test email sent.")} disabled={!mon.configured.email}>Test email</button>
            <button className="ghost" onClick={() => act("/api/monitor/run", "Monitoring started.")} disabled={!mon.configured.githubToken}>Run now</button>
            <button className="ghost" onClick={connectKey}>{mon.hasPubKey && book.settings.monitor?.privateKey ? "Reconnect reports" : "Connect reports"}</button>
          </div>
        </>}
      </section>

      {publicRepos.length > 0 && (
        <section className="card">
          <h3>Public repositories <span className="count">{publicRepos.length}</span></h3>
          <div className="priv-cols">
            <div>
              <h4><Badge tone="ok">Safe to make private</Badge> <span className="count">{safeRepos.length}</span></h4>
              <p className="muted small">Vercel and Railway keep deploying; Play apps are not affected.</p>
              <ul className="priv-list">{safeRepos.map((r) => <li key={r.id}><button className="linkish" onClick={() => onOpen(r.id)}>{r.name}</button> <small className="muted">{repoKey(r.repo.url)}</small></li>)}</ul>
            </div>
            <div>
              <h4><Badge tone="danger">Keep public for now — GitHub Pages</Badge> <span className="count">{pagesRepos.length}</span></h4>
              <p className="muted small">A site runs on GitHub Pages; on the free plan it stops when the repo is private. Move the site to Vercel first.</p>
              {pagesRepos.length ? <ul className="priv-list">{pagesRepos.map((r) => <li key={r.id}><button className="linkish" onClick={() => onOpen(r.id)}>{r.name}</button> <small className="muted">{repoKey(r.repo.url)}</small></li>)}</ul> : <p className="small muted">None found (run Sync after the update to check every repo).</p>}
            </div>
          </div>
          {safeRepos.length > 0 && <details><summary className="small">Commands to make the safe ones private (GitHub CLI)</summary><pre className="script">{makePrivateScript}</pre></details>}
          <button className="ghost sm" onClick={() => copyText(makePrivateScript, notify)}><Icon name="copy" size={14} />Copy commands</button>
        </section>
      )}

      <section className="card">
        <h3>Open findings <span className="count">{open.length}</span></h3>
        {open.length ? open.map(({ r, f }) => (
          <div key={f.id} className="finding-row" role="button" tabIndex={0} onClick={() => onOpen(r.id)} onKeyDown={(e) => e.key === "Enter" && onOpen(r.id)}>
            <Badge tone={sevTone(f.severity)}>{f.severity}</Badge><span className="fr-name">{r.name}</span><span className="fr-title">{f.title}</span>
            {f.autoId && <Badge>{f.autoId.startsWith("scan:") ? "Code" : f.autoId.startsWith("infra:") ? "Config" : "Auto"}</Badge>}
            {(() => { const fg = fixGuide(f, r); return <Badge tone={fg.tone} title={`${fg.effect} ${fg.steps}`}>{fg.label}</Badge>; })()}
            <span className="fr-actions" onClick={(e) => e.stopPropagation()}>
              <button className="ghost sm" onClick={() => onFindingStatus(r.id, f.id, "Accepted risk")} title="Known and accepted — stop counting it">Accept</button>
              <button className="ghost sm" onClick={() => onFindingStatus(r.id, f.id, "Ignored")} title="Not relevant — stop counting it">Ignore</button>
            </span>
          </div>
        )) : <p className="muted">No open findings.</p>}
      </section>

      {muted.length > 0 && (
        <section className="card">
          <details>
            <summary><b>Accepted and ignored</b> <span className="count">{muted.length}</span></summary>
            <p className="muted small">Kept on record and still re-checked. Not counted in totals, badges or e-mails.</p>
            {muted.map(({ r, f }) => (
              <div key={f.id} className="finding-row muted-f" role="button" tabIndex={0} onClick={() => onOpen(r.id)}>
                <Badge>{f.severity}</Badge><span className="fr-name">{r.name}</span><span className="fr-title">{f.title}</span>
                <Badge>{f.status === "Accepted risk" ? "Accepted" : "Ignored"}</Badge>
                <span className="fr-actions" onClick={(e) => e.stopPropagation()}><button className="ghost sm" onClick={() => onFindingStatus(r.id, f.id, "Open")}>Reopen</button></span>
              </div>
            ))}
          </details>
        </section>
      )}
    </div>
  );
}
