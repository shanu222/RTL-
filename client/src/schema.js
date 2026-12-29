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
// Where it runs. After a sync, only real deployments count (a Vercel project with no deployment is not live);
// before any sync, the URLs typed into the record are used.
export function liveOn(r) {
  const s = r.sync || {};
  if (s.lastSync) {
    const on = [];
    if ((s.vercel || []).some((v) => v.state && v.state !== "ERROR")) on.push("Vercel");
    if ((s.railway || []).some((v) => v.status && !/FAIL|CRASH|REMOVED/.test(v.status))) on.push("Railway");
    if ((s.pages || []).some((p) => p.status !== "failure")) on.push("Cloudflare");
    if (on.length) return on;
  }
  const on = [];
  if (r.frontend?.url) on.push(r.frontend.host && r.frontend.host !== "None" ? r.frontend.host : "Web");
  if (r.backend?.has && r.backend?.url) on.push(r.backend.host || "Backend");
  return [...new Set(on)];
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
