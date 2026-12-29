import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { App as CapApp } from "@capacitor/app";
import * as vault from "@rb/vault.js";
import { groupOf, platformOf, liveOn, isLive, playState, openFindings, sevRank, isAccount, uid } from "@rb/schema.js";
import { fixGuide } from "@rb/fixguide.js";
import { uploadFile, formatSize } from "@rb/files.js";
import { SERVER_KEY, USER_KEY, getServer, getUser } from "./boot.js";

const SEV_TONE = { Critical: "danger", High: "danger", Medium: "warn", Low: "info", Info: "neutral" };
const Badge = ({ tone = "neutral", children }) => <span className={`badge ${tone}`}>{children}</span>;

import { DEPTS, teamWith, agentById as agentByIdRaw, agentOfJob as agentOfJobRaw, checkScope } from "./team.js";
import SecureDocs from "./SecureDocs.jsx";
import Access, { accessItems } from "./Access.jsx";
import { Intro, VoiceStage } from "./Voice.jsx";
let CUSTOM = [];
const agentById = (id) => agentByIdRaw(id, CUSTOM), agentOfJob = (q) => agentOfJobRaw(q, CUSTOM);
const teamNow = () => teamWith(CUSTOM);

function updateFrom(agent, items) {
  const mine = items.filter((q) => agentOfJob(q).id === agent.id);
  if (!mine.length) return `Salam! I'm ${agent.name}, your ${agent.role}. No jobs with me right now. ${agent.hello || `Give me ${agent.role} work and I will take care of it.`}`;
  const run = mine.filter((q) => q.status === "Running"), wait = mine.filter((q) => q.status === "Waiting for PC runner"), done = mine.filter((q) => q.status === "Done"), fail = mine.filter((q) => q.status === "Failed");
  const parts = [`Salam! ${agent.name} here.`];
  if (run.length) parts.push(`I'm working on "${run[0].text}"${run[0].progress ? ` — ${run[0].progress}` : ""}.`);
  if (wait.length) parts.push(`${wait.length} job${wait.length > 1 ? "s are" : " is"} waiting — I start as soon as your PC is on and the runner is connected.`);
  if (done.length) parts.push(`Finished: "${done[0].text}"${done[0].result ? ` — ${done[0].result}` : ""}.`);
  if (fail.length) parts.push(`One job needs you: "${fail[0].text}"${fail[0].result ? ` (${fail[0].result})` : ""}.`);
  return parts.join(" ");
}

