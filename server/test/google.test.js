import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rbg-"));
Object.assign(process.env, { DATA_FILE: path.join(dir, "s.json"), SETUP_TOKEN: "t", SERVER_SECRET: "g".repeat(40), AUTH_RATE_LIMIT: "1000" });

const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const SA = { type: "service_account", client_email: "rtl-sync@demo.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) };
const seen = []; let edits = 0, deletes = 0;
async function fakeFetch(url, init = {}) {
  const u = new URL(url); seen.push({ url, method: init.method, body: String(init.body || "") });
  const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json" } });
  if (u.host === "oauth2.googleapis.com") {
    const assertion = new URLSearchParams(init.body).get("assertion");
    const [h, c, sig] = assertion.split(".");
    const ok = crypto.verify("RSA-SHA256", Buffer.from(`${h}.${c}`), publicKey, Buffer.from(sig, "base64url"));
    const claims = JSON.parse(Buffer.from(c, "base64url"));
    if (!ok || claims.iss !== SA.client_email || !/androidpublisher/.test(claims.scope)) return J({ error: "invalid_grant" }, 400);
    return J({ access_token: "ya29.fake-access-token-123456", expires_in: 3600 });
  }
  if (init.headers?.Authorization !== "Bearer ya29.fake-access-token-123456") return J({ error: { message: "unauth" } }, 401);
  if (u.pathname.endsWith("/apps:search")) return J({ apps: [{ packageName: "com.net360prep.app", displayName: "NET360 Preparation" }, { packageName: "com.new.game", displayName: "New Game" }] });
  if (u.pathname.endsWith("crashRateMetricSet:query")) return J({ rows: [{ metrics: [{ metric: "userPerceivedCrashRate", decimalValue: { value: "0.02" } }, { metric: "crashRate", decimalValue: { value: "0.025" } }, { metric: "distinctUsers", decimalValue: { value: "120" } }] }] });
  if (u.pathname.endsWith("anrRateMetricSet:query")) return J({ rows: [{ metrics: [{ metric: "userPerceivedAnrRate", decimalValue: { value: "0.001" } }] }] });
  if (u.pathname.endsWith("/edits") && init.method === "POST") { edits++; return J({ id: "edit123" }); }
  if (u.pathname.endsWith("/edits/edit123/tracks")) return J({ tracks: [{ track: "production", releases: [{ name: "1.4.0", status: "completed", versionCodes: ["40"] }] }, { track: "internal", releases: [{ name: "1.5.0", status: "draft", versionCodes: ["41"] }] }] });
  if (u.pathname.endsWith("/edits/edit123") && init.method === "DELETE") { deletes++; return new Response("", { status: 204 }); }
  if (u.pathname.endsWith("/reviews")) return J({ reviews: [{ comments: [{ userComment: { starRating: 5 } }] }, { comments: [{ userComment: { starRating: 4 } }] }] });
  return J({ error: { message: "nf" } }, 404);
}

let server, vault, sync;
before(async () => {
  const { createApp } = await import("../src/app.js");
  server = createApp({ fetchImpl: fakeFetch }).listen(0);
  globalThis.RTL_API_BASE = `http://127.0.0.1:${server.address().port}`;
  vault = await import("../../client/src/vault.js");
  sync = await import("../../client/src/sync.js");
  await vault.setupOwner({ user: "owner", password: "a long enough master passphrase 1!", setupToken: "t" });
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test("Play Console sync: private key stays in the browser, apps matched by package, edits always deleted", async () => {
  const { normalize } = await import("../../client/src/schema.js");
  const settings = { ...sync.defaultSyncSettings(), google: { serviceAccountJson: JSON.stringify(SA) } };
  const data = await sync.fetchAll(settings, () => {});
  assert.deepEqual(data.errors, []);
  assert.equal(data.play.length, 2);
  assert.equal(edits, 2); assert.equal(deletes, 2, "temporary edits must be deleted, never committed");
  assert.ok(!seen.some((s) => /:commit/.test(s.url)));
  assert.ok(!seen.some((s) => s.body.includes("PRIVATE KEY")), "private key must never be sent");
  const book = { settings: {}, records: [normalize({ id: "n", name: "NET360 Preparation", android: { packageId: "com.net360prep.app", playStatus: "" } })] };
  const { book: out } = sync.applySync(book, data, settings);
  const n = out.records.find((r) => r.id === "n");
  assert.equal(n.android.playStatus, "Production");
  assert.equal(n.android.playUrl, "https://play.google.com/store/apps/details?id=com.net360prep.app");
  assert.equal(n.sync.play.reviews.avg, 4.5);
  assert.ok(n.findings.some((f) => f.autoId === "play:crash" && f.status === "Open"), "2% crash rate flagged");
  assert.ok(!n.findings.some((f) => f.autoId === "play:anr"));
  assert.ok(out.records.some((r) => r.android.packageId === "com.new.game"), "new Play app → new record");
});

test("Google relay rejects arbitrary URLs and bad input", async () => {
  const { api } = await import("../../client/src/api.js");
  await assert.rejects(api("/api/sync/google", { method: "POST", body: { op: "commit", token: "x".repeat(30), pkg: "com.a.b" } }), /Unknown operation/);
  await assert.rejects(api("/api/sync/google", { method: "POST", body: { op: "tracks", token: "x".repeat(30), pkg: "../../evil" } }), /Bad package/);
  await assert.rejects(api("/api/sync/google", { method: "POST", body: { op: "editDelete", token: "x".repeat(30), pkg: "com.a.b", editId: "../x" } }), /Bad edit/);
});
