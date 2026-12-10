// Encrypted file storage. Files are encrypted in the browser in 5 MiB chunks before upload;
// this server only relays ciphertext to a private Cloudflare R2 bucket (or a local folder in development).
// Object names are random IDs — file names, sizes per file and keys live only inside the encrypted vault.
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { AwsClient } from "aws4fetch";
import { config } from "./config.js";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_CHUNK = 6 * 1024 * 1024; // 5 MiB plaintext + IV/tag overhead
const MAX_CHUNKS = 400; // 2 GB per file

function r2Backend() {
  const { r2AccountId, r2AccessKeyId, r2SecretAccessKey, r2Bucket } = config;
  const aws = new AwsClient({ accessKeyId: r2AccessKeyId, secretAccessKey: r2SecretAccessKey, service: "s3", region: "auto" });
  const base = `https://${r2AccountId}.r2.cloudflarestorage.com/${encodeURIComponent(r2Bucket)}/`;
  const call = async (key, init) => {
    const r = await aws.fetch(base + key, init);
    if (!r.ok && !(init?.method === "DELETE" && r.status === 404)) {
      if (r.status === 404) return null;
      throw new Error(`R2 ${init?.method || "GET"} failed (${r.status})`);
    }
    return r;
  };
  return {
    name: "cloudflare-r2",
    put: (key, buf) => call(key, { method: "PUT", body: buf, headers: { "Content-Type": "application/octet-stream" } }),
    get: async (key) => { const r = await call(key); return r ? Buffer.from(await r.arrayBuffer()) : null; },
    del: (key) => call(key, { method: "DELETE" }),
  };
}

function diskBackend(dir) {
  const full = (key) => path.join(dir, ...key.split("/"));
  return {
    name: "local-disk",
    put: async (key, buf) => { fs.mkdirSync(path.dirname(full(key)), { recursive: true, mode: 0o700 }); fs.writeFileSync(full(key), buf, { mode: 0o600 }); },
    get: async (key) => (fs.existsSync(full(key)) ? fs.readFileSync(full(key)) : null),
    del: async (key) => { fs.rmSync(full(key), { force: true }); },
  };
}

export function fileBackend() {
  if (config.r2AccountId && config.r2AccessKeyId && config.r2SecretAccessKey && config.r2Bucket) return r2Backend();
  if (!config.isProd || config.filesDir) return diskBackend(path.resolve(config.filesDir || "./data/files"));
  return null; // production without R2: uploads switched off (Railway disk is wiped on redeploy)
}

export function filesRouter(requireAuth, limiter) {
  const r = express.Router();
  const backend = fileBackend();
  const key = (req, fileId, n) => `rb/${req.user.id}/${fileId}/${n}`;
  const check = (req, res) => {
    const { fileId } = req.params;
    const n = req.params.n === undefined ? 0 : Number(req.params.n);
    if (!ID.test(fileId) || !Number.isInteger(n) || n < 0 || n >= MAX_CHUNKS) { res.status(400).json({ error: "Bad file reference." }); return null; }
    if (!backend) { res.status(503).json({ error: "File storage is not configured on the server (set the R2_* variables)." }); return null; }
    return { fileId, n };
  };

  r.get("/status", requireAuth, (req, res) => res.json({ enabled: Boolean(backend), backend: backend?.name || null, maxChunks: MAX_CHUNKS }));

  r.put("/:fileId/:n", limiter, requireAuth, express.raw({ type: "application/octet-stream", limit: MAX_CHUNK }), async (req, res, next) => {
    try {
      const p = check(req, res); if (!p) return;
      if (!Buffer.isBuffer(req.body) || req.body.length < 29) return res.status(400).json({ error: "Empty chunk." });
      await backend.put(key(req, p.fileId, p.n), req.body);
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  r.get("/:fileId/:n", limiter, requireAuth, async (req, res, next) => {
    try {
      const p = check(req, res); if (!p) return;
      const buf = await backend.get(key(req, p.fileId, p.n));
      if (!buf) return res.status(404).json({ error: "File part not found." });
      res.setHeader("Content-Type", "application/octet-stream");
      res.send(buf);
    } catch (e) { next(e); }
  });

  r.delete("/:fileId", limiter, requireAuth, async (req, res, next) => {
    try {
      const p = check(req, res); if (!p) return;
      const chunks = Math.min(Number(req.query.chunks) || 0, MAX_CHUNKS);
      for (let i = 0; i < chunks; i++) await backend.del(key(req, p.fileId, i));
      res.json({ ok: true });
    } catch (e) { next(e); }
  });
  return r;
}
