// Performance reports of the virtual employees, their certificates, and posting a certificate.
import { useEffect, useMemo, useRef, useState } from "react";
import { uploadFile } from "@rb/files.js";
import { perfOf, weeksBack, weekText, gradeOf, earns, certOf, certCaption, weekOf } from "./perf.js";
import { drawCertificate } from "./certificate.js";
import { metaPublish } from "./meta.js";
import { shareOutput, saveOutput } from "./FileActions.jsx";
import { Capacitor } from "@capacitor/core";
import { teamWith } from "./team.js";

const pct = (r) => (r.rate == null ? "–" : `${Math.round(r.rate * 100)}%`);
const time = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`);
const Score = ({ s }) => <span className={`score ${s == null ? "" : s >= 90 ? "a" : s >= 75 ? "b" : s >= 55 ? "c" : "d"}`} aria-label={s == null ? "No score" : `Score ${s} of 100`}>{s ?? "–"}</span>;
// The picture is made once, kept locked with the other files, and then shown, shared and posted from there.
async function pictureOf(c, setCC) {
  if (c.file) return c.file; const blob = await drawCertificate(c), file = await uploadFile(new File([blob], `RTL certificate ${c.name} ${c.week}.jpg`, { type: "image/jpeg" }));
  await setCC((k) => ({ certs: (k.certs || []).map((x) => (x.id === c.id && !x.file ? { ...x, file } : x)) })); return file;
}

export function Certificate({ c, cc, setCC, queue, notify, onClose }) {
  const [url, setUrl] = useState(""), [post, setPost] = useState(false), [text, setText] = useState(certCaption(c)), [sel, setSel] = useState({}), [step, setStep] = useState(""), [res, setRes] = useState(null), blob = useRef(null);
  const pages = cc.meta?.pages || [], targets = pages.map((page) => ({ page, facebook: !!sel[`f${page.id}`], instagram: !!sel[`i${page.id}`] })).filter((t) => t.facebook || t.instagram);
  useEffect(() => { let on = true; drawCertificate(c).then((b) => { blob.current = b; const f = new FileReader(); f.onload = () => on && setUrl(f.result); f.readAsDataURL(b); }).catch((e) => notify(e.message)); return () => { on = false; }; }, [c.id]);
  const run = async (label, fn) => { setStep(label); try { await fn(); } catch (e) { notify(e.message); } setStep(""); };
  const share = () => run("Preparing", async () => { await navigator.clipboard?.writeText(text).catch(() => {}); notify("Caption copied. Paste it into the post."); await shareOutput(await pictureOf(c, setCC)); });
  const publish = () => run("Publishing", async () => { const out = await metaPublish({ blob: blob.current, name: `certificate-${c.name}.jpg`, caption: text, targets, onStep: setStep }); setRes(out); if (out.some((o) => o.ok)) setCC((k) => ({ certs: (k.certs || []).map((x) => (x.id === c.id ? { ...x, posted: [...(x.posted || []), ...out.filter((o) => o.ok).map((o) => o.text)] } : x)) })); });
  const ask = () => run("Giving it to Sana", async () => { const f = await pictureOf(c, setCC); if (await queue("social", `Post the attached certificate picture on ${sel.other.trim()} with exactly this caption. Ask me for a last yes before it goes live.\n\nCAPTION:\n${text}`, { files: [f], title: `Post ${c.name}'s certificate on ${sel.other.trim()}` })) onClose?.(); });
  return <div className="cert-wrap" role="dialog" aria-modal="true" aria-label={`Certificate for ${c.name}`}><div className="cert-box">
    <div className="item-head"><div className="grow"><b>{c.name}: {c.title}</b><small>{weekText(c.week)}</small></div><button className="ghost xs" onClick={onClose}>Close</button></div>
    {url ? <img className="cert-img" src={url} alt={`Certificate: ${c.title}, ${c.name}, ${c.role}, virtual employee`} /> : <div className="cert-img wait" />}
    <div className="actions wrap"><button className="primary sm" aria-expanded={post} onClick={() => setPost(!post)}>Post</button>{Capacitor.isNativePlatform() && <button className="ghost sm" disabled={!!step} onClick={share}>Share</button>}<button className="ghost sm" disabled={!!step} onClick={() => run("Saving", async () => saveOutput(await pictureOf(c, setCC)))}>Download</button></div>
    {post && <div className="form">
      <label>Caption<textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} /></label>
      {pages.length ? pages.map((p) => <div key={p.id} className="cert-page"><b>{p.name}</b><label className="chk"><input type="checkbox" checked={!!sel[`f${p.id}`]} onChange={(e) => setSel({ ...sel, [`f${p.id}`]: e.target.checked })} /> Facebook</label>{p.ig && <label className="chk"><input type="checkbox" checked={!!sel[`i${p.id}`]} onChange={(e) => setSel({ ...sel, [`i${p.id}`]: e.target.checked })} /> Instagram @{p.ig.username}</label>}</div>) : <p className="small muted">Connect Meta (Connect page) to post on Facebook and Instagram from here.</p>}
      <button className="primary wide" disabled={!targets.length || !!step || !url} onClick={publish}>{step || `Publish on ${targets.reduce((n, t) => n + t.facebook + t.instagram, 0) || "…"}`}</button>
      {res?.map((o, i) => <p key={i} className={`small ${o.ok ? "ok-t" : "bad-t"}`}>{o.ok ? "✓" : "✗"} {o.text}{o.link && <> · <a href={o.link} target="_blank" rel="noreferrer">open</a></>}</p>)}
      <label>Another account<input value={sel.other || ""} onChange={(e) => setSel({ ...sel, other: e.target.value })} placeholder="e.g. RTL page on LinkedIn" /></label>
      <button className="ghost sm" disabled={!sel.other?.trim() || !!step} onClick={ask}>Ask Sana to post it there</button>
    </div>}
    {c.posted?.length > 0 && <p className="small muted">Posted: {c.posted.join("; ")}</p>}
  </div></div>;
}

