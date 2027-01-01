import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { ringRouter } from "../src/ring.js";
test("recordings: a phone can only add; the owner lists and deletes; sending twice keeps one", async () => {
  const a = express(); a.use("/api", express.json()); const auth = (q, r, n) => { if (q.headers["x-user"] !== "u1") return r.status(401).json({}); q.user = { id: "u1" }; n(); }, no = (q, r, n) => n();
  a.use("/api/ring", ringRouter(auth, no, no)); const s = await new Promise((r) => { const x = a.listen(0, () => r(x)); }), B = `http://127.0.0.1:${s.address().port}/api/ring`;
  const { token } = await (await fetch(`${B}/devices`, { method: "POST", headers: { "x-user": "u1", "content-type": "application/json" }, body: "{}" })).json(), id = crypto.randomUUID();
  const send = (t, i = id) => fetch(`${B}/rec?id=${i}&at=${Date.now()}&secs=300`, { method: "POST", headers: { authorization: `Bearer ${t}`, "content-type": "application/octet-stream" }, body: new Uint8Array(200) });
  assert.equal((await send("x".repeat(43))).status, 401); assert.equal((await send(token, "../evil")).status, 400); assert.equal((await send(token)).status, 200); assert.equal((await send(token)).status, 200);
  assert.equal((await fetch(`${B}/recs`, { headers: { authorization: `Bearer ${token}` } })).status, 401);
  const own = { headers: { "x-user": "u1" } }, l = (await (await fetch(`${B}/recs`, own)).json()).list; assert.equal(l.length, 1); assert.equal(l[0].userId, undefined);
  assert.equal((await fetch(`${B}/recs/${id}`, { method: "DELETE", ...own })).status, 200); assert.equal((await (await fetch(`${B}/recs`, own)).json()).list.length, 0); s.closeAllConnections(); s.close();
});
