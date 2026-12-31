import { AppsCard } from "./Apps.jsx";
import { useState } from "react";
import RemoteLogin, { SIGNIN_SITES } from "./RemoteLogin.jsx";
import { MetaConnect } from "./MetaPublish.jsx";
import { InboxesCard, WhatsAppCard, VoiceCard, MetaLiveCard } from "./Inboxes.jsx";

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
    { id: "play", title: "Google Play Console", who: "Play Publisher", ok: !!s.google?.serviceAccountJson && !!done.play, how: "Service account is in Sync. Also sign in to Play Console once with Sign in to websites.bat on the PC (start the runner, it opens the browser on the first Play job) and tick Done." },
    { id: "namecheap", title: "Namecheap", who: "Domain & DNS", ok: !!cc.namecheap?.apiKey, how: "Namecheap → Profile → Tools → API Access → enable, whitelist your PC's IP, then paste username + API key below.", input: "namecheap" },
    { id: "companymail", title: "Company email (Zoya)", who: "Company Email Manager", ok: (cc.mailAccounts || []).some((a) => /sustainablesolution360/.test(a.address)) || (!!cc.companyMail?.url && !!done.companymail), how: "Easiest way — no API: put your company address and the link you open to read it (your webmail, e.g. Google Workspace → mail.google.com, Zoho → mail.zoho.com, Hostinger → mail.hostinger.com, cPanel → yourdomain.com/webmail). Save, then sign in once with \"Sign in from phone\" or in the team browser on the PC, and tick Done.", input: "companymail" },
    { id: "openai", title: "Better hearing (OpenAI speech)", who: "Voice — all team members", ok: !!cc.openai?.apiKey, how: "Optional, small cost. platform.openai.com → sign in → Billing: add a payment method and a little credit (e.g. $5) → API keys → Create new secret key → copy it and paste it below. The app then hears mixed Urdu / Hindi / English much better.", input: "openai" },
    { id: "resend", title: "Resend (app emails)", who: "Backend, Login & Firebase", ok: !!cc.resend?.apiKey, how: "resend.com → API Keys → Create API key → Permission: Full access → copy and paste it below.", input: "resend" },
    { id: "firebase", title: "Firebase console", who: "Login & Firebase Specialist", ok: !!done.firebase, how: "Sign in with the Google account that owns your Firebase projects (Sign in from phone, or Sign in to websites.bat)." },
    { id: "admob", title: "AdMob", who: "AdMob & Monetisation", ok: !!done.admob, how: "Sign in with the Google account that owns your AdMob apps." },
    { id: "metaapi", title: "Meta API (post to Facebook & Instagram)", who: "Social Media Manager", ok: !!cc.meta?.pages?.length, how: "Lets the phone (and the PC, when Facebook isn't blocked there) publish to your Pages and Instagram. Free.", input: "metaapi" },
    { id: "meta", title: "Meta Business Suite (Facebook + Instagram)", who: "Social Media Manager", ok: !!done.meta, how: "Don't share passwords. In the runner's browser, sign in to business.facebook.com with your own account once — the portfolio 'Resilience Technologies Labs' already gives you admin on every Page and Instagram. Tick Done." },
    { id: "linkedin", title: "LinkedIn (company page)", who: "Social Media Manager", ok: !!done.linkedin, how: "Sign in once in the team's browser (Sign in to websites.bat on the PC, or Sign in from phone) with the account that is admin of the RTL company page. Tick Done." },
    { id: "youtube", title: "YouTube / TikTok", who: "Social Media Manager", ok: !!done.youtube, how: "Sign in once with Sign in to websites.bat on the PC (same Google account as the channel). Tick Done." },
    { id: "gmail", title: "Gmail inboxes", who: "Gmail Watcher", ok: (cc.mailAccounts || []).some((a) => a.kind === "gmail") || !!done.gmail, how: "Sign in to each Gmail with Sign in to websites.bat on the PC (Google lets one browser hold several accounts). Tick Done." },
    { id: "google", title: "Your Google accounts (Flow, Drive, YouTube…)", who: "Video Generator", ok: !!done.google, input: "google", how: "Paste your Google emails below, one per line (no passwords) and tap Save accounts. Then run Sign in to websites.bat on the PC: it opens one tab per email for you to sign in once." },
    { id: "drive", title: "Google Drive (for sending you files)", who: "Video, Office", ok: !!done.drive, how: "Same browser sign-in; the team uploads finished files to a folder 'RTL Command Center' and sends you the link. Tick Done." },
    { id: "secp", title: "SECP eServices", who: "Company Secretary", ok: !!done.secp, how: "Sign in to eservices.secp.gov.pk once with Sign in to websites.bat on the PC. Filing and fees always wait for your yes. Tick Done." },
    { id: "canva", title: "Canva", who: "Editor, Graphics", ok: !!done.canva, how: "Sign in to canva.com with Sign in to websites.bat on the PC. Tick Done." },
  ];
}

