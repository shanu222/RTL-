// Auto-sync: reads GitHub, Vercel, Railway and Cloudflare with YOUR tokens (kept inside the encrypted vault)
// and merges what it finds into the record book. It only reads from those services — never changes them.
// Rules: facts it detected itself are kept up to date; anything you typed is never overwritten
// (a different value is reported as a conflict instead).
import { api } from "./api.js";
import { blankRecord, normalize, uid, liveOn, mergeRecords, ownDataScore } from "./schema.js";

export const defaultSyncSettings = () => ({
  github: { token: "", owner: "shanu222" },
  vercel: { token: "" },
  railway: { token: "" },
  cloudflare: { token: "", accountId: "" },
  google: { serviceAccountJson: "" },
  importValues: true,
  autoOnUnlock: false,
  createNew: true,
  lastRun: null,
  lastReport: null,
});

export const syncConfigured = (s) => Boolean(s && (s.github?.token || s.vercel?.token || s.railway?.token || s.cloudflare?.token || s.google?.serviceAccountJson));

async function call(provider, token, path, extra = {}) {
  const r = await api("/api/sync/proxy", { method: "POST", body: { provider, token, path, ...extra } });
  if (r.status === 401 || r.status === 403) throw new Error(`${provider}: token rejected or missing permission (${r.status})`);
  if (r.status >= 400) throw new Error(`${provider}: ${r.data?.message || r.data?.error?.message || r.data?.errors?.[0]?.message || `HTTP ${r.status}`}`);
  return r.data;
}
const gql = async (token, query, variables) => {
  const d = await call("railway", token, "/graphql/v2", { query, variables });
  if (d?.errors?.length) throw new Error(`railway: ${d.errors[0].message}`);
  return d.data;
};

