import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { relayRouter } from "../src/relay.js";

function app() {
  const a = express(); a.use(express.json());
  const auth = (req, res, next) => { const u = req.headers["x-user"]; if (!u) return res.status(401).json({}); req.user = { id: u }; next(); };
  a.use("/api/relay", relayRouter(auth, (q, r, n) => n()));
  return new Promise((res) => { const s = a.listen(0, () => res(s)); });
}
const call = (s, path, opt = {}) => fetch(`http://127.0.0.1:${s.address().port}${path}`, { ...opt, headers: { "content-type": "application/json", ...(opt.headers || {}) } });

test("relay: auth, per-user boxes, long-poll wake", async () => {
  const s = await app();
  assert.equal((await call(s, "/api/relay?box=runner")).status, 401);
  const c0 = (await (await call(s, "/api/relay?box=runner", { headers: { "x-user": "a" } })).json()).cursor;
  const wait = call(s, `/api/relay?box=runner&after=${c0}&wait=5`, { headers: { "x-user": "a" } }).then((r) => r.json());
  await new Promise((r) => setTimeout(r, 100));
  assert.equal((await call(s, "/api/relay", { method: "POST", headers: { "x-user": "a" }, body: JSON.stringify({ box: "runner", data: "sealed1" }) })).status, 200);
  const got = await wait;
  assert.deepEqual(got.messages.map((m) => m.data), ["sealed1"]);
  const other = await (await call(s, "/api/relay?box=runner", { headers: { "x-user": "b" } })).json();
  assert.equal(other.messages.length, 0);
  assert.equal((await call(s, "/api/relay", { method: "POST", headers: { "x-user": "a" }, body: JSON.stringify({ box: "x", data: "y" }) })).status, 400);
  s.close();
});
