import { useEffect, useState } from "react";
import { uploadFile } from "@rb/files.js";
import { rpc } from "./voice.js";
import { ADMIN_CONNECT } from "./desks.js";

// The Command Center as the admin panel of every app: the runner calls the app's own admin API with the login saved in the
// Record Book. The app's real admin panel stays as it is. Every change here is one tap by the owner.
const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);
function rowsOf(j, field) {
  if (field) { const v = field.split(".").reduce((o, k) => o?.[k], j); if (Array.isArray(v)) return v; }
  if (Array.isArray(j)) return j; if (!isObj(j)) return null;
  const arr = (o) => Object.values(o).filter((v) => Array.isArray(v) && v.every(isObj)).sort((a, b) => b.length - a.length)[0];
  return arr(j) || Object.values(j).filter(isObj).map(arr).find(Boolean) || null;
}
const idOf = (r, f) => r?.[f || ""] ?? r?.id ?? r?._id ?? r?.uuid ?? r?.slug;
const titleOf = (r) => { for (const k of ["title", "name", "fullName", "displayName", "email", "username", "subject", "question", "label", "slug", "id", "_id"]) if (r?.[k] && typeof r[k] !== "object") return String(r[k]); return "Item"; };
const short = (r) => Object.entries(r).filter(([k, v]) => v !== null && v !== "" && typeof v !== "object" && !/^(_?id|title|name|password|hash|token)/i.test(k) && !/password|hash|token|secret/i.test(k)).slice(0, 4).map(([k, v]) => `${k}: ${String(v).slice(0, 40)}`).join(" · ");
const HIDE = /password|hash|token|secret/i;
async function call(app, method, path, body) {
  const r = await rpc("admin-call", { app, method, path, body }, 60000); let j = null; try { j = JSON.parse(r.text); } catch {}
  if (r.status < 200 || r.status > 299) throw new Error(j?.error?.message || j?.error || j?.message || `The app answered ${r.status}.`);
  return j ?? r.text;
}

