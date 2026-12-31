import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ring-"));
process.env.DATA_FILE = path.join(dir, "s.json"); process.env.SETUP_TOKEN = "test-setup-token"; process.env.SERVER_SECRET = "x".repeat(40); process.env.AUTH_RATE_LIMIT = "1000"; process.env.FILES_DIR = path.join(dir, "f");
let server, base, api;
before(async () => {
  const { createApp } = await import("../src/app.js");
  server = createApp().listen(0); base = `http://127.0.0.1:${server.address().port}`; globalThis.RTL_API_BASE = base;
  const vault = await import("../../client/src/vault.js"); ({ api } = await import("../../client/src/api.js"));
  await vault.setupOwner({ user: "ceo", password: "correct horse battery staple 2026!", setupToken: "test-setup-token" });
});
after(() => { server.close(); server.closeAllConnections?.(); fs.rmSync(dir, { recursive: true, force: true }); });
const wait = (t, q) => fetch(`${base}/api/ring/wait?${q}`, { headers: { Authorization: `Bearer ${t}` } });
test("a locked device hears a call, and answering stops the others", async () => {
  const { token: a } = await api("/api/ring/devices", { method: "POST", body: { name: "phone" } });
  const { token: b } = await api("/api/ring/devices", { method: "POST", body: { name: "web" } });
  const first = await (await wait(a, "wait=0")).json();
  const pending = wait(a, `after=${first.cursor}&wait=10`).then((r) => r.json());
  await new Promise((r) => setTimeout(r, 100));
  await api("/api/ring/call", { method: "POST", body: { id: "alert-1234", kind: "done" } });
  const got = await pending; assert.deepEqual(got.events.map((e) => [e.type, e.id, e.kind]), [["call", "alert-1234", "done"]]);
  assert.ok(!JSON.stringify(got).includes("title"));
  await fetch(`${base}/api/ring/answered`, { method: "POST", headers: { Authorization: `Bearer ${a}`, "Content-Type": "application/json" }, body: '{"id":"alert-1234"}' });
  const other = await (await wait(b, `after=${first.cursor}&wait=0`)).json();
  assert.deepEqual(other.events.map((e) => e.type), ["answered"]);
});
test("no key or a wrong key gets nothing, and a device key can't open the vault", async () => {
  assert.equal((await fetch(`${base}/api/ring/wait`)).status, 401);
  assert.equal((await wait("z".repeat(43), "wait=0")).status, 401);
  const { token } = await api("/api/ring/devices", { method: "POST", body: {} });
  assert.equal((await fetch(`${base}/api/vault`, { headers: { Authorization: `Bearer ${token}` } })).status, 401);
});
test("Meta's privacy and data deletion pages are public", async () => {
  for (const p of ["privacy", "data-deletion"]) { const r = await fetch(`${base}/legal/${p}`); assert.equal(r.status, 200); assert.match(await r.text(), /Resilience Technologies Labs/); }
});
test("a longer idle time is only for the session that asked, and never above the maximum", async () => {
  assert.equal((await api("/api/session/idle", { method: "POST", body: { minutes: 9999 } })).minutes, 480);
  assert.equal((await api("/api/session/idle", { method: "POST", body: { minutes: 1 } })).minutes, 30);
  assert.equal((await fetch(`${base}/api/session/idle`, { method: "POST" })).status, 401);
});
test("talking on the call screen: only after a call, only between that phone and the owner", async () => {
  const { token } = await api("/api/ring/devices", { method: "POST", body: { name: "phone" } }), { createHash } = await import("node:crypto"), dev = createHash("sha256").update(token).digest("hex").slice(0, 16);
  const h = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, box = (await api("/api/relay?box=runner")).cursor;
  await api("/api/ring/call", { method: "POST", body: { id: "alert-5678", kind: "done" } });
  const data = "A".repeat(60), r = await fetch(`${base}/api/ring/talk`, { method: "POST", headers: h, body: JSON.stringify({ data }) }); assert.equal(r.status, 200); const { cursor } = await r.json();
  const got = await api(`/api/relay?box=runner&after=${box}`); assert.deepEqual(JSON.parse(got.messages.at(-1).data), { dev, data });
  const pending = fetch(`${base}/api/ring/talk?wait=10&after=${cursor}`, { headers: h }).then((x) => x.json());
  await api("/api/ring/say", { method: "POST", body: { dev, data: "BBBB" } }); assert.deepEqual((await pending).messages, ["BBBB"]);
  assert.equal((await fetch(`${base}/api/ring/say`, { method: "POST", headers: h, body: JSON.stringify({ dev, data: "x" }) })).status, 401);
  assert.equal((await fetch(`${base}/api/ring/talk`, { method: "POST", body: "{}" })).status, 401);
});
