// End-to-end: real server + the real browser crypto/vault code running in Node's WebCrypto.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rb-"));
process.env.DATA_FILE = path.join(dir, "store.json");
process.env.SETUP_TOKEN = "test-setup-token";
process.env.SERVER_SECRET = "x".repeat(40);
process.env.MAX_FAILED_LOGINS = "3";
process.env.AUTH_RATE_LIMIT = "1000";
process.env.FILES_DIR = path.join(dir, "files");

let server, vault, totpFn, base;
before(async () => {
  const { createApp } = await import("../src/app.js");
  ({ totp: totpFn } = await import("../src/security.js"));
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  globalThis.RTL_API_BASE = base;
  vault = await import("../../client/src/vault.js");
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const PW = "correct horse battery staple 2026!";
const SECRET_MARK = "SuperSecretAdminPassword-XYZ";

test("setup is refused with a wrong token", async () => {
  await assert.rejects(vault.setupOwner({ user: "shahnawaz", password: PW, setupToken: "nope" }), /Wrong setup token/);
});

test("setup, save, and the server only ever stores ciphertext", async () => {
  const book = await vault.setupOwner({ user: "shahnawaz", password: PW, setupToken: "test-setup-token" });
  book.records.push({ id: "1", name: "NET360 Preparation", admin: { has: true, password: SECRET_MARK }, tags: [], credentials: [], env: [], findings: [] });
  await vault.save(book);
  const raw = fs.readFileSync(process.env.DATA_FILE, "utf8");
  assert.ok(!raw.includes(SECRET_MARK), "secret leaked to disk");
  assert.ok(!raw.includes("NET360"), "record name leaked to disk");
  assert.ok(!raw.includes(PW), "master password leaked");
  assert.match(raw, /scrypt\$/);
});

test("second setup is refused", async () => {
  await assert.rejects(vault.setupOwner({ user: "attacker", password: PW, setupToken: "test-setup-token" }), /already exists/);
});

test("lock wipes access; unlock decrypts the same data", async () => {
  await vault.lock();
  const r = await fetch(base + "/api/vault");
  assert.equal(r.status, 401);
  const book = await vault.unlock({ user: "shahnawaz", password: PW });
  assert.equal(book.records[0].admin.password, SECRET_MARK);
});

test("unknown user gets a stable decoy salt (no username enumeration)", async () => {
  const a = await (await fetch(base + "/api/auth/prelogin", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"username":"ghost"}' })).json();
  const b = await (await fetch(base + "/api/auth/prelogin", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"username":"ghost"}' })).json();
  assert.equal(a.salt, b.salt);
  assert.equal(a.iterations, 600000);
});

test("vault endpoints need a session", async () => {
  const r = await fetch(base + "/api/vault", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ data: "v1.AAAA.BBBBBBBBBBBB", version: 1 }) });
  assert.equal(r.status, 401); // no token
});

test("change password: old password stops working, data intact", async () => {
  const NEW = "a much longer new passphrase 99#";
  await vault.changePassword(PW, NEW);
  await vault.lock();
  await assert.rejects(vault.unlock({ user: "shahnawaz", password: PW }), /Wrong username or master password/);
  const book = await vault.unlock({ user: "shahnawaz", password: NEW });
  assert.equal(book.records[0].admin.password, SECRET_MARK);
  await vault.changePassword(NEW, PW);
});

test("2FA is enforced after enabling", async () => {
  const { secret } = await vault.startTotp(PW);
  await vault.enableTotp(totpFn(secret));
  await vault.lock();
  await assert.rejects(vault.unlock({ user: "shahnawaz", password: PW }), (e) => e.body?.needTotp === true);
  await new Promise((r) => setTimeout(r, 10));
  const step = Math.floor(Date.now() / 30000) + 1; // next step (current one already used at enable)
  const book = await vault.unlock({ user: "shahnawaz", password: PW, totp: totpFn(secret, step) });
  assert.equal(book.records.length, 1);
});

test("encrypted backup round-trips only with the right password", async () => {
  const current = await vault.reload();
  const backup = await vault.exportBackup(current);
  assert.ok(!JSON.stringify(backup).includes(SECRET_MARK));
  await assert.rejects(vault.readBackup(backup, "wrong password"), /Wrong master password/);
  const restored = await vault.readBackup(backup, PW);
  assert.equal(restored.records[0].admin.password, SECRET_MARK);
});

test("lockout after repeated wrong passwords", async () => {
  await vault.lock();
  for (let i = 0; i < 3; i++) await assert.rejects(vault.unlock({ user: "shahnawaz", password: "wrong-" + i }));
  await assert.rejects(vault.unlock({ user: "shahnawaz", password: PW }), /locked/);
});

test("files: encrypted upload/download round-trip, tamper detection, delete", async () => {
  // fresh owner session (previous test locked the account) — use a second data dir is overkill; unlock after lockout expiry isn't possible, so reuse the store directly
  const { store } = await import("../src/store.js");
  const u = await store.getUser("shahnawaz");
  await store.updateUser(u.id, { lockedUntil: null, failedCount: 0, totpSealed: null });
  await vault.unlock({ user: "shahnawaz", password: PW });
  const files = await import("../../client/src/files.js");
  const data = new Uint8Array(12 * 1024 * 1024 + 123);
  for (let i = 0; i < data.length; i += 65536) crypto.getRandomValues(data.subarray(i, Math.min(i + 65536, data.length)));
  data.set(new TextEncoder().encode("PLAINTEXT-MARKER-zip-content"), 1000);
  const meta = await files.uploadFile(new File([data], "website.zip", { type: "application/zip" }));
  assert.equal(meta.chunks, 3);
  // nothing readable on disk
  const dirFiles = fs.readdirSync(path.join(dir, "files", "rb", "1", meta.id));
  assert.equal(dirFiles.length, 3);
  for (const f of dirFiles) assert.ok(!fs.readFileSync(path.join(dir, "files", "rb", "1", meta.id, f)).includes("PLAINTEXT-MARKER"));
  const back = new Uint8Array(await (await files.downloadFile(meta)).arrayBuffer());
  assert.equal(back.length, data.length);
  assert.ok(Buffer.from(back).equals(Buffer.from(data)));
  // swapping chunks is detected
  const p0 = path.join(dir, "files", "rb", "1", meta.id, "0"), p1 = path.join(dir, "files", "rb", "1", meta.id, "1");
  const b0 = fs.readFileSync(p0); fs.writeFileSync(p0, fs.readFileSync(p1)); fs.writeFileSync(p1, b0);
  await assert.rejects(files.downloadFile(meta), /integrity/);
  await files.deleteFile(meta);
  assert.equal(fs.readdirSync(path.join(dir, "files", "rb", "1", meta.id)).length, 0);
  // no session → refused
  await vault.lock();
  const r = await fetch(`${base}/api/files/${meta.id}/0`);
  assert.equal(r.status, 401);
});
