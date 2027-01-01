import { ringRouter } from "./ring.js";
import { legalPage } from "./legal.js";
import { googleRouter } from "./google.js";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";
import { filesRouter } from "./files.js";
import { syncRouter } from "./sync.js";
import { monitorRouter } from "./monitor.js";
import { relayRouter } from "./relay.js";
import { makeCloudSwitch } from "./cloud.js";
import { scanRepo } from "./scanner.js";
import { store } from "./store.js";
import {
  hashProof, verifyProof, sha256, randomToken, decoySalt, seal, unseal, newTotpSecret, verifyTotp,
} from "./security.js";

const MIN_ITER = 600_000;
const DEFAULT_ITER = 600_000;
const HEX64 = /^[0-9a-f]{64}$/;
const B64 = /^[A-Za-z0-9+/=_-]+$/;
const USER = /^[a-z0-9._-]{3,40}$/;

const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function validKdf(b) {
  return typeof b.salt === "string" && B64.test(b.salt) && b.salt.length >= 16 && b.salt.length <= 64 &&
    Number.isInteger(b.iterations) && b.iterations >= MIN_ITER && b.iterations <= 10_000_000;
}
const validProof = (p) => typeof p === "string" && HEX64.test(p);
const validWrapped = (w) => typeof w === "string" && w.length > 20 && w.length < 1000 && /^[A-Za-z0-9+/=.:_-]+$/.test(w);
const validBlob = (d) => typeof d === "string" && d.length > 10 && d.length < 20_000_000 && /^[A-Za-z0-9+/=.:_-]+$/.test(d);

