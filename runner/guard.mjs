// Security watch without any AI cost: every 30 minutes the runner looks at what can be checked from outside and with the
// saved tokens, compares it with the last time, and rings Shahnawaz when something new and serious shows up.
// It is a watch, not a shield: it finds signs of trouble early; it can't see inside services it has no access to.
import tls from "node:tls";
import { execFileSync } from "node:child_process";

const host = (u) => { try { return new URL(/^https?:/.test(u) ? u : `https://${u}`).hostname; } catch { return ""; } };
const sslDays = (h) => new Promise((res) => { const s = tls.connect({ host: h, port: 443, servername: h, timeout: 12000, rejectUnauthorized: false }, () => { const c = s.getPeerCertificate(); s.destroy(); res(c?.valid_to ? Math.floor((Date.parse(c.valid_to) - Date.now()) / 86400000) : null); }); s.on("error", () => res(null)); s.on("timeout", () => { s.destroy(); res(null); }); });
const PLATFORM = /(^|\.)(google|github|vercel|railway|cloudflare|namecheap|facebook|instagram|youtube|linkedin|digitalocean|resend|openai|anthropic|firebase|supabase|stripe)\.(com|app|dev|google)$/i; // other companies' consoles are not our sites
const MALWARE = /(cheap viagra|online casino bonus|hacked by|owned by .{0,20}team|coinhive|document\.write\(unescape)/i;

export async function sweep({ book, state = {}, isWin = process.platform === "win32", fetchImpl = fetch, ssl = sslDays, exec = execFileSync }) {
  const found = [], next = { sites: {}, repos: {}, at: new Date().toISOString() }, s = book.settings.sync || {};
  const add = (id, level, title, detail, fix) => found.push({ id, level, title, detail, fix });
  const sites = new Map();
  for (const r of book.records || []) for (const u of [r.frontend?.url, r.backend?.url]) { const h = u && host(u); if (h && !PLATFORM.test(h) && r.status !== "Draft" && r.status !== "Archived" && r.kind !== "Account") sites.set(h, { name: r.name, url: /^https?:/.test(u) ? u : `https://${u}`, api: u === r.backend?.url }); }
  const list = [...sites].slice(0, 80);
  let down = 0; const downs = [];
  for (let i = 0; i < list.length; i += 8) await Promise.all(list.slice(i, i + 8).map(async ([h, x]) => {
    const old = state.sites?.[h] || {}, n = next.sites[h] = { fails: 0 };
    try {
      const r = await fetchImpl(x.url, { redirect: "follow", signal: AbortSignal.timeout(20000), headers: { "user-agent": "RTL-Guard" } }), text = x.api && r.status < 500 ? "" : (await r.text()).slice(0, 300000);
      const final = host(r.url || x.url), base = (d) => d.split(".").slice(-2).join(".");
      if (/DEPLOYMENT_PAUSED|deployment is paused by the owner/i.test(text) || r.headers?.get?.("x-vercel-error") === "DEPLOYMENT_PAUSED") { n.paused = true; return; } // switched off on purpose: not an alarm
      // an API may answer its bare address with an error and still work
      if (x.api ? [502, 503, 504].includes(r.status) : r.status >= 500) { n.fails = (old.fails || 0) + 1; n.why = `error ${r.status}`; }
      if (!x.api && MALWARE.test(text)) add(`content:${h}`, "high", `${x.name}: the site shows suspicious text`, `${x.url} contains words often seen on hacked sites.`, "Look at the page now. If you didn't write it: redeploy the last good version in Vercel, then change the GitHub and Vercel tokens.");
      if (final && base(final) !== base(h) && !sites.has(final)) add(`redirect:${h}`, "high", `${x.name} now sends visitors to ${final}`, `${x.url} redirects to another domain.`, "If you didn't set this, check the domain's DNS and forwarding in Namecheap / Cloudflare and change that password.");
    } catch (e) { n.fails = (old.fails || 0) + 1; n.why = String(e.cause?.code || e.message).slice(0, 60); }
    if (n.fails) { down++; if (n.fails >= 2) downs.push([h, x, n]); }
    const d = await ssl(h); n.ssl = d;
    if (d !== null && d <= 10) add(`ssl:${h}`, d <= 2 ? "high" : "medium", `${x.name}: the security certificate ${d < 0 ? "has expired" : `ends in ${d} days`}`, h, "Vercel, Railway and Cloudflare renew by themselves when the DNS is right: check the domain's status there.");
  }));
  if (list.length > 3 && down === list.length) { next.offline = true; return { found: [], next: { ...state, at: next.at, offline: true } }; } // the PC itself has no internet
  for (const [h, x, n] of downs) add(`down:${h}`, "high", `${x.name} is down`, `${x.url} failed ${n.fails} checks in a row (${n.why}).`, x.api ? "Open the service in Railway: look at the last deploy and its logs, then redeploy the last good one." : "Open the project in Vercel and redeploy the last good deployment.");

  const gh = s.github?.token;
  if (gh) try {
    const H = { authorization: `Bearer ${gh}`, "user-agent": "rtl-guard", accept: "application/vnd.github+json" }, me = await (await fetchImpl("https://api.github.com/user", { headers: H })).json();
    const repos = []; for (let p = 1; p <= 4; p++) { const b = await (await fetchImpl(`https://api.github.com/user/repos?per_page=100&affiliation=owner&page=${p}`, { headers: H })).json(); if (!Array.isArray(b)) break; repos.push(...b); if (b.length < 100) break; }
    for (const r of repos) { next.repos[r.full_name] = { pub: !r.private }; const o = state.repos?.[r.full_name]; if (o && !o.pub && !r.private) add(`public:${r.full_name}`, "high", `The repo ${r.name} became public`, "It was private at the last check.", "If you didn't do this: make it private again, change your GitHub password and tokens."); }
    if (!repos.length && state.repos) next.repos = state.repos;
    const ev = await (await fetchImpl(`https://api.github.com/users/${me.login}/events?per_page=60`, { headers: H })).json(), seen = state.ev || "";
    if (Array.isArray(ev)) { next.ev = ev[0]?.id || seen; for (const e of ev) if (seen && e.id > seen && e.type === "MemberEvent") add(`member:${e.id}`, "high", `${e.payload?.member?.login} was added to ${e.repo?.name}`, "A new person has access to this repo.", "If you didn't add them, remove them in the repo's Settings → Collaborators and change your GitHub password."); }
  } catch { next.repos = state.repos || {}; next.ev = state.ev; }

  // This PC: Windows Defender (built in, only reads its status).
  if (isWin) try {
    const j = JSON.parse(exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "$s=Get-MpComputerStatus; $t=@(Get-MpThreatDetection -ErrorAction SilentlyContinue | Where-Object { $_.InitialDetectionTime -gt (Get-Date).AddDays(-1) } | ForEach-Object { (Get-MpThreat -ThreatID $_.ThreatID).ThreatName }); @{on=$s.RealTimeProtectionEnabled;av=$s.AntivirusEnabled;age=$s.AntivirusSignatureAge;threats=$t} | ConvertTo-Json -Compress"], { encoding: "utf8", timeout: 60000 }));
    next.pc = { on: j.on, age: j.age };
    const names = [].concat(j.threats || []).filter(Boolean);
    if (names.length) add(`threat:${names.sort().join(",").slice(0, 80)}`, "high", "Windows Defender found a threat on the runner PC", names.join(", "), "Open Windows Security → Protection history, choose Remove, then run a full scan.");
    if (j.av && j.on === false) add("defender-off", "medium", "Virus protection is off on the runner PC", "Real-time protection is switched off.", "Windows Security → Virus & threat protection → turn on Real-time protection.");
  } catch { /* another antivirus, or no rights */ }
  return { found, next };
}
