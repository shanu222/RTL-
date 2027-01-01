import { whereIs } from "./machines.js";
import { RecordCard } from "./Recorder.jsx";
import { Performance } from "./Performance.jsx";
import { perfOf, weekOf } from "./perf.js";
import { useEffect, useMemo, useState } from "react";
import { uploadFile, formatSize } from "@rb/files.js";
import { DESKS, BACKGROUND, EXPENSE_CATS, MAIL_TAGS, COST_CYCLES, COST_JOBS, DOC_ARRANGE, DOC_FETCH, APP_PREP, PLAY_CHECK, PLAY_FIX, expenseTotals, costTotals, money, deskById } from "./desks.js";
import { teamWith } from "./team.js";
import { rpc } from "./voice.js";
import { FileActions } from "./FileActions.jsx";
import Authenticator from "./Authenticator.jsx";
import AdminPanels from "./AdminPanel.jsx";
import { Linkify, copyText } from "./Chat.jsx";

const uid = () => globalThis.crypto.randomUUID();
const day = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "");
const when = (d) => (d ? new Date(d).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const left = (due) => { if (!/^\d{4}-\d{2}-\d{2}/.test(due || "")) return null; return Math.ceil((Date.parse(due) - Date.now()) / 86400000); };
const RUN = /Running|Waiting for PC runner|Needs your yes/;

// Every file we hold, for "give me my CV": filed documents, everything the team made, and the Record Book's uploads.
export function allFiles(book) {
  const cc = book.settings.commandCenter || {}, out = [];
  for (const [k, l] of Object.entries(cc.desk || {})) for (const d of l) for (const f of d.files || []) out.push({ ...f, label: d.title, group: d.org || deskById(k)?.title || "", at: d.at, rank: k === "docs" ? 2 : 1 });
  for (const c of cc.certs || []) if (c.file) out.push({ ...c.file, label: `Certificate ${c.name}`, group: c.title, at: c.at, rank: 1 });
  for (const l of cc.library || []) out.push({ ...l.meta, label: l.task, group: `Made by ${l.by}`, at: l.at, rank: 0 });
  for (const r of book.records || []) for (const f of r.attachments || []) out.push({ ...f, label: `${r.name} project file`, group: r.name, at: f.uploadedAt, rank: 0 });
  const seen = new Set(); return out.filter((f) => f.id && !seen.has(f.id) && seen.add(f.id));
}
const SKIP = new Set("the a an my our me give this that file document please latest updated new of for from pdf in مجھے میری میرا دے دو والی".split(" "));
export function findFiles(book, q) {
  const w = String(q).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((x) => x.length > 1 && !SKIP.has(x)); if (!w.length) return [];
  return allFiles(book).map((f) => { const n = f.name.toLowerCase(), t = `${n} ${f.label} ${f.group}`.toLowerCase(); return { f, s: w.reduce((a, x) => a + (new RegExp(`(^|[^\\p{L}])${x}`, "u").test(n) ? 3 : t.includes(x) ? 1 : 0), 0) + f.rank / 10, hit: w.filter((x) => t.includes(x)).length }; })
    .filter((x) => x.hit >= Math.ceil(w.length / 2)).sort((a, b) => b.s - a.s || String(b.f.at).localeCompare(String(a.f.at))).slice(0, 12).map((x) => x.f);
}

export default function Desks({ book, cc, setCC, queue, notify, talkTo, view, setView, goAccess }) {
  const team = teamWith(cc.customAgents || []), who = (id) => team.find((a) => a.id === id);
  const p = { book, cc, setCC, queue, notify, talkTo, goAccess, who, team, back: () => setView(null) };
  if (view === "mail") return <Mail {...p} />;
  if (view === "codes") return <Authenticator {...p} />;
  if (view === "admins") return <AdminPanels {...p} />;
  if (view === "money") return <Money {...p} />;
  if (view === "perf") return <Performance {...p} />;
  if (view === "costs") return <Costs {...p} />;
  if (view === "security") return <Security {...p} />;
  if (deskById(view)) return <DeskPage {...p} d={deskById(view)} key={view} />;
  const mails = Object.values(cc.mail || {}).flatMap((m) => m.items || []), urgent = mails.filter((m) => m.urgent && !m.doneAt).length, ex = expenseTotals(cc.expenses, new Date(), cc.moneyOff || []), co = costTotals(cc.costs), guard = cc.guard?.items || [];
  const tiles = [
    ["mail", "📬", "Mail", (cc.mailAccounts || []).length ? `${urgent ? `${urgent} urgent` : "Nothing urgent"} · ${(cc.mailAccounts || []).length} inboxes` : "Connect your inboxes", urgent],
    ["money", "💳", "My spending", `This month ${money(ex.month)}`, 0],
    ["costs", "🏢", "Company costs", (cc.costs || []).length ? `${money(co.month)} a month` : "Being collected", 0],
    ["perf", "🏅", "Performance", (() => { const r = perfOf(cc, weekOf(new Date())), n = r.reduce((x, y) => x + y.done, 0); return n ? `${n} tasks done this week` : "Reports and certificates"; })(), (cc.certs || []).filter((x) => !x.seen).length],
    ["codes", "🔢", "Authenticator", `${(cc.totp || []).length} accounts`, 0],
    ["admins", "🛠", "Admin panels", `${(cc.apps || []).filter((a) => a.adminOk).length} of ${(cc.apps || []).filter((a) => a.hasAdmin).length} connected`, 0],
    ["security", "🛡", "Security", guard.length ? `${guard.length} to look at` : cc.guard?.at ? `All fine, ${when(cc.guard.at)}` : "Starts with the runner", guard.filter((g) => g.level === "high").length],
    ...DESKS.filter((d) => !d.hidden).map((d) => { const l = cc.desk?.[d.id] || [], soon = l.filter((x) => { const n = left(x.due); return n !== null && n >= 0 && n <= 5 && !/Submitted|Applied|Done|Closed|Won|Rejected|Published|OK/.test(x.status || ""); }).length; return [d.id, d.icon, d.title, l.length ? `${l.length} saved${soon ? ` · ${soon} due soon` : ""}` : d.hint, soon]; }),
  ];
  const bg = (cc.queue || []).filter((q) => q.slow && RUN.test(q.status));
  return (
    <>
      <h2 className="title">Desks</h2>
      <DocSearch {...p} compact />
      <div className="desk-grid">{tiles.map(([id, ic, t, s, n]) => <button key={id} className="card desk-tile" onClick={() => setView(id)}><span className="desk-ic" aria-hidden>{ic}</span><b>{t}</b><small>{s}</small>{n > 0 && <span className="jobs">{n}</span>}</button>)}</div>
      <h3 className="sec">Kept ready in the background</h3>
      <div className="card"><p className="muted small">Long jobs run one after another when nobody else is working, so the answers are ready when you ask. The pace is in Settings.</p>
        {BACKGROUND.map((b) => { const q = bg.find((x) => x.bg === b.id), last = cc.bgRuns?.[b.id], off = cc.slowOff || (cc.bgOff || []).includes(b.id); return (
          <div key={b.id} className="bg-row"><div className="grow"><b>{b.title}</b><small>{off ? "Off" : q ? (q.status === "Running" ? `Working now: ${q.progress || "started"}` : q.progress || "In line") : last && (cc.queue || []).find((x) => x.bg === b.id)?.status === "Failed" ? "Didn't work last time, tries again by itself" : last && Date.parse(last) > Date.now() - b.every * 86400000 ? `Ready, ${day(last)}` : b.needsMail && !(cc.mailAccounts || []).length ? "Waits for your inboxes" : "Waiting its turn"}</small></div>
            <label className="switch"><input type="checkbox" checked={!off} disabled={cc.slowOff} aria-label={`${b.title} in the background`} onChange={(e) => setCC((c) => ({ bgOff: e.target.checked ? (c.bgOff || []).filter((x) => x !== b.id) : [...(c.bgOff || []), b.id] }))} /></label></div>); })}
        {bg.filter((q) => !q.bg).map((q) => <div key={q.id} className="bg-row"><div className="grow"><b>{q.title || q.text.slice(0, 60)}</b><small>{q.progress || q.status}</small></div></div>)}
      </div>
    </>
  );
}

const Back = ({ back, title, icon }) => <><button className="link back" onClick={back}>‹ Desks</button><h2 className="title">{icon} {title}</h2></>;
const Person = ({ a, talkTo }) => a ? <div className="desk-who"><span className="avatar awake" style={{ "--c": a.color }}>{a.name[0]}<i /></span><div className="grow"><b>{a.name}</b><small>{a.role}</small></div><button className="ghost sm" onClick={() => talkTo(a.id)}>🎙 Talk</button></div> : null;

// Type or attach work for the desk's member.
function Give({ agent, queue, notify, placeholder, extra, label = "Give this job" }) {
  const [t, setT] = useState(""), [files, setFiles] = useState([]), [busy, setBusy] = useState("");
  return (
    <div className="card give">
      <textarea rows={2} dir="auto" value={t} onChange={(e) => setT(e.target.value)} placeholder={placeholder} aria-label="What should be done" />
      {files.map((f, i) => <span key={i} className="file-chip">{f.name} <small>{formatSize(f.size)}</small><button className="link" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}>✕</button></span>)}
      <div className="actions"><label className="ghost sm attach-btn">📎 Files<input type="file" multiple hidden onChange={(e) => { setFiles([...files, ...e.target.files]); e.target.value = ""; }} /></label>
        <button className={`primary sm ${busy ? "busy" : ""}`} disabled={(t.trim().length < 4 && !files.length) || !!busy} onClick={async () => {
          const metas = []; try { for (const f of files) metas.push(await uploadFile(f, (x) => setBusy(`${f.name} ${Math.round(x * 100)}%`))); } catch (e) { setBusy(""); return notify(e.message); }
          setBusy("Saving"); const ok = await queue(agent, `${t.trim()}${extra ? `\n(${extra})` : ""}`, { files: metas, title: t.trim().slice(0, 120) || `Files: ${metas.map((m) => m.name).join(", ")}` }); setBusy(""); if (ok) { setT(""); setFiles([]); }
        }}>{busy || label}</button></div>
    </div>);
}
const Working = ({ cc, agent }) => { const l = (cc.queue || []).filter((q) => q.agent === agent && RUN.test(q.status) && !(q.slow && q.notBefore)).slice(0, 4); return l.map((q) => <div key={q.id} className="row working-row"><div className="grow"><b>{q.title || q.text.slice(0, 90)}</b><small>{q.status === "Running" ? q.progress || "Working" : q.status === "Needs your yes" ? "Needs your yes on the Command page" : "Not started"} · {whereIs(cc, q)}</small></div></div>); };

