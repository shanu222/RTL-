// Daily security monitoring + e-mail alerts.
// Uses a READ-ONLY GitHub token stored only in Railway variables (MONITOR_GITHUB_TOKEN). Results are e-mailed to
// ALERT_EMAIL via Resend (never secret values — only file, line, rule) and kept for the record book ENCRYPTED with
// the vault's public key, so only your unlocked browser can read the stored report.
import crypto from "node:crypto";
import express from "express";
import { config } from "./config.js";
import { store } from "./store.js";
import { scanRepo } from "./scanner.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const SEV = ["Critical", "High", "Medium", "Low", "Info"];

export async function sendMail({ subject, html, text }, fetchImpl = globalThis.fetch) {
  if (!config.resendApiKey || !config.alertEmail) throw new Error("E-mail is not configured (RESEND_API_KEY and ALERT_EMAIL on Railway).");
  const r = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${config.resendApiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: config.alertFrom, to: [config.alertEmail], subject, html, text }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(`Resend rejected the e-mail (${r.status}): ${(await r.text()).slice(0, 200)}`);
  return true;
}

function encryptFor(jwk, obj) {
  const key = crypto.createPublicKey({ key: jwk, format: "jwk" });
  const aes = crypto.randomBytes(32), iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", aes, iv);
  const ct = Buffer.concat([c.update(JSON.stringify(obj), "utf8"), c.final(), c.getAuthTag()]);
  const wrapped = crypto.publicEncrypt({ key, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, aes);
  return { v: 1, wrapped: wrapped.toString("base64"), iv: iv.toString("base64"), ct: ct.toString("base64") };
}

const shell = (title, body) => `<!doctype html><html><body style="margin:0;background:#f4f6fb;font-family:Segoe UI,Arial,sans-serif;color:#1b2333">
<div style="max-width:680px;margin:0 auto;padding:24px"><div style="background:#0b1220;color:#fff;border-radius:12px 12px 0 0;padding:18px 22px">
<b style="font-size:17px">RTL Record Book · Security</b><div style="color:#8fdacd;font-size:12px">Resilience Technologies Labs</div></div>
<div style="background:#fff;border-radius:0 0 12px 12px;padding:22px">${`<h2 style="margin:0 0 12px;font-size:19px">${esc(title)}</h2>`}${body}
${config.appUrl ? `<p style="margin-top:22px"><a href="${esc(config.appUrl)}" style="background:#2dd4bf;color:#042f2b;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:600">Open the record book</a></p>` : ""}
<p style="color:#7a859c;font-size:12px;margin-top:22px">Secret values are never included in these e-mails. Details are stored encrypted in your record book.</p></div></div></body></html>`;
const pill = (s) => `<span style="display:inline-block;padding:1px 8px;border-radius:99px;font-size:11px;font-weight:600;color:#fff;background:${{ Critical: "#b91c1c", High: "#dc2626", Medium: "#d97706", Low: "#2563eb", Info: "#64748b" }[s] || "#64748b"}">${s}</span>`;
const rows = (list) => list.map((f) => `<tr><td style="padding:6px 6px;border-bottom:1px solid #eef1f6">${pill(f.severity)}</td><td style="padding:6px;border-bottom:1px solid #eef1f6"><b>${esc(f.repo)}</b><br>${esc(f.title)}${f.file ? `<br><span style="color:#7a859c;font-size:12px">${esc(f.file)}${f.line ? `:${f.line}` : ""}</span>` : ""}<br><span style="color:#475569;font-size:12px">${esc(f.fix || "")}</span></td></tr>`).join("");
const table = (list) => `<table style="width:100%;border-collapse:collapse;font-size:13.5px">${rows(list)}</table>`;
const countLine = (c) => SEV.slice(0, 4).map((s) => `${pill(s)} ${c[s] || 0}`).join(" &nbsp; ");

let running = false;
export async function runMonitor({ reason = "scheduled", fetchImpl = globalThis.fetch } = {}) {
  if (running) return { skipped: "already running" };
  if (!config.monitorGithubToken) throw new Error("MONITOR_GITHUB_TOKEN is not set on Railway.");
  running = true;
  const started = new Date();
  try {
    const gh = (path) => fetchImpl(`https://api.github.com${path}`, { headers: { Authorization: `Bearer ${config.monitorGithubToken}`, Accept: "application/vnd.github+json", "User-Agent": "rtl-record-book", "X-GitHub-Api-Version": "2022-11-28" }, signal: AbortSignal.timeout(30_000) });
    const repos = [];
    for (let page = 1; page <= 10; page++) {
      const r = await gh(`/user/repos?per_page=100&affiliation=owner&page=${page}`);
      if (!r.ok) throw new Error(`GitHub token rejected (${r.status}).`);
      const b = await r.json(); repos.push(...b); if (b.length < 100) break;
    }
    const mine = repos.filter((r) => !r.fork && !r.archived && r.owner?.login?.toLowerCase() === config.monitorOwner.toLowerCase());
    const results = [], errors = [];
    for (const repo of mine) {
      try {
        const res = await scanRepo({ token: config.monitorGithubToken, repo: repo.full_name, fetchImpl });
        try {
          const a = await gh(`/repos/${repo.full_name}/dependabot/alerts?state=open&per_page=100`);
          if (a.ok) {
            const list = await a.json(), c = { critical: 0, high: 0, medium: 0, low: 0 };
            for (const x of list) c[x.security_advisory?.severity || "low"]++;
            const total = c.critical + c.high + c.medium + c.low;
            if (total) res.findings.push({ id: crypto.createHash("sha256").update(`${repo.full_name}|dependabot`).digest("hex").slice(0, 16), rule: "dependabot",
              severity: c.critical ? "Critical" : c.high ? "High" : c.medium ? "Medium" : "Low", title: `Dependabot: ${total} open alert(s) — ${c.critical} critical, ${c.high} high`,
              file: "", line: 0, hint: "", fix: "Repo → Security → Dependabot: merge the suggested updates." });
          }
        } catch { /* optional */ }
        results.push(res);
      } catch (e) { errors.push(`${repo.full_name}: ${e.message}`); }
    }
    // Findings you accepted or ignored in the record book (sent as fingerprints only) are left out of counts and e-mails.
    const muted = new Set((await store.getMeta("monitor_muted")) || []);
    const all = results.flatMap((r) => r.findings.filter((f) => !muted.has(f.id)).map((f) => ({ ...f, repo: r.repo })));
    const counts = Object.fromEntries(SEV.map((s) => [s, all.filter((f) => f.severity === s).length]));
    const prevSeen = new Set((await store.getMeta("monitor_seen")) || []);
    const firstRun = !(await store.getMeta("monitor_status"))?.lastOk;
    const newOnes = all.filter((f) => !prevSeen.has(f.id) && ["Critical", "High", "Medium"].includes(f.severity));
    const currentIds = new Set(all.map((f) => f.id));
    const resolved = [...prevSeen].filter((id) => !currentIds.has(id)).length;
    await store.setMeta("monitor_seen", [...currentIds]);
    const report = { createdAt: started.toISOString(), reason, repos: results.map((r) => ({ repo: r.repo, private: r.private, scannedAt: r.scannedAt, fileCount: r.fileCount, findings: r.findings })), errors, counts };
    const pub = await store.getMeta("monitor_pubkey");
    if (pub) await store.setMeta("monitor_report", { createdAt: report.createdAt, enc: encryptFor(pub, report) });
    const status = { lastRun: started.toISOString(), lastOk: new Date().toISOString(), repos: results.length, counts, newCount: newOnes.length, resolved, errors: errors.length, reason };
    await store.setMeta("monitor_status", status);

    // ---- e-mail ----
    const publicRepos = results.filter((r) => !r.private).map((r) => r.repo);
    const urgent = all.filter((f) => f.severity === "Critical" || f.severity === "High").sort((a, b) => SEV.indexOf(a.severity) - SEV.indexOf(b.severity));
    const day = started.getUTCDay();
    if (config.resendApiKey && config.alertEmail) {
      if (firstRun) {
        const secure = counts.Critical === 0 && counts.High === 0 && publicRepos.length === 0;
        await sendMail({ subject: secure ? "✅ RTL security monitoring is set up — everything looks secure" : `✅ RTL security monitoring is set up — ${counts.Critical} critical, ${counts.High} high to fix`,
          html: shell("Security monitoring is active", `<p>Good — monitoring is set up. Every day at ${String((config.monitorHourUtc + 5) % 24).padStart(2, "0")}:00 Pakistan time all ${results.length} repositories are re-checked: committed secrets and key files, unsafe code patterns, vulnerable npm packages, Dependabot alerts and public visibility. You'll get an e-mail when something new appears, plus a summary every Monday.</p>
          <p>${countLine(counts)}</p>${publicRepos.length ? `<p><b>${publicRepos.length} public repositories</b> should be made private: ${esc(publicRepos.join(", "))}</p>` : "<p>All repositories are private. ✔</p>"}
          ${urgent.length ? `<h3 style="font-size:15px">Fix these first</h3>${table(urgent.slice(0, 25))}` : "<p>No critical or high issues. ✔</p>"}`),
          text: `Security monitoring is active. Critical ${counts.Critical}, High ${counts.High}, Medium ${counts.Medium}.` }, fetchImpl);
      } else if (newOnes.length) {
        await sendMail({ subject: `⚠️ RTL security: ${newOnes.length} new issue(s) found`,
          html: shell(`${newOnes.length} new security issue(s)`, `<p>Found during the ${reason} check of ${results.length} repositories.</p>${table(newOnes.slice(0, 40))}<p>Totals now: ${countLine(counts)}${resolved ? ` · ${resolved} resolved since last check` : ""}</p>`),
          text: `${newOnes.length} new security issues. Open the record book for details.` }, fetchImpl);
      } else if (day === 1 || reason === "manual") {
        const ok = counts.Critical === 0 && counts.High === 0;
        await sendMail({ subject: ok ? "✅ RTL weekly security summary — all good" : `RTL weekly security summary — ${counts.Critical} critical, ${counts.High} high open`,
          html: shell(ok ? "All good" : "Weekly security summary", `<p>${results.length} repositories checked, no new issues since the last check.${resolved ? ` ${resolved} issue(s) were fixed. 🎉` : ""}</p><p>${countLine(counts)}</p>${urgent.length ? table(urgent.slice(0, 15)) : ""}`),
          text: `Weekly summary: Critical ${counts.Critical}, High ${counts.High}.` }, fetchImpl);
      }
    }
    return status;
  } catch (e) {
    await store.setMeta("monitor_status", { ...((await store.getMeta("monitor_status")) || {}), lastRun: started.toISOString(), lastError: e.message });
    if (config.resendApiKey && config.alertEmail) await sendMail({ subject: "RTL security monitoring failed", html: shell("Monitoring run failed", `<p>${esc(e.message)}</p>`), text: e.message }, fetchImpl).catch(() => {});
    throw e;
  } finally { running = false; }
}

export function startScheduler() {
  if (!config.monitorGithubToken) return;
  const tick = async () => {
    const st = (await store.getMeta("monitor_status")) || {};
    const now = new Date();
    const last = st.lastRun ? Date.parse(st.lastRun) : 0;
    if (now.getUTCHours() === config.monitorHourUtc && now - last > 20 * 3600_000) runMonitor().catch((e) => console.error("[monitor]", e.message));
    else if (!st.lastRun && now - startedAt > 120_000) runMonitor({ reason: "first" }).catch((e) => console.error("[monitor]", e.message));
  };
  const startedAt = Date.now();
  setInterval(tick, 10 * 60_000).unref();
  setTimeout(tick, 150_000).unref();
}

export function monitorRouter(requireAuth, limiter, fetchImpl) {
  const r = express.Router();
  r.get("/status", requireAuth, async (req, res) => {
    const rep = await store.getMeta("monitor_report");
    res.json({ configured: { githubToken: Boolean(config.monitorGithubToken), email: Boolean(config.resendApiKey && config.alertEmail), alertEmail: config.alertEmail ? config.alertEmail.replace(/^(.).*(@.*)$/, "$1•••$2") : "", from: config.alertFrom, hourPk: (config.monitorHourUtc + 5) % 24 },
      status: (await store.getMeta("monitor_status")) || null, hasPubKey: Boolean(await store.getMeta("monitor_pubkey")), reportAt: rep?.createdAt || null, running });
  });
  r.get("/report", requireAuth, async (req, res) => res.json((await store.getMeta("monitor_report")) || null));
  r.post("/pubkey", limiter, requireAuth, async (req, res) => {
    const jwk = req.body?.jwk;
    if (!jwk || jwk.kty !== "RSA" || jwk.d || !jwk.n || jwk.n.length < 500) return res.status(400).json({ error: "Invalid public key." });
    await store.setMeta("monitor_pubkey", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RSA-OAEP-256", ext: true });
    res.json({ ok: true });
  });
  r.post("/muted", limiter, requireAuth, async (req, res) => {
    const ids = req.body?.ids;
    if (!Array.isArray(ids) || ids.length > 5000 || !ids.every((x) => typeof x === "string" && /^[a-f0-9]{16}$/.test(x))) return res.status(400).json({ error: "Invalid list." });
    await store.setMeta("monitor_muted", [...new Set(ids)]);
    res.json({ ok: true, count: ids.length });
  });
  r.post("/run", limiter, requireAuth, (req, res) => {
    if (running) return res.json({ ok: true, already: true });
    runMonitor({ reason: "manual", fetchImpl }).catch((e) => console.error("[monitor]", e.message));
    res.json({ ok: true });
  });
  r.post("/test-email", limiter, requireAuth, async (req, res) => {
    try { await sendMail({ subject: "RTL Record Book — test e-mail", html: shell("E-mail alerts work ✔", "<p>This is a test from your record book. Security alerts will arrive at this address.</p>"), text: "E-mail alerts work." }, fetchImpl); res.json({ ok: true }); }
    catch (e) { res.status(400).json({ error: e.message }); }
  });
  r.post("/email-report", limiter, requireAuth, async (req, res) => {
    const { subject, findings, counts, scope } = req.body || {};
    if (typeof subject !== "string" || subject.length > 150 || !Array.isArray(findings) || findings.length > 500) return res.status(400).json({ error: "Bad report." });
    const clean = findings.map((f) => ({ repo: String(f.repo || "").slice(0, 120), severity: SEV.includes(f.severity) ? f.severity : "Info", title: String(f.title || "").slice(0, 200), file: String(f.file || "").slice(0, 200), line: Number(f.line) || 0, fix: String(f.fix || "").slice(0, 400) }));
    try {
      await sendMail({ subject, html: shell(subject, `<p>${esc(scope || "")}</p><p>${countLine(counts || {})}</p>${clean.length ? table(clean) : "<p>No open issues. ✔</p>"}`), text: subject }, fetchImpl);
      res.json({ ok: true });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  return r;
}
