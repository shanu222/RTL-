import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { relayRouter } from "../src/relay.js";
import { makeCloudSwitch } from "../src/cloud.js";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test("changes: a save wakes everyone at once; a closed runner counts as off and the cloud is told", async () => {
  let version = 5, gone = 0; const a = express(); a.use(express.json());
  const auth = (req, res, next) => { const u = req.headers["x-user"]; if (!u) return res.status(401).json({}); req.user = { id: u }; next(); };
  const relay = relayRouter(auth, (q, r, n) => n(), { ping() {}, pcGone() { gone++; } }, async () => version); a.use("/api/relay", relay);
  const s = await new Promise((r) => { const x = a.listen(0, () => r(x)); });
  const get = async (q, u = "a", o = {}) => (await fetch(`http://127.0.0.1:${s.address().port}/api/relay/changes?${q}`, { headers: u ? { "x-user": u } : {}, ...o })); const json = async (...x) => (await get(...x)).json();
  assert.equal((await get("since=5", null)).status, 401);
  assert.equal((await json("since=4&wait=20")).version, 5);                       // behind: answered at once
  const t = Date.now(), w = json("since=5&wait=20"), pc = new AbortController(); await wait(100);
  const run = get("since=5&wait=20&pc=p1&role=pc", "a", { signal: pc.signal }).catch(() => null); assert.ok((await w).live.p1 < 1000); // a PC came on: woken
  const w2 = json("since=5&wait=20"); await wait(100); version = 6; relay.saved("a"); assert.equal((await w2).version, 6); await run; assert.ok(Date.now() - t < 2000);
  assert.deepEqual((await json("since=0", "b")).live, {});                        // other people see nothing
  await fetch(`http://127.0.0.1:${s.address().port}/api/relay/bye`, { method: "POST", headers: { "x-user": "a", "content-type": "application/json" }, body: JSON.stringify({ pc: "p1" }) });
  assert.ok((await json("since=0")).live.p1 > 50000); assert.equal(gone, 1); s.closeAllConnections(); s.close();
});
test("cloud switch: with no key it stays quiet when the PCs are gone", () => { const c = makeCloudSwitch({ env: {}, log() {} }); c.pcGone(); });
