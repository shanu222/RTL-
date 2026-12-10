import { useEffect, useState } from "react";
import { api } from "./api.js";
import { Badge, sevTone, copyText } from "./ui.jsx";
import { SEVERITIES, openFindings, sevRank } from "./schema.js";
import { downloadReport } from "./report.js";
import { repoKey, openSecurityFindings, ensureMonitorKey } from "./security.js";
import { storageStatus } from "./files.js";

export default function SecurityView({ book, setBook, persist, notify, onOpen, runCheck, checking, checkLog }) {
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
  const counts = Object.fromEntries(SEVERITIES.map((s) => [s, open.filter((x) => x.f.severity === s).length]));
  const publicRepos = records.filter((r) => r.repo.url && r.repo.visibility === "Public");
  const sync = book.settings.sync || {};
  const day = 86_400_000;
  const checks = [
    { ok: Boolean(account?.totpEnabled), label: "Two-factor sign-in is on", fix: "Settings → Two-factor sign-in" },
    { ok: Boolean(sync.github?.token && sync.lastRun && Date.now() - Date.parse(sync.lastRun) < 7 * day), label: "Auto-sync connected and run in the last 7 days", fix: "Sync → add tokens → Save & sync now" },
    { ok: Boolean(mon?.configured?.githubToken && mon?.configured?.email && mon?.status?.lastOk && Date.now() - Date.parse(mon.status.lastOk) < 2 * day), label: "Daily monitoring + e-mail alerts active", fix: "Set MONITOR_GITHUB_TOKEN, RESEND_API_KEY, ALERT_EMAIL on Railway (see below)" },
    { ok: Boolean(mon?.hasPubKey && book.settings.monitor?.privateKey), label: "Monitoring results stored encrypted for this vault", fix: "Click “Connect encrypted reports” below" },
    { ok: Boolean(files?.enabled), label: "Encrypted file storage (Cloudflare R2) connected", fix: "R2_* variables on Railway" },
    { ok: publicRepos.length === 0, label: "All repositories private", fix: `${publicRepos.length} still public — see the list below` },
    { ok: counts.Critical === 0 && counts.High === 0, label: "No open critical or high issues", fix: `${counts.Critical} critical, ${counts.High} high open` },
    { ok: Boolean(book.settings.lastBackupAt && Date.now() - Date.parse(book.settings.lastBackupAt) < 30 * day), label: "Encrypted backup downloaded in the last 30 days", fix: "Settings → Download encrypted backup" },
  ];
  const allGood = checks.every((c) => c.ok);
  const makePrivateScript = publicRepos.map((r) => `gh repo edit ${repoKey(r.repo.url)} --visibility private --accept-visibility-change-consequences`).join("\n");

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
        <h3>{allGood ? "✅ Everything is set up and secure" : `Setup & security checklist — ${checks.filter((c) => c.ok).length}/${checks.length} done`}</h3>
        {checks.map((c) => <div key={c.label} className="check-row"><span>{c.ok ? "✅" : "⬜"}</span><span>{c.label}</span>{!c.ok && <span className="muted small">— {c.fix}</span>}</div>)}
      </section>

      <div className="stats">
        {SEVERITIES.map((s) => <div key={s} className={`stat stat-${sevTone(s)}`}><b>{counts[s]}</b><span>{s}</span></div>)}
        <div className="stat stat-warn"><b>{publicRepos.length}</b><span>Public repos</span></div>
      </div>

      <section className="card">
        <h3>Full security check</h3>
        <p className="muted small">Scans every repository from scratch (committed secrets and key files, unsafe code patterns, vulnerable npm packages, visibility) and checks the Vercel/Railway settings from the last sync (weak or exposed secrets, debug flags, failed deploys, reused secrets). Needs the GitHub token on the Sync page with <b>Contents: Read-only</b>.</p>
        <div className="btnrow">
          <button className="primary" disabled={checking} onClick={() => runCheck()}>{checking ? "Checking…" : "Run full security check"}</button>
          <button className="ghost" onClick={emailReport}>E-mail this report to me</button>
          <button className="ghost" onClick={() => download(false)}>Download full report</button>
          <button className="ghost danger" onClick={() => download(true)}>Download with secrets</button>
        </div>
        {checkLog.length > 0 && <div className="log">{checkLog.map((l, i) => <div key={i} className="small mono">{l}</div>)}</div>}
      </section>

      <section className="card">
        <h3>Daily monitoring & e-mail alerts {mon?.configured?.githubToken && mon?.configured?.email ? <Badge tone="ok">configured</Badge> : <Badge tone="warn">not configured</Badge>}</h3>
        {mon && <>
          <div className="small">GitHub read token on server: <b>{mon.configured.githubToken ? "yes" : "no"}</b> · E-mail: <b>{mon.configured.email ? `${mon.configured.alertEmail} via ${mon.configured.from}` : "no"}</b> · Runs daily at {String(mon.configured.hourPk).padStart(2, "0")}:00 (Pakistan)</div>
          {mon.status && <div className="small">Last run: {mon.status.lastRun ? new Date(mon.status.lastRun).toLocaleString() : "never"}{mon.status.lastOk ? ` · ${mon.status.repos} repos · ${mon.status.counts?.Critical ?? 0} critical, ${mon.status.counts?.High ?? 0} high · ${mon.status.newCount ?? 0} new` : ""}{mon.status.lastError ? ` · error: ${mon.status.lastError}` : ""}{mon.running ? " · running now…" : ""}</div>}
          <div className="btnrow" style={{ marginTop: 10 }}>
            <button className="ghost" onClick={() => act("/api/monitor/test-email", "Test e-mail sent — check your inbox (and spam).")} disabled={!mon.configured.email}>Send test e-mail</button>
            <button className="ghost" onClick={() => act("/api/monitor/run", "Monitoring run started — results e-mailed in a few minutes.")} disabled={!mon.configured.githubToken}>Run monitoring now</button>
            <button className="ghost" onClick={connectKey}>{mon.hasPubKey && book.settings.monitor?.privateKey ? "Reconnect encrypted reports" : "Connect encrypted reports"}</button>
          </div>
        </>}
      </section>

      {publicRepos.length > 0 && (
        <section className="card">
          <h3>Make repositories private ({publicRepos.length})</h3>
          <p className="muted small">Run this once on your computer with the GitHub CLI (<code>winget install GitHub.cli</code>, then <code>gh auth login</code>). Vercel, Railway and Cloudflare keep deploying private repos through their GitHub apps. Note: GitHub Actions minutes are limited (2,000/month free) on private repos.</p>
          <pre className="script">{makePrivateScript}</pre>
          <button className="ghost sm" onClick={() => copyText(makePrivateScript, notify)}>Copy commands</button>
        </section>
      )}

      <section className="card">
        <h3>Open findings ({open.length})</h3>
        {open.length ? open.map(({ r, f }) => (
          <button key={f.id} className="finding-row" onClick={() => onOpen(r.id)}>
            <Badge tone={sevTone(f.severity)}>{f.severity}</Badge><span className="fr-name">{r.name}</span><span className="fr-title">{f.title}</span>
            {f.autoId && <Badge>{f.autoId.startsWith("scan:") ? "code scan" : f.autoId.startsWith("infra:") ? "config" : "auto"}</Badge>}
          </button>
        )) : <p className="muted">Nothing open. 🎉</p>}
      </section>
    </div>
  );
}
