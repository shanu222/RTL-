import crypto from "node:crypto";
import { serverKey } from "./config.js";

const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };

/** Hash the client's auth proof again on the server (scrypt), so a DB leak can't be replayed as a login. */
export function hashProof(proofHex, saltHex = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(Buffer.from(proofHex, "hex"), Buffer.from(saltHex, "hex"), 32, SCRYPT).toString("hex");
  return `scrypt$${saltHex}$${hash}`;
}

export function verifyProof(proofHex, stored) {
  const [, salt, hash] = String(stored).split("$");
  if (!salt || !hash) return false;
  const got = Buffer.from(hashProof(proofHex, salt).split("$")[2], "hex");
  const want = Buffer.from(hash, "hex");
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

export const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");
export const randomToken = () => crypto.randomBytes(32).toString("base64url");

/** Deterministic fake KDF salt for unknown usernames, so the login page can't reveal whether a username exists. */
export function decoySalt(username) {
  return crypto.createHmac("sha256", serverKey).update("decoy:" + username.toLowerCase()).digest().subarray(0, 16).toString("base64");
}

// ---- AES-256-GCM for small server-side secrets (2FA seed) ----
export function seal(plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", serverKey, iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), ct].map((b) => b.toString("base64")).join(".");
}
export function unseal(sealed) {
  const [iv, tag, ct] = sealed.split(".").map((s) => Buffer.from(s, "base64"));
  const d = crypto.createDecipheriv("aes-256-gcm", serverKey, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]).toString("utf8");
}

// ---- TOTP (RFC 6238, SHA-1, 6 digits, 30 s) ----
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function newTotpSecret() {
  const bytes = crypto.randomBytes(20);
  let bits = "", out = "";
  for (const b of bytes) bits += b.toString(2).padStart(8, "0");
  for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)];
  return out;
}
function b32decode(s) {
  let bits = "";
  for (const ch of s.replace(/=+$/, "").toUpperCase()) bits += B32.indexOf(ch).toString(2).padStart(5, "0");
  const out = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
}
export function totp(secret, step = Math.floor(Date.now() / 30000)) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac("sha1", b32decode(secret)).update(msg).digest();
  const o = h[h.length - 1] & 0xf;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
/** Returns the matched time step (to block replay) or null. Accepts ±1 step of clock drift. */
export function verifyTotp(secret, code, lastStep = -1) {
  const now = Math.floor(Date.now() / 30000);
  for (const s of [now - 1, now, now + 1]) {
    if (s <= lastStep) continue;
    const want = Buffer.from(totp(secret, s));
    const got = Buffer.from(String(code || "").replace(/\s/g, ""));
    if (got.length === want.length && crypto.timingSafeEqual(got, want)) return s;
  }
  return null;
}
