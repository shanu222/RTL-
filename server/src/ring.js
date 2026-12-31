import express from "express";
import { store } from "./store.js";
import { randomToken, sha256 } from "./security.js";

// "Call me when it's done": the runner asks the server to ring the owner's phone / open web pages.
// The server only ever learns that there is a call and its kind (done / problem / security…) — the message itself is in
// the encrypted vault and is read after unlocking. A phone or browser that is locked waits here with its own
// device key, which can do nothing except hear "ring" and say "answered".
const KINDS = new Set(["done", "problem", "yes", "security", "mail", "test"]);
const TTL = 30 * 60 * 1000, MAX_DEVICES = 12;

export function ringRouter(requireAuth, limiter, waitLimiter) {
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
    push(req.user.id, { type: "call", id, kind }); res.json({ ok: true, devices: ((await store.getMeta("ring_devices")) || []).filter((d) => d.userId === req.user.id).length });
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
  return r;
}
