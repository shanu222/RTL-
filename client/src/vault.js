import { api, setToken } from "./api.js";
import {
  deriveKeys, newVaultKey, wrapVaultKey, unwrapVaultKey, encryptJSON, decryptJSON, randomSalt, KDF_ITERATIONS,
} from "./crypto.js";
import { normalize } from "./schema.js";

// Session-only state. Cleared on lock. Never persisted to storage.
let vaultKey = null;
let version = 0;
let username = "";

export const emptyBook = () => ({ app: "rtl-record-book", schema: 1, records: [], settings: { autoLockMinutes: 5 } });

function hydrate(book) {
  const b = { ...emptyBook(), ...book };
  b.records = (b.records || []).map(normalize);
  b.settings = { ...emptyBook().settings, ...(b.settings || {}) };
  return b;
}

export async function setupOwner({ user, password, setupToken }) {
  const salt = randomSalt();
  const { wrapKey, authProof } = await deriveKeys(password, salt, KDF_ITERATIONS);
  const key = await newVaultKey();
  const wrappedKey = await wrapVaultKey(key, wrapKey);
  const book = emptyBook();
  const vault = await encryptJSON(book, key);
  const r = await api("/api/auth/setup", {
    method: "POST", headers: { "X-Setup-Token": setupToken },
    body: { username: user, salt, iterations: KDF_ITERATIONS, authProof, wrappedKey, vault },
  });
  setToken(r.token);
  vaultKey = key; version = 1; username = user.toLowerCase();
  return book;
}

export async function unlock({ user, password, totp }) {
  const pre = await api("/api/auth/prelogin", { method: "POST", body: { username: user } });
  const { wrapKey, authProof } = await deriveKeys(password, pre.salt, pre.iterations);
  const r = await api("/api/auth/login", { method: "POST", body: { username: user, authProof, totp: totp || undefined } });
  setToken(r.token);
  const key = await unwrapVaultKey(r.wrappedKey, wrapKey);
  const v = await api("/api/vault");
  const book = v.data ? await decryptJSON(v.data, key) : emptyBook();
  vaultKey = key; version = v.version; username = user.toLowerCase();
  return hydrate(book);
}

export async function save(book) {
  const from = version; // the version this book was read at, even if a newer one is read while it is being encrypted
  const data = await encryptJSON(book, vaultKey);
  const r = await api("/api/vault", { method: "PUT", body: { data, version: from } });
  version = r.version;
}

// For the Command Center on the web: a refresh of the same tab can carry on (command-center/src/keep.js). The key handed
// back in can't be read out of the browser.
export const openKey = () => ({ key: vaultKey, user: username });
export async function carryOn({ key, user, token }) { setToken(token); vaultKey = key; username = user; try { return await reload(); } catch (e) { setToken(null); vaultKey = null; username = ""; throw e; } }

export const currentVersion = () => version;

export async function reload() {
  const v = await api("/api/vault");
  const book = hydrate(await decryptJSON(v.data, vaultKey));
  version = v.version; // only together with its content, so older content is never saved over newer
  return book;
}

export async function lock() {
  try { await api("/api/auth/logout", { method: "POST" }); } catch { /* already expired */ }
  setToken(null);
  vaultKey = null; version = 0;
}
export const forget = () => { setToken(null); vaultKey = null; version = 0; };

async function proofFor(password) {
  const pre = await api("/api/auth/prelogin", { method: "POST", body: { username } });
  return (await deriveKeys(password, pre.salt, pre.iterations)).authProof;
}

export async function changePassword(current, next) {
  const currentProof = await proofFor(current);
  const salt = randomSalt();
  const { wrapKey, authProof } = await deriveKeys(next, salt, KDF_ITERATIONS);
  const wrappedKey = await wrapVaultKey(vaultKey, wrapKey);
  await api("/api/auth/change-password", { method: "POST", body: { currentProof, salt, iterations: KDF_ITERATIONS, authProof, wrappedKey } });
}

export async function startTotp(password) {
  return api("/api/2fa/setup", { method: "POST", body: { currentProof: await proofFor(password) } });
}
export const enableTotp = (code) => api("/api/2fa/enable", { method: "POST", body: { code } });
export async function disableTotp(password, code) {
  return api("/api/2fa/disable", { method: "POST", body: { currentProof: await proofFor(password), code } });
}

/** Encrypted backup: same ciphertext the server holds, plus the key wrap. Useless without the master password. */
export async function exportBackup(book) {
  const pre = await api("/api/auth/prelogin", { method: "POST", body: { username } });
  const v = await api("/api/vault");
  const data = await encryptJSON(book, vaultKey);
  return { app: "rtl-record-book-backup", v: 1, exportedAt: new Date().toISOString(), salt: pre.salt, iterations: pre.iterations,
    wrappedKey: v.wrappedKey, data };
}

export async function readBackup(file, password) {
  if (file?.app !== "rtl-record-book-backup") throw new Error("This is not an RTL Record Book backup file.");
  const { wrapKey } = await deriveKeys(password, file.salt, file.iterations);
  let key;
  try { key = await unwrapVaultKey(file.wrappedKey, wrapKey); } catch { throw new Error("Wrong master password for this backup."); }
  return hydrate(await decryptJSON(file.data, key));
}

export async function readHistory(v) {
  const h = await api(`/api/vault/history/${v}`);
  return hydrate(await decryptJSON(h.data, vaultKey));
}
export const listHistory = () => api("/api/vault/history");
export const currentUser = () => username;
// Seal/open small messages with the vault key (used by the phone ↔ PC runner voice relay).
export const seal = (obj) => encryptJSON(obj, vaultKey);
export const openSealed = (blob) => decryptJSON(blob, vaultKey);
