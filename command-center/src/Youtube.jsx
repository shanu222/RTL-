import { useState } from "react";
import { rpc } from "./voice.js";
import { connectGoogle, YOUTUBE } from "./google.js";

// Every channel is allowed once on Google's own page. After that videos go up without YouTube Studio.
export function YoutubeCard({ cc, setCC, notify }) {
  const l = cc.ytChannels || [], [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const go = async () => { setErr(""); setBusy(true); try { const r = await connectGoogle(cc.googleApp.id, "", () => true, YOUTUBE); notify(`${r.title} is connected.`); } catch (e) { setErr(e.message); } setBusy(false); };
  return <section className="card"><h3>YouTube channels ({l.length})</h3>
    <p className="small">Videos go straight to the channel, no YouTube Studio. Connect each channel once: choose the Google account, then the channel, then Allow. For the next channel tap the button again.</p>
    {l.map((c) => <div key={c.id} className="bg-row"><div className="grow"><b>{c.title}</b><small>✓ {c.handle || "connected"}</small></div>
      <button className="ghost xs danger" onClick={() => window.confirm(`Disconnect ${c.title}? Nothing is deleted on YouTube.`) && setCC((k) => ({ ytChannels: (k.ytChannels || []).filter((x) => x.id !== c.id) }))}>Remove</button></div>)}
    {cc.googleApp ? <button className="primary sm" disabled={busy} onClick={go}>{busy ? "Waiting for Google…" : l.length ? "Connect another channel" : "Connect a channel"}</button> : <p className="small bad-t">Add the Google file first (Inboxes, above).</p>}
    {cc.googleApp && <p className="muted small">Google may say the app isn't verified, because it is your own private app: tap Advanced, then continue.</p>}
    {err && <p className="error">{err}</p>}</section>;
}

// Upload one finished video from the app. He fills it in and taps Upload himself.
export function YoutubePublish({ file, job, cc, onClose, notify }) {
  const l = cc.ytChannels || [], [f, setF] = useState({ channel: l.length === 1 ? l[0].id : "", title: (job?.title || file.name.replace(/\.\w+$/, "")).slice(0, 100), description: job?.caption || "", tags: "", privacy: "public", kids: "", ai: "", when: "" });
  const [busy, setBusy] = useState(false), [res, setRes] = useState(null), set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const go = async () => { setBusy(true); setRes(null); try { const r = await rpc("yt-upload", { file, channel: f.channel, title: f.title, description: f.description, tags: f.tags.split(",").map((t) => t.trim()).filter(Boolean), privacy: f.privacy, kids: f.kids === "yes", ai: f.ai === "yes", publishAt: f.when ? new Date(f.when).toISOString() : undefined }, 30 * 60000); setRes(r); notify("The video is on YouTube."); } catch (e) { setRes({ error: /didn't answer/.test(e.message) ? "No answer yet. Look at the channel before trying again, so the video doesn't go up twice." : e.message }); } setBusy(false); };
  return <div className="rl"><div className="rl-top"><b>YouTube</b><small>{file.name}</small><button className="ghost xs" onClick={onClose}>Close</button></div><div className="body pub">
    {!l.length && <p className="small">Connect a channel first: Connect → YouTube channels.</p>}
    <label>Channel<select value={f.channel} onChange={set("channel")}><option value="">Choose…</option>{l.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
    <label>Title<input value={f.title} maxLength={100} onChange={set("title")} /></label>
    <label>Description<textarea rows={5} value={f.description} onChange={set("description")} /></label>
    <label>Tags, with commas<input value={f.tags} onChange={set("tags")} /></label>
    <label>Who can see it<select value={f.privacy} onChange={set("privacy")}><option value="public">Everyone</option><option value="unlisted">Only with the link</option><option value="private">Only me</option></select></label>
    <label>Publish later (optional)<input type="datetime-local" value={f.when} onChange={set("when")} /></label>
    <label>Is it made for children?<select value={f.kids} onChange={set("kids")}><option value="">Choose…</option><option value="no">No</option><option value="yes">Yes</option></select></label>
    <label>Does it show realistic people, places or events made with AI?<select value={f.ai} onChange={set("ai")}><option value="">Choose…</option><option value="no">No</option><option value="yes">Yes</option></select></label>
    {busy && <div className="rl-wait"><span className="spin" />Uploading from your PC. Large videos take a few minutes.</div>}
    {res && <p className={`small ${res.error ? "bad-t" : "ok-t"}`}>{res.error ? `✗ ${res.error}` : <>✓ {res.channel}, {res.publishAt ? `goes public ${new Date(res.publishAt).toLocaleString()}` : res.privacy}. <a href={res.link} target="_blank" rel="noreferrer">Open</a>{res.note ? ` ${res.note}` : ""}</>}</p>}
    <button className="primary wide" disabled={busy || !f.channel || !f.title.trim() || !f.kids || !f.ai || !!res?.link} onClick={go}>Upload to YouTube</button></div></div>;
}
