export const KINDS = ["Android app", "Web app", "Website", "Game", "Internal tool", "API / Backend", "Company / brand", "Social media", "Infrastructure", "Other"];
export const PLATFORMS = ["Facebook", "Instagram", "LinkedIn", "TikTok", "YouTube", "X (Twitter)", "Threads", "WhatsApp Business", "Pinterest", "Snapchat", "Google Business", "Fiverr", "Upwork", "Email account", "Other"];
export const STATUSES = ["Live", "In review", "Draft", "Repo only", "Paused", "Retired"];
export const OWNERS = ["RTL", "NDMA", "Client", "Personal"];
export const VISIBILITY = ["Public", "Private", "Unknown"];
export const SEVERITIES = ["Critical", "High", "Medium", "Low", "Info"];
export const FINDING_STATUS = ["Open", "In progress", "Fixed", "Accepted risk", "Ignored"];
export const HOSTS = ["Vercel", "Railway", "Cloudflare", "Firebase", "Render", "Netlify", "Google Play", "Other", "None"];

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));

export function blankRecord() {
  const now = new Date().toISOString();
  return {
    id: uid(), name: "", kind: "Web app", status: "Live", owner: "RTL", summary: "", tags: [],
    repo: { url: "", visibility: "Unknown", shouldBePrivate: false, branch: "main" },
    frontend: { stack: "", host: "Vercel", url: "", project: "" },
    backend: { has: false, stack: "", host: "Railway", url: "", project: "", database: "" },
    android: { packageId: "", playStatus: "", playUrl: "" },
    domains: "",
    admin: { has: false, url: "", username: "", password: "", notes: "" },
    credentials: [],
    env: [],
    findings: [],
    socials: [],
    attachments: [],
    tasks: [],
    notes: "",
    createdAt: now, updatedAt: now,
  };
}

/** Merge a possibly partial / older record into the full shape so the UI never hits undefined. */
export function normalize(r) {
  const b = blankRecord();
  return {
    ...b, ...r,
    repo: { ...b.repo, ...(r.repo || {}) },
    frontend: { ...b.frontend, ...(r.frontend || {}) },
    backend: { ...b.backend, ...(r.backend || {}) },
    android: { ...b.android, ...(r.android || {}) },
    admin: { ...b.admin, ...(r.admin || {}) },
    tags: Array.isArray(r.tags) ? r.tags : [],
    credentials: (r.credentials || []).map((c) => ({ id: uid(), label: "", url: "", username: "", password: "", notes: "", ...c })),
    env: (r.env || []).map((e) => ({ id: uid(), key: "", value: "", where: "", ...e })),
    findings: (r.findings || []).map((f) => ({ id: uid(), severity: "Medium", title: "", detail: "", status: "Open", ...f })),
    socials: (r.socials || []).map((x) => ({ id: uid(), platform: "Instagram", handle: "", url: "", email: "", phone: "", password: "", twoFA: "", notes: "", ...x })),
    attachments: Array.isArray(r.attachments) ? r.attachments : [],
    tasks: (r.tasks || []).map((t) => ({ id: uid(), label: "", done: false, ...t })),
  };
}

/** Join two records of the same product into `keep` without losing anything from `drop`:
 * empty fields are filled, lists are combined, a second repo or differing note is kept in Notes. */
