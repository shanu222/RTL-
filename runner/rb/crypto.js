// All encryption happens here, in the browser. The server never sees the master password,
// the vault key, or any record in plain text.
//
//   master password ──PBKDF2-SHA256 (600k+)──► master key
//   master key ──HKDF("enc")──► wrapping key (AES-256-GCM)   — wraps the random vault key
//   master key ──HKDF("auth")──► auth proof (sent to server, which scrypt-hashes it again)
//   vault key (random AES-256-GCM) ──► encrypts the whole record book (fresh IV each save)

const te = new TextEncoder();
const td = new TextDecoder();
const subtle = globalThis.crypto.subtle;
export const KDF_ITERATIONS = 600_000;
const VAULT_AAD = te.encode("rtl-record-book/vault/v1");
const WRAP_AAD = te.encode("rtl-record-book/key/v1");

export const toB64 = (buf) => {
  const b = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};
export const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const toHex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");

export const randomSalt = () => toB64(globalThis.crypto.getRandomValues(new Uint8Array(16)));

export async function deriveKeys(password, saltB64, iterations) {
  const base = await subtle.importKey("raw", te.encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const master = await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: fromB64(saltB64), iterations }, base, 256);
  const hk = await subtle.importKey("raw", master, "HKDF", false, ["deriveKey", "deriveBits"]);
  const hkdf = (info) => ({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: te.encode(info) });
  const wrapKey = await subtle.deriveKey(hkdf("rtl-record-book/enc/v1"), hk, { name: "AES-GCM", length: 256 }, false,
    ["wrapKey", "unwrapKey"]);
  const authProof = toHex(await subtle.deriveBits(hkdf("rtl-record-book/auth/v1"), hk, 256));
  return { wrapKey, authProof };
}

export const newVaultKey = () => subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);

export async function wrapVaultKey(vaultKey, wrapKey) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle.wrapKey("raw", vaultKey, wrapKey, { name: "AES-GCM", iv, additionalData: WRAP_AAD });
  return `v1.${toB64(iv)}.${toB64(ct)}`;
}

export async function unwrapVaultKey(wrapped, wrapKey) {
  const [v, iv, ct] = wrapped.split(".");
  if (v !== "v1") throw new Error("Unknown key format");
  return subtle.unwrapKey("raw", fromB64(ct), wrapKey, { name: "AES-GCM", iv: fromB64(iv), additionalData: WRAP_AAD },
    { name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
}

export async function encryptJSON(obj, vaultKey) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle.encrypt({ name: "AES-GCM", iv, additionalData: VAULT_AAD }, vaultKey, te.encode(JSON.stringify(obj)));
  return `v1.${toB64(iv)}.${toB64(ct)}`;
}

export async function decryptJSON(blob, vaultKey) {
  const [v, iv, ct] = blob.split(".");
  if (v !== "v1") throw new Error("Unknown vault format");
  const pt = await subtle.decrypt({ name: "AES-GCM", iv: fromB64(iv), additionalData: VAULT_AAD }, vaultKey, fromB64(ct));
  return JSON.parse(td.decode(pt));
}

/** Rough strength estimate in bits (length × alphabet), to warn about weak master passwords. */
export function strengthBits(pw) {
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26;
  if (/[A-Z]/.test(pw)) pool += 26;
  if (/[0-9]/.test(pw)) pool += 10;
  if (/[^A-Za-z0-9]/.test(pw)) pool += 33;
  return Math.round(pw.length * Math.log2(pool || 1));
}

export function generatePassword(len = 24) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_=+?";
  const out = [];
  const buf = new Uint32Array(len * 2);
  globalThis.crypto.getRandomValues(buf);
  const limit = Math.floor(2 ** 32 / chars.length) * chars.length;
  for (const n of buf) { if (n < limit) out.push(chars[n % chars.length]); if (out.length === len) break; }
  return out.join("");
}
