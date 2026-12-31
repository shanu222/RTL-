import { test, before, after } from "node:test"; import assert from "node:assert/strict";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "goo-"));
Object.assign(process.env, { DATA_FILE: path.join(dir, "s.json"), SETUP_TOKEN: "test-setup-token", SERVER_SECRET: "x".repeat(40), AUTH_RATE_LIMIT: "1000", FILES_DIR: path.join(dir, "f") });
let server, base, api;
before(async () => { const { createApp } = await import("../src/app.js"); server = createApp().listen(0); base = `http://127.0.0.1:${server.address().port}`; globalThis.RTL_API_BASE = base;
  const vault = await import("../../client/src/vault.js"); ({ api } = await import("../../client/src/api.js")); await vault.setupOwner({ user: "ceo", password: "correct horse battery staple 2026!", setupToken: "test-setup-token" }); });
after(() => { server.close(); server.closeAllConnections?.(); fs.rmSync(dir, { recursive: true, force: true }); });
test("the code goes only to the signed-in owner who started, once", async () => {
  const s = "a".repeat(43), get = (p) => fetch(`${base}/api/google/${p}`);
  assert.equal((await get(`callback?state=${s}&code=x`)).status, 400); // nobody started it
  await api("/api/google/start", { method: "POST", body: { state: s } });
  assert.equal((await api(`/api/google/result?state=${s}`)).waiting, true);
  assert.equal((await get(`callback?state=${s}&code=4/abc`)).status, 200);
  assert.equal((await get(`callback?state=${s}&code=evil`)).status, 400);
  assert.equal((await get(`result?state=${s}`)).status, 401);
  assert.equal((await api(`/api/google/result?state=${s}`)).code, "4/abc");
  assert.equal((await api(`/api/google/result?state=${s}`)).gone, true);
});
