// Repository security scanner. Downloads a repo snapshot (tarball) from GitHub with a READ token, streams it
// through gunzip + a tiny tar reader WITHOUT writing to disk, and checks text files. Nothing is kept afterwards.
// Secret values are never returned — only rule, file, line and a masked hint.
import zlib from "node:zlib";
import crypto from "node:crypto";
import { Readable, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import semver from "semver";

const MAX_DOWNLOAD = 400 * 1024 * 1024;
const MAX_TEXT = 1024 * 1024;
const SKIP_DIR = /(^|\/)(node_modules|dist|build|\.next|\.git|vendor|coverage|\.gradle|Pods|\.turbo|\.vercel|out)\//;
const TEXT_EXT = /\.(js|jsx|ts|tsx|mjs|cjs|json|py|toml|ya?ml|env|html|kt|java|gradle|xml|properties|sql|prisma|dart|vue|sh|txt|md|example|local|ini|cfg|conf)$/i;
const TESTISH = /(^|\/)(test|tests|__tests__|spec|e2e|fixtures?|docs?|examples?)\/|\.(test|spec)\.|\.md$|\.example$|\.sample$|example/i;

const SECRET_RULES = [
  ["Google API key", /AIza[0-9A-Za-z_-]{35}/g, "Low", "Google/Firebase key in code. Web keys are public by design, but restrict it in Google Cloud → Credentials (domains/app + APIs)."],
  ["OpenAI API key", /sk-(?:proj-)?[A-Za-z0-9_-]{32,}/g, "Critical", "Revoke the key at platform.openai.com, create a new one and keep it only in Railway/Vercel variables."],
  ["Anthropic API key", /sk-ant-[A-Za-z0-9_-]{32,}/g, "Critical", "Revoke in console.anthropic.com and move to server variables."],
  ["GitHub token", /gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,}/g, "Critical", "Revoke at github.com → Settings → Developer settings."],
  ["AWS access key", /AKIA[0-9A-Z]{16}/g, "Critical", "Deactivate in AWS IAM and rotate."],
  ["Stripe live key", /sk_live_[0-9a-zA-Z]{20,}/g, "Critical", "Roll the key in the Stripe dashboard."],
  ["Resend API key", /re_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}/g, "Critical", "Delete the key in resend.com → API Keys and create a new one."],
  ["Groq API key", /gsk_[A-Za-z0-9]{40,}/g, "Critical", "Revoke in console.groq.com."],
  ["Database URL with password", /(?:postgres(?:ql)?|mongodb(?:\+srv)?|mysql|redis|rediss):\/\/[^:\s/'"`]+:[^@\s'"`]{6,}@(?!localhost|127\.0\.0\.1|db[/:]|postgres[/:]|host[/:])[^\s'"`]+/g, "Critical", "Change the database password on Railway and keep DATABASE_URL only in variables."],
  ["Private key", /-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----\s*[A-Za-z0-9+/=\\n]{100,}/g, "Critical", "Treat the key as leaked: replace it (service account / SSH / TLS) and remove it from the repo."],
  ["Cloudflare R2 / S3 secret", /(?:R2|AWS|S3)_SECRET_ACCESS_KEY\s*[:=]\s*['"]?[A-Za-z0-9/+]{32,}/g, "Critical", "Roll the R2/S3 token and keep it only in server variables."],
];
const PLACEHOLDER = /(your|example|placeholder|xxxx|changeme|dummy|fake|test|sample|<|\.\.\.|\*\*\*)/i;

function* lineMatches(text, re) {
  re.lastIndex = 0;
  let m;
  while ((m = re.exec(text))) yield { value: m[0], line: text.slice(0, m.index).split("\n").length };
}
const mask = (v) => `${v.slice(0, 4)}…(${v.length} chars)`;

function checkFile(path, text, out) {
  const testish = TESTISH.test(path);
  if (!testish) {
    for (const [title, re, sev, fix] of SECRET_RULES) {
      for (const m of lineMatches(text, re)) {
        if (PLACEHOLDER.test(m.value)) continue;
        out.push({ rule: `secret:${title}`, severity: sev, title: `${title} committed in code`, file: path, line: m.line, hint: mask(m.value), fix });
      }
    }
    for (const m of lineMatches(text, /process\.env\.([A-Z0-9_]*(?:SECRET|PASSWORD|TOKEN|API_KEY|ADMIN_KEY|PRIVATE_KEY)[A-Z0-9_]*)\s*(?:\|\||\?\?)\s*['"`]([^'"`]{3,})['"`]/g)) {
      const [, name, val] = /process\.env\.(\w+)\s*(?:\|\||\?\?)\s*['"`]([^'"`]*)['"`]/.exec(m.value) || [];
      // settings that merely mention TOKEN/SECRET (lifetimes, cookie names, flags, paths) are not secrets
      if (/_(TTL|NAME|EXPIRES|EXPIRY|MAX_AGE|AGE|DAYS|HOURS|MINUTES|SECONDS|LENGTH|RESET|PATH|FILE|DIR|ALIAS|DNAME|URL|HEADER|FIELD|PREFIX|ROUNDS|ENABLED|MODE)$/.test(name || "") ||
          /^(true|false|\d+[smhd]?|\d+)$/i.test(val || "") || /[/\\]/.test(val || "")) continue;
      out.push({ rule: "fallback-secret", severity: "High", title: "Hard-coded fallback for a secret", file: path, line: m.line, hint: m.value.split(/\|\||\?\?/)[0].trim(),
        fix: "If the variable is missing in production, this known value is used. Remove the fallback and make the server refuse to start without the variable." });
    }
    for (const m of lineMatches(text, /['"`](?:Admin@?123\d*|admin123|password123?|Password@?123|12345678|qwerty123)['"`]/gi)) {
      out.push({ rule: "default-password", severity: "High", title: "Default / guessable password in code", file: path, line: m.line, hint: "common password literal",
        fix: "Remove the default; require ADMIN_PASSWORD (12+ chars) from server variables." });
    }
    if (/\.(js|ts|mjs|cjs)$/.test(path) && /from ['"]express['"]|require\(['"]express['"]\)/.test(text) && /\.listen\(/.test(text)) {
      if (!/helmet/.test(text)) out.push({ rule: "no-helmet", severity: "Low", title: "Express server without security headers (helmet)", file: path, line: 1, hint: "", fix: "npm i helmet → app.use(helmet())." });
      if (/\/login|\/auth/.test(text) && !/rate-?limit|rateLimit|limiter|throttle/i.test(text)) out.push({ rule: "no-ratelimit", severity: "Medium", title: "Login endpoint without rate limiting", file: path, line: 1, hint: "", fix: "Add express-rate-limit on login/auth routes." });
    }
    for (const m of lineMatches(text, /cors\(\s*\{\s*origin:\s*(?:['"]\*['"]|true)\s*,\s*credentials:\s*true/g)) {
      out.push({ rule: "cors-any-credentials", severity: "High", title: "CORS allows any website with credentials", file: path, line: m.line, hint: "", fix: "Restrict origin to your own domains (CORS_ORIGINS)." });
    }
    if (/\.(jsx?|tsx?)$/.test(path) && /(^|\/)(src|app|pages|components|web|frontend|client)\//.test(path)) {
      for (const m of lineMatches(text, /(?:import\.meta\.env|process\.env)\.((?:VITE|NEXT_PUBLIC|EXPO_PUBLIC|REACT_APP)_[A-Z0-9_]*(?:SECRET|PRIVATE|PASSWORD|SERVICE_ROLE|ADMIN_KEY)[A-Z0-9_]*)/g)) {
        out.push({ rule: "public-env-secret", severity: "High", title: "Secret read in frontend code", file: path, line: m.line, hint: m.value.split(".").pop(),
          fix: "Variables with VITE_/NEXT_PUBLIC_/EXPO_PUBLIC_ are shipped to every visitor. Move this secret to the backend." });
      }
    }
  }
}

const SENSITIVE_FILES = [
  [/(^|\/)\.env(\.[\w-]+)?$/i, (p) => !/\.(example|sample|template)$/i.test(p), "High", "Environment file committed", "Check it holds no secrets; delete it from git and add .env* to .gitignore."],
  [/\.(jks|keystore)$/i, () => true, "Critical", "Android signing keystore committed", "Move it out of the repo (keep it in the record book files) and add *.jks to .gitignore."],
  [/(^|\/)keystore\.properties$/i, () => true, "Critical", "Keystore passwords file committed", "Remove from git, keep passwords in the record book."],
  [/\.(pem|p12|pfx|key)$/i, (p) => !/public/i.test(p), "High", "Certificate / private key file committed", "Remove and rotate the key."],
  [/(service[-_]?account|firebase-adminsdk)[^/]*\.json$/i, (p) => !/example|sample/i.test(p), "Critical", "Service-account key file committed", "Delete the key in Google Cloud → IAM → Service accounts → Keys, create a new one, keep it in server variables."],
  [/(^|\/)google-services\.json$/i, () => true, "Low", "google-services.json committed", "Normally fine for client config; make sure API keys inside are restricted."],
  [/\.(db|sqlite3?)$/i, () => true, "Medium", "Database file committed", "Remove it from git — it may contain user data or password hashes."],
];

/** Minimal streaming tar reader (ustar + pax long names). Calls onFile(path, Buffer) for small text files. */
function tarSink(onFile, onStat) {
  let buf = Buffer.alloc(0), state = { need: 512, mode: "header", name: "", size: 0, keep: false, chunks: [], paxName: null };
  const consume = () => {
    while (buf.length >= state.need) {
      if (state.mode === "header") {
        const h = buf.subarray(0, 512); buf = buf.subarray(512);
        if (h.every((b) => b === 0)) { state.need = 512; continue; }
        const name = h.subarray(0, 100).toString("utf8").replace(/\0.*$/s, "");
        const prefix = h.subarray(345, 500).toString("utf8").replace(/\0.*$/s, "");
        const size = parseInt(h.subarray(124, 136).toString("utf8").replace(/\0.*$/s, "").trim() || "0", 8) || 0;
        const type = String.fromCharCode(h[156] || 48);
        let full = state.paxName || (prefix ? `${prefix}/${name}` : name);
        state.paxName = null;
        full = full.replace(/^[^/]+\//, ""); // strip "owner-repo-sha/" root
        state.name = full; state.size = size; state.type = type;
        state.keep = (type === "0" || type === "\0") && size <= MAX_TEXT && !SKIP_DIR.test(`/${full}`) && (TEXT_EXT.test(full) || /(^|\/)\.(env|gitignore)/.test(full) || /\.(jks|keystore|pem|p12|pfx|key|db|sqlite3?)$/i.test(full));
        if (type === "x") state.keep = true;
        state.chunks = []; state.mode = "body"; state.need = Math.ceil(size / 512) * 512;
        if (type === "0" || type === "\0") onStat(full, size);
        if (state.need === 0) { state.mode = "header"; state.need = 512; }
      } else {
        const body = buf.subarray(0, state.size); buf = buf.subarray(state.need);
        if (state.type === "x") {
          const m = /\d+ path=([^\n]+)\n/.exec(body.toString("utf8"));
          if (m) state.paxName = m[1];
        } else if (state.keep) onFile(state.name, Buffer.from(body));
        state.mode = "header"; state.need = 512;
      }
    }
  };
  return new Writable({ write(chunk, _e, cb) { buf = buf.length ? Buffer.concat([buf, chunk]) : chunk; try { consume(); cb(); } catch (e) { cb(e); } } });
}

function lockPackages(lock) {
  const out = new Map();
  const add = (name, v) => { if (name && v && semver.valid(v)) { if (!out.has(name)) out.set(name, new Set()); out.get(name).add(v); } };
  if (lock.packages) for (const [k, v] of Object.entries(lock.packages)) { if (k) add(v.name || k.split("node_modules/").pop(), v.version); }
  else if (lock.dependencies) {
    const walk = (deps) => { for (const [n, v] of Object.entries(deps || {})) { add(n, v.version); walk(v.dependencies); } };
    walk(lock.dependencies);
  }
  return out;
}

async function auditLock(path, lockText, fetchImpl) {
  let lock; try { lock = JSON.parse(lockText); } catch { return null; }
  const pkgs = lockPackages(lock);
  if (!pkgs.size) return null;
  const body = Object.fromEntries([...pkgs].map(([n, s]) => [n, [...s]]));
  const r = await fetchImpl("https://registry.npmjs.org/-/npm/v1/security/advisories/bulk", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
  if (!r.ok) return null;
  const adv = await r.json();
  const counts = { critical: 0, high: 0, moderate: 0, low: 0 }, names = { critical: new Set(), high: new Set() };
  for (const [name, list] of Object.entries(adv)) {
    for (const a of list) {
      const hit = [...(pkgs.get(name) || [])].some((v) => { try { return semver.satisfies(v, a.vulnerable_versions); } catch { return false; } });
      if (!hit) continue;
      counts[a.severity] = (counts[a.severity] || 0) + 1;
      if (names[a.severity]) names[a.severity].add(name);
    }
  }
  const total = counts.critical + counts.high + counts.moderate + counts.low;
  if (!total) return null;
  const dir = path.replace(/\/?package-lock\.json$/, "") || "(root)";
  return { rule: `npm-audit:${dir}`, severity: counts.critical ? "Critical" : counts.high ? "High" : counts.moderate ? "Medium" : "Low",
    title: `Vulnerable npm packages in ${dir}: ${counts.critical} critical, ${counts.high} high, ${counts.moderate} moderate advisories`,
    file: path, line: 0, hint: [...new Set([...names.critical, ...names.high])].slice(0, 12).join(", "),
    fix: `cd ${dir === "(root)" ? "." : dir} && npm audit fix — test, then redeploy. Avoid --force without testing.` };
}

export async function scanRepo({ token, repo, fetchImpl = globalThis.fetch }) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error("Bad repository name.");
  const headers = { ...(token ? { Authorization: `Bearer ${token}` } : {}), Accept: "application/vnd.github+json", "User-Agent": "rtl-record-book", "X-GitHub-Api-Version": "2022-11-28" };
  const meta = await fetchImpl(`https://api.github.com/repos/${repo}`, { headers, signal: AbortSignal.timeout(20_000) });
  if (meta.status === 404 || meta.status === 403 || meta.status === 401) throw new Error(`${repo}: no access (token needs Contents: Read)`);
  const info = await meta.json();
  const findings = [];
  if (!info.private) findings.push({ rule: "repo-public", severity: "Medium", title: "Repository is public", file: "", line: 0, hint: "",
    fix: "GitHub → repo → Settings → Danger Zone → Change visibility → Private." });
  let tar = await fetchImpl(`https://api.github.com/repos/${repo}/tarball/${encodeURIComponent(info.default_branch)}`, { headers, redirect: "manual", signal: AbortSignal.timeout(30_000) });
  if (tar.status >= 300 && tar.status < 400) {
    const loc = tar.headers.get("location") || "";
    if (!/^https:\/\/codeload\.github\.com\//.test(loc)) throw new Error("Unexpected download location.");
    tar = await fetchImpl(loc, { signal: AbortSignal.timeout(300_000) });
  }
  if (!tar.ok) throw new Error(`${repo}: download failed (${tar.status})`);
  const len = Number(tar.headers.get("content-length") || 0);
  if (len > MAX_DOWNLOAD) throw new Error(`${repo}: snapshot too large (${Math.round(len / 1e6)} MB)`);
  const files = new Map(); let fileCount = 0, bytes = 0, gitignore = "";
  const sensitiveSeen = [];
  let downloaded = 0;
  const counter = new (await import("node:stream")).Transform({ transform(c, _e, cb) { downloaded += c.length; if (downloaded > MAX_DOWNLOAD) cb(new Error("too large")); else cb(null, c); } });
  await pipeline(Readable.fromWeb(tar.body), counter, zlib.createGunzip(), tarSink(
    (p, b) => { files.set(p, b); },
    (p, size) => {
      fileCount++; bytes += size;
      for (const [re, ok, sev, title, fix] of SENSITIVE_FILES) if (re.test(p) && ok(p) && !SKIP_DIR.test(`/${p}`)) sensitiveSeen.push({ rule: `file:${title}`, severity: sev, title, file: p, line: 0, hint: "", fix });
    }));
  findings.push(...sensitiveSeen);
  const locks = [];
  for (const [p, b] of files) {
    if (/\.(jks|keystore|pem|p12|pfx|key|db|sqlite3?)$/i.test(p)) continue;
    const text = b.toString("utf8");
    if (p === ".gitignore") gitignore = text;
    if (/(^|\/)package-lock\.json$/.test(p)) { locks.push([p, text]); continue; }
    checkFile(p, text, findings);
  }
  if (!/\.env/.test(gitignore)) findings.push({ rule: "gitignore-env", severity: "Low", title: ".env files are not in .gitignore", file: ".gitignore", line: 0, hint: "", fix: "Add .env and .env.* (but not .env.example) to .gitignore." });
  for (const [p, t] of locks) { try { const f = await auditLock(p, t, fetchImpl); if (f) findings.push(f); } catch { /* registry hiccup */ } }
  for (const f of findings) f.id = crypto.createHash("sha256").update(`${repo}|${f.rule}|${f.file}|${f.line}`).digest("hex").slice(0, 16);
  return { repo, private: info.private, defaultBranch: info.default_branch, pushedAt: info.pushed_at, fileCount, bytes, scannedAt: new Date().toISOString(), findings };
}
