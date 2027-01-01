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
const t = A.applyMap(); assert.deepEqual(t, ["SHE360", "NET360 Preparation", "JobRadar PK"]); assert.deepEqual(A.applyMap(), []);
assert.equal(A.find("Wisdom Quest").hasAdmin, false); assert.match(A.find("Vaultline").adminError, /emailed code/);
for (const m of ADMIN_MAP.filter((m) => m.adminApi)) { assert.match(m.adminApi.base, /^https:/); for (const x of m.adminApi.resources) { assert.ok(x.list.startsWith("/")); if (x.save || x.del) assert.match(x.item, /:\w+/); } }
A.update("X", { adminApi: { base, auth: "login", loginPath: "/login", resources: [{ name: "u", list: "/u" }] } });
assert.deepEqual(await A.check("X", { user: "a", password: "ok" }), { ok: true, error: "" });
good = "gone"; assert.equal((await A.call("X", "GET", "/u", undefined, { user: "a", password: "ok" })).slice(0, 3), "200"); // session ended: signs in again once
good = "gone"; await assert.rejects(A.call("X", "GET", "/u", undefined, { user: "a", password: "bad" }), /not accepted \(401: Wrong/);
await assert.rejects(A.call("X", "GET", "/u", undefined, { user: "a", password: "2fa" }), /emailed code/);
A.update("C", { adminApi: { base, auth: "login", loginPath: "/clogin", tokenField: "none", csrfField: "data.csrfToken", resources: [{ name: "c", list: "/c" }] } });
assert.equal((await A.call("C", "PATCH", "/c", { a: 1 }, { user: "a", password: "x" })).slice(0, 3), "200"); srv.close(); console.log("admin ok");