export default function App() {
  const [server, setServerState] = useState(getServer());
  const [phase, setPhase] = useState(server ? "locked" : "setup");
  const [book, setBook] = useState(null);
  const [tab, setTab] = useState("home");
  const [intro, setIntro] = useState(false), [voice, setVoice] = useState(false), [teamSel, setTeamSel] = useState(null);
  const [toast, setToast] = useState("");
  const bookRef = useRef(null); bookRef.current = book;
  const notify = useCallback((m) => { setToast(m); setTimeout(() => setToast((t) => (t === m ? "" : t)), 3500); }, []);

  const lock = useCallback(async (msg) => { try { await vault.lock(); } catch { vault.forget(); } setBook(null); setPhase("locked"); setTab("home"); if (msg) notify(msg); }, [notify]);

  // Lock when the app goes to the background and after inactivity: the decrypted copy never stays in memory.
  useEffect(() => {
    if (phase !== "open") return;
    const sub = CapApp.addListener("appStateChange", ({ isActive }) => { if (!isActive) lock(); });
    const mins = book?.settings?.commandCenter?.autoLock || 5;
    let t = setTimeout(() => lock("Locked after inactivity."), mins * 60000);
    const reset = () => { clearTimeout(t); t = setTimeout(() => lock("Locked after inactivity."), mins * 60000); };
    const EV = ["pointerdown", "keydown", "scroll", "touchstart", "cc-activity"]; // cc-activity: talking to the team counts as use
    EV.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    return () => { clearTimeout(t); sub.then((s) => s.remove()).catch(() => {}); EV.forEach((e) => window.removeEventListener(e, reset)); };
  }, [phase, book?.settings?.commandCenter?.autoLock, lock]);

  // Keep jobs, progress and the PC-online light fresh while the app is open.
  useEffect(() => {
    if (phase !== "open") return;
    const t = setInterval(async () => { try { const fresh = await vault.reload(); setBook(fresh); } catch {} }, 30000);
    return () => clearInterval(t);
  }, [phase]);

  async function persist(next) {
    try { await vault.save(next); setBook(next); return true; }
    catch (e) {
      if (e.status === 401) { lock("Session ended — unlock again."); return false; }
      if (e.status === 409) { const fresh = await vault.reload(); setBook(fresh); notify("Updated on another device — reloaded. Try again."); return false; }
      notify(e.message); return false;
    }
  }
  const cc = book?.settings?.commandCenter || {};
  CUSTOM = cc.customAgents || [];
  const setCC = (patch) => persist({ ...bookRef.current, settings: { ...bookRef.current.settings, commandCenter: { ...(bookRef.current.settings.commandCenter || {}), ...patch } } });
  const queueCommand = async (section, text, extra = {}) => {
    const item = { id: uid(), section, agent: agentById(section).id, text, status: "Waiting for PC runner", createdAt: new Date().toISOString(), ...extra };
    if (await setCC({ queue: [item, ...(cc.queue || [])].slice(0, 200) })) notify("Command saved. The PC runner picks it up when your PC is on.");
  };

  if (phase === "setup") return <Setup onSave={(u) => { try { localStorage.setItem(SERVER_KEY, u); } catch {} globalThis.RTL_API_BASE = u; setServerState(u); location.reload(); }} />;
  if (phase === "locked") return <Lock server={server} onChangeServer={() => setPhase("setup")} onOpen={(b) => { setBook(b); setPhase("open"); setIntro(true); }} />;
  const pcOnline = cc.runner?.lastSeen && Date.now() - new Date(cc.runner.lastSeen).getTime() < 6 * 60000;
  const summary = () => {
    const q = cc.queue || [], n = (s) => q.filter((x) => x.status === s).length, yes = n("Needs your yes");
    return `${pcOnline ? "Your PC runner is online." : "Your PC runner is offline, so no job can start until you turn it on."} ${n("Running")} job${n("Running") === 1 ? " is" : "s are"} running, ${n("Waiting for PC runner")} waiting${yes ? `, and ${yes} need${yes === 1 ? "s" : ""} your yes in the app` : ""}. Say a team member's name to talk to them.`;
  };
  const wakeAgent = (a) => { const aw = cc.awake || []; if (!aw.includes(a.id)) setCC({ awake: [...aw, a.id] }); };

  return (
    <div className="shell">
      {intro && <Intro team={teamNow()} greet={cc.voiceGreeting !== false} onDone={() => setIntro(false)} />}
      <VoiceStage open={voice} onClose={() => setVoice(false)} team={teamNow()} items={cc.queue || []} custom={CUSTOM} settings={cc}
        queue={(id, text) => queueCommand(id, text)} wake={wakeAgent} updateFrom={updateFrom} summary={summary}
        openAgent={(id) => { setTeamSel(id); setTab("cmd"); }}
        brainOnline={!!pcOnline}
        refresh={async () => { const fresh = await vault.reload(); setBook(fresh); const r = fresh.settings?.commandCenter?.runner; return !!(r?.lastSeen && Date.now() - new Date(r.lastSeen).getTime() < 6 * 60000); }}
        context={() => ({
          roster: teamNow().map((a) => `${a.id} | ${a.name} | ${a.role} | ${(a.steps || []).slice(0, 2).join("; ")}`).join("\n"),
          status: [pcOnline ? "PC runner: online" : "PC runner: offline",
            ...(cc.queue || []).slice(0, 12).map((q) => { const a = agentOfJob(q); return `${a?.name || "?"} (${a?.role || ""}): ${q.status} — ${String(q.text || "").slice(0, 120)}${q.progress ? ` [now: ${String(q.progress).slice(0, 80)}]` : ""}${q.result && q.status !== "Running" ? ` [result: ${String(q.result).slice(0, 100)}]` : ""}`; })].join("\n") || "No jobs yet.",
        })} />
      <header className="top"><div><b>RTL Command Center</b><small>Resilience Technologies Labs</small></div><button className="ghost sm" onClick={() => lock()}>Lock</button></header>
      <main className="body">
        {tab === "home" && <Home book={book} cc={cc} go={setTab} setCC={setCC} talk={() => setVoice(true)} />}
        {tab === "maint" && <Maintenance book={book} persist={persist} queue={queueCommand} />}
        {tab === "cmd" && <Team cc={cc} queue={queueCommand} setCC={setCC} sel={teamSel} setSel={setTeamSel} />}
        {tab === "upd" && <Updates book={book} cc={cc} queue={queueCommand} />}
        {tab === "docs" && <SecureDocs cc={cc} setCC={setCC} notify={notify} />}
        {tab === "access" && <Access book={book} setCC={setCC} />}
        {tab === "set" && <Settings goAccess={() => setTab("access")} cc={cc} setCC={setCC} server={server} onChangeServer={() => { lock(); setPhase("setup"); }} notify={notify} />}
      </main>
      <nav className="tabs">
        {[["home", "⌂", "Command"], ["cmd", "✦", "Team"], ["maint", "⚙", "Maintenance"], ["docs", "🔒", "Documents"], ["upd", "◷", "Updates"], ["set", "≡", "Settings"]].map(([k, i, l]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}><span>{i}</span>{l}</button>
        ))}
      </nav>
      {!voice && <button className="mic-fab" aria-label="Talk to your team" onClick={() => setVoice(true)}>🎙</button>}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function Setup({ onSave }) {
  const [u, setU] = useState(getServer() || "https://");
  const ok = /^https:\/\/[\w.-]+(:\d+)?\/?$/.test(u.trim());
  return (
    <div className="center"><div className="card lockcard">
      <div className="logo">◆</div><h1>RTL Command Center</h1>
      <p className="muted">Enter your Record Book server address (the Railway link). Only this address is saved on the phone.</p>
      <input value={u} onChange={(e) => setU(e.target.value)} placeholder="https://your-record-book.up.railway.app" autoCapitalize="off" autoCorrect="off" inputMode="url" />
      <button className="primary" disabled={!ok} onClick={() => onSave(u.trim().replace(/\/$/, ""))}>Save</button>
    </div></div>
  );
}

function Lock({ server, onOpen, onChangeServer }) {
  const saved = getUser();
  const [user, setUser] = useState(saved), [code, setCode] = useState(""), [totp, setTotp] = useState(""), [show2fa, setShow2fa] = useState(false);
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [editUser, setEditUser] = useState(!saved);
  async function go(e) {
    e.preventDefault(); setBusy(true); setErr("");
    try {
      const b = await vault.unlock({ user: user.trim(), password: code, totp: totp.trim() });
      try { localStorage.setItem(USER_KEY, user.trim()); } catch {}
      setCode(""); onOpen(b);
    } catch (ex) {
      const m = ex.message || "";
      if (/2fa|totp|authenticator|code required/i.test(m)) { setShow2fa(true); setErr("Enter the 6-digit code from your authenticator app."); }
      else setErr(ex.status === 401 || ex.status === 400 ? "Wrong secret code." : /fetch/i.test(m) ? "Can't reach the server — check your internet." : m);
    } finally { setBusy(false); }
  }
  return (
    <div className="center"><form className="card lockcard" onSubmit={go} autoComplete="off">
      <div className="logo">◆</div><h1>RTL Command Center</h1>
      <p className="muted">{editUser ? "First time on this phone: your Record Book username, then your secret code." : `Welcome back, ${saved}. Enter your secret code.`}</p>
      {editUser && <input value={user} onChange={(e) => setUser(e.target.value)} placeholder="Record Book username" autoCapitalize="off" autoCorrect="off" />}
      <input type="password" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Secret code" autoFocus={!editUser} />
      {show2fa && <input value={totp} onChange={(e) => setTotp(e.target.value)} placeholder="2FA code" inputMode="numeric" maxLength={8} />}
      {err && <p className="error">{err}</p>}
      <button className="primary" disabled={busy || !user || !code}>{busy ? "Unlocking…" : "Unlock"}</button>
      <div className="lock-links">
        {!show2fa && <button type="button" className="link" onClick={() => setShow2fa(true)}>I use a 2FA code</button>}
        {!editUser && <button type="button" className="link" onClick={() => setEditUser(true)}>Not {saved}?</button>}
        <button type="button" className="link" onClick={onChangeServer}>Server</button>
      </div>
    </form></div>
  );
}

function Home({ book, cc, go, setCC, talk }) {
  const pcOnline = cc.runner?.lastSeen && Date.now() - new Date(cc.runner.lastSeen).getTime() < 6 * 60000;
  const recs = book.records.filter((r) => !isAccount(r));
  const open = recs.flatMap((r) => openFindings(r).map((f) => ({ r, f })));
  const crit = open.filter(({ f }) => f.severity === "Critical" || f.severity === "High").length;
  const lastSync = recs.map((r) => r.sync?.lastSync).filter(Boolean).sort().pop();
  const pending = (cc.queue || []).filter((q) => q.status !== "Done").length;
  const tiles = [
    ["Live on web", recs.filter(isLive).length, "ok"], ["Live on Play", recs.filter((r) => playState(r)?.label === "Live on Play").length, "ok"],
    ["Critical / High issues", crit, crit ? "danger" : "ok"], ["Repo only", recs.filter((r) => groupOf(r) === "Repo only").length, "neutral"],
    ["Commands waiting", pending, pending ? "warn" : "neutral"], ["Projects", recs.length, "neutral"],
  ];
  return (
    <>
      <section className="hero"><h2>Command Center</h2><p>{lastSync ? `Last sync ${new Date(lastSync).toLocaleString()}` : "Run Sync in the Record Book to load live data."}</p>
        <p className={`pc ${pcOnline ? "on" : ""}`}>{pcOnline ? `● PC runner online (${cc.runner.host})` : "◌ PC runner offline — start it on your PC to run jobs"}</p>
        <button className="talk" onClick={talk}><span className="talk-mic">🎙</span><span><b>Talk to your team</b><small>Say a name: “Hira”, “Bilal aa jao”, or “Hamza, fix the Spendly issues”</small></span></button></section>
      {(() => { const a = accessItems(book), n = a.filter((i) => !i.ok).length; return n ? <button className="card setup-banner" onClick={() => go("access")}><b>Finish setup — {a.length - n}/{a.length} access ready</b><small>Give the team everything it needs once, so no job stops later.</small></button> : null; })()}
      <Approvals cc={cc} setCC={setCC} />
      <div className="tiles">{tiles.map(([l, n, t]) => <div key={l} className={`tile ${t}`}><b>{n}</b><span>{l}</span></div>)}</div>
      <h3 className="sec">Your team</h3>
      <div className="team-strip">{teamNow().filter((a) => a.lead || ["security", "social", "office", "domain"].includes(a.id)).map((a) => { const busy = (cc.queue || []).some((q) => agentOfJob(q).id === a.id && q.status === "Running"); const awake = (cc.awake || []).includes(a.id); return (
        <button key={a.id} className="mini-agent" onClick={() => go("cmd")}><Avatar a={a} state={busy ? "working" : awake ? "awake" : "asleep"} /><b>{a.name}</b><small>{a.role}</small></button>); })}</div>
      {open.length > 0 && <><h3 className="sec">Top issues</h3>
        {open.sort((a, b) => sevRank(a.f.severity) - sevRank(b.f.severity)).slice(0, 5).map(({ r, f }) => (
          <div key={f.id} className="row"><Badge tone={SEV_TONE[f.severity]}>{f.severity}</Badge><div><b>{r.name}</b><small>{f.title}</small></div></div>
        ))}<button className="ghost wide" onClick={() => go("maint")}>All issues</button></>}
    </>
  );
}

function Maintenance({ book, persist, queue }) {
  const [q, setQ] = useState(""), [open, setOpen] = useState(null);
  const items = useMemo(() => book.records.filter((r) => !isAccount(r)).flatMap((r) => openFindings(r).map((f) => ({ r, f })))
    .filter(({ r, f }) => !q || `${r.name} ${f.title}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => sevRank(a.f.severity) - sevRank(b.f.severity)), [book, q]);
  async function setStatus(r, f, status) {
    const at = new Date().toISOString();
    const next = { ...book, records: book.records.map((x) => (x.id !== r.id ? x : { ...x, updatedAt: at, findings: x.findings.map((y) => (y.id === f.id ? { ...y, status, decidedAt: at } : y)) })) };
    await persist(next);
  }
  return (
    <>
      <h2 className="title">Maintenance <span className="count">{items.length} open</span></h2>
      <p className="muted small">Issues found by the Record Book's sync and code scans, with how each is fixed and what that does to the live web app and the Play app.</p>
      <input className="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search project or issue" />
      {items.map(({ r, f }) => { const g = fixGuide(f, r); const isOpen = open === f.id; return (
        <div key={f.id} className="card issue">
          <button className="issue-head" onClick={() => setOpen(isOpen ? null : f.id)}>
            <Badge tone={SEV_TONE[f.severity]}>{f.severity}</Badge><div><b>{r.name}</b><small>{f.title}</small></div><span className="chev">{isOpen ? "▾" : "▸"}</span>
          </button>
          {isOpen && <div className="issue-body">
            <div className="badges"><Badge tone={g.tone}>{g.label}</Badge>{g.safe && <Badge tone="ok">Safe — no effect on live</Badge>}</div>
            <p><b>Effect:</b> {g.effect}</p><p><b>How to fix:</b> {g.steps}</p>{g.note && <p className="muted">{g.note}</p>}
            <div className="actions">
              <button className="primary sm" onClick={() => queue("maintenance", `Fix on ${r.name}: ${f.title}`, { recordId: r.id, findingId: f.id, safeOnly: true })}>Ask Claude to fix</button>
              <button className="ghost sm" onClick={() => setStatus(r, f, "Accepted risk")}>Accept</button>
              <button className="ghost sm" onClick={() => setStatus(r, f, "Ignored")}>Ignore</button>
            </div>
          </div>}
        </div>); })}
      {!items.length && <p className="muted center-t">No open issues.</p>}
    </>
  );
}

function DomainList({ book, queue }) {
  const [edit, setEdit] = useState(null), [dom, setDom] = useState(""), [bought, setBought] = useState(true);
  const recs = book.records.filter((r) => !isAccount(r) && (r.frontend.url || r.domains || r.sync?.vercel?.length)).sort((a, b) => a.name.localeCompare(b.name));
  const addr = (r) => (r.domains || r.frontend.url || "").replace(/^https?:\/\//, "").split(/[,/]/)[0] || "—";
  return recs.map((r) => (
    <div key={r.id} className="row dom"><div className="grow"><b>{r.name}</b><small>{addr(r)}{/vercel\.app|railway\.app/.test(addr(r)) ? " · free address" : ""}</small>
      {edit === r.id && <div className="dom-edit">
        <input value={dom} onChange={(e) => setDom(e.target.value.trim().toLowerCase())} placeholder="new domain, e.g. spendly.pk" autoCapitalize="off" />
        <label className="chk"><input type="checkbox" checked={bought} onChange={(e) => setBought(e.target.checked)} /> I already bought it</label>
        <button className="primary sm" disabled={!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(dom)} onClick={() => { queue("domain", `Move ${r.name} to ${dom}${bought ? " (already bought)" : " (buy it — show me the price first)"}`, { recordId: r.id, domain: dom, purchase: !bought }); setEdit(null); setDom(""); }}>Give Kamran this job</button>
      </div>}</div>
      {edit !== r.id && <button className="ghost xs" onClick={() => { setEdit(r.id); setDom(""); }}>Change</button>}</div>));
}

// Jobs waiting for your yes (purchases, publishing, submitting, sending, deleting…).
function Approvals({ cc, setCC }) {
  const list = (cc.queue || []).filter((q) => q.status === "Needs your yes");
  if (!list.length) return null;
  const answer = (q, a) => setCC({ queue: (cc.queue || []).map((x) => (x.id === q.id ? { ...x, approval: { answer: a, at: new Date().toISOString() } } : x)) });
  return list.map((q) => { const ag = agentOfJob(q); return (
    <div key={q.id} className="card approve" style={{ "--c": ag.color }}>
      <div className="row-h"><Avatar a={ag} state="working" /><div><b>{ag.name} needs your yes</b><small>{ag.role}</small></div></div>
      <p>{q.question}</p><p className="muted small">Job: {q.text}</p>
      <div className="actions">{q.approval ? <Badge tone="info">Answer sent: {q.approval.answer}</Badge> : <>
        <button className="primary sm" onClick={() => answer(q, "yes")}>Yes, do it</button>
        <button className="ghost sm danger" onClick={() => answer(q, "no")}>No</button></>}</div>
    </div>); });
}

function AddMember({ cc, setCC }) {
  const [open, setOpen] = useState(false), [f, setF] = useState({ name: "", role: "", keywords: "" });
  if (!open) return <button className="ghost wide" onClick={() => setOpen(true)}>＋ Add a team member</button>;
  const ok = f.name.trim() && f.role.trim().length > 3;
  return (
    <div className="card form"><b>New team member</b>
      <label>Name<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Tariq" /></label>
      <label>Job (one job only)<input value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} placeholder="e.g. Tax Filing Assistant" /></label>
      <label>Words that describe their work<input value={f.keywords} onChange={(e) => setF({ ...f, keywords: e.target.value })} placeholder="e.g. tax, fbr, return, wealth statement" /></label>
      <div className="actions"><button className="primary sm" disabled={!ok} onClick={() => setCC({ customAgents: [...(cc.customAgents || []), { id: `c-${uid().slice(0, 8)}`, name: f.name.trim(), role: f.role.trim(), keywords: f.keywords.trim() }] }).then((s) => s && (setOpen(false), setF({ name: "", role: "", keywords: "" })))}>Add</button>
        <button className="ghost sm" onClick={() => setOpen(false)}>Cancel</button></div>
    </div>
  );
}

function Updates({ book, cc, queue }) {
  const apps = book.records.filter((r) => r.sync?.play);
  const web = book.records.filter((r) => !isAccount(r) && isLive(r));
  const pct = (x) => (x == null ? "—" : `${(x * 100).toFixed(2)}%`);
  return (
    <>
      <h2 className="title">Updates</h2>
      <div className="card links">
        <b>Company dashboards</b>
        <p className="muted small">Revenue, AdMob and analytics live in Digital Performance 360; intern activity lives in Growth Desk. Add their links in Settings to open them from here.</p>
        <div className="actions">
          <a className={`ghost sm ${cc.dp360Url ? "" : "disabled"}`} href={cc.dp360Url || undefined} target="_blank" rel="noreferrer">Digital Performance 360</a>
          <a className={`ghost sm ${cc.growthDeskUrl ? "" : "disabled"}`} href={cc.growthDeskUrl || undefined} target="_blank" rel="noreferrer">Growth Desk</a>
        </div>
      </div>
      <h3 className="sec">Google Play <span className="count">{apps.length}</span></h3>
      {apps.map((r) => { const p = r.sync.play, ps = playState(r); return (
        <div key={r.id} className="row"><div className="grow"><b>{r.name}</b><small>Crash {pct(p.crash?.userPerceived)} · ANR {pct(p.anr?.userPerceived)} · Users/day {p.crash?.users != null ? Math.round(p.crash.users) : "—"} · Rating {p.reviews?.avg ? p.reviews.avg.toFixed(1) + "★" : "—"}</small></div>
          {ps && <Badge tone={ps.tone}>{ps.label}</Badge>}</div>); })}
      {!apps.length && <p className="muted small">Run Sync in the Record Book to load Play data.</p>}
      <h3 className="sec">Domains</h3>
      <DomainList book={book} queue={queue} />
      <h3 className="sec">Live websites <span className="count">{web.length}</span></h3>
      {web.map((r) => <div key={r.id} className="row"><div className="grow"><b>{r.name}</b><small>{platformOf(r)} · on {liveOn(r).join(", ")}</small></div>{r.frontend.url && <a className="ghost xs" href={r.frontend.url} target="_blank" rel="noreferrer">Open</a>}</div>)}
    </>
  );
}

// This month: what plan jobs would have cost on the API (the SDK reports an API-price figure for every job)
// vs what API jobs really cost, against the plan's monthly price, so the cheaper way is clear.
function CostCompare({ cc, setCC, notify }) {
  const m = new Date().toISOString().slice(0, 7);
  const jobs = (cc.queue || []).filter((q) => q.finishedAt?.startsWith(m) && q.costUsd);
  const sum = (mode) => jobs.filter((q) => (q.claudeMode || "api") === mode).reduce((a, q) => a + q.costUsd, 0);
  const planV = sum("plan"), apiV = sum("api"), total = planV + apiV, fee = Number(cc.planMonthlyUsd || 18);
  const nPlan = jobs.filter((q) => q.claudeMode === "plan").length, nApi = jobs.length - nPlan;
  const verdict = !jobs.length ? "No finished jobs this month yet — the comparison appears after the first jobs."
    : total > fee ? `If all ${jobs.length} jobs ran on the API they would cost about $${total.toFixed(2)} — more than your plan ($${fee}). Claude Code (plan) is cheaper for you.`
    : `All ${jobs.length} jobs together are worth about $${total.toFixed(2)} at API prices — less than your plan ($${fee}). For this little work the API alone would be cheaper.`;
  return (
    <div className="card">
      <b>Cost comparison — {m}</b>
      <p className="small">Plan jobs: {nPlan} (would cost ${planV.toFixed(2)} on the API) · API jobs: {nApi} (charged ${apiV.toFixed(2)})</p>
      <p className="small">{verdict}</p>
      <label className="small">My Claude plan per month (USD)
        <input type="number" defaultValue={fee} onBlur={(e) => Number(e.target.value) > 0 && setCC({ planMonthlyUsd: Number(e.target.value) }).then((ok) => ok && notify("Saved."))} /></label>
      <p className="muted small">API figures are estimates from Claude's own price count. Plan usage also uses your plan's limits.</p>
    </div>
  );
}

function Settings({ cc, setCC, server, onChangeServer, notify, goAccess }) {
  const [f, setF] = useState({ claudeAccount: cc.claudeAccount || "", anthropicKey: "", dp360Url: cc.dp360Url || "", growthDeskUrl: cc.growthDeskUrl || "", autoLock: cc.autoLock || 5 });
  const upd = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save() {
    const patch = { claudeAccount: f.claudeAccount.trim(), dp360Url: f.dp360Url.trim(), growthDeskUrl: f.growthDeskUrl.trim(), autoLock: Math.min(30, Math.max(1, Number(f.autoLock) || 5)) };
    if (f.anthropicKey.trim()) patch.anthropicKey = f.anthropicKey.trim();
    if (await setCC(patch)) { setF({ ...f, anthropicKey: "" }); notify("Saved (encrypted in your vault)."); }
  }
  return (
    <>
      <h2 className="title">Settings</h2>
      <div className="card form">
        <b>Claude</b>
        <label>Account name (label)<input value={f.claudeAccount} onChange={upd("claudeAccount")} placeholder="e.g. RTL main" /></label>
        <label>Which Claude should the team use?
          <select value={cc.claudeMode || "auto"} onChange={(e) => setCC({ claudeMode: e.target.value }).then((ok) => ok && notify("Saved."))}>
            <option value="auto">Auto — my plan first, API key as backup</option>
            <option value="plan">Claude Code — my plan (no extra bill)</option>
            <option value="api">API key — pay per use</option>
          </select></label>
        <p className="small">{cc.runner?.claude === "plan" ? <Badge tone="ok">PC logged in to your Claude plan</Badge> : <Badge tone="warn">PC not logged in — run "Log in to Claude.bat"</Badge>}</p>
        <CostCompare cc={cc} setCC={setCC} notify={notify} />
        <label>Claude API key {cc.anthropicKey ? <Badge tone="ok">saved ••••{cc.anthropicKey.slice(-4)}</Badge> : <Badge tone="warn">not set</Badge>}
          <input type="password" value={f.anthropicKey} onChange={upd("anthropicKey")} placeholder="Paste a new key to replace" autoComplete="off" /></label>
        <p className="muted small">Kept only inside your encrypted Record Book vault. The PC runner reads it after you unlock.</p>
        <b>Voice</b>
        <label>I speak in
          <select value={cc.voiceLang || "ur-PK"} onChange={(e) => setCC({ voiceLang: e.target.value })}>
            <option value="ur-PK">Urdu (team answers in Urdu)</option>
            <option value="en-IN">English / Roman Urdu mix</option>
            <option value="hi-IN">Hindi</option>
            <option value="en-US">English (US)</option>
          </select></label>
        <label className="chk"><input type="checkbox" checked={cc.voiceGreeting !== false} onChange={(e) => setCC({ voiceGreeting: e.target.checked })} /> Say "Welcome back" when the app opens</label>
        <b>Dashboards</b>
        <label>Digital Performance 360 link<input value={f.dp360Url} onChange={upd("dp360Url")} placeholder="https://…" inputMode="url" /></label>
        <label>Growth Desk link<input value={f.growthDeskUrl} onChange={upd("growthDeskUrl")} placeholder="https://…" inputMode="url" /></label>
        <b>Security</b>
        <label>Auto-lock after (minutes)<input type="number" min={1} max={30} value={f.autoLock} onChange={upd("autoLock")} /></label>
        <button className="primary wide" onClick={save}>Save</button>
        {cc.anthropicKey && <button className="ghost wide danger" onClick={() => setCC({ anthropicKey: "" }).then((ok) => ok && notify("API key removed."))}>Remove API key</button>}
      </div>
      <button className="ghost wide" onClick={goAccess}>Access for the team</button>
      <div className="card"><b>Server</b><p className="muted small">{server}</p><button className="ghost sm" onClick={onChangeServer}>Change server</button>
        <p className="muted small">The app locks when you leave it or after the time above. Version 1.0.0</p></div>
    </>
  );
}

function Avatar({ a, state = "asleep", big }) {
  return <span className={`avatar ${state} ${big ? "big" : ""}`} style={{ "--c": a.color }}>{a.name[0]}<i /></span>;
}

function Team({ cc, queue, setCC, sel, setSel }) {
  const [text, setText] = useState(""), [said, setSaid] = useState({});
  const [files, setFiles] = useState([]), [sendTo, setSendTo] = useState(""), [busy, setBusy] = useState("");
  const items = cc.queue || [], awake = cc.awake || [];
  const stateOf = (a) => (items.some((q) => agentOfJob(q).id === a.id && q.status === "Running") ? "working" : awake.includes(a.id) ? "awake" : "asleep");
  const wake = (a) => setCC({ awake: [...new Set([...awake, a.id])] }).then((ok) => ok && setSaid({ ...said, [a.id]: `I am up! ${a.hello || `Ready for ${a.role} work.`}` }));
  const sleep = (a) => setCC({ awake: awake.filter((x) => x !== a.id) });
  if (sel) {
    const a = teamNow().find((x) => x.id === sel), s = a, st = stateOf(a);
    const mine = items.filter((q) => agentOfJob(q).id === a.id);
    return (
      <>
        <button className="link back" onClick={() => { setSel(null); setSaid({}); }}>‹ Team</button>
        <div className="agent-head"><Avatar a={a} state={st} big /><div><h2>{a.name}</h2><small>{a.role} · {st === "working" ? "Working" : st === "awake" ? "Awake" : "Sleeping"}</small></div>
          {a.custom && <button className="ghost xs" style={{ marginLeft: "auto" }} onClick={() => window.confirm(`Remove ${a.name} from the team?`) && setCC({ customAgents: (cc.customAgents || []).filter((x) => x.id !== a.id) }).then(() => setSel(null))}>Remove</button>}</div>
        <div className="bubble" style={{ "--c": a.color }}>{said[a.id] || (st === "asleep" ? `Zzz… wake me up when you need me. (${a.role})` : updateFrom(a, items))}</div>
        {said[`route-${a.id}`] && <div className="actions"><button className="primary sm" onClick={() => { const o = agentById(said[`route-${a.id}`]); setSaid({}); setSel(o.id); setText(text); }}>Give it to {agentById(said[`route-${a.id}`]).name}</button></div>}
        <div className="actions">
          {st === "asleep" ? <button className="primary sm" onClick={() => wake(a)}>Wake up {a.name}</button> : <button className="ghost sm" onClick={() => sleep(a)}>Let {a.name} rest</button>}
          <button className="ghost sm" onClick={() => setSaid({ ...said, [a.id]: updateFrom(a, items) })}>Give me an update</button>
        </div>
        <div className="card"><b>How {a.name} works</b><ol className="steps">{s.steps.map((x) => <li key={x}>{x}</li>)}</ol>
          <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={s.placeholder} />
          <label className="attach">＋ Attach files<input type="file" multiple hidden onChange={(e) => { setFiles([...files, ...e.target.files]); e.target.value = ""; }} /></label>
          {files.map((f, i) => <div key={i} className="file-chip">{f.name} <small>{formatSize(f.size)}</small><button className="link" onClick={() => setFiles(files.filter((_, j) => j !== i))}>✕</button></div>)}
          <input value={sendTo} onChange={(e) => setSendTo(e.target.value)} placeholder="Send the result to (email or WhatsApp number) — optional" />
          {busy && <p className="muted small">{busy}</p>}
          <button className="primary wide" disabled={text.trim().length < 5 || !!busy} onClick={async () => {
            const job = text.trim(); let metas = [];
            const sc = checkScope(a, job, CUSTOM);
            if (sc.other) { setSaid({ ...said, [a.id]: `Sorry, I only do ${a.role} work. This looks like a job for ${sc.other.name} (${sc.other.role}).`, [`route-${a.id}`]: sc.other.id }); return; }
            if (sc.none) { setSaid({ ...said, [a.id]: `Sorry, I only do ${a.role} work — and nobody in the team does this kind of job yet. Add a new team member for it (Team → Add a team member).` }); return; }
            try { for (const f of files) { setBusy(`Encrypting & uploading ${f.name}…`); metas.push(await uploadFile(f)); } }
            catch (ex) { setBusy(""); setSaid({ ...said, [a.id]: `I couldn't receive ${files.length > 1 ? "the files" : "the file"}: ${ex.message}` }); return; }
            setBusy("");
            await queue(a.id, job, { files: metas, sendTo: sendTo.trim() || undefined });
            if (!awake.includes(a.id)) setCC({ awake: [...awake, a.id] });
            setSaid({ ...said, [a.id]: `Got it — "${job}"${metas.length ? ` with ${metas.length} file${metas.length > 1 ? "s" : ""}` : ""}. I'll start as soon as your PC runner is online${sendTo.trim() ? ` and send the result to ${sendTo.trim()}` : ""}.` });
            setText(""); setFiles([]); setSendTo("");
          }}>Give {a.name} this job</button>
          <p className="muted small">Files are encrypted on this phone before upload; only your vault holds the key.</p>
          <p className="muted small">Publishing, payments, domain purchases and Play Store submit always wait for your yes.</p>
        </div>
        <Approvals cc={{ ...cc, queue: mine }} setCC={(p) => setCC({ queue: items.map((x) => p.queue.find((y) => y.id === x.id) || x) })} />
        <h3 className="sec">{a.name}'s jobs <span className="count">{mine.length}</span></h3>
        {mine.map((c) => (
          <div key={c.id} className="row cmd"><Badge tone={c.status === "Done" ? "ok" : c.status === "Failed" ? "danger" : c.status === "Running" ? "info" : "warn"}>{c.status === "Waiting for PC runner" ? "Waiting" : c.status}</Badge>
            <div><small>{c.text}</small><small className="muted">{new Date(c.createdAt).toLocaleString()}{c.costUsd ? (c.claudeMode === "plan" ? ` · plan (API value $${c.costUsd})` : ` · $${c.costUsd} API`) : ""}</small>{c.progress && <small>⏳ {c.progress}</small>}{c.result && <small>{c.result}</small>}{c.outputs?.length > 0 && <small>📎 {c.outputs.map((o) => o.name).join(", ")} — also in {c.workDir}\outputs on your PC</small>}</div>
            {c.status !== "Running" && <button className="ghost xs" onClick={() => setCC({ queue: items.filter((x) => x.id !== c.id) })}>✕</button>}
          </div>))}
      </>
    );
  }
  return (
    <>
      <h2 className="title">Your team</h2>
      <p className="muted small">{teamNow().length} team members, each with one job. Leads take a whole project and hand parts to their specialists. Every member is Claude working through your PC.</p>
      <AddMember cc={cc} setCC={setCC} />
      {DEPTS.map((d) => { const members = teamNow().filter((a) => a.dept === d.id); if (!members.length) return null; return (
        <div key={d.id} className="dept"><h3 className="sec">{d.title} <span className="count">{members.length}</span></h3>
          <div className="team-grid">{members.map((a) => { const st = stateOf(a); const n = items.filter((q) => agentOfJob(q).id === a.id && q.status !== "Done").length; return (
            <button key={a.id} className="card agent" onClick={() => setSel(a.id)} style={{ "--c": a.color }}>
              <Avatar a={a} state={st} big /><b>{a.name}</b><small>{a.role}{a.lead ? " · Lead" : ""}</small>
              <span className={`state ${st}`}>{st === "working" ? "● Working" : st === "awake" ? "● Awake" : "◌ Sleeping"}</span>{n > 0 && <span className="jobs">{n} job{n > 1 ? "s" : ""}</span>}
            </button>); })}</div></div>); })}
    </>
  );
}
