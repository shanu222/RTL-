import { useState } from "react";

// Everything the team needs, asked for once at the start so no job later stops with "I don't have access".
// Tokens already saved in the Record Book's Sync page are reused (nothing to type again).
export function accessItems(book) {
  const s = book.settings.sync || {}, cc = book.settings.commandCenter || {}, done = cc.accessDone || {};
  return [
    { id: "claude", title: "Claude login on the PC (your plan)", who: "Everyone", ok: cc.runner?.claude === "plan" || !!cc.anthropicKey, how: "Either: on the PC double-click \"Log in to Claude.bat\" once and sign in with your Claude account (uses your plan, no extra bill) — or paste an API key in Settings (pay per use). You can set up both and choose which one in Settings.", where: "settings" },
    { id: "github", title: "GitHub", who: "Developers, Maintenance", ok: !!s.github?.token, how: "Already used by Sync. If missing: Record Book → Sync → GitHub token. On the PC also run: gh auth login." },
    { id: "vercel", title: "Vercel", who: "Web team, Domains", ok: !!s.vercel?.token, how: "Record Book → Sync → Vercel token (reused by the runner)." },
    { id: "railway", title: "Railway", who: "Backend, Deployment", ok: !!s.railway?.token, how: "Record Book → Sync → Railway token (reused by the runner)." },
    { id: "cloudflare", title: "Cloudflare", who: "Domains, Storage", ok: !!s.cloudflare?.token, how: "Record Book → Sync → Cloudflare token." },
    { id: "play", title: "Google Play Console", who: "Play Publisher", ok: !!s.google?.serviceAccountJson && !!done.play, how: "Service account is in Sync. Also sign in to Play Console once in the runner's browser (start the runner, it opens the browser on the first Play job) and tick Done." },
    { id: "namecheap", title: "Namecheap", who: "Domain & DNS", ok: !!cc.namecheap?.apiKey, how: "Namecheap → Profile → Tools → API Access → enable, whitelist your PC's IP, then paste username + API key below.", input: "namecheap" },
    { id: "meta", title: "Meta Business Suite (Facebook + Instagram)", who: "Social Media Manager", ok: !!done.meta, how: "Don't share passwords. In the runner's browser, sign in to business.facebook.com with your own account once — the portfolio 'Resilience Technologies Labs' already gives you admin on every Page and Instagram. Tick Done." },
    { id: "youtube", title: "YouTube / TikTok / LinkedIn", who: "Social Media Manager", ok: !!done.youtube, how: "Sign in once in the runner's browser (same Google account as the channel). Tick Done." },
    { id: "gmail", title: "Gmail inboxes", who: "Gmail Watcher", ok: !!done.gmail, how: "Sign in to each Gmail in the runner's browser (Google lets one browser hold several accounts). Tick Done." },
    { id: "google", title: "Google account for video tools", who: "Video Generator", ok: !!done.google, how: "Sign in to ONE Google account in the runner's browser for Flow / Gemini. Tick Done." },
    { id: "drive", title: "Google Drive (for sending you files)", who: "Video, Office", ok: !!done.drive, how: "Same browser sign-in; the team uploads finished files to a folder 'RTL Command Center' and sends you the link. Tick Done." },
    { id: "secp", title: "SECP eServices", who: "Company Secretary", ok: !!done.secp, how: "Sign in to eservices.secp.gov.pk once in the runner's browser. Filing and fees always wait for your yes. Tick Done." },
    { id: "canva", title: "Canva", who: "Editor, Graphics", ok: !!done.canva, how: "Sign in to canva.com in the runner's browser. Tick Done." },
  ];
}

export default function Access({ book, setCC }) {
  const cc = book.settings.commandCenter || {}, items = accessItems(book);
  const [nc, setNc] = useState({ user: cc.namecheap?.user || "", apiKey: "" });
  const mark = (id, v) => setCC({ accessDone: { ...(cc.accessDone || {}), [id]: v } });
  const okCount = items.filter((i) => i.ok).length;
  return (
    <>
      <h2 className="title">Access <span className="count">{okCount}/{items.length} ready</span></h2>
      <p className="muted small">Give everything once here; the team won't stop later for access. Tokens and keys stay encrypted in your vault. Sign-ins happen in the runner's own browser on your PC — passwords are typed there by you, never stored here.</p>
      {items.map((i) => (
        <div key={i.id} className={`card acc ${i.ok ? "ok" : ""}`}>
          <div className="acc-head"><span className="tick">{i.ok ? "✓" : "○"}</span><div><b>{i.title}</b><small>{i.who}</small></div></div>
          {!i.ok && <p className="small">{i.how}</p>}
          {i.input === "namecheap" && !i.ok && <div className="form">
            <input value={nc.user} onChange={(e) => setNc({ ...nc, user: e.target.value })} placeholder="Namecheap username" autoCapitalize="off" />
            <input type="password" value={nc.apiKey} onChange={(e) => setNc({ ...nc, apiKey: e.target.value })} placeholder="Namecheap API key" />
            <button className="primary sm" disabled={!nc.user || !nc.apiKey} onClick={() => setCC({ namecheap: { user: nc.user.trim(), apiKey: nc.apiKey.trim() } })}>Save</button></div>}
          {["play", "meta", "youtube", "gmail", "google", "drive", "secp", "canva"].includes(i.id) && <button className="ghost xs" onClick={() => mark(i.id, !cc.accessDone?.[i.id])}>{cc.accessDone?.[i.id] ? "Undo" : "Done — I signed in"}</button>}
        </div>))}
    </>
  );
}
