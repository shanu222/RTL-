import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { App as CapApp } from "@capacitor/app";
import * as vault from "@rb/vault.js";
import { groupOf, platformOf, liveOn, isLive, playState, openFindings, sevRank, isAccount, uid } from "@rb/schema.js";
import { fixGuide } from "@rb/fixguide.js";
import { uploadFile, formatSize } from "@rb/files.js";
import { SERVER_KEY, getServer } from "./boot.js";

const SEV_TONE = { Critical: "danger", High: "danger", Medium: "warn", Low: "info", Info: "neutral" };
const Badge = ({ tone = "neutral", children }) => <span className={`badge ${tone}`}>{children}</span>;

// The standard process Claude follows for each kind of job (shown before you send a command).
const SECTIONS = {
  app: { title: "App Development", icon: "▣", steps: ["Create the GitHub repo (private)", "Plan screens and data; set up the project", "Build the app and its backend", "Deploy web + backend (Vercel / Railway), set variables", "Build the Android app (AAB)", "Upload to Play Console — submit only when you say so"], placeholder: "e.g. Build a prayer-times app with Urdu UI and AdMob" },
  web: { title: "Web Development", icon: "◐", steps: ["Create the GitHub repo (private)", "Build the site / web app", "Deploy on Vercel (free *.vercel.app address — no domain purchase unless you say so)", "Set environment variables", "Check the live site and report the link"], placeholder: "e.g. Landing page for ShopWalk360 with a contact form" },
  maintenance: { title: "Maintenance", icon: "⚙", steps: ["Open the project's repo and records", "Find the cause", "Fix only what can't break the live web app or the Play app", "Test the build, push, check the redeploy", "Report what changed and anything that needs an app update"], placeholder: "e.g. Fix the login error on Spendly web" },
  video: { title: "Video", icon: "▶", steps: ["Write the script and prompts", "Ask you which tool to use (from the ones you have access to)", "Generate the clips with that tool (one account)", "Edit: cut, voice-over, music, captions", "Upload to Google Drive and send you the link"], placeholder: "e.g. 30-second promo for NET360 in Urdu" },
};