// ---------------- fetch phase ----------------
async function fetchGitHub(cfg, log) {
  const repos = [];
  for (let page = 1; page <= 10; page++) {
    const batch = await call("github", cfg.token, `/user/repos?per_page=100&affiliation=owner&sort=pushed&page=${page}`);
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  log(`GitHub: ${repos.length} repositories`);
  let alertsOk = true;
  for (const r of repos) {
    if (!alertsOk || r.archived) continue;
    try {
      const alerts = await call("github", cfg.token, `/repos/${r.full_name}/dependabot/alerts?state=open&per_page=100`);
      r._alerts = { critical: 0, high: 0, medium: 0, low: 0 };
      for (const a of alerts) r._alerts[a.security_advisory?.severity || a.security_vulnerability?.severity || "low"]++;
    } catch (e) {
      if (/permission|403|disabled/i.test(e.message)) { alertsOk = false; log("GitHub: Dependabot alerts skipped (token lacks 'Dependabot alerts: Read', or alerts are off)"); }
    }
  }
  return repos;
}

async function fetchVercel(cfg, importValues, log) {
  const scopes = [{ teamId: null, name: "personal" }];
  try {
    const t = await call("vercel", cfg.token, "/v2/teams?limit=50");
    for (const team of t.teams || []) scopes.push({ teamId: team.id, name: team.slug || team.name });
  } catch { /* personal-only token */ }
  const out = [];
  for (const sc of scopes) {
    const q = sc.teamId ? `teamId=${sc.teamId}&` : "";
    let until = null;
    for (let i = 0; i < 20; i++) {
      let d;
      try { d = await call("vercel", cfg.token, `/v9/projects?${q}limit=100${until ? `&until=${until}` : ""}`); } catch (e) { if (sc.teamId) break; throw e; }
      for (const p of d.projects || []) out.push({ ...p, _team: sc });
      until = d.pagination?.next;
      if (!until) break;
    }
  }
  for (const p of out) {
    const q = p._team.teamId ? `?teamId=${p._team.teamId}` : "";
    const q2 = p._team.teamId ? `&teamId=${p._team.teamId}` : "";
    try { p._domains = ((await call("vercel", cfg.token, `/v9/projects/${p.id}/domains${q}`)).domains || []).map((d) => d.name); } catch { p._domains = []; }
    try {
      const envs = (await call("vercel", cfg.token, `/v10/projects/${p.id}/env?decrypt=${importValues}${q2}`)).envs || [];
      if (importValues) {
        for (const e of envs) {
          if (e.type === "sensitive" || e.type === "secret") { e._hidden = true; continue; }
          if (e.type === "encrypted" && (!e.value || e.decrypted === false)) {
            try { const one = await call("vercel", cfg.token, `/v1/projects/${p.id}/env/${e.id}${q}`); e.value = one.value; } catch { e._hidden = true; }
          }
        }
      }
      p._envs = envs;
    } catch (e) { p._envs = []; log(`Vercel ${p.name}: variables skipped (${e.message})`); }
  }
  log(`Vercel: ${out.length} projects`);
  return out;
}

const RW_PROJECTS = `query { me { workspaces { id name projects(first: 200) { edges { node { id name environments { edges { node { id name } } } } } } } } }`;
const RW_PROJECTS_WS = `query { projects(first: 200) { edges { node { id name environments { edges { node { id name } } } } } } }`;
const RW_ENV = `query($id: String!, $projectId: String!) { environment(id: $id, projectId: $projectId) { id name serviceInstances(first: 100) { edges { node { serviceId serviceName rootDirectory source { repo image } domains { serviceDomains { domain } customDomains { domain } } latestDeployment { status createdAt } } } } } }`;
const RW_VARS = `query($projectId: String!, $environmentId: String!, $serviceId: String!) { variables(projectId: $projectId, environmentId: $environmentId, serviceId: $serviceId) }`;

async function fetchRailway(cfg, log) {
  let projects = [];
  try {
    const d = await gql(cfg.token, RW_PROJECTS);
    for (const w of d.me?.workspaces || []) for (const e of w.projects?.edges || []) projects.push({ ...e.node, _workspace: w.name });
  } catch {
    const d = await gql(cfg.token, RW_PROJECTS_WS); // workspace token
    projects = (d.projects?.edges || []).map((e) => e.node);
  }
  const seen = new Set();
  projects = projects.filter((p) => !seen.has(p.id) && seen.add(p.id));
  const services = [];
  for (const p of projects) {
    const envs = (p.environments?.edges || []).map((e) => e.node);
    const env = envs.find((e) => /^prod/i.test(e.name)) || envs[0];
    if (!env) continue;
    let d;
    try { d = await gql(cfg.token, RW_ENV, { id: env.id, projectId: p.id }); } catch (e) { log(`Railway ${p.name}: ${e.message}`); continue; }
    for (const { node: s } of d.environment?.serviceInstances?.edges || []) {
      let vars = {};
      try { vars = (await gql(cfg.token, RW_VARS, { projectId: p.id, environmentId: env.id, serviceId: s.serviceId })).variables || {}; } catch { /* no access */ }
      services.push({ projectId: p.id, project: p.name, environment: env.name, environmentId: env.id, serviceId: s.serviceId, service: s.serviceName,
        repo: s.source?.repo || "", image: s.source?.image || "", rootDirectory: s.rootDirectory || "",
        domains: [...(s.domains?.customDomains || []), ...(s.domains?.serviceDomains || [])].map((x) => x.domain),
        status: s.latestDeployment?.status || "", deployedAt: s.latestDeployment?.createdAt || "", vars });
    }
  }
  log(`Railway: ${projects.length} projects, ${services.length} services`);
  return services;
}

async function fetchCloudflare(cfg, log) {
  let accountId = cfg.accountId;
  if (!accountId) accountId = (await call("cloudflare", cfg.token, "/client/v4/accounts?per_page=5")).result?.[0]?.id;
  let buckets = [], zones = [];
  try { buckets = (await call("cloudflare", cfg.token, `/client/v4/accounts/${accountId}/r2/buckets?per_page=100`)).result?.buckets || []; }
  catch (e) { log(`Cloudflare R2: ${e.message}`); }
  try { zones = (await call("cloudflare", cfg.token, "/client/v4/zones?per_page=50")).result || []; }
  catch (e) { log(`Cloudflare zones: ${e.message}`); }
  let pages = [], workers = [];
  try {
    for (let page = 1; page <= 20; page++) {
      const d = await call("cloudflare", cfg.token, `/client/v4/accounts/${accountId}/pages/projects?page=${page}`);
      pages.push(...(d.result || []));
      const info = d.result_info || {};
      if (!d.result?.length || (info.total_pages ? page >= info.total_pages : d.result.length < (info.per_page || 10))) break;
    }
  } catch (e) { log(`Cloudflare Pages: ${e.message}`); }
  try { workers = (await call("cloudflare", cfg.token, `/client/v4/accounts/${accountId}/workers/scripts`)).result || []; } catch (e) { log(`Cloudflare Workers: ${e.message}`); }
  log(`Cloudflare: ${buckets.length} R2 buckets, ${zones.length} domains, ${pages.length} Pages projects, ${workers.length} Workers`);
  return { accountId, buckets: buckets.map((b) => ({ name: b.name, created: b.creation_date })), zones: zones.map((z) => ({ name: z.name, status: z.status })),
    pages: pages.map((p) => ({ name: p.name, subdomain: p.subdomain, domains: p.domains || [], repo: p.source?.config ? `${p.source.config.owner}/${p.source.config.repo_name}` : "",
      branch: p.source?.config?.production_branch || "", status: p.latest_deployment?.latest_stage?.status || "", deployedAt: p.latest_deployment?.created_on || "" })),
    workers: workers.map((w) => ({ name: w.id, modified: w.modified_on })) };
}

// ---- Google Play (service account JSON stays in the vault; JWT signed here with WebCrypto) ----
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64urlStr = (str) => b64url(new TextEncoder().encode(str));
async function googleToken(sa) {
  const pem = sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const now = Math.floor(Date.now() / 1000);
  const head = b64urlStr(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64urlStr(JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/androidpublisher https://www.googleapis.com/auth/playdeveloperreporting",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const sig = b64url(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${head}.${claims}`)));
  const r = await api("/api/sync/google", { method: "POST", body: { op: "token", assertion: `${head}.${claims}.${sig}` } });
  if (r.status !== 200 || !r.data?.access_token) throw new Error(`google: ${r.data?.error_description || r.data?.error || "service account rejected"}`);
  return r.data.access_token;
}
const gcall = async (token, op, extra = {}) => {
  const r = await api("/api/sync/google", { method: "POST", body: { op, token, ...extra } });
  if (r.status === 401 || r.status === 403) throw new Error(`no permission (${r.data?.error?.message || r.status})`);
  if (r.status >= 400) throw new Error(r.data?.error?.message || `HTTP ${r.status}`);
  return r.data;
};
const day = (d) => d.toISOString().slice(0, 10);
const avgMetric = (rows, metric) => {
  const v = (rows || []).map((row) => Number(row.metrics?.find((m) => m.metric === metric)?.decimalValue?.value)).filter((x) => Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

async function fetchPlay(cfg, log, knownPackages = []) {
  let sa;
  try { sa = JSON.parse(cfg.serviceAccountJson); } catch { throw new Error("google: service account JSON is not valid JSON"); }
  if (!sa.client_email || !sa.private_key) throw new Error("google: JSON must contain client_email and private_key");
  const token = await googleToken(sa);
  const apps = (await gcall(token, "apps")).apps || [];
  // Google's app list can leave out some apps (for example ones the service account was not given access to, or with no
  // reporting data yet). Also try every package name already saved in the record book.
  const listed = new Set(apps.map((a) => a.packageName));
  const extra = [...new Set(knownPackages)].filter((p) => p && !listed.has(p));
  for (const p of extra) apps.push({ packageName: p, displayName: "", _fromRecords: true });
  const end = new Date(Date.now() - 3 * 86_400_000), start = new Date(end.getTime() - 27 * 86_400_000);
  const out = [], unreachable = [];
  for (const a of apps) {
    const pkg = a.packageName, app = { pkg, name: a.displayName || pkg, tracks: [], crash: null, anr: null, reviews: null };
    try {
      const c = await gcall(token, "crash", { pkg, start: day(start), end: day(end) });
      app.crash = { rate: avgMetric(c.rows, "crashRate"), userPerceived: avgMetric(c.rows, "userPerceivedCrashRate"), users: avgMetric(c.rows, "distinctUsers") };
      const n = await gcall(token, "anr", { pkg, start: day(start), end: day(end) });
      app.anr = { rate: avgMetric(n.rows, "anrRate"), userPerceived: avgMetric(n.rows, "userPerceivedAnrRate") };
    } catch (e) { app.vitalsError = e.message; }
    try {
      const edit = await gcall(token, "editInsert", { pkg });
      try { app.tracks = ((await gcall(token, "tracks", { pkg, editId: edit.id })).tracks || []).map((t) => ({ track: t.track, releases: (t.releases || []).map((r) => ({ name: r.name || "", status: r.status, versionCodes: r.versionCodes || [], userFraction: r.userFraction })) })); }
      finally { await gcall(token, "editDelete", { pkg, editId: edit.id }).catch(() => {}); }
    } catch (e) { app.tracksError = e.message; }
    try {
      const rv = (await gcall(token, "reviews", { pkg })).reviews || [];
      const stars = rv.map((r) => r.comments?.[0]?.userComment?.starRating).filter(Boolean);
      app.reviews = { recent: rv.length, avg: stars.length ? stars.reduce((x, y) => x + y, 0) / stars.length : null };
    } catch { /* needs "Reply to reviews" permission — optional */ }
    if (a._fromRecords && app.tracksError && app.vitalsError) { unreachable.push(pkg); continue; }
    out.push(app);
  }
  const missing = out.filter((x) => x.tracksError).length, added = out.filter((x) => apps.find((a) => a.packageName === x.pkg)?._fromRecords).length;
  log(`Google Play: ${out.length} apps (${listed.size} listed by Google${added ? `, +${added} found from your records` : ""})${missing ? ` · release tracks unavailable for ${missing} — grant "View app information"` : ""}`);
  if (unreachable.length) log(`⚠ Google Play: no access to ${unreachable.join(", ")} — in Play Console → Users and permissions, give the service account access to these apps (or to all apps at account level).`);
  return out;
}

export async function fetchAll(settings, log = () => {}) {
  const data = { errors: [] };
  const tasks = [
    ["github", () => fetchGitHub(settings.github, log)],
    ["vercel", () => fetchVercel(settings.vercel, settings.importValues, log)],
    ["railway", () => fetchRailway(settings.railway, log)],
    ["cloudflare", () => fetchCloudflare(settings.cloudflare, log)],
    ["google", () => fetchPlay(settings.google, log, settings.knownPackages || [])],
  ];
  await Promise.all(tasks.map(async ([k, fn]) => {
    if (!settings[k]?.token && !settings[k]?.serviceAccountJson) return;
    try { data[k === "google" ? "play" : k] = await fn(); } catch (e) { data.errors.push(e.message); log(`⚠ ${e.message}`); }
  }));
  return data;
}

// ---------------- apply phase (pure) ----------------
const repoKey = (s) => {
  const m = /github\.com[/:]([^/]+)\/([^/#?]+?)(?:\.git)?(?:[/#?]|$)/i.exec(s || "") || /^([\w.-]+)\/([\w.-]+)$/.exec(s || "");
  return m ? `${m[1]}/${m[2]}`.toLowerCase() : "";
};
const pretty = (n) => n.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
const SKIP_VAR = /^(RAILWAY_|VERCEL_|NIXPACKS_)/;

// "Price Alerts – Smart Shopping" (Play) ↔ "Price Alerts" / repo "price-alerts" (GitHub, Vercel).
const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const head = (x) => norm(String(x || "").split(/\s[-–—:|]\s|[(:|]/)[0]);
const nameKeys = (r) => [r.name, r.repo?.url?.split("/").pop(), r.frontend?.project?.split("/").pop()].filter(Boolean).flatMap((n) => [norm(n), head(n)]).filter((k) => k.length >= 4);
// Word sets too: "Blood Donors Pakistan" ↔ "pakistan-blood" (all words of the shorter name, at least two, are in the other).
const STOP = new Set(["app", "the", "pk", "web", "official", "and", "for", "online"]);
const words = (n) => String(n || "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w))
  .map((w) => w.replace(/s$/, ""));
const wordSets = (r) => [r.name, r.repo?.url?.split("/").pop(), r.frontend?.project?.split("/").pop()].filter(Boolean).map((n) => new Set(words(n))).filter((x) => x.size >= 2);
export function sameProduct(a, b) {
  const ka = new Set(nameKeys(a));
  if (nameKeys(b).some((k) => ka.has(k))) return true;
  for (const x of wordSets(a)) for (const y of wordSets(b)) {
    const [small, big] = x.size <= y.size ? [x, y] : [y, x];
    if ([...small].every((w) => big.has(w))) return true;
  }
  return false;
}

export function applySync(book, data, settings) {
  const next = structuredClone(book);
  next.records = next.records.map(normalize);
  const report = { created: [], updated: {}, conflicts: [], errors: [...(data.errors || [])] };
  const now = new Date().toISOString();
  const touch = (r, msg) => { (report.updated[r.name] ||= []).push(msg); r.updatedAt = now; };
  const byRepo = new Map();
  for (const r of next.records) { const k = repoKey(r.repo.url); if (k) byRepo.set(k, r); }
  const byName = (name) => next.records.find((r) => r.name.toLowerCase() === name.toLowerCase());
  const ensureSync = (r) => (r.sync ||= {});
  const create = (fields, why) => {
    const r = normalize({ ...blankRecord(), ...fields, tags: ["auto-synced"], createdAt: now, updatedAt: now });
    next.records.push(r); report.created.push(`${r.name} (${why})`);
    const k = repoKey(r.repo.url); if (k) byRepo.set(k, r);
    return r;
  };
  const fill = (r, path, value, label) => {
    if (!value) return;
    const keys = path.split("."); let o = r;
    for (const k of keys.slice(0, -1)) o = o[k];
    const last = keys.at(-1);
    if (!o[last] || (typeof o[last] === "string" && !o[last].trim())) { o[last] = value; touch(r, `${label} → ${value}`); }
  };
  const mergeEnv = (r, key, value, hidden, provider, source) => {
    if (SKIP_VAR.test(key)) return;
    const v = settings.importValues && !hidden ? String(value ?? "") : "";
    let e = r.env.find((x) => x.key === key && x.source === source)
      || r.env.find((x) => x.key === key && !x.source && (x.where === provider || !x.where));
    if (!e) {
      r.env.push({ id: uid(), key, value: v, where: source, source, auto: true, seen: now, hidden: !!hidden });
      touch(r, `+ ${key} (${source})`); return;
    }
    if (!e.source) { e.source = source; e.where = source; e.auto = !e.value; } // a value you typed stays yours
    e.seen = now; e.stale = false; e.hidden = !!hidden;
    if (!v || e.value === v) return;
    if (!e.value || e.auto) { const had = Boolean(e.value); e.value = v; touch(r, `${had ? "updated" : "value added"}: ${key}`); }
    else report.conflicts.push(`${r.name}: ${key} in ${source} differs from the value you saved — kept yours.`);
  };
  const markStale = (r, source) => {
    for (const e of r.env) if (e.source === source && e.seen !== now && !e.stale) { e.stale = true; touch(r, `${e.key} no longer in ${source}`); }
  };

  // GitHub
  for (const g of data.github || []) {
    const key = g.full_name.toLowerCase();
    let r = byRepo.get(key);
    if (!r) {
      if (!settings.createNew || g.fork) continue;
      r = create({ name: pretty(g.name), kind: "Web app", status: g.archived ? "Retired" : "Repo only", summary: g.description || "",
        repo: { url: g.html_url, visibility: g.private ? "Private" : "Public", shouldBePrivate: !g.private, branch: g.default_branch } }, "new GitHub repo");
    }
    const vis = g.private ? "Private" : "Public";
    if (r.repo.visibility !== vis) { touch(r, `repo visibility ${r.repo.visibility} → ${vis}`); r.repo.visibility = vis; }
    if (g.default_branch && r.repo.branch !== g.default_branch) { r.repo.branch = g.default_branch; touch(r, `branch → ${g.default_branch}`); }
    fill(r, "summary", g.description, "description");
    fill(r, "frontend.url", g.homepage, "website");
    ensureSync(r).github = { fullName: g.full_name, private: g.private, archived: g.archived, language: g.language, pushedAt: g.pushed_at, size: g.size, empty: g.size === 0, hasPages: !!g.has_pages, alerts: g._alerts || null };
    if (g._alerts) {
      const a = g._alerts, total = a.critical + a.high + a.medium + a.low;
      let f = r.findings.find((x) => x.autoId === "dependabot");
      if (total) {
        const sev = a.critical ? "Critical" : a.high ? "High" : a.medium ? "Medium" : "Low";
        const title = `Dependabot: ${total} open alert(s) — ${a.critical} critical, ${a.high} high, ${a.medium} medium, ${a.low} low`;
        if (!f) { r.findings.push({ id: uid(), autoId: "dependabot", severity: sev, title, status: "Open",
          detail: `Open the repo → Security → Dependabot. Merge the suggested pull requests or run npm audit fix, test, redeploy.` }); touch(r, title); }
        else if (f.title !== title) { f.title = title; f.severity = sev; if (f.status === "Fixed") f.status = "Open"; touch(r, title); }
      } else if (f && f.status !== "Fixed") { f.status = "Fixed"; touch(r, "Dependabot alerts cleared"); }
    }
  }

  // Vercel
  for (const p of data.vercel || []) {
    const key = p.link?.type === "github" ? `${p.link.org}/${p.link.repo}`.toLowerCase() : "";
    let r = (key && byRepo.get(key)) || next.records.find((x) => (x.sync?.vercel || []).some((v) => v.id === p.id)) || byName(pretty(p.name));
    if (!r) {
      if (!settings.createNew) continue;
      r = create({ name: pretty(p.name), kind: "Web app", status: "Live", repo: { url: key ? `https://github.com/${key}` : "", visibility: "Unknown", shouldBePrivate: false, branch: p.link?.productionBranch || "main" } }, "new Vercel project");
    }
    const aliases = p.targets?.production?.alias || [];
    const custom = p._domains.find((d) => !d.endsWith(".vercel.app")) || aliases.find((d) => !d.endsWith(".vercel.app"));
    const url = `https://${custom || aliases[0] || p._domains[0] || `${p.name}.vercel.app`}`;
    if (r.frontend.host === "Vercel" || !r.frontend.url) r.frontend.host = "Vercel";
    fill(r, "frontend.url", url, "live URL");
    fill(r, "frontend.project", `${p._team.name}/${p.name}`, "Vercel project");
    fill(r, "frontend.stack", p.framework || "", "framework");
    const custDomains = p._domains.filter((d) => !d.endsWith(".vercel.app")).join(", ");
    fill(r, "domains", custDomains, "domains");
    const s = ensureSync(r); s.vercel = (s.vercel || []).filter((v) => v.id !== p.id);
    s.vercel.push({ id: p.id, name: p.name, team: p._team.name, url, domains: p._domains, framework: p.framework, rootDirectory: p.rootDirectory || "",
      state: p.latestDeployments?.[0]?.readyState || "", paused: p.paused === true, deployedAt: p.latestDeployments?.[0]?.createdAt ? new Date(p.latestDeployments[0].createdAt).toISOString() : "" });
    const source = `Vercel · ${p.name}`;
    for (const e of p._envs || []) mergeEnv(r, e.key, e.value, e._hidden, "Vercel", (e.target || []).length && !(e.target || []).includes("production") ? `${source} (${e.target.join("/")})` : source);
    markStale(r, source);
  }

  // Railway
  const byProject = new Map();
  for (const s of data.railway || []) { if (!byProject.has(s.projectId)) byProject.set(s.projectId, []); byProject.get(s.projectId).push(s); }
  for (const [, svcs] of byProject) {
    const withRepo = svcs.filter((s) => s.repo);
    let projectRec = null;
    for (const s of withRepo) { projectRec = byRepo.get(s.repo.toLowerCase()); if (projectRec) break; }
    projectRec ||= next.records.find((x) => (x.sync?.railway || []).some((v) => svcs.some((s) => s.serviceId === v.serviceId)));
    if (!projectRec) {
      if (!settings.createNew) continue;
      const first = withRepo[0];
      projectRec = create({ name: pretty(svcs[0].project), kind: "API / Backend", status: "Live",
        repo: { url: first ? `https://github.com/${first.repo}` : "", visibility: "Unknown", shouldBePrivate: false, branch: "main" } }, "new Railway project");
    }
    for (const s of svcs) {
      const r = (s.repo && byRepo.get(s.repo.toLowerCase())) || projectRec;
      const isDb = /postgres|mysql|mongo|redis/i.test(s.image + " " + s.service);
      if (isDb) fill(r, "backend.database", `Railway ${pretty(s.service)} (${s.project})`, "database");
      else {
        if (!r.backend.has) { r.backend.has = true; touch(r, "backend detected on Railway"); }
        r.backend.host = r.backend.host || "Railway";
        fill(r, "backend.url", s.domains[0] ? `https://${s.domains[0]}` : "", "API URL");
        fill(r, "backend.project", `${s.project}/${s.service}`, "Railway service");
      }
      const sy = ensureSync(r); sy.railway = (sy.railway || []).filter((v) => v.serviceId !== s.serviceId);
      sy.railway.push({ serviceId: s.serviceId, project: s.project, service: s.service, environment: s.environment, repo: s.repo, image: s.image,
        rootDirectory: s.rootDirectory, domains: s.domains, status: s.status, deployedAt: s.deployedAt });
      const source = `Railway · ${s.project}/${s.service}`;
      for (const [k, v] of Object.entries(s.vars || {})) mergeEnv(r, k, v, false, "Railway", source);
      markStale(r, source);
    }
  }

  // Cloudflare
  if (data.cloudflare) {
    let r = byName("Cloudflare");
    if (!r) r = create({ name: "Cloudflare", kind: "Infrastructure", status: "Live", frontend: { ...blankRecord().frontend, host: "None", url: "https://dash.cloudflare.com/" } }, "Cloudflare account");
    const before = JSON.stringify(r.sync?.cloudflare?.buckets?.map((b) => b.name));
    ensureSync(r).cloudflare = data.cloudflare;
    if (before !== JSON.stringify(data.cloudflare.buckets.map((b) => b.name))) touch(r, `R2 buckets: ${data.cloudflare.buckets.length}, domains: ${data.cloudflare.zones.length}`);
  }

  // Cloudflare Pages → records by repo
  for (const p of data.cloudflare?.pages || []) {
    const r = (p.repo && byRepo.get(p.repo.toLowerCase())) || next.records.find((x) => (x.sync?.pages || []).some((v) => v.name === p.name));
    if (!r) continue;
    const s = ensureSync(r); s.pages = (s.pages || []).filter((v) => v.name !== p.name); s.pages.push(p);
    fill(r, "frontend.url", `https://${p.domains.find((d) => !d.endsWith(".pages.dev")) || p.subdomain}`, "Cloudflare Pages URL");
  }

  // Google Play → records by package name
  const pct = (x) => (x == null ? "—" : `${(x * 100).toFixed(2)}%`);
  for (const a of data.play || []) {
    let r = next.records.find((x) => x.android.packageId === a.pkg);
    // Same product already in the book from GitHub / Vercel (no package yet): attach the Play app to that record.
    if (!r) {
      const probe = { name: a.name, repo: {}, frontend: {} };
      r = next.records.find((x) => !x.android.packageId && sameProduct(x, probe));
      if (r) { r.android.packageId = a.pkg; touch(r, `linked Google Play app ${a.pkg}`); }
    }
    if (!r) {
      if (!settings.createNew) continue;
      r = create({ name: a.name, kind: "Android app", status: "Live", android: { packageId: a.pkg, playStatus: "", playUrl: "" }, frontend: { ...blankRecord().frontend, host: "Google Play" } }, "new Play Console app");
    }
    const prod = a.tracks.find((t) => t.track === "production");
    const live = prod?.releases.find((x) => x.status === "completed" || x.status === "inProgress");
    const status = live ? "Production" : a.tracks.some((t) => t.releases.some((x) => x.status === "completed")) ? `Testing (${a.tracks.filter((t) => t.releases.some((x) => x.status === "completed")).map((t) => t.track).join(", ")})` : a.tracks.some((t) => t.releases.some((x) => x.status === "draft")) ? "Draft" : r.android.playStatus;
    if (a.tracks.length && status && r.android.playStatus !== status) { touch(r, `Play status → ${status}`); r.android.playStatus = status; }
    // Published to production on Google Play → the record's status becomes Live (never downgraded; Paused/Retired kept).
    if (live && ["In review", "Draft", "Repo only"].includes(r.status)) { touch(r, `Status ${r.status} → Live (published on Google Play)`); r.status = "Live"; }
    if (live && !r.android.playUrl) { r.android.playUrl = `https://play.google.com/store/apps/details?id=${a.pkg}`; touch(r, "Play Store link"); }
    const s = ensureSync(r);
    s.play = { name: a.name, tracks: a.tracks, crash: a.crash, anr: a.anr, reviews: a.reviews, at: now };
    // Google's "bad behaviour" thresholds: user-perceived crash 1.09%, ANR 0.47%
    let f = r.findings.find((x) => x.autoId === "play:crash");
    const bad = a.crash?.userPerceived != null && a.crash.userPerceived > 0.0109;
    if (bad && !f) { r.findings.push({ id: uid(), autoId: "play:crash", severity: "High", status: "Open", title: `Crash rate ${pct(a.crash.userPerceived)} is above Google Play's 1.09% limit`, detail: "Play Console → Quality → Android vitals → Crashes. High crash rates reduce visibility on Google Play." }); touch(r, "crash rate above limit"); }
    else if (f && !bad && f.status !== "Fixed" && a.crash) { f.status = "Fixed"; touch(r, "crash rate back under limit"); }
    let g = r.findings.find((x) => x.autoId === "play:anr");
    const badA = a.anr?.userPerceived != null && a.anr.userPerceived > 0.0047;
    if (badA && !g) { r.findings.push({ id: uid(), autoId: "play:anr", severity: "High", status: "Open", title: `ANR rate ${pct(a.anr.userPerceived)} is above Google Play's 0.47% limit`, detail: "Play Console → Quality → Android vitals → ANRs." }); touch(r, "ANR rate above limit"); }
    else if (g && !badA && g.status !== "Fixed" && a.anr) { g.status = "Fixed"; touch(r, "ANR rate back under limit"); }
  }

  // Admin panel: fill empty Username / Password / URL from the project's own variables (Railway first, then Vercel).
  for (const r of next.records) fillAdminFromEnv(r, fill, touch, report);

  // Projects deleted on Vercel / Railway / Cloudflare Pages disappear from the record too (only when that service synced fine).
  const prune = (list, key, alive, label) => {
    if (!alive) return;
    for (const r of next.records) {
      const before = r.sync?.[list];
      if (!before?.length) continue;
      const kept = before.filter((x) => alive.has(x[key]));
      if (kept.length !== before.length) { r.sync[list] = kept; touch(r, `${before.length - kept.length} ${label} no longer exists`); }
    }
  };
  if (data.vercel?.length && !report.errors.some((e) => /^vercel/i.test(e))) prune("vercel", "id", new Set(data.vercel.map((p) => p.id)), "Vercel project(s)");
  if (data.railway?.length && !report.errors.some((e) => /^railway/i.test(e))) prune("railway", "serviceId", new Set(data.railway.map((x) => x.serviceId)), "Railway service(s)");
  if (data.cloudflare?.pages && !report.errors.some((e) => /^cloudflare/i.test(e))) prune("pages", "name", new Set(data.cloudflare.pages.map((x) => x.name)), "Cloudflare Pages project(s)");

  // Join the app record and the web record of the same product (names like "Price Alerts – Smart Shopping" and
  // "price-alerts"). Nothing is lost: see mergeRecords. If both hold your own data, the report asks you to merge by hand.
  for (const app of [...next.records]) {
    if (!next.records.includes(app) || !app.android.packageId || app.frontend.url || app.sync?.vercel?.length) continue;
    const web = next.records.find((x) => x !== app && !x.android.packageId && (x.frontend.url || x.sync?.vercel?.length || x.sync?.pages?.length) && sameProduct(x, app));
    if (!web) continue;
    if (ownDataScore(app) && ownDataScore(web)) { report.conflicts.push(`${app.name} and ${web.name} look like the same product (app + web). Use "Merge with…" on one of them.`); continue; }
    const [keep, drop] = ownDataScore(app) > ownDataScore(web) ? [app, web] : [web, app];
    const merged = mergeRecords(keep, drop);
    next.records = next.records.filter((x) => x !== drop).map((x) => (x === keep ? merged : x));
    touch(merged, `joined with "${drop.name}" (app + web of the same product)`);
  }
  for (const r of next.records) if (r.sync && Object.keys(r.sync).length) r.sync.lastSync = now;
  // A "Repo only" record that now has a running deployment (Vercel / Railway / Cloudflare) becomes Live.
  for (const r of next.records) if (r.status === "Repo only" && r.sync?.lastSync && liveOn(r).length) { touch(r, `Status Repo only → Live (deployed on ${liveOn(r).join(", ")})`); r.status = "Live"; }
  return { book: next, report };
}

// ---------------- admin details from environment variables ----------------
const bare = (k) => k.toUpperCase().replace(/^(VITE_|NEXT_PUBLIC_|REACT_APP_|PUBLIC_)/, "");
const ADMIN_USER = ["ADMIN_EMAIL", "ADMIN_USERNAME", "ADMIN_USER", "ADMIN_LOGIN", "ADMIN_ID", "SUPERADMIN_EMAIL", "SUPER_ADMIN_EMAIL", "SUPERADMIN_USERNAME", "DASHBOARD_USER", "DASHBOARD_USERNAME"];
const ADMIN_PASS = ["ADMIN_PASSWORD", "ADMIN_PASS", "ADMIN_PASSCODE", "ADMIN_PANEL_PASSWORD", "SUPERADMIN_PASSWORD", "SUPER_ADMIN_PASSWORD", "DASHBOARD_PASSWORD", "ADMIN_TOKEN"];
const ADMIN_URL = ["ADMIN_URL", "ADMIN_PANEL_URL", "ADMIN_DASHBOARD_URL"];
const ADMIN_PATH = ["ADMIN_PATH", "ADMIN_ROUTE", "ADMIN_SLUG"];

/** Picks the first non-empty, non-hash value for the given names, preferring Railway (backend) variables. */
function envValue(r, names) {
  const usable = r.env.filter((e) => e.value && !e.hidden && !e.stale && !/^\$2[aby]\$/.test(e.value));
  const ranked = [...usable].sort((a, b) => (/^Railway/.test(b.source || b.where || "") ? 1 : 0) - (/^Railway/.test(a.source || a.where || "") ? 1 : 0));
  for (const n of names) {
    const e = ranked.find((x) => bare(x.key) === n);
    if (e) return { value: String(e.value).trim(), key: e.key, source: e.source || e.where || "variables" };
  }
  return null;
}

export function fillAdminFromEnv(r, fill, touch, report) {
  const user = envValue(r, ADMIN_USER);
  const pass = envValue(r, ADMIN_PASS);
  const url = envValue(r, ADMIN_URL);
  const path = envValue(r, ADMIN_PATH);
  if (!user && !pass && !url && !path) return;
  if (!r.admin.has) { r.admin.has = true; touch(r, "admin panel found in variables"); }
  const conflict = (field, found) => {
    if (found && r.admin[field] && r.admin[field] !== found.value) report.conflicts.push(`${r.name}: admin ${field} in ${found.source} (${found.key}) differs from the one you saved — kept yours.`);
  };
  conflict("username", user);
  conflict("password", pass);
  if (user) fill(r, "admin.username", user.value, `admin username (${user.key})`);
  if (pass && !r.admin.password) { r.admin.password = pass.value; touch(r, `admin password (from ${pass.key})`); }
  let link = url?.value || "";
  if (!link && path) {
    const base = (r.frontend.url || "").replace(/\/+$/, "");
    const p = path.value.replace(/^\/+/, "");
    if (base && p) link = /^https?:/i.test(p) ? p : `${base}/${p}`;
  }
  if (link) fill(r, "admin.url", link, "admin URL");
  if (!r.admin.notes) {
    const from = [...new Set([user, pass, url, path].filter(Boolean).map((x) => `${x.key} (${x.source})`))].join(", ");
    r.admin.notes = `Filled by Sync from ${from}. Sync never overwrites values you type here.`;
  }
}

export const reportSummary = (rep) =>
  `${Object.keys(rep.updated).length} updated · ${rep.created.length} new · ${rep.conflicts.length} conflicts${rep.errors.length ? ` · ${rep.errors.length} errors` : ""}`;