function DeskPage({ d, book, cc, setCC, queue, notify, talkTo, who, back }) {
  const items = cc.desk?.[d.id] || [], [f, setF] = useState(""), [open, setOpen] = useState(null), [q, setQ] = useState(""), [app, setApp] = useState("");
  const a = who(d.agent), apps = useMemo(() => [...new Set([...(cc.apps || []).map((x) => x.name), ...(book.records || []).filter((r) => r.android?.packageId || r.frontend?.url).map((r) => r.name)])].sort(), [cc.apps, book.records]);
  const patch = (id, v) => setCC((c) => ({ desk: { ...(c.desk || {}), [d.id]: (c.desk?.[d.id] || []).map((x) => (x.id === id ? { ...x, ...v } : x)) } }));
  const add = (x) => setCC((c) => ({ desk: { ...(c.desk || {}), [d.id]: [{ id: uid(), at: new Date().toISOString(), status: d.statuses[0], by: "me", ...x }, ...(c.desk?.[d.id] || [])].slice(0, 400) } }));
  const list = items.filter((x) => (!f || x.status === f) && (!q || `${x.title} ${x.org} ${x.note} ${x.text}`.toLowerCase().includes(q.toLowerCase())));
  const shown = d.id === "funding" || d.id === "jobs" ? [...list].sort((x, y) => String(x.due || "9").localeCompare(String(y.due || "9"))) : list;
  const run = async (t) => { const bg = t[2]?.slow; if (await queue(d.agent, t[1], { title: t[0], ...(bg ? { slow: true, quiet: true } : {}) })) notify(bg ? "In line: done part by part in the background." : `${a.name} starts on it.`); };
  return (
    <>
      <Back back={back} title={d.title} icon={d.icon} />
      <Person a={a} talkTo={talkTo} />
      {d.note && <p className="card note-card">{d.note}</p>}
      {d.docs && <DocSearch {...{ book, cc, queue, notify }} />}
      {d.docs && <><h3 className="sec">Upload papers</h3><Upload queue={queue} notify={notify} /></>}
      {d.perApp && <div className="card form"><b>{d.perApp[0]}</b><label>Which app or website<select value={app} onChange={(e) => setApp(e.target.value)}><option value="">Choose…</option>{apps.map((x) => <option key={x}>{x}</option>)}</select></label>
        <button className="primary sm" disabled={!app} onClick={() => run([`${d.perApp[0]}: ${app}`, d.perApp[1](app)])}>{d.perApp[0]}</button></div>}
      {d.play && <PlayList {...{ cc, items, queue, notify, apps, book }} />}
      {d.teach && <Teach {...{ d, items, queue, notify, add }} />}
      {d.diary && <RecordCard {...{ cc, setCC, notify }} />}
      {d.diary && <Diary {...{ cc, setCC, add, notify }} />}
      {d.tasks?.length > 0 && <div className="actions wrap">{d.tasks.map((t) => <button key={t[0]} className="ghost sm" onClick={() => run(t)}>{t[0]}</button>)}</div>}
      {!d.diary && <Give agent={d.agent} queue={queue} notify={notify} placeholder={d.ask} extra={d.docs || d.play ? "" : `Save the result in section "${d.id}" with desk_save.`} />}
      <Working cc={cc} agent={d.agent} />
      {items.length > 0 && <div className="actions wrap filters">
        <button className={`ghost xs ${!f ? "on" : ""}`} aria-pressed={!f} onClick={() => setF("")}>All ({items.length})</button>
        {d.statuses.filter((s) => items.some((x) => x.status === s)).map((s) => <button key={s} className={`ghost xs ${f === s ? "on" : ""}`} aria-pressed={f === s} onClick={() => setF(s)}>{s} ({items.filter((x) => x.status === s).length})</button>)}</div>}
      {items.length > 6 && <input className="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={d.faq ? "Search a question, e.g. RAM of NET360" : "Search"} />}
      {shown.slice(0, 80).map((x) => { const n = left(x.due), is = open === x.id; return (
        <div key={x.id} className="card item">
          <button className="item-head" aria-expanded={is} onClick={() => setOpen(is ? null : x.id)}><div className="grow"><b dir="auto">{x.title}</b><small dir="auto">{[x.org, x.note && !is ? x.note.slice(0, 110) : "", day(x.at)].filter(Boolean).join(" · ")}</small></div>
            {n !== null && n >= 0 && <span className={`badge ${n <= 5 ? "danger" : "neutral"}`}>{n === 0 ? "Today" : `${n} days`}</span>}{x.status && <span className="badge info">{x.status}</span>}</button>
          {is && <div className="item-body">
            {x.due && <p className="small">Last date: {x.due}</p>}
            {x.note && <p className="small" dir="auto"><Linkify text={x.note} /></p>}
            {x.text && <div className="item-text" dir="auto"><Linkify text={x.text} /></div>}
            {x.link && <p className="small"><a href={x.link} target="_blank" rel="noreferrer">{x.link.slice(0, 80)}</a></p>}
            {x.files?.map((m) => <div key={m.id} className="found"><b>{m.name}</b><FileActions file={m} /></div>)}
            <div className="actions wrap"><select aria-label="Status" value={x.status || ""} onChange={(e) => patch(x.id, { status: e.target.value })}>{[...new Set([...d.statuses, x.status].filter(Boolean))].map((s) => <option key={s}>{s}</option>)}</select>
              {(d.id === "jobs" || d.id === "funding") && /Open|Preparing/.test(x.status || "") && <button className="primary sm" onClick={() => queue(d.agent, `Apply for "${x.title}"${x.org ? ` (${x.org})` : ""}${x.link ? ` at ${x.link}` : ""}. Get the papers with doc_find, fill the whole form with true facts only, ask_owner before the final submit, and update its item in section "${d.id}". Fees, one-time codes and CAPTCHA are his: stop there and tell him.`, { title: `Apply: ${x.title}` }).then((ok) => ok && patch(x.id, { status: "Preparing" }))}>Apply for me</button>}
              {(x.text || x.note) && <button className="ghost sm" onClick={() => copyText(x.text || x.note)}>Copy</button>}
              <button className="ghost sm danger" onClick={() => window.confirm(`Remove "${x.title}" from this list?`) && setCC((c) => ({ desk: { ...c.desk, [d.id]: c.desk[d.id].filter((y) => y.id !== x.id) } }))}>Remove</button></div>
          </div>}
        </div>); })}
      {!items.length && <p className="muted center-t">{d.docs ? "No papers filed yet. Upload a zip above." : "Nothing saved here yet."}</p>}
    </>
  );
}

// "Give me my updated CV": looks in our own storage at once; if it isn't there, Junaid looks in Drive and the mails.
function DocSearch({ book, queue, notify, compact }) {
  const [q, setQ] = useState(""), hits = useMemo(() => (q.trim().length > 1 ? findFiles(book, q) : []), [q, book]);
  return (
    <section className="card doc-search">{!compact && <b>Get a document</b>}
      <input value={q} dir="auto" onChange={(e) => setQ(e.target.value)} placeholder="Get a document, e.g. my updated CV" aria-label="Get a document" />
      {hits.slice(0, compact ? 5 : 12).map((f) => <div key={f.id} className="found"><div className="grow"><b>{f.name}</b><small>{[f.group, day(f.at), f.size ? formatSize(f.size) : ""].filter(Boolean).join(" · ")}</small></div><FileActions file={f} /></div>)}
      {q.trim().length > 2 && <button className="ghost sm" onClick={async () => { if (await queue("docs", DOC_FETCH(q.trim()), { title: `Find: ${q.trim().slice(0, 80)}` })) { notify("Junaid is looking in Google Drive, the storage and your mails. The file comes to you here."); setQ(""); } }}>{hits.length ? "Not these: look in Google Drive too" : "Not in our storage: look in Google Drive and mails"}</button>}
    </section>);
}
function Upload({ queue, notify }) {
  const [busy, setBusy] = useState("");
  return <div className="card"><p className="muted small">One zip or many files. They are encrypted on this device before they go to your Cloudflare storage. Junaid opens the zip, files each paper by company and app, and remembers what each one is. Passwords and bank PINs don't belong here.</p>
    <label className={`primary sm attach-btn ${busy ? "busy" : ""}`}>{busy || "Upload zip or files"}<input type="file" multiple hidden disabled={!!busy} onChange={async (e) => {
      const fs = [...e.target.files]; e.target.value = ""; const metas = [];
      try { for (const f of fs) metas.push(await uploadFile(f, (x) => setBusy(`${f.name} ${Math.round(x * 100)}%`))); } catch (x) { setBusy(""); return notify(x.message); }
      setBusy(""); if (metas.length && await queue("docs", DOC_ARRANGE, { files: metas, title: `Arrange documents: ${metas.map((m) => m.name).join(", ").slice(0, 90)}` })) notify("Uploaded. Junaid is sorting them.");
    }} /></label></div>;
}
function PlayList({ cc, items, queue, notify, apps, book }) {
  const play = apps.filter((n) => (cc.apps || []).find((a) => a.name === n)?.kind === "play" || (book.records || []).find((r) => r.name === n)?.android?.packageId);
  return <div className="card"><b>Your Play apps</b><p className="muted small">One app at a time, to save tokens. "Fix and build" makes the signed AAB from the live app's real project and asks you before anything goes to Google Play.</p>
    {play.map((n) => { const x = items.find((i) => i.title === n), a = (cc.apps || []).find((y) => y.name === n), busy = (cc.queue || []).some((q) => q.agent === "play-health" && RUN.test(q.status) && q.title?.endsWith(n)); return (
      <div key={n} className="bg-row"><div className="grow"><b>{n}</b><small>{[a?.live, x ? `${x.status}, ${day(x.at)}` : "Not checked yet"].filter(Boolean).join(" · ")}</small></div>
        <button className="ghost xs" disabled={busy} onClick={() => queue("play-health", PLAY_CHECK(n), { title: `Play check: ${n}` })}>{busy ? "Working…" : "Check"}</button>
        {x && /build/i.test(x.status || "") && <button className="primary xs" disabled={busy} onClick={() => queue("play-health", PLAY_FIX(n, x.note), { title: `Fix and build: ${n}` })}>Fix and build</button>}</div>); })}
    {!play.length && <p className="muted small">The list fills in after the quick scan (Connect → Apps & admin panels).</p>}</div>;
}
function Teach({ d, items, queue, notify }) {
  const [topic, setTopic] = useState(""), all = [...new Set([...d.seed, ...items.map((x) => x.org).filter(Boolean)])];
  const go = async (t) => { const past = items.filter((x) => x.org === t).map((x) => x.title).slice(0, 20).join("; "); if (await queue(d.agent, `Give Shahnawaz the next lecture on "${t}". Lessons already done: ${past || "none, so start from the basics"}. In simple English: what it is, why it matters, a step-by-step example from RTL's own systems (find_project; for example our Railway backends, Vercel sites, the Record Book's encryption), the alternatives and when to choose them, common mistakes, a small practice task and 3 check questions. About 15 minutes to read. Save it with desk_save in section "learn" (title "<topic>: lesson N", org "${t}", status Learning, text = the lecture) and also as a PDF in ./outputs.`, { title: `Lecture: ${t}` })) notify("Mehwish is preparing the lecture."); };
  return <div className="card"><b>Next lecture</b><div className="actions wrap">{all.map((t) => <button key={t} className="ghost xs" onClick={() => go(t)}>{t}{items.filter((x) => x.org === t).length ? ` (${items.filter((x) => x.org === t).length})` : ""}</button>)}</div>
    <div className="inline"><input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Another topic" aria-label="Another topic" /><button className="primary sm" disabled={topic.trim().length < 2} onClick={() => { go(topic.trim()); setTopic(""); }}>Teach me</button></div></div>;
}
function Diary({ cc, setCC, add, notify }) {
  const [t, setT] = useState(""), asked = cc.dayRequest && cc.dayRequest > (cc.dayDone || ""), boxes = (cc.mailAccounts || []);
  return <div className="card form"><label>What did you do, eat, drink? How did you sleep?<textarea rows={2} dir="auto" value={t} onChange={(e) => setT(e.target.value)} placeholder="e.g. Office till 5, walked 30 min, 6 glasses of water, slept 6 hours" /></label>
    <div className="actions wrap"><button className="primary sm" disabled={t.trim().length < 3} onClick={async () => { if (await add({ title: t.trim().slice(0, 600), status: "Note" })) { setT(""); notify("Noted."); } }}>Save note</button>
      <button className="ghost sm" disabled={asked} onClick={() => setCC({ dayRequest: new Date().toISOString() })}>{asked ? "Making the report…" : "Make today's report"}</button></div>
    <label>Send the evening report to<input defaultValue={cc.reportTo || ""} inputMode="email" autoCapitalize="off" placeholder={boxes.length ? "email address (optional)" : "Connect an inbox first"} disabled={!boxes.length} onBlur={(e) => e.target.value.trim() !== (cc.reportTo || "") && setCC({ reportTo: e.target.value.trim() }).then((ok) => ok && notify("Saved."))} /></label>
    <p className="muted small">It uses what you tell it and what you record with the button above. It never listens by itself.</p></div>;
}

// ── Mail: every inbox with its own person, urgent first, read and send without opening Gmail ──
function Mail({ cc, setCC, queue, notify, talkTo, who, back, goAccess }) {
  const accs = cc.mailAccounts || [], [acc, setAcc] = useState(""), [open, setOpen] = useState(null), [write, setWrite] = useState(null), [tag, setTag] = useState("");
  if (!accs.length) return <><Back back={back} title="Mail" icon="📬" /><div className="card"><p>No inbox is connected yet. Add your Gmail accounts and the company email once, then all of them are read here.</p><button className="primary sm" onClick={goAccess}>Connect inboxes</button></div></>;
  const rows = accs.filter((a) => !acc || a.id === acc).flatMap((a) => (cc.mail?.[a.id]?.items || []).map((m) => ({ ...m, a }))).filter((m) => (tag === "urgent" ? m.urgent && !m.doneAt : !tag || m.tag === tag)).sort((x, y) => (Number(!!y.urgent && !y.doneAt) - Number(!!x.urgent && !x.doneAt)) || y.date.localeCompare(x.date)).slice(0, 120);
  const mark = (m) => setCC((c) => ({ mail: { ...c.mail, [m.a.id]: { ...c.mail[m.a.id], items: c.mail[m.a.id].items.map((x) => (x.uid === m.uid ? { ...x, doneAt: new Date().toISOString() } : x)) } } }));
  const sel = accs.find((a) => a.id === acc), checking = cc.mailRequest && cc.mailRequest > (cc.mailDone || "");
  return (
    <>
      <Back back={back} title="Mail" icon="📬" />
      <div className="chips">{[["", "All"], ...accs.map((a) => [a.id, a.address])].map(([id, t]) => { const n = (id ? [id] : accs.map((a) => a.id)).flatMap((k) => cc.mail?.[k]?.items || []).filter((m) => m.urgent && !m.doneAt).length; return <button key={id} className={`ghost xs ${acc === id ? "on" : ""}`} aria-pressed={acc === id} onClick={() => setAcc(id)}>{t}{n ? ` · ${n} urgent` : ""}</button>; })}</div>
      <Person a={sel ? who(sel.agentId) || who("mail") : who("mail")} talkTo={talkTo} />
      {accs.filter((a) => (!acc || a.id === acc) && cc.mail?.[a.id]?.error).map((a) => <p key={a.id} className="card note-card warn-t"><b>{a.address}:</b> {cc.mail[a.id].error}</p>)}
      <div className="actions wrap"><button className="primary sm" onClick={() => setWrite({ account: acc || accs[0].id, to: "", subject: "", text: "" })}>Write a mail</button>
        <button className="ghost sm" disabled={checking} onClick={() => setCC({ mailRequest: new Date().toISOString() })}>{checking ? "Checking…" : "Check now"}</button>
        <select value={tag} aria-label="Show" onChange={(e) => setTag(e.target.value)}><option value="">Everything</option><option value="urgent">Urgent</option>{Object.entries(MAIL_TAGS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
      {write && <Compose w={write} accs={accs} notify={notify} close={() => setWrite(null)} />}
      {rows.map((m) => { const k = `${m.a.id}-${m.uid}`; return <MailRow key={k} m={m} many={!acc && accs.length > 1} open={open === k} toggle={() => setOpen(open === k ? null : k)} mark={mark} reply={(o) => { setWrite(o); scrollTo({ top: 0, behavior: "smooth" }); }} queue={queue} agent={(who(m.a.agentId) || who("mail")).id} />; })}
      {!rows.length && <p className="muted center-t">{Object.keys(cc.mail || {}).length ? "No mails here." : "The runner reads the inboxes within a few minutes."}</p>}
    </>
  );
}
function MailRow({ m, many, open, toggle, mark, reply, queue, agent }) {
  const [full, setFull] = useState(null), [err, setErr] = useState("");
  useEffect(() => { if (open && !full) { setErr(""); rpc("mail-read", { account: m.a.id, uid: m.uid }).then(setFull, (e) => setErr(e.message)); } }, [open]);
  const urgent = m.urgent && !m.doneAt;
  return (
    <div className={`card item ${urgent ? "urgent" : ""}`}>
      <button className="item-head" aria-expanded={open} onClick={toggle}><div className="grow"><b dir="auto">{m.subject}</b><small dir="auto">{m.from} · {when(m.date)}{many ? ` · ${m.a.address}` : ""}</small><small className="why" dir="auto">{m.why}</small></div>
        {urgent ? <span className="badge danger">Urgent</span> : m.tag !== "other" && m.tag !== "promo" && <span className="badge info">{MAIL_TAGS[m.tag] || m.tag}</span>}</button>
      {open && <div className="item-body">{err && <p className="error">{err}</p>}{!full && !err && <p className="muted small">Opening…</p>}
        {full && <><p className="small muted">To: {full.to}</p><div className="item-text" dir="auto"><Linkify text={full.text} /></div>{full.files?.length > 0 && <p className="small">📎 {full.files.map((f) => f.name).join(", ")}</p>}</>}
        <div className="actions wrap">{full && <button className="primary sm" onClick={() => reply({ account: m.a.id, to: full.replyTo, subject: /^re:/i.test(full.subject) ? full.subject : `Re: ${full.subject}`, text: "", reply: { messageId: full.messageId, refs: full.refs } })}>Reply</button>}
          <button className="ghost sm" onClick={() => queue(agent, `Read the mail with uid ${m.uid} in ${m.a.address} (mail_read) and write a good reply for Shahnawaz. Show him the reply with ask_owner through mail_send (replyToUid ${m.uid}).`, { title: `Reply to: ${m.subject.slice(0, 80)}` })}>Draft a reply for me</button>
          {urgent && <button className="ghost sm" onClick={() => mark(m)}>Done</button>}</div></div>}
    </div>);
}
function Compose({ w, accs, notify, close }) {
  const [f, setF] = useState(w), [files, setFiles] = useState([]), [busy, setBusy] = useState(""), [err, setErr] = useState(""), up = (k) => (e) => setF({ ...f, [k]: e.target.value });
  useEffect(() => setF(w), [w]);
  return <form className="card form" onSubmit={async (e) => { e.preventDefault(); setErr(""); try { const metas = []; for (const x of files) { setBusy(`Uploading ${x.name}…`); metas.push(await uploadFile(x)); } setBusy("Sending…"); await rpc("mail-send", { ...f, files: metas }, 120000); notify("Mail sent."); close(); } catch (x) { setErr(x.message); } setBusy(""); }}>
    <label>From<select value={f.account} onChange={up("account")}>{accs.map((a) => <option key={a.id} value={a.id}>{a.address}</option>)}</select></label>
    <label>To<input value={f.to} onChange={up("to")} inputMode="email" autoCapitalize="off" required /></label><label>Subject<input value={f.subject} onChange={up("subject")} dir="auto" /></label>
    <label>Message<textarea rows={7} value={f.text} onChange={up("text")} dir="auto" required /></label>
    {files.map((x, i) => <span key={i} className="file-chip">{x.name}<button type="button" className="link" aria-label={`Remove ${x.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}>✕</button></span>)}
    {err && <p className="error">{err}</p>}
    <div className="actions"><label className="ghost sm attach-btn">📎 Files<input type="file" multiple hidden onChange={(e) => { setFiles([...files, ...e.target.files]); e.target.value = ""; }} /></label><button className="primary sm" disabled={!!busy}>{busy || "Send"}</button><button type="button" className="ghost sm" onClick={close}>Cancel</button></div></form>;
}

// ── My spending ──
const Bars = ({ data, cur }) => { const max = Math.max(1, ...data.map((x) => x[1])); return <div className="bars-h">{data.map(([k, v]) => <div key={k}><span>{k}</span><i><em style={{ width: `${Math.max(2, (v / max) * 100)}%` }} /></i><b>{cur} {Math.round(v).toLocaleString()}</b></div>)}</div>; };
function Money({ cc, setCC, talkTo, who, back, notify, queue }) {
  const [f, setF] = useState({ amount: "", category: "Food", merchant: "" }), l = cc.expenses || [], off = cc.moneyOff || [], t = useMemo(() => expenseTotals(l, new Date(), off), [l, cc.moneyOff]), boxes = [...new Set(l.map((e) => e.account).filter(Boolean))], asked = cc.moneyRequest && cc.moneyRequest > (cc.moneyDone || "");
  const cats = Object.entries(t.cats).sort((a, b) => b[1] - a[1]), days = Object.entries(t.days).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 10).map(([d, v]) => [day(d), v]);
  const months = Object.entries(t.months).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 6).map(([k, v]) => [new Date(`${k}-02`).toLocaleDateString(undefined, { month: "short", year: "numeric" }), v]);
  const left = (t.income.PKR || 0) - (t.month.PKR || 0), count = (e, v) => setCC((c) => ({ expenses: (c.expenses || []).map((x) => (x.id === e.id ? { ...x, force: v } : x)) }));
  return (
    <>
      <Back back={back} title="My spending" icon="💳" /><Person a={who("expenses")} talkTo={talkTo} />
      <div className="tiles two"><div className="tile neutral"><b>{money(t.today)}</b><span>Today</span></div><div className="tile neutral"><b>{money(t.month)}</b><span>Spent this month</span></div>
        {t.income.PKR > 0 && <><div className="tile neutral"><b>{money(t.income)}</b><span>Came in this month</span></div><div className="tile neutral"><b>PKR {Math.round(left).toLocaleString()}</b><span>Came in minus spent</span></div></>}</div>
      {Object.keys(t.moved).length > 0 && <p className="muted small">{money(t.moved)} moved between your own accounts. That isn't counted as spending.</p>}
      <form className="card form" onSubmit={(e) => { e.preventDefault(); setCC((c) => ({ expenses: [{ id: uid(), date: new Date().toISOString(), amount: Number(f.amount), currency: "PKR", merchant: f.merchant.trim(), category: f.category, dir: "out", kind: f.category === "Transfer" ? "own_transfer" : f.category === "Cash withdrawal" ? "cash" : "purchase", by: "me" }, ...(c.expenses || [])].slice(0, 2000) })).then((ok) => { if (ok) { setF({ ...f, amount: "", merchant: "" }); notify("Added."); } }); }}>
        <b>Add spending</b><div className="inline"><input type="number" min="1" step="any" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="PKR" aria-label="Amount in PKR" required /><input value={f.merchant} onChange={(e) => setF({ ...f, merchant: e.target.value })} placeholder="What for" aria-label="What for" /></div>
        <div className="inline"><select value={f.category} aria-label="Category" onChange={(e) => setF({ ...f, category: e.target.value })}>{EXPENSE_CATS.map((c) => <option key={c}>{c}</option>)}</select><button className="primary sm" disabled={!(Number(f.amount) > 0)}>Add</button></div></form>
      {cats.length > 0 && <><h3 className="sec">Where it goes this month</h3><div className="card"><Bars data={cats} cur={t.main} /></div></>}
      {days.length > 0 && <><h3 className="sec">By day</h3><div className="card"><Bars data={days} cur={t.main} /></div></>}
      {months.length > 1 && <><h3 className="sec">By month</h3><div className="card"><Bars data={months} cur={t.main} /></div></>}
      {l.length > 9 && <button className="ghost sm" onClick={() => queue("expenses", `Analyse Shahnawaz's spending from this list and say in simple words where most of it goes, what changed, and 2–3 realistic ways to save: ${JSON.stringify(t.rows.filter((e) => e.count).slice(0, 250).map((e) => [e.date.slice(0, 10), e.count, e.currency, e.category, e.merchant]))}`, { title: "Spending analysis" })}>Ask Arslan for an analysis</button>}
      <h3 className="sec">List</h3>
      {t.rows.slice(0, 120).map((e) => { const not = e.dir !== "in" && !e.count; return <div key={e.id} className={`row ${not || (e.dir === "in" && e.why) ? "dim" : ""}`}><div className="grow"><b>{e.merchant || e.category}</b><small>{e.kind === "own_transfer" ? "Own accounts" : e.category}{e.bank ? ` · ${e.bank}` : ""} · {when(e.date)}{e.by === "mail" ? " · from mail" : e.by === "rec" ? " · from a recording" : ""}{e.why ? ` · ${e.why}` : ""}</small></div><span className={e.dir === "in" ? "ok-t" : ""}>{e.dir === "in" ? "+" : ""}{e.currency} {e.amount.toLocaleString()}</span>{e.dir !== "in" && <button className="ghost xs" onClick={() => count(e, not)}>{not ? "Count it" : "Don't count"}</button>}<button className="ghost xs" aria-label="Remove" onClick={() => setCC((c) => ({ expenses: c.expenses.filter((x) => x.id !== e.id) }))}>✕</button></div>; })}
      {boxes.length > 0 && <div className="card"><b>Whose bank mails count</b>{boxes.map((b) => <label key={b} className="chk"><input type="checkbox" checked={!off.includes(b)} onChange={(x) => setCC((c) => ({ moneyOff: x.target.checked ? (c.moneyOff || []).filter((y) => y !== b) : [...(c.moneyOff || []), b] }))} /> {b}</label>)}<p className="muted small">Untick an inbox whose bank account isn't yours.</p>
        <button className="ghost sm" disabled={!!asked} onClick={() => setCC({ moneyRequest: new Date().toISOString() }).then((ok) => ok && notify("Your PC reads the bank mails since last month again."))}>{asked ? "Reading…" : "Read bank mails again"}</button>{cc.moneyNote && <small className="muted"> {cc.moneyNote}</small>}</div>}
      {!l.length && <p className="muted center-t">Nothing yet. Bank and payment mails are added by themselves when your inboxes are connected, or say “500 petrol”.</p>}
    </>);
}

// ── Company costs: every platform and every app, the total, and how to cut it ──
function Costs({ cc, setCC, queue, notify, talkTo, who, team, back, book }) {
  const l = cc.costs || [], t = costTotals(l), [f, setF] = useState({ service: "", app: "Shared", amount: "", currency: "USD", cycle: "monthly" }), [open, setOpen] = useState(null);
  const owners = cc.appOwners || {}, apps = [...new Set([...(book.records || []).filter((r) => r.kind !== "Account").map((r) => r.name), ...l.map((c) => c.app)])].filter((x) => x && x !== "Shared").sort();
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0), order = (o) => Object.entries(o).sort((a, b) => sum(b[1]) - sum(a[1]));
  const busy = (cc.queue || []).some((q) => q.agent === "costs" && /Running/.test(q.status)), plan = cc.desk?.costplan?.[0], spent = (cc.queue || []).filter((q) => q.costUsd && q.claudeMode === "api" && q.finishedAt?.startsWith(new Date().toISOString().slice(0, 7))).reduce((a, q) => a + q.costUsd, 0);
  return (
    <>
      <Back back={back} title="Company costs" icon="🏢" /><Person a={who("costs")} talkTo={talkTo} />
      <div className="tiles two"><div className="tile neutral"><b>{money(t.month)}</b><span>A month</span></div><div className="tile neutral"><b>${spent.toFixed(2)}</b><span>Team's Claude API jobs this month</span></div></div>
      <div className="actions wrap"><button className="primary sm" disabled={busy} onClick={() => queue("costs", COST_JOBS.collect, { title: "Collect all company costs" })}>{busy ? "Fahad is working…" : "Update from the real bills"}</button><button className="ghost sm" disabled={busy || !l.length} onClick={() => queue("costs", COST_JOBS.cut, { title: "How to cut company costs" })}>How to cut costs</button></div>
      <Working cc={cc} agent="costs" />
      {plan && <div className="card"><b>{plan.title}</b><div className="item-text" dir="auto"><Linkify text={plan.text || plan.note} /></div>{plan.files?.map((m) => <div key={m.id} className="found"><b>{m.name}</b><FileActions file={m} /></div>)}</div>}
      {l.length > 0 && <h3 className="sec">By app and website</h3>}
      {order(t.apps).map(([app, o]) => { const own = team.find((a) => a.id === owners[app]); return <div key={app} className="card item"><button className="item-head" aria-expanded={open === app} onClick={() => setOpen(open === app ? null : app)}><div className="grow"><b>{app}</b><small>{l.filter((c) => (c.app || "Shared") === app).map((c) => c.service).join(", ")}{own ? ` · managed by ${own.name}` : ""}</small></div><span className="cost">{money(o)}<small> /month</small></span></button>
        {open === app && <div className="item-body">{l.filter((c) => (c.app || "Shared") === app).map((c) => <div key={c.id} className="bg-row"><div className="grow"><b>{c.service}</b><small>{[c.cycle, c.next && `next ${c.next}`, c.source, c.note].filter(Boolean).join(" · ")}</small></div><span>{c.currency} {c.amount}</span><button className="ghost xs" aria-label={`Remove ${c.service}`} onClick={() => setCC((x) => ({ costs: x.costs.filter((y) => y.id !== c.id) }))}>✕</button></div>)}
          {app !== "Shared" && <label className="small">Who manages {app}<select value={owners[app] || ""} onChange={(e) => setCC((c) => ({ appOwners: { ...(c.appOwners || {}), [app]: e.target.value } }))}><option value="">Nobody yet</option>{team.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.role})</option>)}</select></label>}</div>}</div>; })}
      {l.length > 0 && <><h3 className="sec">By platform</h3><div className="card">{order(t.services).map(([s, o]) => <div key={s} className="bg-row"><div className="grow"><b>{s}</b></div><span>{money(o)} /month</span></div>)}</div></>}
      <form className="card form" onSubmit={(e) => { e.preventDefault(); setCC((c) => ({ costs: [{ id: uid(), ...f, service: f.service.trim(), amount: Number(f.amount), source: "Entered by you", at: new Date().toISOString(), by: "me" }, ...(c.costs || [])].slice(0, 400) })).then((ok) => { if (ok) { setF({ ...f, service: "", amount: "" }); notify("Added."); } }); }}>
        <b>Add a cost</b><div className="inline"><input value={f.service} onChange={(e) => setF({ ...f, service: e.target.value })} placeholder="e.g. DigitalOcean" aria-label="Service" required /><input type="number" min="0" step="any" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="Amount" aria-label="Amount" required /></div>
        <div className="inline"><select aria-label="Currency" value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}><option>USD</option><option>PKR</option><option>EUR</option><option>GBP</option></select><select aria-label="How often" value={f.cycle} onChange={(e) => setF({ ...f, cycle: e.target.value })}>{COST_CYCLES.map((c) => <option key={c}>{c}</option>)}</select><select aria-label="For which app" value={f.app} onChange={(e) => setF({ ...f, app: e.target.value })}><option>Shared</option>{apps.map((a) => <option key={a}>{a}</option>)}</select></div>
        <button className="primary sm" disabled={!f.service.trim() || !(Number(f.amount) > 0)}>Add</button></form>
      {!l.length && <p className="muted center-t">The background job collects these from the real bills. You can also add them here or say them.</p>}
    </>);
}