// A new certificate opens by itself, once, on the phone and on the web.
export function CertificatePop({ cc, setCC, queue, notify }) {
  const [now, setNow] = useState(null), next = (cc.certs || []).find((x) => !x.seen);
  useEffect(() => { if (!now && next) setNow(next.id); }, [next?.id, now]);
  const c = (cc.certs || []).find((x) => x.id === now); if (!c) return null;
  return <Certificate c={c} {...{ cc, setCC, queue, notify }} onClose={() => setCC((k) => ({ certs: (k.certs || []).map((x) => (x.id === c.id ? { ...x, seen: true } : x)) })).then(() => setNow(null))} />;
}

export function Performance({ cc, setCC, queue, notify, back, talkTo }) {
  const weeks = useMemo(() => weeksBack(8), []), [w, setW] = useState(weeks[0]), [who, setWho] = useState(null), [cert, setCert] = useState(null);
  const team = teamWith(cc.customAgents || []), m = (id) => team.find((a) => a.id === id), rows = perfOf(cc, w).filter((r) => r.done + r.failed + r.stopped), sum = (k) => rows.reduce((n, r) => n + r[k], 0), certs = cc.certs || [];
  const give = (r) => { const have = certs.find((x) => x.week === w && x.agent === r.agent); if (have) return setCert(have.id); const c = { ...certOf(r, m(r.agent), w, false, certs.filter((x) => x.week === w).length + 1), seen: true }; setCC((k) => ({ certs: [c, ...(k.certs || [])].slice(0, 200) })).then((ok) => ok && setCert(c.id)); };
  const open = certs.find((x) => x.id === cert), Pick = () => <select className="week" aria-label="Week" value={w} onChange={(e) => setW(e.target.value)}>{weeks.map((x, i) => <option key={x} value={x}>{i === 0 ? "This week" : i === 1 ? "Last week" : weekText(x)}</option>)}</select>;
  if (who) {
    const a = m(who), r = perfOf(cc, w).find((x) => x.agent === who) || { agent: who, done: 0, failed: 0, stopped: 0, mins: 0, files: 0, up: 0, down: 0, rate: null, score: null }, hist = [...weeks].reverse().map((x) => [x, perfOf(cc, x).find((y) => y.agent === who)?.score ?? null]);
    const jobs = (cc.queue || []).filter((q) => q.agent === who && q.finishedAt && weekOf(q.finishedAt) === w).slice(0, 20), rate = (k) => setCC((c) => ({ praise: { ...(c.praise || {}), [w]: { ...(c.praise?.[w] || {}), [who]: { up: 0, down: 0, [k]: 1 } } } })).then((ok) => ok && notify("Saved in the report."));
    return <><button className="link back" onClick={() => setWho(null)}>‹ Performance</button><div className="desk-who"><span className="avatar awake" style={{ "--c": a?.color }}>{a?.name?.[0]}<i /></span><div className="grow"><b>{a?.name || "Former member"}</b><small>{a?.role}, virtual employee</small></div><Pick /></div>
      <div className="card perf-top"><Score s={r.score} /><div className="grow"><b>{gradeOf(r.score)}</b><small>{r.score == null ? "No finished task in this week." : `${r.done} done, ${r.failed} failed${r.stopped ? `, ${r.stopped} stopped by you` : ""}`}</small></div></div>
      <div className="tiles two"><div className="tile neutral"><b>{pct(r)}</b><span>Finished without failing</span></div><div className="tile neutral"><b>{r.files}</b><span>Files delivered</span></div><div className="tile neutral"><b>{time(r.mins)}</b><span>Working time</span></div><div className="tile neutral"><b>{r.done ? time(Math.round(r.mins / (r.done + r.failed))) : "–"}</b><span>Average per task</span></div></div>
      <h3 className="sec">Last 8 weeks</h3><div className="card perf-bars" role="img" aria-label={hist.map(([x, s]) => `${x}: ${s ?? "no tasks"}`).join(", ")}>{hist.map(([x, s]) => <div key={x}><b>{s ?? ""}</b><i style={{ height: `${s || 2}%` }} className={s == null ? "none" : ""} /><small>{new Date(`${x}T12:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</small></div>)}</div>
      <div className="actions wrap"><button className={`ghost sm ${r.up ? "on" : ""}`} onClick={() => rate("up")}>👍 Good work</button><button className={`ghost sm ${r.down ? "on" : ""}`} onClick={() => rate("down")}>👎 Not good</button>{r.done > 0 && r.score >= 75 && <button className="primary sm" onClick={() => give(r)}>{certs.some((x) => x.week === w && x.agent === who) ? "Open certificate" : "Give a certificate"}</button>}{a && <button className="ghost sm" onClick={() => talkTo(who)}>🎙 Talk</button>}</div>
      <h3 className="sec">Tasks</h3>{jobs.map((q) => <div key={q.id} className="row"><div className="grow"><b>{q.title || q.text.slice(0, 90)}</b><small>{new Date(q.finishedAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{q.status === "Failed" ? ` · ${String(q.result || "").slice(0, 160)}` : ""}</small></div><span className={`badge ${q.status === "Done" ? "ok" : q.status === "Failed" ? "danger" : "warn"}`}>{q.status}</span></div>)}{!jobs.length && <p className="muted small">No task from this week is in the list any more.</p>}
      {open && <Certificate c={open} {...{ cc, setCC, queue, notify }} onClose={() => setCert(null)} />}</>;
  }
  return <><button className="link back" onClick={back}>‹ Desks</button><div className="item-head"><h2 className="title grow">🏅 Performance</h2><Pick /></div><p className="muted small">{weekText(w)}</p>
    <div className="tiles two"><div className="tile neutral"><b>{sum("done")}</b><span>Tasks done</span></div><div className="tile neutral"><b>{sum("done") + sum("failed") ? `${Math.round((sum("done") / (sum("done") + sum("failed"))) * 100)}%` : "–"}</b><span>Without failing</span></div><div className="tile neutral"><b>{rows.length} of {team.length}</b><span>Employees worked</span></div><div className="tile neutral"><b>{sum("files")}</b><span>Files delivered</span></div></div>
    <h3 className="sec">Employees</h3>
    {rows.map((r, i) => <button key={r.agent} className="row perf-row" onClick={() => setWho(r.agent)}><Score s={r.score} /><div className="grow"><b>{m(r.agent)?.name || "Former member"}</b><small>{m(r.agent)?.role} · {r.done} done{r.failed ? `, ${r.failed} failed` : ""}</small></div>{i === 0 && earns(r) && <span className="badge ok">Best this week</span>}<span aria-hidden>›</span></button>)}
    {!rows.length && <p className="muted center-t">No finished tasks in this week yet.</p>}
    <p className="muted small">Score of 100: finished without failing 60, amount of work 25, your opinion 15. The best one, and up to two more with 3 or more tasks and at least 90% success, get a certificate every Sunday evening.</p>
    {certs.length > 0 && <><h3 className="sec">Certificates</h3>{certs.slice(0, 40).map((x) => <button key={x.id} className="row perf-row" onClick={() => setCert(x.id)}><span aria-hidden>🏅</span><div className="grow"><b>{x.name}</b><small>{x.title} · {weekText(x.week)}{x.posted?.length ? " · posted" : ""}</small></div><span aria-hidden>›</span></button>)}</>}
    {open && <Certificate c={open} {...{ cc, setCC, queue, notify }} onClose={() => setCert(null)} />}</>;
}
