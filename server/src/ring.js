import express from "express";
import { store } from "./store.js";
import { randomToken, sha256 } from "./security.js";
import { fileBackend } from "./files.js";

// "Call me when it's done": the runner asks the server to ring the owner's phone / open web pages.
// The server only ever learns that there is a call and its kind (done / problem / security…) — the message itself is in
// the encrypted vault and is read after unlocking. A phone or browser that is locked waits here with its own
// device key, which can do nothing except hear "ring" and say "answered".
const KINDS = new Set(["done", "problem", "yes", "security", "mail", "test"]);
const TTL = 30 * 60 * 1000, MAX_DEVICES = 12;

export function ringRouter(requireAuth, limiter, waitLimiter, toRunner = () => {}) {
  const r = express.Router(), state = new Map();
  let seq = Date.now();
  const of = (u) => { if (!state.has(u)) state.set(u, { events: [], waiters: new Set() }); return state.get(u); };
  const push = (u, e) => { const s = of(u); s.events = [...s.events.filter((x) => Date.now() - x.at < TTL), { ...e, seq: ++seq, at: Date.now() }].slice(-60); for (const f of [...s.waiters]) f(); };
  const wrap = (f) => (req, res, next) => f(req, res).catch(next);
  const deviceOf = async (req) => {
    const t = (req.get("authorization") || "").replace(/^Bearer /, "");
    if (!/^[\w-]{40,60}$/.test(t)) return null;
    const h = sha256(t);
    return ((await store.getMeta("ring_devices")) || []).find((d) => d.h === h) || null;
  };
  const device = wrap(async (req, res) => { req.device = await deviceOf(req); if (!req.device) return res.status(401).json({ error: "Unknown device." }); req.next(); });

  r.post("/devices", limiter, requireAuth, wrap(async (req, res) => {
    const token = randomToken(), list = (await store.getMeta("ring_devices")) || [];
    await store.setMeta("ring_devices", [...list, { h: sha256(token), userId: req.user.id, name: String(req.body?.name || "Device").slice(0, 60), at: new Date().toISOString() }].slice(-MAX_DEVICES));
    res.json({ token });
  }));
  r.post("/call", limiter, requireAuth, wrap(async (req, res) => {
    const { id, kind } = req.body || {};
    if (typeof id !== "string" || !/^[\w-]{6,60}$/.test(id) || !KINDS.has(kind)) return res.status(400).json({ error: "Invalid call." });
    rang.set(req.user.id, Date.now()); push(req.user.id, { type: "call", id, kind }); res.json({ ok: true, devices: ((await store.getMeta("ring_devices")) || []).filter((d) => d.userId === req.user.id).length });
  }));
  r.post("/answered", limiter, (req, res, next) => { req.next = next; device(req, res, next); }, (req, res) => {
    const id = String(req.body?.id || ""); if (!/^[\w-]{6,60}$/.test(id)) return res.status(400).json({ error: "Invalid." });
    const s = of(req.device.userId); s.events = s.events.filter((e) => e.id !== id); push(req.device.userId, { type: "answered", id }); res.json({ ok: true });
  });
  r.get("/wait", waitLimiter, (req, res, next) => { req.next = next; device(req, res, next); }, (req, res) => {
    const u = req.device.userId, s = of(u), after = Number(req.query.after) || 0, wait = Math.max(0, Math.min(Number(req.query.wait) || 0, 50)) * 1000;
    const pick = () => s.events.filter((e) => e.seq > after && Date.now() - e.at < TTL).map(({ type, id, kind, at }) => ({ type, id, kind, at }));
    const send = () => { if (!res.writableEnded) res.json({ events: pick(), cursor: Math.max(seq, after) }); };
    if (pick().length || !wait) return send();
    const done = () => { clearTimeout(t); s.waiters.delete(done); send(); };
    const t = setTimeout(done, wait); s.waiters.add(done);
    res.on("close", () => { clearTimeout(t); s.waiters.delete(done); });
  });
  // Talking on the phone's own call screen: ciphertext between that phone and the runner, kept in memory for two minutes.
  // A phone's key works only for messages of its own and only within 30 minutes of a call.
  const known = (req, res, next) => { req.next = next; device(req, res, next); }, said = new Map(), rang = new Map();
  const devId = (d) => d.h.slice(0, 16), sayBox = (k) => { if (!said.has(k)) said.set(k, { list: [], waiters: new Set() }); return said.get(k); };
  r.post("/talk", limiter, known, (req, res) => {
    const data = req.body?.data; if (typeof data !== "string" || !/^[A-Za-z0-9+/=]{40,20000}$/.test(data)) return res.status(400).json({ error: "Invalid." });
    if (Date.now() - (rang.get(req.device.userId) || 0) > TTL * 2) return res.status(403).json({ error: "No call now." });
    toRunner(req.device.userId, JSON.stringify({ dev: devId(req.device), data })); res.json({ ok: true, cursor: seq });
  });
  r.post("/say", limiter, requireAuth, wrap(async (req, res) => {
    const { dev, data } = req.body || {}; if (typeof data !== "string" || data.length > 60000 || !((await store.getMeta("ring_devices")) || []).some((d) => d.userId === req.user.id && devId(d) === dev)) return res.status(400).json({ error: "Invalid." });
    const b = sayBox(dev); b.list = [...b.list.filter((x) => Date.now() - x.at < 120000), { seq: ++seq, at: Date.now(), data }].slice(-20); for (const f of [...b.waiters]) f(); res.json({ ok: true });
  }));
  r.get("/talk", waitLimiter, known, (req, res) => {
    const b = sayBox(devId(req.device)), after = Number(req.query.after) || 0, wait = Math.max(0, Math.min(Number(req.query.wait) || 0, 25)) * 1000;
    const pick = () => b.list.filter((x) => x.seq > after && Date.now() - x.at < 120000), send = () => { if (!res.writableEnded) { const l = pick(); res.json({ messages: l.map((x) => x.data), cursor: l.at(-1)?.seq || after }); } };
    if (pick().length || !wait) return send();
    const done = () => { clearTimeout(t); b.waiters.delete(done); send(); }, t = setTimeout(done, wait); b.waiters.add(done); res.on("close", () => { clearTimeout(t); b.waiters.delete(done); });
  });
  // "Record my day": a phone hands in locked pieces, also while the app is locked. The key to open them is only in the
  // vault. A phone can only add pieces; listing, reading and deleting needs the owner's sign-in (the runner).
  const box = fileBackend(), UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, MAX_RECS = 1000; let recChain = Promise.resolve();
  const recs = (f) => { const p = recChain.then(async () => { const l = (await store.getMeta("recordings")) || [], n = f(l); if (n) await store.setMeta("recordings", n); return n || l; }); recChain = p.catch(() => {}); return p; };
  r.post("/rec", limiter, known, express.raw({ type: "application/octet-stream", limit: 4 * 1024 * 1024 }), wrap(async (req, res) => {
    const id = String(req.query.id || ""), at = Number(req.query.at), secs = Number(req.query.secs), u = req.device.userId;
    if (!UUID.test(id) || !(at > 1.6e12 && at < Date.now() + 86400000) || !(secs >= 0 && secs < 3600) || !Buffer.isBuffer(req.body) || req.body.length < 29) return res.status(400).json({ error: "Invalid." });
    if (!box) return res.status(503).json({ error: "File storage is off." });
    const have = await recs(() => null); if (have.some((x) => x.id === id)) return res.json({ ok: true });
    if (have.filter((x) => x.userId === u).length >= MAX_RECS) return res.status(507).json({ error: "Too many are waiting." });
    await box.put(`rb/${u}/${id}/0`, req.body);
    await recs((l) => [...l, { id, userId: u, dev: devId(req.device), at, secs, size: req.body.length }]); res.json({ ok: true });
  }));
  r.get("/recs", limiter, requireAuth, wrap(async (req, res) => res.json({ list: (await recs(() => null)).filter((x) => x.userId === req.user.id).map(({ userId, ...x }) => x).sort((a, b) => a.at - b.at) })));
  r.delete("/recs/:id", limiter, requireAuth, wrap(async (req, res) => {
    const id = req.params.id, l = await recs(() => null); if (!l.some((x) => x.id === id && x.userId === req.user.id)) return res.status(404).json({ error: "Not found." });
    await box.del(`rb/${req.user.id}/${id}/0`); await recs((k) => k.filter((x) => x.id !== id)); res.json({ ok: true });
  }));
  return r;
}