export function mergeRecords(keepIn, dropIn) {
  const keep = normalize(structuredClone(keepIn)), drop = normalize(structuredClone(dropIn));
  const fillObj = (a, b) => { for (const [k, v] of Object.entries(b)) if ((a[k] === "" || a[k] == null || a[k] === false) && v !== "" && v != null) a[k] = v; };
  for (const part of ["frontend", "backend", "android", "admin"]) fillObj(keep[part], drop[part]);
  if (!keep.backend.has && drop.backend.has) keep.backend.has = true;
  if (!keep.admin.has && drop.admin.has) keep.admin = { ...drop.admin };
  for (const f of ["summary", "domains", "owner"]) if (!keep[f] && drop[f]) keep[f] = drop[f];
  const extra = [];
  if (!keep.repo.url) keep.repo = { ...drop.repo };
  else if (drop.repo.url && drop.repo.url !== keep.repo.url) extra.push(`Second repository (${drop.name}): ${drop.repo.url}`);
  if (drop.frontend.url && keep.frontend.url && drop.frontend.url !== keep.frontend.url) extra.push(`Other live URL (${drop.name}): ${drop.frontend.url}`);
  if (drop.notes && drop.notes !== keep.notes) extra.push(drop.notes);
  if (extra.length) keep.notes = [keep.notes, ...extra].filter(Boolean).join("\n");
  const byId = (a, b, same) => [...a, ...b.filter((x) => !a.some((y) => same(x, y)))];
  keep.credentials = byId(keep.credentials, drop.credentials, (x, y) => x.label === y.label && x.username === y.username && x.password === y.password);
  keep.socials = byId(keep.socials, drop.socials, (x, y) => x.platform === y.platform && x.handle === y.handle);
  keep.env = byId(keep.env, drop.env, (x, y) => x.key === y.key && (x.source || x.where) === (y.source || y.where));
  keep.findings = byId(keep.findings, drop.findings, (x, y) => (x.autoId && x.autoId === y.autoId) || x.title === y.title);
  keep.attachments = byId(keep.attachments, drop.attachments, (x, y) => x.id === y.id);
  keep.tasks = byId(keep.tasks, drop.tasks, (x, y) => x.label === y.label);
  keep.tags = [...new Set([...keep.tags, ...drop.tags])];
  if (drop.status === "Live" && keep.status !== "Live" && !["Paused", "Retired"].includes(keep.status)) keep.status = "Live";
  if (keep.kind !== drop.kind && [keep.kind, drop.kind].includes("Android app")) keep.kind = keep.kind === "Android app" ? drop.kind : keep.kind;
  const ks = keep.sync || {}, ds = drop.sync || {};
  if (Object.keys(ds).length) {
    const list = (a = [], b = [], key) => [...a, ...b.filter((x) => !a.some((y) => y[key] === x[key]))];
    keep.sync = { ...ds, ...ks, vercel: list(ks.vercel, ds.vercel, "id"), railway: list(ks.railway, ds.railway, "serviceId"), pages: list(ks.pages, ds.pages, "name"),
      play: ks.play || ds.play, github: ks.github || ds.github, scan: ks.scan || ds.scan };
  }
  keep.updatedAt = new Date().toISOString();
  return keep;
}
/** How much of your own (typed) data a record holds — the record with more is kept when two are joined. */
export const ownDataScore = (r) => r.credentials.length + (r.socials?.length || 0) + r.attachments.length + (r.admin.has ? 1 : 0) + (r.notes ? 1 : 0) + r.env.filter((e) => !e.auto && e.value).length + r.tasks.length;