// ── Security ──
function Security({ cc, setCC, queue, talkTo, who, back }) {
  const g = cc.guard || {}, items = g.items || [], asked = cc.guardRequest && cc.guardRequest > (g.at || "");
  return (
    <>
      <Back back={back} title="Security" icon="🛡" /><Person a={who("guard")} talkTo={talkTo} />
      <div className="card"><p className="small">{g.at ? `Last check ${when(g.at)}: ${g.sites || 0} sites${g.offline ? " (the runner had no internet)" : ""}.` : "The first check runs a minute after the runner starts."}</p>
        <p className="muted small">Every 30 minutes, without using Claude: sites down or changed, certificates, redirects, repos that became public, new people in GitHub, Windows Defender on the runner PC. Security mails in your inboxes are watched too. It warns you early; it can't see inside services it has no access to.</p>
        <div className="actions"><button className="primary sm" disabled={asked} onClick={() => setCC({ guardRequest: new Date().toISOString() })}>{asked ? "Checking…" : "Check now"}</button>
          <label className="chk"><input type="checkbox" checked={cc.guardOff !== true} onChange={(e) => setCC({ guardOff: !e.target.checked })} /> On</label></div></div>
      {items.map((x) => <div key={x.id} className={`card ${x.level === "high" ? "urgent" : ""}`}><b>{x.title}</b><p className="small">{x.detail}</p><p className="small"><b>What to do:</b> {x.fix}</p><small className="muted">Since {when(x.since)}</small>
        <div className="actions"><button className="ghost sm" onClick={() => queue("guard", `Look into this security finding: "${x.title}" (${x.detail}). Check if it is real, explain it simply, and fix it if it can be fixed safely; ask_owner before changing anything live.`, { title: `Security: ${x.title}` })}>Ask Shayan to look into it</button></div></div>)}
      {!items.length && g.at && <p className="muted center-t">Nothing suspicious found.</p>}
    </>);
}
