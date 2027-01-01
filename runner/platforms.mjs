// The platforms the team uses, straight through their official APIs with the keys from the encrypted book: no page to open,
// no security code. The keys are added here and never shown to a team member. Reading is free; changing asks first (see needsYes).
import { playToken } from "./play.mjs";
const J = { "content-type": "application/json" };
export const SERVICES = {
  github: { title: "GitHub", base: "https://api.github.com", key: (s) => s.github?.token, head: (t) => ({ authorization: `Bearer ${t}`, accept: "application/vnd.github+json", "user-agent": "rtl" }) },
  vercel: { title: "Vercel", base: "https://api.vercel.com", key: (s) => s.vercel?.token, head: (t) => ({ authorization: `Bearer ${t}` }) },
  railway: { title: "Railway", base: "https://backboard.railway.com", key: (s) => s.railway?.token, head: (t) => ({ authorization: `Bearer ${t}` }), note: "GraphQL: POST /graphql/v2 with {query, variables}" },
  cloudflare: { title: "Cloudflare", base: "https://api.cloudflare.com/client/v4", key: (s) => s.cloudflare?.token, head: (t) => ({ authorization: `Bearer ${t}` }) },
  resend: { title: "Resend", base: "https://api.resend.com", key: (s, c) => c.resend?.apiKey, head: (t) => ({ authorization: `Bearer ${t}`, "user-agent": "rtl" }) },
  play: { title: "Google Play", base: "https://androidpublisher.googleapis.com/androidpublisher/v3", google: "https://www.googleapis.com/auth/androidpublisher" },
  searchconsole: { title: "Google Search Console", base: "https://www.googleapis.com/webmasters/v3", google: "https://www.googleapis.com/auth/webmasters" },
  analytics: { title: "Google Analytics", base: "https://analyticsdata.googleapis.com/v1beta", google: "https://www.googleapis.com/auth/analytics.readonly" },
};
// Reading never asks. A change asks unless it is a harmless POST that only reads (reports, GraphQL queries).
export function needsYes(service, method, path, body) {
  if (method === "GET") return false;
  if (service === "railway") return /\bmutation\b/i.test(String(body?.query || ""));
  if (service === "analytics" || (service === "searchconsole" && /searchAnalytics\/query$/.test(path))) return false;
  return true;
}
export async function platformCall({ service, method = "GET", path, body }, { sync = {}, cc = {} }, f = fetch) {
  const v = SERVICES[service]; if (!v) throw new Error(`Known services: ${Object.keys(SERVICES).join(", ")}, and namecheap_dns for domains.`);
  if (!/^\/[^\s\\]*$/.test(path || "") || path.startsWith("//") || /(^|\/)\.\.(\/|$)/.test(path)) throw new Error("path must start with one / and stay on that service.");
  let head; if (v.google) { if (!sync.google?.serviceAccountJson) throw new Error("The Google service account isn't in the Record Book."); head = { authorization: `Bearer ${await playToken(sync.google.serviceAccountJson, f, v.google)}` }; }
  else { const t = v.key(sync, cc); if (!t) throw new Error(`${v.title} isn't connected yet (Connect page).`); head = v.head(t); }
  const r = await f(v.base + path, { method, headers: { ...head, ...(body ? J : {}) }, body: body ? JSON.stringify(body) : undefined, redirect: "error", signal: AbortSignal.timeout(60000) }), t = await r.text();
  return `${r.status} ${t.slice(0, 14000)}`;
}
// What an app's Play page has now, in one answer. Reading an edit changes nothing: it is thrown away again.
export async function playRead(pkg, sa, f = fetch) {
  const H = { authorization: `Bearer ${await playToken(sa, f)}` }, B = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(pkg)}`;
  const g = async (u, o = {}) => { const r = await f(u, { ...o, headers: { ...H, ...J } }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`Google Play said ${r.status}: ${j.error?.message || ""}`); return j; };
  const out = {}; try { out.reviews = ((await g(`${B}/reviews?maxResults=20`)).reviews || []).map((x) => { const c = x.comments?.[0]?.userComment || {}; return { id: x.reviewId, stars: c.starRating, text: String(c.text || "").trim().slice(0, 400), version: c.appVersionName, answered: (x.comments || []).some((y) => y.developerComment) }; }); } catch (e) { out.reviews = e.message; }
  const e = await g(`${B}/edits`, { method: "POST", body: "{}" });
  try { out.tracks = ((await g(`${B}/edits/${e.id}/tracks`)).tracks || []).map((t) => ({ track: t.track, releases: (t.releases || []).map((r) => ({ name: r.name, codes: r.versionCodes, status: r.status, share: r.userFraction })) })); out.listings = (await g(`${B}/edits/${e.id}/listings`)).listings || []; }
  finally { await f(`${B}/edits/${e.id}`, { method: "DELETE", headers: H }).catch(() => {}); }
  return out;
}
export async function playListing(pkg, { language = "en-US", title, shortDescription, fullDescription }, sa, f = fetch) {
  const len = [["title", title, 30], ["shortDescription", shortDescription, 80], ["fullDescription", fullDescription, 4000]]; for (const [n, v, m] of len) if (v && v.length > m) throw new Error(`${n} is ${v.length} characters; Play allows ${m}.`);
  const H = { authorization: `Bearer ${await playToken(sa, f)}`, ...J }, B = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(pkg)}`;
  const g = async (u, o = {}) => { const r = await f(u, { ...o, headers: H }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`Google Play said ${r.status}: ${j.error?.message || ""}`); return j; };
  const e = await g(`${B}/edits`, { method: "POST", body: "{}" });
  try { await g(`${B}/edits/${e.id}/listings/${language}`, { method: "PATCH", body: JSON.stringify(Object.fromEntries(len.filter(([, v]) => v).map(([n, v]) => [n, v]))) }); await g(`${B}/edits/${e.id}:commit`, { method: "POST" }); return "Listing saved on Google Play; Google may review it before it shows."; }
  catch (x) { await f(`${B}/edits/${e.id}`, { method: "DELETE", headers: H }).catch(() => {}); throw x; }
}
// Namecheap replaces ALL records of a domain at once, so a change always reads the full list first and sends it back with one line more or less.
const attrs = (s) => Object.fromEntries([...s.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2].replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&apos;/g, "'").replace(/&amp;/g, "&")]));
export async function namecheap({ action, domain, name, type, value, ttl = "1800", mxPref }, nc, f = fetch) {
  if (!nc?.apiKey) throw new Error("Namecheap isn't connected yet (Connect page).");
  const ip = (await (await f("https://api.ipify.org")).text()).trim();
  const call = async (Command, x = {}) => {
    const r = await f("https://api.namecheap.com/xml.response", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ ApiUser: nc.user, ApiKey: nc.apiKey, UserName: nc.user, ClientIp: ip, Command, ...x }), signal: AbortSignal.timeout(60000) }), t = await r.text(), err = t.match(/<Error [^>]*>([^<]*)</)?.[1];
    if (err) throw new Error(/ip/i.test(err) ? `Namecheap doesn't accept this computer's address yet. He adds ${ip} once in Namecheap → Profile → Tools → API Access → Whitelisted IPs.` : `Namecheap: ${err}`); return t;
  };
  if (action === "domains") return [...(await call("namecheap.domains.getList", { PageSize: "100" })).matchAll(/<Domain ([^>]*)\/?>/g)].map((m) => attrs(m[1])).map((d) => ({ name: d.Name, expires: d.Expires, autoRenew: d.AutoRenew }));
  const m = String(domain || "").toLowerCase().match(/^([a-z0-9-]+)\.([a-z0-9.-]+)$/); if (!m) throw new Error("Give the main domain, for example sustainablesolution360.com."); const D = { SLD: m[1], TLD: m[2] };
  const xml = await call("namecheap.domains.dns.getHosts", D), res = attrs(xml.match(/<DomainDNSGetHostsResult ([^>]*)>/)?.[1] || ""), list = [...xml.matchAll(/<host ([^>]*)\/?>/gi)].map((x) => attrs(x[1]));
  if (action === "list") return { emailType: res.EmailType, records: list.map((h) => ({ name: h.Name, type: h.Type, value: h.Address, ttl: h.TTL, mxPref: h.MXPref })) };
  if (res.IsUsingOurDNS === "false") throw new Error("This domain's DNS isn't at Namecheap (look at Cloudflare or Vercel)."); if (!list.length) throw new Error("Namecheap returned no records, so nothing was changed.");
  if (!name || !type || !value) throw new Error("name, type and value are needed."); const same = (h) => h.Name.toLowerCase() === name.toLowerCase() && h.Type === type.toUpperCase() && h.Address.replace(/\.$/, "") === value.replace(/\.$/, "");
  let next; if (action === "add") { if (list.some(same)) return "That record is there already."; next = [...list, { Name: name, Type: type.toUpperCase(), Address: value, TTL: ttl, MXPref: mxPref || "10" }]; }
  else if (action === "remove") { next = list.filter((h) => !same(h)); if (next.length !== list.length - 1) throw new Error("No record matches exactly, so nothing was changed."); } else throw new Error("action: domains, list, add or remove.");
  const q = { ...D, EmailType: res.EmailType || "" }; if (!q.EmailType) delete q.EmailType; next.forEach((h, i) => { const n = i + 1; q[`HostName${n}`] = h.Name; q[`RecordType${n}`] = h.Type; q[`Address${n}`] = h.Address; q[`TTL${n}`] = h.TTL || "1800"; if (h.Type === "MX" || h.Type === "MXE") q[`MXPref${n}`] = h.MXPref || "10"; });
  const ok = await call("namecheap.domains.dns.setHosts", q); if (!/IsSuccess="true"/i.test(ok)) throw new Error("Namecheap didn't confirm the change."); return `Done: ${action} ${type} ${name}. ${next.length} records now (before: ${list.length}).`;
}