// The team: each agent is Claude working through the PC runner, shown as a team member with its own job.
const AGENTS = [
  { id: "app", name: "Zara", role: "App Developer", color: "#22c55e", section: "app", hello: "Ready to build. Tell me the app idea and I'll take it from repo to Play Console." },
  { id: "web", name: "Bilal", role: "Web Developer", color: "#38bdf8", section: "web", hello: "Give me the site you need — I'll build it and put it live on Vercel. I also move projects to new domains." },
  { id: "maint", name: "Hamza", role: "Maintenance Engineer", color: "#f59e0b", section: "maintenance", hello: "I watch every project after each sync and fix what's safe to fix." },
  { id: "video", name: "Ayesha", role: "Video Producer", color: "#f472b6", section: "video", hello: "Tell me the topic — script, clips, edit, and a Drive link at the end." },
  { id: "social", name: "Sana", role: "Social Media Manager", color: "#a78bfa", section: "social", hello: "I prepare posts and upload them to your pages — I always ask before anything goes public." },
  { id: "office", name: "Usman", role: "NDMA Office Assistant", color: "#fb923c", section: "office", hello: "Give me your everyday office work — slides, letters, summaries. I'll send the file to the email or WhatsApp you choose." },
];
SECTIONS.domain = { title: "Domain change", icon: "◎", steps: ["Check the project's current address and where it runs", "New domain: show you the price first — buy only after your yes; or use the domain you already bought", "Add it to the Vercel project and set DNS (Namecheap API, or give you the exact records)", "Wait until the site opens on the new address with HTTPS", "Check everything tied to the old address: Resend sender, Google/Firebase sign-in domains, APP_URL / CORS variables, Play listing privacy link, AdSense, Search Console", "Fix what it can, and list what you need to do"], placeholder: "e.g. Move Spendly to spendly.pk (already bought)" };
SECTIONS.office = { title: "NDMA Office Work", icon: "▤", steps: ["Read your instructions and any file you attach", "Make the document / slides / summary", "Check it once more", "Send it to the email or WhatsApp number you choose", "Report here with the file name"], placeholder: "e.g. Make 6 slides on Vision 2027 flood measures for Monday's seminar" };
SECTIONS.social = { title: "Social Media", icon: "✉", steps: ["Take the finished video / post from the team or your Drive", "Write the caption and hashtags", "Open the page in your PC browser (already signed in)", "Show you the post — publish only after your yes", "Report the link"], placeholder: "e.g. Post Ayesha's NET360 video on Instagram and Facebook" };
const agentOf = (section) => (section === "domain" ? AGENTS[1] : AGENTS.find((a) => a.section === section) || AGENTS[2]);
function updateFrom(agent, items) {
  const mine = items.filter((q) => (q.agent || agentOf(q.section).id) === agent.id);
  if (!mine.length) return `Salam! I'm ${agent.name}, your ${agent.role}. No jobs with me right now. ${agent.hello}`;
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
    ["pointerdown", "keydown", "scroll", "touchstart"].forEach((e) => window.addEventListener(e, reset, { passive: true }));
    return () => { clearTimeout(t); sub.then((s) => s.remove()).catch(() => {}); ["pointerdown", "keydown", "scroll", "touchstart"].forEach((e) => window.removeEventListener(e, reset)); };
  }, [phase, book?.settings?.commandCenter?.autoLock, lock]);

  async function persist(next) {
    try { await vault.save(next); setBook(next); return true; }
    catch (e) {
      if (e.status === 401) { lock("Session ended — unlock again."); return false; }
      if (e.status === 409) { const fresh = await vault.reload(); setBook(fresh); notify("Updated on another device — reloaded. Try again."); return false; }
      notify(e.message); return false;
    }
  }
  const cc = book?.settings?.commandCenter || {};
  const setCC = (patch) => persist({ ...bookRef.current, settings: { ...bookRef.current.settings, commandCenter: { ...(bookRef.current.settings.commandCenter || {}), ...patch } } });
  const queueCommand = async (section, text, extra = {}) => {
    const item = { id: uid(), section, agent: agentOf(section).id, text, status: "Waiting for PC runner", createdAt: new Date().toISOString(), ...extra };
    if (await setCC({ queue: [item, ...(cc.queue || [])].slice(0, 200) })) notify("Command saved. The PC runner picks it up when your PC is on.");
  };

  if (phase === "setup") return <Setup onSave={(u) => { try { localStorage.setItem(SERVER_KEY, u); } catch {} globalThis.RTL_API_BASE = u; setServerState(u); location.reload(); }} />;
  if (phase === "locked") return <Lock server={server} onChangeServer={() => setPhase("setup")} onOpen={(b) => { setBook(b); setPhase("open"); }} />;

  return (
    <div className="shell">
      <header className="top"><div><b>RTL Command Center</b><small>Resilience Technologies Labs</small></div><button className="ghost sm" onClick={() => lock()}>Lock</button></header>
      <main className="body">
        {tab === "home" && <Home book={book} cc={cc} go={setTab} />}
        {tab === "maint" && <Maintenance book={book} persist={persist} queue={queueCommand} />}
        {tab === "cmd" && <Team cc={cc} queue={queueCommand} setCC={setCC} />}
        {tab === "upd" && <Updates book={book} cc={cc} queue={queueCommand} />}
        {tab === "set" && <Settings cc={cc} setCC={setCC} server={server} onChangeServer={() => { lock(); setPhase("setup"); }} notify={notify} />}
      </main>
      <nav className="tabs">
        {[["home", "⌂", "Command"], ["cmd", "✦", "Team"], ["maint", "⚙", "Maintenance"], ["upd", "◷", "Updates"], ["set", "≡", "Settings"]].map(([k, i, l]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}><span>{i}</span>{l}</button>
        ))}
      </nav>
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
  const [user, setUser] = useState(""), [code, setCode] = useState(""), [totp, setTotp] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  async function go(e) {
    e.preventDefault(); setBusy(true); setErr("");
    try { const b = await vault.unlock({ user: user.trim(), password: code, totp: totp.trim() }); setCode(""); onOpen(b); }
    catch (ex) { setErr(ex.status === 401 || ex.status === 400 ? "Wrong name, secret code or 2FA code." : /fetch/i.test(ex.message || "") ? "Can't reach the server — check the address and your internet." : ex.message); }
    finally { setBusy(false); }
  }
  return (
    <div className="center"><form className="card lockcard" onSubmit={go} autoComplete="off">
      <div className="logo">◆</div><h1>RTL Command Center</h1>
      <p className="muted">Your secret code unlocks everything on this phone only. It is never stored or sent — the server only gets a proof derived from it.</p>
      <input value={user} onChange={(e) => setUser(e.target.value)} placeholder="Record Book username" autoCapitalize="off" autoCorrect="off" />
      <input type="password" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Secret code (master password)" />
      <input value={totp} onChange={(e) => setTotp(e.target.value)} placeholder="2FA code (if turned on)" inputMode="numeric" maxLength={8} />
      {err && <p className="error">{err}</p>}
      <button className="primary" disabled={busy || !user || !code}>{busy ? "Unlocking…" : "Unlock"}</button>
      <button type="button" className="link" onClick={onChangeServer}>Server: {server.replace(/^https:\/\//, "")}</button>
    </form></div>
  );
}

function Home({ book, cc, go }) {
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
      <section className="hero"><h2>Command Center</h2><p>{lastSync ? `Last sync ${new Date(lastSync).toLocaleString()}` : "Run Sync in the Record Book to load live data."}</p></section>
      <div className="tiles">{tiles.map(([l, n, t]) => <div key={l} className={`tile ${t}`}><b>{n}</b><span>{l}</span></div>)}</div>
      <h3 className="sec">Your team</h3>
      <div className="team-strip">{AGENTS.map((a) => { const busy = (cc.queue || []).some((q) => (q.agent || agentOf(q.section).id) === a.id && q.status === "Running"); const awake = (cc.awake || []).includes(a.id); return (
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
        <button className="primary sm" disabled={!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(dom)} onClick={() => { queue("domain", `Move ${r.name} to ${dom}${bought ? " (already bought)" : " (buy it — show me the price first)"}`, { recordId: r.id, domain: dom, purchase: !bought }); setEdit(null); setDom(""); }}>Give Bilal this job</button>
      </div>}</div>
      {edit !== r.id && <button className="ghost xs" onClick={() => { setEdit(r.id); setDom(""); }}>Change</button>}</div>));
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

function Settings({ cc, setCC, server, onChangeServer, notify }) {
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
        <label>Claude API key {cc.anthropicKey ? <Badge tone="ok">saved ••••{cc.anthropicKey.slice(-4)}</Badge> : <Badge tone="warn">not set</Badge>}
          <input type="password" value={f.anthropicKey} onChange={upd("anthropicKey")} placeholder="Paste a new key to replace" autoComplete="off" /></label>
        <p className="muted small">Kept only inside your encrypted Record Book vault. The PC runner reads it after you unlock.</p>
        <b>Dashboards</b>
        <label>Digital Performance 360 link<input value={f.dp360Url} onChange={upd("dp360Url")} placeholder="https://…" inputMode="url" /></label>
        <label>Growth Desk link<input value={f.growthDeskUrl} onChange={upd("growthDeskUrl")} placeholder="https://…" inputMode="url" /></label>
        <b>Security</b>
        <label>Auto-lock after (minutes)<input type="number" min={1} max={30} value={f.autoLock} onChange={upd("autoLock")} /></label>
        <button className="primary wide" onClick={save}>Save</button>
        {cc.anthropicKey && <button className="ghost wide danger" onClick={() => setCC({ anthropicKey: "" }).then((ok) => ok && notify("API key removed."))}>Remove API key</button>}
      </div>
      <div className="card"><b>Server</b><p className="muted small">{server}</p><button className="ghost sm" onClick={onChangeServer}>Change server</button>
        <p className="muted small">The app locks when you leave it or after the time above. Version 1.0.0</p></div>
    </>
  );
}

function Avatar({ a, state = "asleep", big }) {
  return <span className={`avatar ${state} ${big ? "big" : ""}`} style={{ "--c": a.color }}>{a.name[0]}<i /></span>;
}

function Team({ cc, queue, setCC }) {
  const [sel, setSel] = useState(null), [text, setText] = useState(""), [said, setSaid] = useState({});
  const [files, setFiles] = useState([]), [sendTo, setSendTo] = useState(""), [busy, setBusy] = useState("");
  const items = cc.queue || [], awake = cc.awake || [];
  const stateOf = (a) => (items.some((q) => (q.agent || agentOf(q.section).id) === a.id && q.status === "Running") ? "working" : awake.includes(a.id) ? "awake" : "asleep");
  const wake = (a) => setCC({ awake: [...new Set([...awake, a.id])] }).then((ok) => ok && setSaid({ ...said, [a.id]: `I'm up! ${a.hello}` }));
  const sleep = (a) => setCC({ awake: awake.filter((x) => x !== a.id) });
  if (sel) {
    const a = AGENTS.find((x) => x.id === sel), s = SECTIONS[a.section], st = stateOf(a);
    const mine = items.filter((q) => (q.agent || agentOf(q.section).id) === a.id);
    return (
      <>
        <button className="link back" onClick={() => setSel(null)}>‹ Team</button>
        <div className="agent-head"><Avatar a={a} state={st} big /><div><h2>{a.name}</h2><small>{a.role} · {st === "working" ? "Working" : st === "awake" ? "Awake" : "Sleeping"}</small></div></div>
        <div className="bubble" style={{ "--c": a.color }}>{said[a.id] || (st === "asleep" ? `Zzz… wake me up when you need me. (${a.role})` : updateFrom(a, items))}</div>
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
            try { for (const f of files) { setBusy(`Encrypting & uploading ${f.name}…`); metas.push(await uploadFile(f)); } }
            catch (ex) { setBusy(""); setSaid({ ...said, [a.id]: `I couldn't receive ${files.length > 1 ? "the files" : "the file"}: ${ex.message}` }); return; }
            setBusy("");
            await queue(a.section, job, { files: metas, sendTo: sendTo.trim() || undefined });
            if (!awake.includes(a.id)) setCC({ awake: [...awake, a.id] });
            setSaid({ ...said, [a.id]: `Got it — "${job}"${metas.length ? ` with ${metas.length} file${metas.length > 1 ? "s" : ""}` : ""}. I'll start as soon as your PC runner is online${sendTo.trim() ? ` and send the result to ${sendTo.trim()}` : ""}.` });
            setText(""); setFiles([]); setSendTo("");
          }}>Give {a.name} this job</button>
          <p className="muted small">Files are encrypted on this phone before upload; only your vault holds the key.</p>
          <p className="muted small">Publishing, payments, domain purchases and Play Store submit always wait for your yes.</p>
        </div>
        <h3 className="sec">{a.name}'s jobs <span className="count">{mine.length}</span></h3>
        {mine.map((c) => (
          <div key={c.id} className="row cmd"><Badge tone={c.status === "Done" ? "ok" : c.status === "Failed" ? "danger" : c.status === "Running" ? "info" : "warn"}>{c.status === "Waiting for PC runner" ? "Waiting" : c.status}</Badge>
            <div><small>{c.text}</small><small className="muted">{new Date(c.createdAt).toLocaleString()}{c.result ? ` · ${c.result}` : ""}</small></div>
            {c.status !== "Running" && <button className="ghost xs" onClick={() => setCC({ queue: items.filter((x) => x.id !== c.id) })}>✕</button>}
          </div>))}
      </>
    );
  }
  return (
    <>
      <h2 className="title">Your team</h2>
      <p className="muted small">Each team member is Claude doing one job through your PC. Wake them, give them work, and ask for an update any time.</p>
      <div className="team-grid">{AGENTS.map((a) => { const st = stateOf(a); const n = items.filter((q) => (q.agent || agentOf(q.section).id) === a.id && q.status !== "Done").length; return (
        <button key={a.id} className="card agent" onClick={() => setSel(a.id)} style={{ "--c": a.color }}>
          <Avatar a={a} state={st} big /><b>{a.name}</b><small>{a.role}</small>
          <span className={`state ${st}`}>{st === "working" ? "● Working" : st === "awake" ? "● Awake" : "◌ Sleeping"}</span>{n > 0 && <span className="jobs">{n} job{n > 1 ? "s" : ""}</span>}
        </button>); })}</div>
    </>
  );
}