export default function AdminPanels({ cc, notify, queue, back, team, start }) {
  const list = (cc.apps || []).filter((a) => a.hasAdmin), [app, setApp] = useState(start || null);
  if (app) return <Panel app={app} info={list.find((a) => a.name === app)} notify={notify} queue={queue} back={() => setApp(null)} cc={cc} team={team} />;
  const state = (a) => (a.adminOk ? "Connected" : a.admin ? a.adminError || "Not tested yet" : "Being connected");
  return <><button className="link back" onClick={back}>‹ Desks</button><h2 className="title">🛠 Admin panels</h2>
    <p className="muted small">See and change each app's data here, without opening its admin page. Or say it to the app's manager: “upload this video to NET360”.</p>
    {[...list].sort((a, b) => !!b.adminOk - !!a.adminOk || a.name.localeCompare(b.name)).map((a) => <button key={a.name} className="card item item-head" onClick={() => setApp(a.name)}><div className="grow"><b>{a.name}</b><small>{state(a)}{(() => { const m = team.find((t) => t.id === cc.appOwners?.[a.name]); return m ? ` · ${m.name}` : ""; })()}</small></div><span className={`badge ${a.adminOk ? "ok" : "neutral"}`}>{a.adminOk ? "Open" : "Setup"}</span></button>)}
    {!list.length && <p className="muted center-t">The list appears after the runner's daily scan.</p>}</>;
}

function Panel({ app, info, notify, queue, back }) {
  const [d, setD] = useState(null), [err, setErr] = useState(""), [res, setRes] = useState(null);
  useEffect(() => { rpc("admin-info", { app }).then((r) => { setD(r); setRes(r.resources.find((x) => x.list) || r.resources[0] || null); }, (e) => setErr(e.message)); }, [app]);
  const fix = () => queue("backend", ADMIN_CONNECT(app), { title: `Connect admin: ${app}` });
  return <><button className="link back" onClick={back}>‹ Admin panels</button><h2 className="title">{app}</h2>
    {info?.adminUrl && <p className="small"><a href={info.adminUrl} target="_blank" rel="noreferrer">Its own admin page</a></p>}
    {err && <p className="error">{err}</p>}{!d && !err && <p className="muted">Opening…</p>}
    {d && !d.resources.length && <div className="card"><p>This admin isn't mapped yet. Faisal reads its code and connects it; the work is already in line. To do this one first:</p><button className="primary sm" onClick={fix}>Connect this one now</button></div>}
    {d?.resources.length > 0 && <><div className="chips">{d.resources.map((r) => <button key={r.name} className={`ghost xs ${res === r ? "on" : ""}`} aria-pressed={res === r} onClick={() => setRes(r)}>{r.name}</button>)}</div>
      {res && <Resource key={res.name} app={app} r={res} notify={notify} fix={fix} />}</>}</>;
}

function Resource({ app, r, notify, fix }) {
  const [j, setJ] = useState(null), [err, setErr] = useState(""), [open, setOpen] = useState(null), [q, setQ] = useState(""), [n, setN] = useState(40), [add, setAdd] = useState(false);
  const load = () => { if (!r.list) return setJ([]); setErr(""); setJ(null); call(app, "GET", r.list).then(setJ, (e) => setErr(e.message)); };
  useEffect(load, []);
  const rows = j === null ? null : rowsOf(j, r.itemsField), path = (x) => r.item.replace(/:\w+/, encodeURIComponent(idOf(x, r.idField)));
  const shown = (rows || []).filter((x) => !q || JSON.stringify(x).toLowerCase().includes(q.toLowerCase()));
  return <>
    {err && <div className="card"><p className="error">{err}</p><div className="actions"><button className="ghost sm" onClick={load}>Try again</button><button className="ghost sm" onClick={fix}>Let Faisal fix the connection</button></div></div>}
    {j === null && !err && <p className="muted">Reading {r.name}…</p>}
    <div className="actions wrap">{r.add && <button className="ghost sm" onClick={() => setAdd(!add)}>{add ? "Close" : "Add new"}</button>}{r.upload && <Up app={app} r={r} notify={notify} done={load} />}{j !== null && <button className="ghost sm" onClick={load}>Refresh</button>}</div>
    {add && <Edit value={template(rows?.[0], r)} isNew save={async (v) => { await call(app, "POST", r.add, v); notify("Added."); setAdd(false); load(); }} />}
    {rows?.length > 8 && <input className="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${rows.length} items`} />}
    {shown.slice(0, n).map((x, i) => { const id = idOf(x, r.idField) ?? i; return <div key={id} className="card item"><button className="item-head" aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)}><div className="grow"><b dir="auto">{titleOf(x)}</b><small dir="auto">{short(x)}</small></div></button>
      {open === id && <div className="item-body"><Edit value={x} readOnly={!r.save}
        save={async (v, changed) => { if (!window.confirm(`Save this change in ${app}? Users see it at once.`)) return; await call(app, r.save, path(x), r.save === "PATCH" ? changed : v); notify("Saved in the app."); load(); }}
        del={r.del ? async () => { if (!window.confirm(`Delete "${titleOf(x)}" from ${app}? This can't be undone.`)) return; await call(app, "DELETE", path(x)); notify("Deleted."); setOpen(null); load(); } : null} /></div>}</div>; })}
    {shown.length > n && <button className="ghost wide" onClick={() => setN(n + 60)}>Show more ({shown.length - n})</button>}
    {rows && !rows.length && <p className="muted center-t">Nothing here yet.</p>}
    {j !== null && !rows && <div className="card">{isObj(j) ? Object.entries(j).filter(([k]) => !HIDE.test(k)).map(([k, v]) => <div key={k} className="bg-row"><div className="grow"><b>{k}</b></div><span className="cut">{typeof v === "object" ? JSON.stringify(v).slice(0, 160) : String(v)}</span></div>) : <p className="small">{String(j).slice(0, 2000)}</p>}</div>}
  </>;
}
const template = (x, r) => { const o = {}; for (const f of r.fields || []) o[f] = ""; if (!r.fields) for (const [k, v] of Object.entries(x || { title: "" })) if (!/^_?id$|createdAt|updatedAt|created_at|updated_at|__v/i.test(k) && !HIDE.test(k)) o[k] = typeof v === "number" ? 0 : typeof v === "boolean" ? false : Array.isArray(v) ? [] : isObj(v) ? {} : ""; return o; };

function Edit({ value, save, del, isNew, readOnly }) {
  const keys = Object.keys(value).filter((k) => !HIDE.test(k)), [f, setF] = useState(() => Object.fromEntries(keys.map((k) => [k, typeof value[k] === "object" && value[k] !== null ? JSON.stringify(value[k], null, 1) : value[k]]))), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const locked = (k) => readOnly || (!isNew && /^(_?id|uuid|__v|createdAt|updatedAt|created_at|updated_at)$/i.test(k));
  const run = (fn) => async () => { setErr(""); setBusy(true); try { await fn(); } catch (e) { setErr(e.message); } setBusy(false); };
  const submit = run(async () => {
    const out = { ...value }, changed = {};
    for (const k of keys) { let v = f[k]; const old = value[k]; if (typeof old === "object" && old !== null) { try { v = JSON.parse(v); } catch { throw new Error(`${k} is not written correctly.`); } } else if (typeof old === "number" && v !== "") { v = Number(v); if (Number.isNaN(v)) throw new Error(`${k} must be a number.`); } if (JSON.stringify(v) !== JSON.stringify(old)) changed[k] = v; out[k] = v; }
    for (const k of Object.keys(out)) if (HIDE.test(k)) delete out[k];
    if (isNew) for (const k of keys) if (out[k] === "") delete out[k];
    if (!isNew && !Object.keys(changed).length) throw new Error("Nothing was changed.");
    await save(out, changed);
  });
  return <div className="form">{keys.map((k) => typeof value[k] === "boolean" ? <label key={k} className="chk"><input type="checkbox" checked={!!f[k]} disabled={locked(k)} onChange={(e) => setF({ ...f, [k]: e.target.checked })} /> {k}</label>
    : <label key={k}>{k}{(typeof value[k] === "object" && value[k] !== null) || String(f[k] ?? "").length > 60 ? <textarea rows={4} dir="auto" value={f[k] ?? ""} readOnly={locked(k)} onChange={(e) => setF({ ...f, [k]: e.target.value })} /> : <input dir="auto" value={f[k] ?? ""} readOnly={locked(k)} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}</label>)}
    {err && <p className="error">{err}</p>}
    <div className="actions">{!readOnly && <button type="button" className="primary sm" disabled={busy} onClick={submit}>{busy ? "Saving…" : isNew ? "Add" : "Save"}</button>}{del && <button type="button" className="ghost sm danger" disabled={busy} onClick={run(del)}>Delete</button>}</div></div>;
}
function Up({ app, r, notify, done }) {
  const [busy, setBusy] = useState("");
  return <label className={`ghost sm attach-btn ${busy ? "busy" : ""}`}>{busy || "⬆ Upload a file"}<input type="file" hidden disabled={!!busy} onChange={async (e) => {
    const f = e.target.files[0]; e.target.value = ""; if (!f || !window.confirm(`Put ${f.name} into ${app}? Users will see it.`)) return;
    try { setBusy("Uploading…"); const m = await uploadFile(f, (x) => setBusy(`Uploading… ${Math.round(x * 100)}%`)); setBusy("Putting it into the app…"); const o = await rpc("admin-upload", { app, path: r.upload.path, field: r.upload.field, extra: { title: f.name.replace(/\.\w+$/, ""), ...(r.upload.extra || {}) }, file: m }, 300000); if (o.status > 299) throw new Error(`The app answered ${o.status}: ${o.text.slice(0, 160)}`); notify("It is in the app now."); done(); }
    catch (x) { notify(x.message); } setBusy("");
  }} /></label>;
}
