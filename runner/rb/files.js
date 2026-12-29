// Encrypted attachments. Each file gets its own random AES-256-GCM key (kept only inside the encrypted vault).
// The file is cut into 5 MiB chunks; each chunk = [12-byte IV][ciphertext+tag], bound to its file ID,
// position and total count (AAD), so chunks can't be swapped, reordered or truncated without detection.
import { api, rawFetch } from "./api.js";
import { toB64, fromB64 } from "./crypto.js";

export const CHUNK = 5 * 1024 * 1024;
export const MAX_FILE = 2 * 1024 * 1024 * 1024; // 2 GB
const subtle = globalThis.crypto.subtle;
const te = new TextEncoder();
const aad = (id, n, total) => te.encode(`rtl-file/v1:${id}:${n}:${total}`);

export const storageStatus = () => api("/api/files/status");

async function pool(count, limit, worker) {
  let next = 0, failed = false;
  const run = async () => {
    while (!failed && next < count) { const i = next++; try { await worker(i); } catch (e) { failed = true; throw e; } }
  };
  await Promise.all(Array.from({ length: Math.min(limit, count) }, run));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Retry a chunk on network errors, rate limits and server errors (not on auth/validation errors).
async function putChunk(path, body, isCancelled) {
  for (let attempt = 0; ; attempt++) {
    if (isCancelled()) throw new Error("Upload cancelled.");
    try { return await rawFetch(path, { method: "PUT", body }); }
    catch (e) {
      const retry = e.status === undefined || e.status === 429 || e.status >= 500;
      if (!retry || attempt >= 4) throw e;
      await sleep(1000 * 2 ** attempt);
    }
  }
}

export async function uploadFile(file, onProgress = () => {}, { id = crypto.randomUUID(), isCancelled = () => false } = {}) {
  if (file.size > MAX_FILE) throw new Error("Files up to 2 GB are supported. Split larger archives.");
  const keyRaw = crypto.getRandomValues(new Uint8Array(32));
  const key = await subtle.importKey("raw", keyRaw, "AES-GCM", false, ["encrypt"]);
  const total = Math.max(1, Math.ceil(file.size / CHUNK));
  let done = 0;
  await pool(total, 3, async (n) => {
    if (isCancelled()) throw new Error("Upload cancelled.");
    const plain = await file.slice(n * CHUNK, (n + 1) * CHUNK).arrayBuffer();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad(id, n, total) }, key, plain));
    const body = new Uint8Array(12 + ct.length);
    body.set(iv); body.set(ct, 12);
    await putChunk(`/api/files/${id}/${n}`, body, isCancelled);
    onProgress(++done / total);
  });
  return { id, name: file.name, size: file.size, type: file.type || "application/octet-stream", chunks: total,
    key: toB64(keyRaw), uploadedAt: new Date().toISOString() };
}

export async function downloadFile(meta, onProgress = () => {}) {
  const key = await subtle.importKey("raw", fromB64(meta.key), "AES-GCM", false, ["decrypt"]);
  const parts = new Array(meta.chunks);
  let done = 0;
  await pool(meta.chunks, 3, async (n) => {
    const buf = new Uint8Array(await (await rawFetch(`/api/files/${meta.id}/${n}`)).arrayBuffer());
    try {
      parts[n] = await subtle.decrypt({ name: "AES-GCM", iv: buf.subarray(0, 12), additionalData: aad(meta.id, n, meta.chunks) }, key, buf.subarray(12));
    } catch { throw new Error(`Part ${n + 1} failed its integrity check — the stored file was altered or damaged.`); }
    onProgress(++done / meta.chunks);
  });
  return new Blob(parts, { type: meta.type });
}

export const chunkCount = (size) => Math.max(1, Math.ceil(size / CHUNK));
export const deleteFile = (meta) => api(`/api/files/${meta.id}?chunks=${meta.chunks}`, { method: "DELETE" });

export function formatSize(n) {
  if (n < 1024) return `${n} B`;
  const u = ["KB", "MB", "GB"]; let i = -1;
  do { n /= 1024; i++; } while (n >= 1024 && i < 2);
  return `${n.toFixed(n < 10 ? 1 : 0)} ${u[i]}`;
}