const SEV_RANK = { Critical: 0, High: 1, Medium: 2, Low: 3, Info: 4 };
export const sevRank = (s) => SEV_RANK[s] ?? 9;
export const isMuted = (f) => f.status === "Accepted risk" || f.status === "Ignored";
export const mutedFindings = (r) => r.findings.filter(isMuted);
const ACCOUNT_KINDS = ["Company / brand", "Social media", "Infrastructure"];
/** Accounts (Cloudflare, Firebase, social profiles…) are kept apart from repos and apps. */
// Records page: what each project is (platform) and whether it is deployed anywhere (live).
// Sections on the Records page, in this order. "Repo only" = code on GitHub but not deployed anywhere and not on Google Play;
// "Empty repos" = GitHub repos with no code in them.
export const GROUPS = ["Web app + App", "Web app only", "App only", "Repo only", "Empty repos", "Other"];
const WEB_KINDS = ["Web app", "Website", "Game", "Internal tool"];
export const hasApp = (r) => r.kind === "Android app" || !!(r.android?.packageId || r.android?.playStatus);
export const hasWeb = (r) => WEB_KINDS.includes(r.kind) || (["Android app", "Other"].includes(r.kind) && !!(r.frontend?.url || r.sync?.vercel?.length || r.sync?.pages?.length));
export const platformOf = (r) => (hasApp(r) && hasWeb(r) ? "Web app + App" : hasApp(r) ? "App only" : hasWeb(r) ? "Web app only" : "Other");
export const onPlay = (r) => hasApp(r) && (/production/i.test(r.android?.playStatus || "") || !!r.android?.playUrl);
// An empty repo (no code pushed: GitHub reports size 0) that isn't deployed goes to "Empty repos".
export const isEmptyRepo = (r) => r.sync?.github?.empty === true;
export const groupOf = (r) => (isLive(r) || onPlay(r) ? platformOf(r) : isEmptyRepo(r) ? "Empty repos" : r.repo?.url ? "Repo only" : platformOf(r));
// Where the web app / backend runs. After a sync only real, running deployments count: a deleted or paused Vercel
// project, or one with no successful deployment, is not live. Before any sync, the URLs typed into the record are used.
const SYNCED_HOSTS = ["Vercel", "Railway", "Cloudflare", "Google Play", "None", ""];
export function liveOn(r) {
  const s = r.sync || {};
  if (s.lastSync) {
    const on = [];
    if ((s.vercel || []).some((v) => v.state === "READY" && !v.paused)) on.push("Vercel");
    if ((s.railway || []).some((v) => /SUCCESS|DEPLOYING|BUILDING/.test(v.status || ""))) on.push("Railway");
    if ((s.pages || []).some((p) => p.status === "success")) on.push("Cloudflare");
    if (r.frontend?.url && !SYNCED_HOSTS.includes(r.frontend.host)) on.push(r.frontend.host);
    return on;
  }
  const on = [];
  if (r.frontend?.url && r.frontend.host !== "Google Play") on.push(r.frontend.host && r.frontend.host !== "None" ? r.frontend.host : "Web");
  if (r.backend?.has && r.backend?.url) on.push(r.backend.host || "Backend");
  return [...new Set(on)];
}
// Google Play state for the "Android (Play)" column.
export function playState(r) {
  if (!hasApp(r)) return null;
  const ps = r.android?.playStatus || "";
  if (/production/i.test(ps)) return { label: "Live on Play", tone: "ok" };
  if (/^testing/i.test(ps)) return { label: ps.replace(/^Testing/, "Testing"), tone: "info" };
  if (/draft/i.test(ps)) return { label: "Draft", tone: "neutral" };
  if (r.status === "In review") return { label: "In review", tone: "warn" };
  return { label: ps || r.status, tone: r.status === "Live" ? "ok" : "neutral" };
}
export const isLive = (r) => liveOn(r).length > 0;
export const isAccount = (r) => ACCOUNT_KINDS.includes(r.kind) || !(r.repo.url || r.frontend.url || r.backend.url || r.android.packageId);
export const openFindings = (r) => r.findings.filter((f) => f.status === "Open" || f.status === "In progress");
export function worstSeverity(r) {
  const open = openFindings(r);
  if (!open.length) return null;
  return open.reduce((a, f) => (sevRank(f.severity) < sevRank(a) ? f.severity : a), "Info");
}

/** Text used for search. Secrets are only included when the user explicitly asks. */
export function searchText(r, includeSecrets) {
  const parts = [
    r.name, r.kind, r.status, r.owner, r.summary, r.tags.join(" "), r.domains, r.notes,
    r.repo.url, r.repo.visibility, r.repo.branch,
    r.frontend.stack, r.frontend.host, r.frontend.url, r.frontend.project,
    r.backend.stack, r.backend.host, r.backend.url, r.backend.project, r.backend.database,
    r.android.packageId, r.android.playStatus, r.android.playUrl,
    r.admin.url, r.admin.username, r.admin.notes, r.admin.has ? "admin panel" : "",
    ...r.credentials.map((c) => `${c.label} ${c.url} ${c.username} ${c.notes}`),
    ...r.env.map((e) => `${e.key} ${e.where}`),
    ...r.findings.map((f) => `${f.severity} ${f.title} ${f.detail} ${f.status}`),
    ...r.socials.map((x) => `${x.platform} ${x.handle} ${x.url} ${x.email} ${x.phone} ${x.twoFA} ${x.notes}`),
    ...r.attachments.map((a) => `file ${a.name}`),
  ];
  if (includeSecrets) parts.push(r.admin.password, ...r.credentials.map((c) => c.password), ...r.env.map((e) => e.value), ...r.socials.map((x) => x.password));
  return parts.filter(Boolean).join(" \u0001 ").toLowerCase();
}

export function matches(r, query, includeSecrets) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = searchText(r, includeSecrets);
  return q.split(/\s+/).every((t) => hay.includes(t));
}
