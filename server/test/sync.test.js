import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rbs-"));
process.env.DATA_FILE = path.join(dir, "store.json");
process.env.SETUP_TOKEN = "t";
process.env.SERVER_SECRET = "y".repeat(40);
process.env.AUTH_RATE_LIMIT = "1000";

const calls = [];
// Simulated provider APIs
async function fakeFetch(url, init) {
  calls.push({ url, auth: init.headers.Authorization, method: init.method, body: init.body });
  const u = new URL(url);
  const J = (o, status = 200) => ({ status, text: async () => JSON.stringify(o) });
  if (u.host === "api.github.com") {
    if (u.pathname === "/user/repos") return J([
      { full_name: "shanu222/match360", name: "match360", html_url: "https://github.com/shanu222/match360", private: false, default_branch: "main", description: "People matching", homepage: "", pushed_at: "2026-12-01T00:00:00Z", language: "TypeScript", archived: false, fork: false },
      { full_name: "shanu222/brand-new", name: "brand-new", html_url: "https://github.com/shanu222/brand-new", private: true, default_branch: "main", description: "New thing", homepage: "", pushed_at: "2026-12-09T00:00:00Z", language: "JavaScript", archived: false, fork: false },
    ]);
    if (u.pathname.includes("dependabot")) return J(u.pathname.includes("match360") ? [{ security_advisory: { severity: "critical" } }, { security_advisory: { severity: "high" } }] : []);
  }
  if (u.host === "api.vercel.com") {
    if (u.pathname === "/v2/teams") return J({ teams: [] });
    if (u.pathname === "/v9/projects") return J({ projects: [{ id: "prj_1", name: "match360", framework: "vite", link: { type: "github", org: "shanu222", repo: "match360" }, targets: { production: { alias: ["match360-psi.vercel.app"] } }, latestDeployments: [{ readyState: "READY", createdAt: 1765300000000 }] }], pagination: { next: null } });
    if (u.pathname.endsWith("/domains")) return J({ domains: [{ name: "match360-psi.vercel.app" }] });
    if (u.pathname.endsWith("/env")) return J({ envs: [
      { id: "e1", key: "VITE_API_URL", value: "https://match360-api.up.railway.app", type: "plain", target: ["production"] },
      { id: "e2", key: "VITE_ADMIN_PATH", value: "", type: "encrypted", target: ["production"] },
      { id: "e3", key: "SECRET_THING", type: "sensitive", target: ["production"] },
    ] });
    if (u.pathname === "/v1/projects/prj_1/env/e2") return J({ value: "hidden-admin-xyz" });
  }
  if (u.host === "backboard.railway.com") {
    const { query, variables } = JSON.parse(init.body);
    if (query.includes("me {")) return J({ data: { me: { workspaces: [{ id: "w", name: "ws", projects: { edges: [{ node: { id: "p1", name: "match360", environments: { edges: [{ node: { id: "env1", name: "production" } }] } } }] } }] } } });
    if (query.includes("environment(")) return J({ data: { environment: { id: "env1", name: "production", serviceInstances: { edges: [
      { node: { serviceId: "s1", serviceName: "match360-api", rootDirectory: "backend", source: { repo: "shanu222/match360", image: null }, domains: { serviceDomains: [{ domain: "match360-api.up.railway.app" }], customDomains: [] }, latestDeployment: { status: "SUCCESS", createdAt: "2026-12-08T00:00:00Z" } } },
      { node: { serviceId: "s2", serviceName: "Postgres", rootDirectory: "", source: { repo: null, image: "ghcr.io/railwayapp-templates/postgres-ssl:16" }, domains: { serviceDomains: [], customDomains: [] }, latestDeployment: { status: "SUCCESS" } } },
    ] } } } });
    if (query.includes("variables(")) return J({ data: { variables: variables.serviceId === "s1"
      ? { DATABASE_URL: "postgresql://u:pw@db/x", ADMIN_PASSWORD: "from-railway", ADMIN_EMAIL: "owner@example.com", RAILWAY_PUBLIC_DOMAIN: "x" }
      : { PGPASSWORD: "dbpass" } } });
  }
  if (u.host === "api.cloudflare.com") {
    if (u.pathname.endsWith("/r2/buckets")) return J({ result: { buckets: [{ name: "match360", creation_date: "2026" }, { name: "rtl-full" }] } });
    if (u.pathname.endsWith("/zones")) return J({ result: [{ name: "sustainablesolution360.com", status: "active" }] });
  }
  return J({ message: "not found" }, 404);
}

