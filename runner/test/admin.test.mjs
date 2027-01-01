import http from "node:http"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import assert from "node:assert";
import { makeApps } from "../apps.mjs"; import { ADMIN_MAP, mapFor } from "../admin-map.mjs";
let good = "t1", logins = 0;
const srv = http.createServer((q, s) => { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => { const J = (c, o, h = {}) => { s.writeHead(c, { "content-type": "application/json", ...h }); s.end(JSON.stringify(o)); };
  if (q.url === "/login") { logins++; const j = JSON.parse(b); if (j.password === "2fa") return J(200, { twoFactor: true }); if (j.password !== "ok") return J(401, { error: "Wrong" }); good = "t" + logins; return J(200, { token: good }); }
  if (q.url === "/clogin") return J(200, { data: { csrfToken: "c9" } }, { "set-cookie": "sid=1; Path=/" });
  if (q.url === "/c") return J(q.headers.cookie === "sid=1" && (q.method === "GET" || q.headers["x-csrf-token"] === "c9") ? 200 : 401, {});
  J(q.headers.authorization === `Bearer ${good}` ? 200 : 401, { users: [] }); }); }).listen(0);
await new Promise((r) => srv.on("listening", r)); const base = `http://127.0.0.1:${srv.address().port}`;
const d = fs.mkdtempSync(path.join(os.tmpdir(), "a-")), A = makeApps(d);
for (const [n, repo] of [["SHE360", "https://github.com/shanu222/AI-platform-for-women-empowerment"], ["Wisdom Quest", ""], ["Vaultline", ""], ["NET360 Preparation", ""], ["Works already", ""], ["JobRadar PK", ""]]) A.update(n, { repo });
A.update("Spendly: Expense Tracker", { repo: "x/spendly", adminOk: true, adminApi: { base: "https://kept", auth: "login" } });
const t = A.applyMap(); assert.deepEqual(t, ["SHE360", "JobRadar PK"]); assert.match(A.find("NET360 Preparation").adminError, /Waiting/); assert.deepEqual(A.applyMap(), []);
assert.equal(A.find("Spendly: Expense Tracker").adminApi.base, "https://kept"); assert.ok(A.resources("Spendly: Expense Tracker").length > 3); assert.equal(A.find("Spendly: Expense Tracker").hasAdmin, true);
assert.equal(A.find("Wisdom Quest").hasAdmin, false); assert.match(A.find("Vaultline").adminError, /Waiting/);
for (const m of ADMIN_MAP.filter((m) => m.adminApi)) { assert.match(m.adminApi.base, /^https:/); for (const x of m.adminApi.resources) { assert.ok(x.list.startsWith("/")); if (x.save || x.del) assert.match(x.item, /:\w+/); } }
A.update("X", { adminApi: { base, auth: "login", loginPath: "/login", resources: [{ name: "u", list: "/u" }] } });
assert.deepEqual(await A.check("X", { user: "a", password: "ok" }), { ok: true, error: "" });
good = "gone"; assert.equal((await A.call("X", "GET", "/u", undefined, { user: "a", password: "ok" })).slice(0, 3), "200"); // session ended: signs in again once
good = "gone"; await assert.rejects(A.call("X", "GET", "/u", undefined, { user: "a", password: "bad" }), /not accepted \(401: Wrong/);
await assert.rejects(A.call("X", "GET", "/u", undefined, { user: "a", password: "2fa" }), /emailed code/);
A.update("C", { adminApi: { base, auth: "login", loginPath: "/clogin", tokenField: "none", csrfField: "data.csrfToken", resources: [{ name: "c", list: "/c" }] } });
assert.equal((await A.call("C", "PATCH", "/c", { a: 1 }, { user: "a", password: "x" })).slice(0, 3), "200");
// Changes through one "action" address, and the key given to the two hosts
const sent = [], real = globalThis.fetch; globalThis.fetch = async (u, o) => { sent.push([u, o.method, JSON.parse(o.body || "null"), o.headers["x-rtl-admin-key"]]); return new Response("{}", { status: 200 }); };
A.update("TestLoop", { adminApi: ADMIN_MAP.find((m) => m.repo === "app-tester").adminApi });
await A.call("TestLoop", "PATCH", "/api/tl/admin/users/u1", { suspended: true }, { token: "k" }); await A.call("TestLoop", "DELETE", "/api/tl/admin/posts/p1", undefined, { token: "k" }); await A.call("TestLoop", "GET", "/api/tl/admin?section=users", undefined, { token: "k" });
await assert.rejects(A.call("TestLoop", "DELETE", "/api/tl/admin/users/u1", undefined, { token: "k" }), /can't be deleted/); globalThis.fetch = real;
assert.deepEqual(sent.map((x) => x.slice(1)), [["POST", { action: "user-update", userId: "u1", fields: { suspended: true } }, "k"], ["POST", { action: "post-delete", postId: "p1" }, "k"], ["GET", null, "k"]]);
const { giveKey, hashOf } = await import("../admin-key.mjs"); const reqs = []; const J2 = (o) => new Response(JSON.stringify(o));
const fake = async (u, o) => { const b = JSON.parse(o.body || "null"); reqs.push([u, b]); if (u.includes("railway")) { if (/mutation/.test(b.query)) return J2({ data: {} }); if (/serviceInstances/.test(b.query)) return J2({ data: { environment: { serviceInstances: { edges: [{ node: { serviceId: "s1", domains: { serviceDomains: [{ domain: "h" }] } } }] } } } }); return J2({ data: { me: { workspaces: [{ projects: { edges: [{ node: { id: "p", environments: { edges: [{ node: { id: "e" } }] } } }] } }] } } }); }
  if (/projects\/app$/.test(u)) return J2({ id: "pid", name: "app", targets: { production: { id: "dpl" } } }); return J2({}); };
await giveKey({ railway: "h" }, "key", { railway: "t" }, fake); assert.deepEqual(reqs.at(-1)[1].variables.input, { projectId: "p", environmentId: "e", serviceId: "s1", name: "ADMIN_API_KEY_SHA256", value: hashOf("key") });
await assert.rejects(giveKey({ railway: "other" }, "key", { railway: "t" }, fake), /no service/);
await giveKey({ vercel: "app" }, "key", { vercel: "t" }, fake); assert.equal(reqs.at(-2)[1].value, hashOf("key")); assert.equal(reqs.at(-1)[1].deploymentId, "dpl"); assert.ok(!JSON.stringify(reqs).includes('"key"}'));
srv.close(); console.log("admin ok");
