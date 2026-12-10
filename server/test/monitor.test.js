import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rbm-"));
Object.assign(process.env, { DATA_FILE: path.join(dir, "s.json"), SETUP_TOKEN: "t", SERVER_SECRET: "z".repeat(40), AUTH_RATE_LIMIT: "1000",
  MONITOR_GITHUB_TOKEN: "github_pat_monitor_readonly_000", RESEND_API_KEY: "re_test_key", ALERT_EMAIL: "shanu1998end@gmail.com", APP_URL: "https://rtl.example" });

const LEAK = "sk-proj-ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcd";
function tarGz(files) {
  const blocks = [];
  for (const [name, content] of Object.entries(files)) {
    const body = Buffer.from(content), h = Buffer.alloc(512);
    h.write(`shanu222-demo-abc123/${name}`, 0); h.write("0000644\0", 100); h.write("0000000\0", 108); h.write("0000000\0", 116);
    h.write(body.length.toString(8).padStart(11, "0") + "\0", 124); h.write("00000000000\0", 136); h.write("        ", 148); h.write("0", 156); h.write("ustar\0", 257); h.write("00", 263);
    let sum = 0; for (const b of h) sum += b; h.write(sum.toString(8).padStart(6, "0") + "\0 ", 148);
    blocks.push(h, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  blocks.push(Buffer.alloc(1024));
  return zlib.gzipSync(Buffer.concat(blocks));
}
const TARBALL = tarGz({
  "server/index.js": `import express from "express";\nconst app = express();\nconst secret = process.env.JWT_SECRET || "devsecret";\napp.post("/api/login", h);\napp.listen(3000);\nconst k = "${LEAK}";\n`,
  ".env": "DATABASE_URL=postgres://u:realpass123@db.example.com/x\n",
  "android/app/release.jks": "binary",
  "package-lock.json": JSON.stringify({ lockfileVersion: 3, packages: { "": {}, "node_modules/lodash": { version: "4.17.15" } } }),
  ".gitignore": "node_modules\n",
});
const mails = [];
async function fakeFetch(url, init = {}) {
  const u = new URL(url);
  const J = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", ...h } });
  if (u.host === "api.github.com") {
    if (u.pathname === "/user/repos") return J([{ full_name: "shanu222/demo", fork: false, archived: false, owner: { login: "shanu222" } }]);
    if (u.pathname === "/repos/shanu222/demo") return J({ private: false, default_branch: "main", pushed_at: "2026-12-01" });
    if (u.pathname.startsWith("/repos/shanu222/demo/tarball")) return new Response(null, { status: 302, headers: { location: "https://codeload.github.com/shanu222/demo/legacy.tar.gz/main" } });
    if (u.pathname.endsWith("/dependabot/alerts")) return J([{ security_advisory: { severity: "high" } }]);
  }
  if (u.host === "codeload.github.com") return new Response(TARBALL, { status: 200 });
  if (u.host === "registry.npmjs.org") return J({ lodash: [{ id: 1, severity: "critical", vulnerable_versions: "<4.17.21", title: "Prototype pollution" }] });
  if (u.host === "api.resend.com") { mails.push(JSON.parse(init.body)); return J({ id: "m1" }); }
  return J({}, 404);
}

let server, vault, security, monitor;
before(async () => {
  const { createApp } = await import("../src/app.js");
  monitor = await import("../src/monitor.js");
  server = createApp({ fetchImpl: fakeFetch }).listen(0);
  globalThis.RTL_API_BASE = `http://127.0.0.1:${server.address().port}`;
  vault = await import("../../client/src/vault.js");
  security = await import("../../client/src/security.js");
  await vault.setupOwner({ user: "owner", password: "a long enough master passphrase 1!", setupToken: "t" });
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test("scanner finds committed secrets, key files, fallback secrets, vulnerable packages — without returning secret values", async () => {
  const { api } = await import("../../client/src/api.js");
  const res = await api("/api/scan/github", { method: "POST", body: { token: "github_pat_user_token_0000", repo: "shanu222/demo" } });
  const rules = res.findings.map((f) => f.rule);
  for (const r of ["repo-public", "secret:OpenAI API key", "fallback-secret", "no-helmet", "no-ratelimit", "file:Environment file committed", "file:Android signing keystore committed", "gitignore-env"]) assert.ok(rules.includes(r), r);
  assert.ok(res.findings.some((f) => f.rule.startsWith("npm-audit") && f.severity === "Critical"));
  assert.ok(!JSON.stringify(res).includes(LEAK), "secret value must not be returned");
  assert.ok(!JSON.stringify(res).includes("realpass123"));
});

test("monitoring: first run e-mails setup confirmation, stores encrypted report the vault can import; new issues trigger alerts", async () => {
  const { api } = await import("../../client/src/api.js");
  const { normalize } = await import("../../client/src/schema.js");
  let book = { app: "rtl-record-book", schema: 1, settings: { autoLockMinutes: 5 }, records: [normalize({ id: "d", name: "Demo", repo: { url: "https://github.com/shanu222/demo" } })] };
  book = await security.ensureMonitorKey(book);
  await vault.save(book);
  const st = await monitor.runMonitor({ reason: "first", fetchImpl: fakeFetch });
  assert.equal(st.repos, 1);
  assert.equal(mails.length, 1);
  assert.match(mails[0].subject, /monitoring is set up/);
  assert.deepEqual(mails[0].to, ["shanu1998end@gmail.com"]);
  assert.match(mails[0].from, /sustainablesolution360\.com/);
  assert.ok(!mails[0].html.includes(LEAK) && !mails[0].html.includes("realpass123"), "no secrets in e-mail");
  const stored = fs.readFileSync(process.env.DATA_FILE, "utf8");
  assert.ok(!stored.includes("OpenAI API key"), "report stored encrypted");
  const imp = await security.importMonitorReport(book);
  assert.ok(imp.summary.added >= 8);
  const demo = imp.book.records[0];
  assert.ok(demo.findings.some((f) => f.autoId?.startsWith("scan:") && /OpenAI/.test(f.title)));
  assert.equal(demo.repo.visibility, "Public");
  // second run, nothing new → no e-mail unless Monday
  mails.length = 0;
  await monitor.runMonitor({ reason: "scheduled", fetchImpl: fakeFetch });
  assert.ok(mails.every((m) => !/new issue/.test(m.subject)));
  // status endpoint never exposes the full e-mail or token
  const s = await api("/api/monitor/status");
  assert.ok(!JSON.stringify(s).includes("shanu1998end@gmail.com") && !JSON.stringify(s).includes("github_pat"));
  // accepted / ignored findings are left out of the counts and e-mails, but stay on the record
  for (const f of demo.findings) f.status = f.severity === "Critical" ? "Accepted risk" : "Ignored";
  await security.syncMutedToServer(imp.book);
  mails.length = 0;
  const st2 = await monitor.runMonitor({ reason: "manual", fetchImpl: fakeFetch });
  assert.equal(st2.counts.Critical + st2.counts.High + st2.counts.Medium, 0);
  assert.match(mails[0].subject, /all good/);
  const re = await security.importMonitorReport({ ...imp.book, settings: { ...imp.book.settings, monitor: { ...imp.book.settings.monitor, lastImported: "" } } });
  assert.ok(re.book.records[0].findings.every((f) => f.status === "Accepted risk" || f.status === "Ignored"), "re-import keeps your decision");
});

test("config checks flag exposed/weak secrets and reuse; fixed issues close automatically", async () => {
  const { normalize } = await import("../../client/src/schema.js");
  const book = { settings: {}, records: [
    normalize({ id: "a", name: "A", env: [{ key: "VITE_ADMIN_PASSWORD", value: "x", where: "Vercel · a" }, { key: "JWT_SECRET", value: "short", where: "Railway · a/api" }, { key: "OPENAI_API_KEY", value: "sk-same-value-1234567890", where: "Railway · a/api" }] }),
    normalize({ id: "b", name: "B", env: [{ key: "OPENAI_API_KEY", value: "sk-same-value-1234567890", where: "Railway · b/api" }, { key: "ADMIN_PASSWORD", value: "admin123", where: "Railway · b/api" }] }),
  ] };
  const { book: out } = security.infraChecks(book);
  const titles = out.records.flatMap((r) => r.findings.map((f) => f.title)).join("\n");
  assert.match(titles, /exposed to the browser: VITE_ADMIN_PASSWORD/);
  assert.match(titles, /Weak JWT_SECRET/);
  assert.match(titles, /reused across products/);
  assert.match(titles, /Weak admin password/);
  out.records[0].env = out.records[0].env.filter((e) => e.key !== "JWT_SECRET");
  const { book: again } = security.infraChecks(out);
  assert.equal(again.records[0].findings.find((f) => /Weak JWT_SECRET/.test(f.title)).status, "Fixed");
});
