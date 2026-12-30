import { useState } from "react";
import { downloadFile } from "@rb/files.js";
import { metaPublish, metaAccounts } from "./meta.js";

// Publish a finished file to your Facebook Pages / Instagram accounts from the phone (its own network).
export default function MetaPublish({ file, cc, setCC, job, onClose, notify }) {
  const pages = cc.meta?.pages || [];
  const [sel, setSel] = useState(() => Object.fromEntries(pages.map((p) => [p.id, { facebook: false, instagram: false }])));
  const [caption, setCaption] = useState(job?.caption || ""), [step, setStep] = useState(""), [res, setRes] = useState(null);
  const pick = (id, k) => setSel((s) => ({ ...s, [id]: { ...s[id], [k]: !s[id]?.[k] } }));
  const targets = pages.map((p) => ({ page: p, ...sel[p.id] })).filter((t) => t.facebook || t.instagram);
  async function go() {
    setRes(null);
    try {
      setStep("Getting the file…");
      const blob = await downloadFile(file);
      const out = await metaPublish({ blob, name: file.name, caption, targets, onStep: setStep });
      setRes(out); setStep("");
      if (job) setCC({ queue: (cc.queue || []).map((q) => (q.id === job.id ? { ...q, published: [...(q.published || []), ...out.map((o) => o.text)] } : q)) });
      notify(out.every((o) => o.ok) ? "Published ✓" : "Some posts failed — see the list");
    } catch (e) { setStep(""); setRes([{ ok: false, text: e.message }]); }
  }
  return (
    <div className="rl">
      <div className="rl-top"><b>Publish</b><small>{file.name}</small><button className="ghost xs" onClick={onClose}>Close</button></div>
      <div className="body pub">
        {!pages.length && <p className="small">Connect Meta first: Access → “Meta (post to Facebook & Instagram)”.</p>}
        {pages.map((p) => <div key={p.id} className="card pub-row">
          <b>{p.name}</b>
          <label className="chk"><input type="checkbox" checked={!!sel[p.id]?.facebook} onChange={() => pick(p.id, "facebook")} /> Facebook page</label>
          {p.ig ? <label className="chk"><input type="checkbox" checked={!!sel[p.id]?.instagram} onChange={() => pick(p.id, "instagram")} /> Instagram @{p.ig.username}</label> : <small className="muted">No Instagram linked</small>}
        </div>)}
        <label>Caption<textarea rows={5} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Write the post text, hashtags…" /></label>
        {step && <div className="rl-wait"><span className="spin" />{step}</div>}
        {res && <div className="card">{res.map((o, i) => <p key={i} className={`small ${o.ok ? "ok-t" : "bad-t"}`}>{o.ok ? "✓" : "✗"} {o.text}{o.link && <> · <a href={o.link}>open</a></>}</p>)}</div>}
        <button className={`primary wide ${step ? "busy" : ""}`} disabled={!targets.length || !!step} onClick={go}>Publish to {targets.length || "…"} {targets.length === 1 ? "place" : "places"}</button>
        <p className="muted small">Goes out from this phone through Meta's official API — works even if Facebook is blocked on the PC's network.</p>
      </div>
    </div>
  );
}

// Access page: save a Meta token and load the Pages + Instagram accounts it can post to.
export function MetaConnect({ cc, setCC, notify }) {
  const [tok, setTok] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  async function connect(t) {
    setBusy(true); setErr("");
    try { const pages = await metaAccounts(t); if (!pages.length) throw new Error("This token sees no Pages — assign your Pages to the system user first."); await setCC({ meta: { token: t, pages, at: new Date().toISOString() } }); setTok(""); notify(`Meta connected: ${pages.length} page(s) ✓`); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <div className="form">
      {cc.meta?.pages?.length > 0 && <div className="small">{cc.meta.pages.map((p) => <div key={p.id}>✓ {p.name}{p.ig ? ` + Instagram @${p.ig.username}` : ""}</div>)}
        <button className={`ghost xs ${busy ? "busy" : ""}`} onClick={() => connect(cc.meta.token)}>Refresh list</button></div>}
      <input type="password" value={tok} onChange={(e) => setTok(e.target.value)} placeholder="Meta system-user access token (EAA…)" />
      <button className={`primary sm ${busy ? "busy" : ""}`} disabled={tok.length < 20 || busy} onClick={() => connect(tok.trim())}>Connect</button>
      {err && <p className="error small">{err}</p>}
      <details className="small"><summary>How to get the token (once, free, from your phone)</summary><ol className="steps">
        <li>developers.facebook.com → My Apps → Create app → type “Business” → connect it to the Resilience Technologies Labs portfolio.</li>
        <li>In the app add the products “Facebook Login for Business” and “Instagram”.</li>
        <li>Business Suite → Settings → Users → System users → Add → name “RTL Command Center”, role Admin.</li>
        <li>Assign assets → all Pages and Instagram accounts → Full control.</li>
        <li>Generate token → choose your app → Expiration: Never → tick: pages_show_list, pages_read_engagement, pages_manage_posts, publish_video, instagram_basic, instagram_content_publish, business_management → Generate.</li>
        <li>Copy it and paste here, then Connect.</li>
      </ol></details>
    </div>
  );
}