// Real status from the PC runner's connection check (tokens tested, websites opened in the team browser).
const HEALTH_IDS = { claude: ["claude"], github: ["github"], vercel: ["vercel"], railway: ["railway"], cloudflare: ["cloudflare"], namecheap: ["namecheap"],
  play: ["play"], meta: ["meta"], metaapi: ["metaapi"], resend: ["resend"], firebase: ["firebase"], admob: ["admob"], youtube: ["youtube"], linkedin: ["linkedin"], gmail: ["gmail"], google: ["google", "flow"], drive: ["drive"], secp: ["secp"], canva: ["canva"] };
export function healthOf(cc, id) {
  const h = cc.health?.items; if (!h) return null;
  const parts = (HEALTH_IDS[id] || []).map((k) => h[k]).filter(Boolean);
  if (!parts.length) return null;
  return { ok: parts.every((p) => p.ok === true) ? true : parts.some((p) => p.ok === false) ? false : null, detail: parts.map((p) => p.detail).join(" · ") };
}

// One source of truth for "x/y ready" — the Home banner and the Access page show the same number.
export function accessStatus(book) {
  const cc = book.settings.commandCenter || {};
  const base = accessItems(book), apiOk = base.find((i) => i.id === "metaapi")?.ok;
  return base.map((i) => {
    const h = healthOf(cc, i.id);
    if (i.id === "meta" && apiOk) return { ...i, ok: true, checked: { ok: true, detail: h?.ok === true ? "Signed in" : "Not needed — posting, comments and insights go through the Meta API" } };
    if (i.id === "gmail" && i.ok && (cc.mailAccounts || []).some((a) => a.kind === "gmail")) { const bad = (cc.mailAccounts || []).filter((a) => cc.mail?.[a.id]?.error); return { ...i, ok: !bad.length, checked: { ok: !bad.length, detail: bad.length ? bad.map((a) => `${a.address}: ${cc.mail[a.id].error}`).join(" ") : "Connected directly" } }; }
    if (!h) return i;
    if (i.id === "metaapi" && i.ok && h.ok !== true) return { ...i, checked: { ok: true, detail: h.blocked ? "Connected — posts go out from the phone (Facebook is blocked on the PC's network)" : "Connected" } };
    if (i.id === "resend" && i.ok && h.ok !== true) return { ...i, checked: { ok: null, detail: "Saved — press Check to test it" } };
    if (i.id === "namecheap" && i.ok) return { ...i, checked: { ok: true, detail: `Saved for ${cc.namecheap.user}` } };
    return { ...i, ok: h.ok === true, checked: h };
  });
}