export function createApp(opts = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy);

  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        "default-src": ["'self'"],
        "script-src": ["'self'"],
        "style-src": ["'self'"],
        "img-src": ["'self'", "data:"],
        "font-src": ["'self'"],
        "connect-src": ["'self'"],
        "object-src": ["'none'"],
        "base-uri": ["'none'"],
        "form-action": ["'self'"],
        "frame-ancestors": ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
    strictTransportSecurity: { maxAge: 63072000, includeSubDomains: true, preload: true },
    referrerPolicy: { policy: "no-referrer" },
  }));
  app.use((req, res, next) => {
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
    if (req.path.startsWith("/api/")) res.setHeader("Cache-Control", "no-store");
    next();
  });

  // Only the configured frontends may call the API from a browser. Same-origin (served by this server) always works.
  app.use("/api", cors({
    // The RTL Command Center Android app (Capacitor) calls from https://localhost; auth is still a bearer token.
    origin: (origin, cb) => cb(null, !origin || config.allowedOrigins.includes(origin) || origin === "https://localhost" || origin === "capacitor://localhost"),
    methods: ["GET", "POST", "PUT", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Setup-Token"],
    maxAge: 600,
  }));
  app.use("/api", express.json({ limit: "20mb" }));

  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: config.authRateLimit, standardHeaders: "draft-7", legacyHeaders: false,
    message: { error: "Too many attempts. Wait 15 minutes and try again." } });
  const apiLimiter = rateLimit({ windowMs: 60 * 1000, limit: 300, standardHeaders: "draft-7", legacyHeaders: false,
    skip: (req) => req.path.startsWith("/files/") || req.path.startsWith("/sync/") || req.path.startsWith("/scan/") || req.path.startsWith("/relay") });
  const filesLimiter = rateLimit({ windowMs: 60 * 1000, limit: 900, standardHeaders: "draft-7", legacyHeaders: false });
  app.use("/api", apiLimiter);
  // Strict limit on endpoints that check a password or code (per IP), on top of the per-account lockout.
  for (const p of ["/api/auth/setup", "/api/auth/login", "/api/auth/change-password", "/api/2fa"]) app.use(p, authLimiter);

  // ---------- session middleware ----------
  // The Command Center may ask for a longer idle time for its own session (the owner's auto-lock setting, up to the normal
  // maximum of a session). Every other session, the Record Book's included, keeps the standard idle time.
  const longIdle = new Map();
  async function requireAuth(req, res, next) {
    try {
      const m = /^Bearer ([A-Za-z0-9_-]{20,})$/.exec(req.get("authorization") || "");
      if (!m) return bad(res, "Not signed in.", 401);
      const tokenHash = sha256(m[1]);
      const s = await store.getSession(tokenHash);
      const now = Date.now();
      if (!s ||
        now - Date.parse(s.lastSeen) > (longIdle.get(tokenHash) || config.sessionIdleMinutes) * 60_000 ||
        now - Date.parse(s.createdAt) > config.sessionMaxHours * 3_600_000) {
        if (s) await store.deleteSession(tokenHash);
        return bad(res, "Session expired. Unlock again.", 401);
      }
      await store.touchSession(tokenHash, new Date(now).toISOString());
      req.session = s;
      req.user = await store.getUserById(s.userId);
      if (!req.user) return bad(res, "Not signed in.", 401);
      next();
    } catch (e) { next(e); }
  }

  async function checkProof(user, proof) {
    if (user.lockedUntil && Date.parse(user.lockedUntil) > Date.now()) return "locked";
    if (validProof(proof) && verifyProof(proof, user.proofHash)) {
      if (user.failedCount) await store.updateUser(user.id, { failedCount: 0, lockedUntil: null });
      return "ok";
    }
    const failed = (user.failedCount || 0) + 1;
    const patch = { failedCount: failed };
    if (failed >= config.maxFailedLogins) {
      patch.lockedUntil = new Date(Date.now() + config.lockoutMinutes * 60_000).toISOString();
      patch.failedCount = 0;
    }
    await store.updateUser(user.id, patch);
    return "bad";
  }

  async function newSession(userId) {
    const token = randomToken();
    const now = new Date().toISOString();
    await store.createSession({ tokenHash: sha256(token), userId, createdAt: now, lastSeen: now });
    return token;
  }

  // ---------- routes ----------
  app.get("/api/health", (req, res) => res.json({ ok: true }));

  app.get("/api/auth/status", wrap(async (req, res) => {
    res.json({ setupDone: (await store.countUsers()) > 0, setupEnabled: Boolean(config.setupToken) });
  }));

  app.post("/api/auth/setup", wrap(async (req, res) => {
    const b = req.body || {};
    if (!config.setupToken) return bad(res, "Setup is disabled. Set SETUP_TOKEN on the server to create the owner account.", 403);
    const given = Buffer.from(String(req.get("x-setup-token") || ""));
    const want = Buffer.from(config.setupToken);
    if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) return bad(res, "Wrong setup token.", 403);
    if ((await store.countUsers()) > 0) return bad(res, "The owner account already exists.", 409);
    const username = String(b.username || "").toLowerCase();
    if (!USER.test(username)) return bad(res, "Username: 3–40 characters, letters, numbers, dot, dash or underscore.");
    if (!validKdf(b) || !validProof(b.authProof) || !validWrapped(b.wrappedKey) || !validBlob(b.vault)) return bad(res, "Invalid setup data.");
    const user = await store.createUser({
      username, salt: b.salt, iterations: b.iterations, proofHash: hashProof(b.authProof),
      wrappedKey: b.wrappedKey, totpSealed: null, totpPending: null, totpLastStep: -1,
      failedCount: 0, lockedUntil: null, createdAt: new Date().toISOString(),
    });
    await store.putVault(user.id, b.vault, 0);
    res.json({ token: await newSession(user.id) });
  }));

  app.post("/api/auth/prelogin", wrap(async (req, res) => {
    const username = String(req.body?.username || "").toLowerCase();
    const user = USER.test(username) ? await store.getUser(username) : null;
    if (!user) return res.json({ salt: decoySalt(username), iterations: DEFAULT_ITER });
    res.json({ salt: user.salt, iterations: user.iterations });
  }));

  app.post("/api/auth/login", wrap(async (req, res) => {
    const b = req.body || {};
    const username = String(b.username || "").toLowerCase();
    const user = USER.test(username) ? await store.getUser(username) : null;
    const generic = "Wrong username or master password.";
    if (!user) { hashProof("00".repeat(32)); return bad(res, generic, 401); } // equalize timing
    const r = await checkProof(user, b.authProof);
    if (r === "locked") return bad(res, "Too many wrong attempts. The vault is locked for a while.", 423);
    if (r !== "ok") return bad(res, generic, 401);
    if (user.totpSealed) {
      if (!b.totp) return res.status(401).json({ error: "Enter the 6-digit code from your authenticator app.", needTotp: true });
      const step = verifyTotp(unseal(user.totpSealed), b.totp, user.totpLastStep ?? -1);
      if (step === null) {
        await checkProof(user, "bad");
        return res.status(401).json({ error: "Wrong authenticator code.", needTotp: true });
      }
      await store.updateUser(user.id, { totpLastStep: step });
    }
    res.json({ token: await newSession(user.id), wrappedKey: user.wrappedKey });
  }));

  app.post("/api/auth/logout", requireAuth, wrap(async (req, res) => {
    await store.deleteSession(req.session.tokenHash);
    res.json({ ok: true });
  }));

  app.get("/api/account", requireAuth, (req, res) => {
    res.json({ username: req.user.username, totpEnabled: Boolean(req.user.totpSealed), createdAt: req.user.createdAt,
      iterations: req.user.iterations });
  });

  app.post("/api/auth/change-password", requireAuth, wrap(async (req, res) => {
    const b = req.body || {};
    const r = await checkProof(req.user, b.currentProof);
    if (r !== "ok") return bad(res, "Current master password is wrong.", 401);
    if (!validKdf(b) || !validProof(b.authProof) || !validWrapped(b.wrappedKey)) return bad(res, "Invalid data.");
    await store.updateUser(req.user.id, { salt: b.salt, iterations: b.iterations, proofHash: hashProof(b.authProof), wrappedKey: b.wrappedKey });
    await store.deleteUserSessions(req.user.id, req.session.tokenHash);
    res.json({ ok: true });
  }));

  app.post("/api/2fa/setup", requireAuth, wrap(async (req, res) => {
    if ((await checkProof(req.user, req.body?.currentProof)) !== "ok") return bad(res, "Master password is wrong.", 401);
    const secret = newTotpSecret();
    await store.updateUser(req.user.id, { totpPending: seal(secret) });
    const label = encodeURIComponent(`RTL Record Book:${req.user.username}`);
    res.json({ secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=RTL%20Record%20Book&algorithm=SHA1&digits=6&period=30` });
  }));

  app.post("/api/2fa/enable", requireAuth, wrap(async (req, res) => {
    if (!req.user.totpPending) return bad(res, "Start 2FA setup first.");
    const secret = unseal(req.user.totpPending);
    const step = verifyTotp(secret, req.body?.code);
    if (step === null) return bad(res, "That code didn't match. Check your phone's clock and try the next code.");
    await store.updateUser(req.user.id, { totpSealed: req.user.totpPending, totpPending: null, totpLastStep: step });
    res.json({ ok: true });
  }));

  app.post("/api/2fa/disable", requireAuth, wrap(async (req, res) => {
    if ((await checkProof(req.user, req.body?.currentProof)) !== "ok") return bad(res, "Master password is wrong.", 401);
    if (!req.user.totpSealed || verifyTotp(unseal(req.user.totpSealed), req.body?.code, req.user.totpLastStep ?? -1) === null)
      return bad(res, "Wrong authenticator code.", 401);
    await store.updateUser(req.user.id, { totpSealed: null, totpPending: null });
    res.json({ ok: true });
  }));

  let onSaved = null; // wakes the apps and runners that wait for a change
  app.get("/api/vault", requireAuth, wrap(async (req, res) => {
    const v = await store.getVault(req.user.id);
    res.json({ ...(v || { version: 0, data: null }), wrappedKey: req.user.wrappedKey });
  }));

  app.post("/api/session/idle", requireAuth, (req, res) => {
    const m = Math.min(config.sessionMaxHours * 60, Math.max(config.sessionIdleMinutes, Math.round(Number(req.body?.minutes) || 0)));
    if (longIdle.size > 200) longIdle.delete(longIdle.keys().next().value);
    longIdle.set(req.session.tokenHash || sha256((req.get("authorization") || "").slice(7)), m); res.json({ minutes: m });
  });

  app.put("/api/vault", requireAuth, wrap(async (req, res) => {
    const { data, version } = req.body || {};
    if (!validBlob(data) || !Number.isInteger(version)) return bad(res, "Invalid vault data.");
    const nv = await store.putVault(req.user.id, data, version);
    if (nv === null) return bad(res, "The record book was changed in another tab or device. Reload to get the latest copy.", 409);
    res.json({ version: nv });
    onSaved?.(req.user.id);
  }));

  app.get("/api/vault/history", requireAuth, wrap(async (req, res) => res.json(await store.listHistory(req.user.id))));
  app.get("/api/vault/history/:v", requireAuth, wrap(async (req, res) => {
    const h = await store.getHistory(req.user.id, Number(req.params.v));
    if (!h) return bad(res, "Not found.", 404);
    res.json(h);
  }));

  app.use("/api/files", filesRouter(requireAuth, filesLimiter));
  app.use("/api/sync", syncRouter(requireAuth, rateLimit({ windowMs: 60 * 1000, limit: 600, standardHeaders: "draft-7", legacyHeaders: false }), opts.fetchImpl));

  const scanLimiter = rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: "draft-7", legacyHeaders: false });
  app.post("/api/scan/github", scanLimiter, requireAuth, wrap(async (req, res) => {
    const { token, repo } = req.body || {};
    if (typeof token !== "string" || token.length < 10 || token.length > 400 || /\s/.test(token)) return bad(res, "GitHub token missing.");
    try { res.json(await scanRepo({ token, repo: String(repo || ""), fetchImpl: opts.fetchImpl })); }
    catch (e) { bad(res, e.message, 502); }
  }));
  const cloud = opts.cloudSwitch || makeCloudSwitch();
  if (!opts.cloudSwitch) setInterval(() => cloud.tick().catch(() => {}), 60 * 1000).unref();
  const relay = relayRouter(requireAuth, rateLimit({ windowMs: 60 * 1000, limit: 240, standardHeaders: "draft-7", legacyHeaders: false }), cloud, async (u) => (await store.getVersion(u)));
  onSaved = relay.saved;
  app.use("/api/relay", relay);
  const rl = (limit) => rateLimit({ windowMs: 60 * 1000, limit, standardHeaders: "draft-7", legacyHeaders: false });
  app.use("/api/google", googleRouter(requireAuth, rl(60)));
  app.use("/api/ring", ringRouter(requireAuth, rl(60), rl(120), relay.toRunner));
  app.use("/api/monitor", monitorRouter(requireAuth, rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: "draft-7", legacyHeaders: false }), opts.fetchImpl));

  app.use("/api", (req, res) => bad(res, "Not found.", 404));

  // Public pages Meta asks for before an app can be published (privacy policy + data deletion).
  app.get(["/legal/privacy", "/legal/data-deletion"], (req, res) => res.type("html").send(legalPage(req.path.endsWith("privacy") ? "privacy" : "deletion")));

  // ---------- RTL Command Center, web version (same app as the phone APK) at /command ----------
  // Same origin as the API, so it uses the same encrypted vault and login. Voice needs the microphone here,
  // and posting from the browser talks to Meta's Graph API.
  const ccDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../command-center/dist");
  if (config.serveClient && fs.existsSync(ccDist)) {
    app.use("/command", (req, res, next) => {
      res.setHeader("Permissions-Policy", "camera=(), microphone=(self), geolocation=(), payment=()");
      res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; " +
        "connect-src 'self' https://graph.facebook.com https://graph-video.facebook.com https://api.openai.com; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
      next();
    });
    app.use("/command", express.static(ccDist, { index: false, maxAge: "1h", setHeaders: (res, p) => {
      if (p.includes(`${path.sep}assets${path.sep}`)) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    } }));
    app.get(["/command", "/command/*"], (req, res) => {
      if (req.path === "/command") return res.redirect(301, "/command/");
      res.setHeader("Cache-Control", "no-store"); res.sendFile(path.join(ccDist, "index.html"));
    });
  }

  // ---------- serve the built frontend (single-service deploy on Railway) ----------
  const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../client/dist");
  if (config.serveClient && fs.existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: "1h", setHeaders: (res, p) => {
      if (p.includes(`${path.sep}assets${path.sep}`)) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    } }));
    app.get("*", (req, res) => { res.setHeader("Cache-Control", "no-store"); res.sendFile(path.join(dist, "index.html")); });
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err?.type === "entity.too.large") return bad(res, "Too large.", 413);
    if (err?.type === "entity.parse.failed") return bad(res, "Bad JSON.");
    console.error("[error]", err?.message);
    bad(res, "Server error.", 500);
  });
  return app;
}
