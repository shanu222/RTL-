// Security checks run from the browser: code scans (via the server scanner, with your GitHub token),
// configuration checks on synced Vercel/Railway data (done locally — values never leave the browser),
// and import of the server's daily monitoring report (encrypted to this vault's key).
import { api } from "./api.js";
import { uid, normalize } from "./schema.js";
import { toB64, fromB64 } from "./crypto.js";

const subtle = globalThis.crypto.subtle;
export const repoKey = (s) => {
  const m = /github\.com[/:]([^/]+)\/([^/#?]+?)(?:\.git)?(?:[/#?]|$)/i.exec(s || "");
  return m ? `${m[1]}/${m[2]}` : "";
};

function upsert(r, autoId, f, seen) {
  seen.add(autoId);
  const ex = r.findings.find((x) => x.autoId === autoId);
  if (ex) {
    const reopened = ex.status === "Fixed";
    Object.assign(ex, { severity: f.severity, title: f.title, detail: f.detail });
    if (reopened) ex.status = "Open";
    return reopened ? "reopened" : null;
  }
  r.findings.push({ id: uid(), autoId, severity: f.severity, title: f.title, detail: f.detail, status: "Open", foundAt: new Date().toISOString() });
  return "new";
}
function closeMissing(r, prefix, seen) {
  let n = 0;
  for (const x of r.findings) if (x.autoId?.startsWith(prefix) && !seen.has(x.autoId) && x.status !== "Fixed") { x.status = "Fixed"; x.fixedAt = new Date().toISOString(); n++; }
  return n;
}
const detailOf = (f) => [f.file ? `Where: ${f.file}${f.line ? `:${f.line}` : ""}` : "", f.hint ? `Hint: ${f.hint}` : "", f.fix ? `Fix: ${f.fix}` : ""].filter(Boolean).join("\n");

/** Merge one repo scan result into its record. Returns counts. */
export function mergeScan(r, result) {
  const seen = new Set(); let added = 0;
  for (const f of result.findings) if (upsert(r, `scan:${f.id}`, { severity: f.severity, title: f.title, detail: detailOf(f) }, seen)) added++;
  const fixed = closeMissing(r, "scan:", seen);
  r.repo.visibility = result.private ? "Private" : "Public";
  if (result.private) r.repo.shouldBePrivate = false;
  // older hand-written findings superseded by the automatic scan
  for (const x of r.findings) if (!x.autoId && x.status === "Open" && (/^Vulnerable npm dependencies \(npm audit/.test(x.title) || (result.private && /^Repository is public|in a public repo/.test(x.title)))) {
    x.status = "Fixed"; x.detail = `${x.detail}\n(Superseded by the automatic scan on ${new Date(result.scannedAt).toLocaleDateString()}.)`;
  }
  (r.sync ||= {}).scan = { at: result.scannedAt, files: result.fileCount, open: result.findings.length };
  r.updatedAt = new Date().toISOString();
  return { added, fixed };
}

const SECRETISH = /(SECRET|PASSWORD|PRIVATE|TOKEN|API_KEY|ACCESS_KEY|PEPPER|ENCRYPTION_KEY|DATABASE_URL|_DSN$)/;
const WEAK = /^(secret|changeme|change-me|password|admin|test|dev|default|123|qwerty|letmein)/i;

/** Configuration checks on synced variables and deploy status. Pure; returns { book, report }. */
export function infraChecks(book) {
  const next = structuredClone(book);
  next.records = next.records.map(normalize);
  const byValue = new Map();
  for (const r of next.records) for (const e of r.env) if (e.value && e.value.length >= 16 && SECRETISH.test(e.key) && !/^https?:\/\//.test(e.value) && !/DATABASE_URL/.test(e.key))
    (byValue.get(e.value) || byValue.set(e.value, new Set()).get(e.value)).add(r.name);
  let added = 0, fixed = 0;
  for (const r of next.records) {
    const seen = new Set();
    const add = (id, f) => { if (upsert(r, `infra:${id}`, f, seen) === "new") added++; };
    for (const e of r.env) {
      if (e.stale) continue;
      const v = e.value || "";
      if (/^(VITE|NEXT_PUBLIC|EXPO_PUBLIC|REACT_APP)_.*(SECRET|PRIVATE|PASSWORD|SERVICE_ROLE|ADMIN_KEY|ADMIN_PASSWORD)/.test(e.key))
        add(`public-secret:${e.key}`, { severity: "High", title: `Secret exposed to the browser: ${e.key}`, detail: `Set on ${e.where}. Anything prefixed VITE_/NEXT_PUBLIC_/EXPO_PUBLIC_ is built into the public website/app. Move it to the backend and rotate it.` });
      if (v && /(JWT|SESSION|AUTH|COOKIE|CSRF|NEXTAUTH|SERVER)_?SECRET|_PEPPER$|ENCRYPTION_KEY|CONFIG_ENCRYPTION_KEY/.test(e.key) && (v.length < 32 || WEAK.test(v)))
        add(`weak-secret:${e.key}:${e.where}`, { severity: "High", title: `Weak ${e.key} (${v.length} characters)`, detail: `Set on ${e.where}. Use 48+ random characters: node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))". Changing it signs everyone out.` });
      if (v && /ADMIN.*PASS|BOOTSTRAP_ADMIN_PASSWORD|ADMIN_INITIAL_PASSWORD/.test(e.key) && (v.length < 12 || WEAK.test(v) || /^[a-z]+\d*$/i.test(v)))
        add(`weak-admin:${e.key}:${e.where}`, { severity: "High", title: `Weak admin password in ${e.key}`, detail: `Set on ${e.where}. Use 16+ characters with mixed types (the record book's Generate button), then update the variable.` });
      if (/CORS|ALLOWED_ORIGINS/.test(e.key) && v.trim() === "*")
        add(`cors:${e.key}:${e.where}`, { severity: "Medium", title: `${e.key} allows every website`, detail: `Set on ${e.where}. List your own domains instead of *.` });
      if (/^(DEBUG|DEBUG_ERRORS|ALLOW_TEST_AUTH|DEMO_MODE|ALLOW_WEAK_JWT_BOOTSTRAP|ALLOW_QUERY_TOKEN_AUTH)$/.test(e.key) && /^(1|true|yes)$/i.test(v.trim()))
        add(`debug:${e.key}:${e.where}`, { severity: "Medium", title: `${e.key} is switched on in production`, detail: `Set on ${e.where}. Turn it off unless you need it right now.` });
      if (v && v.length >= 16 && byValue.get(v)?.size > 1 && SECRETISH.test(e.key))
        add(`reused:${e.key}`, { severity: "Medium", title: `Same secret reused across products (${e.key})`, detail: `Also used by: ${[...byValue.get(v)].filter((n) => n !== r.name).join(", ")}. If one leaks, all are exposed — give each product its own value.` });
    }
    for (const s of r.sync?.railway || []) {
      if (/FAIL|CRASH/.test(s.status || "")) add(`deploy:railway:${s.serviceId}`, { severity: "Medium", title: `Railway service ${s.service} — last deploy ${s.status}`, detail: `Project ${s.project}. Open Railway → service → Deployments to see the logs.` });
      if (!/postgres|redis|mysql|mongo/i.test(`${s.image} ${s.service}`) && s.repo && !r.env.some((e) => e.key === "NODE_ENV" && e.source === `Railway · ${s.project}/${s.service}` && e.value === "production") && r.env.some((e) => e.source === `Railway · ${s.project}/${s.service}`))
        add(`nodeenv:${s.serviceId}`, { severity: "Low", title: `NODE_ENV is not "production" on Railway service ${s.service}`, detail: "Many Node apps enable debug output and weaker defaults without NODE_ENV=production." });
    }
    for (const v of r.sync?.vercel || []) if (v.state === "ERROR") add(`deploy:vercel:${v.id}`, { severity: "Medium", title: `Vercel project ${v.name} — last deploy failed`, detail: "Open Vercel → project → Deployments for the build log." });
    fixed += closeMissing(r, "infra:", seen);
  }
  return { book: next, report: { added, fixed } };
}

// ---------- monitoring report key (RSA-OAEP 3072; private key kept only inside the vault) ----------
export async function ensureMonitorKey(book) {
  if (book.settings.monitor?.privateKey) {
    await api("/api/monitor/pubkey", { method: "POST", body: { jwk: book.settings.monitor.publicKey } });
    return null;
  }
  const kp = await subtle.generateKey({ name: "RSA-OAEP", modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["encrypt", "decrypt"]);
  const publicKey = await subtle.exportKey("jwk", kp.publicKey);
  const privateKey = await subtle.exportKey("jwk", kp.privateKey);
  await api("/api/monitor/pubkey", { method: "POST", body: { jwk: publicKey } });
  return { ...book, settings: { ...book.settings, monitor: { ...(book.settings.monitor || {}), publicKey, privateKey } } };
}

export async function importMonitorReport(book) {
  const pk = book.settings.monitor?.privateKey;
  if (!pk) return null;
  const rep = await api("/api/monitor/report");
  if (!rep?.enc || rep.createdAt === book.settings.monitor.lastImported) return null;
  const key = await subtle.importKey("jwk", pk, { name: "RSA-OAEP", hash: "SHA-256" }, false, ["decrypt"]);
  const aes = await subtle.importKey("raw", await subtle.decrypt({ name: "RSA-OAEP" }, key, fromB64(rep.enc.wrapped)), "AES-GCM", false, ["decrypt"]);
  const data = JSON.parse(new TextDecoder().decode(await subtle.decrypt({ name: "AES-GCM", iv: fromB64(rep.enc.iv) }, aes, fromB64(rep.enc.ct))));
  const next = structuredClone(book);
  next.records = next.records.map(normalize);
  let added = 0, fixed = 0;
  for (const res of data.repos) {
    const r = next.records.find((x) => repoKey(x.repo.url).toLowerCase() === res.repo.toLowerCase());
    if (!r) continue;
    const c = mergeScan(r, res); added += c.added; fixed += c.fixed;
  }
  next.settings.monitor = { ...next.settings.monitor, lastImported: rep.createdAt };
  return { book: next, summary: { added, fixed, at: rep.createdAt, counts: data.counts } };
}

export const openSecurityFindings = (records) => records.flatMap((r) => r.findings.filter((f) => f.status === "Open" || f.status === "In progress").map((f) => ({ ...f, record: r.name, repo: repoKey(r.repo.url) || r.name })));
export { toB64 };

/** Fingerprints the server uses for findings, so muted (accepted / ignored) issues are left out of e-mails. */
async function sha16(text) {
  const h = await subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}
export async function syncMutedToServer(book) {
  const ids = [];
  for (const r of book.records) for (const f of r.findings) {
    if (f.status !== "Accepted risk" && f.status !== "Ignored") continue;
    if (f.autoId?.startsWith("scan:")) ids.push(f.autoId.slice(5));
    else if (f.autoId === "dependabot") { const repo = r.sync?.github?.fullName || repoKey(r.repo.url); if (repo) ids.push(await sha16(`${repo}|dependabot`)); }
  }
  await api("/api/monitor/muted", { method: "POST", body: { ids } }).catch(() => {});
}