export default function Access({ book, setCC, notify = () => {}, queue }) {
  const cc = book.settings.commandCenter || {};
  const items = accessStatus(book);
  const [busy, setBusy] = useState(""), [signin, setSignin] = useState(null), [showReady, setShowReady] = useState(false);
  if (signin) return <RemoteLogin site={signin} onClose={(ok) => { setSignin(null); if (ok) notify("Signed in? Checking connections on your PC…"); }} />;
  const run = async (id, fn, done) => { setBusy(id); try { const ok = await fn(); if (ok !== false && done) notify(done); } finally { setBusy(""); } };
  const asked = cc.healthRequest && (!cc.health?.at || cc.healthRequest > cc.health.at);
  const [nc, setNc] = useState({ user: cc.namecheap?.user || "", apiKey: "" });
  const [ga, setGa] = useState((cc.googleAccounts || []).join("\n")), [rs, setRs] = useState("");
  const [oa, setOa] = useState("");
  const [cm, setCm] = useState({ address: cc.companyMail?.address || "shahnawaz@sustainablesolution360.com", url: cc.companyMail?.url || "" });
  const [yt, setYt] = useState((cc.youtubeChannels || []).join("\n"));
  const mark = (id, v) => setCC({ accessDone: { ...(cc.accessDone || {}), [id]: v } });
  const okCount = items.filter((i) => i.ok).length;
  return (
    <>
      <h2 className="title">Access <span className="count">{okCount}/{items.length} ready</span></h2>
      <button className={`primary wide ${asked || busy === "hc" ? "busy" : ""}`} disabled={asked || !!busy} onClick={() => run("hc", () => setCC({ healthRequest: new Date().toISOString() }), "Asked your PC to check — results in about a minute")}>{asked ? "Checking on your PC… (about a minute)" : "Check all connections now"}</button>
      <InboxesCard cc={cc} setCC={setCC} notify={notify} />
      <WhatsAppCard cc={cc} setCC={setCC} signIn={setSignin} />
      <VoiceCard cc={cc} setCC={setCC} notify={notify} />
      <MetaLiveCard />
      {queue && <AppsCard cc={cc} setCC={setCC} notify={notify} queue={queue} />}
      <div className="card"><b>Keep data up to date</b>
        <p className="muted small">Your PC runs the Record Book sync by itself{Number(cc.autoSyncHours ?? 3) > 0 ? ` every ${cc.autoSyncHours ?? 3} hours` : " only when you ask"} and refreshes Facebook / Instagram numbers. Last sync: {book.settings.sync?.lastRun ? new Date(book.settings.sync.lastRun).toLocaleString() : "never"}{book.settings.sync?.lastRunBy ? ` (${book.settings.sync.lastRunBy})` : ""}.</p>
        <div className="actions">
          <button className={`primary sm ${busy === "sy" || (cc.syncRequest && (!cc.syncDone || cc.syncRequest > cc.syncDone)) ? "busy" : ""}`} disabled={!!busy || (cc.syncRequest && (!cc.syncDone || cc.syncRequest > cc.syncDone))} onClick={() => run("sy", () => setCC({ syncRequest: new Date().toISOString() }), "Asked your PC to sync now")}>{cc.syncRequest && (!cc.syncDone || cc.syncRequest > cc.syncDone) ? "Syncing on your PC…" : "Sync now"}</button>
          <select value={String(cc.autoSyncHours ?? 3)} onChange={(e) => setCC({ autoSyncHours: Number(e.target.value) })} aria-label="Automatic sync">
            <option value="1">Every hour</option><option value="3">Every 3 hours</option><option value="6">Every 6 hours</option><option value="24">Once a day</option><option value="0">Only when I ask</option>
          </select></div></div>
      {cc.health?.at && <p className="muted small">Last checked by your PC: {new Date(cc.health.at).toLocaleString()}</p>}
      <p className="muted small">Give everything once. Website sign-ins: on the PC double-click "Sign in to websites.bat" — it opens the team's browser with every site in tabs; you type passwords there yourself.</p>
      <h3 className="sec">{items.some((i) => !i.ok) ? "Still needs you" : "Everything is connected"}</h3>
      {[...items.filter((i) => !i.ok), ...(showReady ? items.filter((i) => i.ok) : [])].map((i) => (
        <div key={i.id} className={`card acc ${i.ok ? "ok" : ""}`}>
          <div className="acc-head"><span className="tick">{i.ok ? "✓" : "○"}</span><div><b>{i.title}</b><small>{i.who}</small></div></div>
          {i.checked && <p className={`small ${i.checked.ok ? "ok-t" : i.checked.ok === false ? "bad-t" : "muted"}`}>{i.checked.ok ? "✓ " : i.checked.ok === false ? "✗ " : "? "}{i.checked.detail}</p>}
          {!i.ok && <p className="small">{i.how}</p>}
          {i.input === "namecheap" && !i.ok && <div className="form">
            <input value={nc.user} onChange={(e) => setNc({ ...nc, user: e.target.value })} placeholder="Namecheap username" autoCapitalize="off" />
            <input type="password" value={nc.apiKey} onChange={(e) => setNc({ ...nc, apiKey: e.target.value })} placeholder="Namecheap API key" />
            <button className={`primary sm ${busy === "nc" ? "busy" : ""}`} disabled={!nc.user || !nc.apiKey || !!busy} onClick={() => run("nc", () => setCC({ namecheap: { user: nc.user.trim(), apiKey: nc.apiKey.trim() } }), "Namecheap saved ✓")}>{busy === "nc" ? "Saving…" : "Save"}</button></div>}
          {SIGNIN_SITES[i.id] && <button className="ghost xs signin-btn" onClick={() => setSignin(SIGNIN_SITES[i.id])}>📱 Sign in from phone</button>}
          {i.id === "google" && <button className="ghost xs signin-btn" onClick={() => setSignin(SIGNIN_SITES.flow)}>📱 Open Google Flow</button>}
          {i.input === "metaapi" && <MetaConnect cc={cc} setCC={setCC} notify={notify} />}
          {i.input === "resend" && !i.ok && <div className="form">
            <input type="password" value={rs} onChange={(e) => setRs(e.target.value)} placeholder="Resend API key (re_…)" />
            <button className={`primary sm ${busy === "rs" ? "busy" : ""}`} disabled={!rs.startsWith("re_") || !!busy} onClick={() => run("rs", () => setCC({ resend: { apiKey: rs.trim() } }), "Resend key saved ✓")}>Save</button></div>}
          {i.input === "google" && <div className="form">
            <textarea rows={3} value={ga} onChange={(e) => setGa(e.target.value)} placeholder={"one email per line, e.g.\nshanu1998end@gmail.com"} />
            <button className={`primary sm ${busy === "ga" ? "busy" : ""}`} disabled={!!busy} onClick={() => run("ga", () => setCC({ googleAccounts: ga.split(/[\s,]+/).map((x) => x.trim()).filter((x) => /@/.test(x)) }), "Google accounts saved ✓")}>{busy === "ga" ? "Saving…" : "Save accounts"}</button></div>}
          {i.input === "companymail" && <div className="form">
            <input value={cm.address} onChange={(e) => setCm({ ...cm, address: e.target.value })} placeholder="Company email address" inputMode="email" />
            <input value={cm.url} onChange={(e) => setCm({ ...cm, url: e.target.value })} placeholder="Webmail link, e.g. https://mail.zoho.com" inputMode="url" />
            <div className="actions"><button className={`primary sm ${busy === "cm" ? "busy" : ""}`} disabled={!cm.url.startsWith("http") || !!busy} onClick={() => run("cm", () => setCC({ companyMail: { address: cm.address.trim(), url: cm.url.trim() } }), "Saved ✓ — now sign in once")}>Save</button>
            {cc.companyMail?.url && <button className="ghost sm" disabled={!!busy} onClick={() => setSignin(["Company email", cc.companyMail.url])}>📱 Sign in from phone</button>}
            <button className={`ghost xs ${busy === "companymail" ? "busy" : ""}`} disabled={!!busy || !cc.companyMail?.url} onClick={() => run("companymail", () => mark("companymail", !cc.accessDone?.companymail), "Saved ✓")}>{cc.accessDone?.companymail ? "Undo" : "Done — I signed in"}</button></div></div>}
          {i.input === "openai" && <div className="form">
            {i.ok && <p className="small ok-t">✓ Key saved — the mic now uses OpenAI to hear you.</p>}
            <input type="password" value={oa} onChange={(e) => setOa(e.target.value)} placeholder={i.ok ? "Paste a new key to replace it" : "OpenAI API key (sk-…)"} />
            <div className="actions"><button className={`primary sm ${busy === "oa" ? "busy" : ""}`} disabled={!oa.startsWith("sk-") || !!busy} onClick={() => run("oa", async () => { const ok = await setCC({ openai: { apiKey: oa.trim() } }); setOa(""); return ok; }, "OpenAI key saved ✓")}>Save</button>
            {i.ok && <button className="ghost sm" disabled={!!busy} onClick={() => run("oa", () => setCC({ openai: null }), "Removed — using the phone's own recogniser")}>Remove</button>}</div></div>}
          {i.id === "youtube" && <div className="form">
            <textarea rows={3} value={yt} onChange={(e) => setYt(e.target.value)} placeholder={"Your YouTube channels, one per line, e.g.\nNET360 Preparation (shanu1998end@gmail.com)"} />
            <button className={`primary sm ${busy === "yt" ? "busy" : ""}`} disabled={!!busy} onClick={() => run("yt", () => setCC({ youtubeChannels: yt.split("\n").map((x) => x.trim()).filter(Boolean) }), "YouTube channels saved ✓")}>Save channels</button></div>}
          {["play", "meta", "youtube", "linkedin", "gmail", "drive", "secp", "canva", "firebase", "admob"].includes(i.id) && <button className={`ghost xs ${busy === i.id ? "busy" : ""}`} disabled={!!busy} onClick={() => run(i.id, () => mark(i.id, !cc.accessDone?.[i.id]), "Saved ✓")}>{cc.accessDone?.[i.id] ? "Undo" : "Done — I signed in"}</button>}
        </div>))}
      {okCount > 0 && <button className="ghost wide" aria-expanded={showReady} onClick={() => setShowReady(!showReady)}>{showReady ? "Hide what is ready" : `Show or change what is ready (${okCount})`}</button>}
    </>
  );
}