let server, base, vault, sync;
before(async () => {
  const { createApp } = await import("../src/app.js");
  server = createApp({ fetchImpl: fakeFetch }).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  globalThis.RTL_API_BASE = base;
  vault = await import("../../client/src/vault.js");
  sync = await import("../../client/src/sync.js");
  await vault.setupOwner({ user: "owner", password: "a long enough master passphrase 1!", setupToken: "t" });
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const settings = () => ({ ...sync.defaultSyncSettings(), github: { token: "ghp_testtoken123", owner: "shanu222" }, vercel: { token: "vercel_token_123" },
  railway: { token: "railway_token_123" }, cloudflare: { token: "cf_token_12345", accountId: "df11a2675ea1cd1802e49eab8310b35d" } });

test("relay only reaches fixed hosts/paths and read-only GraphQL", async () => {
  const { api } = await import("../../client/src/api.js");
  await assert.rejects(api("/api/sync/proxy", { method: "POST", body: { provider: "evil", path: "/", token: "xxxxxxxxxxxx" } }), /Unknown provider/);
  await assert.rejects(api("/api/sync/proxy", { method: "POST", body: { provider: "github", path: "/repos/a/b/contents/x", token: "xxxxxxxxxxxx" } }), /Path not allowed/);
  await assert.rejects(api("/api/sync/proxy", { method: "POST", body: { provider: "railway", path: "/graphql/v2", token: "xxxxxxxxxxxx", query: "mutation { projectDelete(id:\"x\") }" } }), /read queries/);
  await assert.rejects(api("/api/sync/proxy", { method: "POST", body: { provider: "vercel", path: "/v9/projects/../../x", token: "xxxxxxxxxxxx" } }), /Path not allowed/);
  const r = await fetch(base + "/api/sync/proxy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: "github", path: "/user/repos", token: "xxxxxxxxxxxx" }) });
  assert.equal(r.status, 401, "needs an unlocked session");
});

test("sync merges into existing records, creates new ones, never overwrites typed values", async () => {
  const { normalize } = await import("../../client/src/schema.js");
  const book = { app: "rtl-record-book", schema: 1, settings: { autoLockMinutes: 5 }, records: [normalize({
    id: "m", name: "Match360", repo: { url: "https://github.com/shanu222/match360", visibility: "Unknown" },
    env: [{ key: "ADMIN_PASSWORD", value: "typed-by-me", where: "Railway" }, { key: "DATABASE_URL", value: "", where: "Railway" }],
  })] };
  const data = await sync.fetchAll(settings(), () => {});
  assert.deepEqual(data.errors, []);
  const { book: out, report } = sync.applySync(book, data, settings());
  const m = out.records.find((r) => r.name === "Match360");
  assert.equal(m.repo.visibility, "Public");
  assert.equal(m.frontend.url, "https://match360-psi.vercel.app");
  assert.equal(m.backend.url, "https://match360-api.up.railway.app");
  assert.match(m.backend.database, /Postgres/);
  const env = Object.fromEntries(m.env.map((e) => [e.key, e]));
  assert.equal(env.ADMIN_PASSWORD.value, "typed-by-me", "typed value kept");
  assert.ok(report.conflicts.some((c) => c.includes("ADMIN_PASSWORD")));
  assert.equal(env.DATABASE_URL.value, "postgresql://u:pw@db/x");
  assert.equal(env.VITE_ADMIN_PATH.value, "hidden-admin-xyz", "encrypted Vercel var decrypted individually");
  assert.equal(env.SECRET_THING.hidden, true);
  assert.equal(env.PGPASSWORD.value, "dbpass");
  assert.ok(!env.RAILWAY_PUBLIC_DOMAIN, "platform vars skipped");
  assert.ok(m.findings.some((f) => f.autoId === "dependabot" && f.severity === "Critical"));
  assert.ok(out.records.some((r) => r.name === "Brand New" && r.repo.visibility === "Private"), "new repo → new record");
  // admin panel filled from the project's own variables (typed values win)
  assert.equal(m.admin.has, true);
  assert.equal(m.admin.username, "owner@example.com");
  assert.equal(m.admin.password, "typed-by-me");
  assert.equal(m.admin.url, "https://match360-psi.vercel.app/hidden-admin-xyz");
  assert.match(m.admin.notes, /ADMIN_EMAIL/);
  assert.ok(!m.admin.notes.includes("typed-by-me"), "notes never contain secret values");
  assert.ok(out.records.find((r) => r.name === "Cloudflare").sync.cloudflare.buckets.length === 2);

  // names-only mode doesn't import values; second run is idempotent
  m.admin.username = "kept@me.com";
  const { book: out3 } = sync.applySync(out, data, settings());
  assert.equal(out3.records.find((r) => r.name === "Match360").admin.username, "kept@me.com", "admin username you set is never overwritten");
  const s2 = { ...settings(), importValues: false };
  const { report: rep2 } = sync.applySync(out, await sync.fetchAll(s2, () => {}), s2);
  assert.equal(rep2.created.length, 0);

  // persisted vault stays ciphertext even with synced secrets
  await vault.save(out);
  const raw = fs.readFileSync(process.env.DATA_FILE, "utf8");
  for (const leak of ["dbpass", "hidden-admin-xyz", "vercel_token_123", "ghp_testtoken123"]) assert.ok(!raw.includes(leak), leak);
});

test("tokens are forwarded only to the provider they belong to", () => {
  for (const c of calls) {
    const host = new URL(c.url).host;
    const expected = { "api.github.com": "ghp_testtoken123", "api.vercel.com": "vercel_token_123", "backboard.railway.com": "railway_token_123", "api.cloudflare.com": "cf_token_12345" }[host];
    assert.equal(c.auth, `Bearer ${expected}`);
  }
});
