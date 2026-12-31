import express from "express";

// Short-lived, end-to-end encrypted message relay between the owner's phone app and PC runner
// (voice conversations). The server only sees ciphertext sealed with the vault key; messages live in
// memory for 10 minutes and are never written to disk. GET supports long-polling (wait up to 25 s).
const BOXES = new Set(["runner", "phone"]);
const TTL = 10 * 60 * 1000, MAX = 50;

export function relayRouter(requireAuth, limiter, cloud = null) {
  const r = express.Router();
  // Runner liveness (PC or cloud) — lets the server switch the cloud runner on when the PC is off.
  r.post("/ping", limiter, requireAuth, (req, res) => { cloud?.ping(req.body?.role, { auto: req.body?.auto }); res.json({ ok: true }); });
  r.get("/cloud", limiter, requireAuth, async (req, res) => res.json(cloud ? await cloud.state() : { enabled: false }));
  r.post("/cloud", limiter, requireAuth, async (req, res) => {
    if (!cloud) return res.status(400).json({ error: "Not available." });
    try { await cloud.control(String(req.body?.action || "")); res.json(await cloud.state()); } catch (e) { res.status(400).json({ error: e.message }); }
  });
  const boxes = new Map(), waiters = new Map();
  let seq = Date.now();
  const key = (u, b) => `${u}:${b}`;
  const fresh = (k) => (boxes.get(k) || []).filter((m) => Date.now() - m.at < TTL);

  const put = (u, b, data) => { const k = key(u, b), m = { id: ++seq, data, at: Date.now() }; boxes.set(k, [...fresh(k), m].slice(-MAX)); for (const f of waiters.get(k) || []) f(); return m.id; };
  r.toRunner = (u, data) => put(u, "runner", data); // from a phone's call screen (see ring.js)
  r.post("/", limiter, requireAuth, (req, res) => {
    const { box, data } = req.body || {};
    if (!BOXES.has(box) || typeof data !== "string" || !data || data.length > 200_000) return res.status(400).json({ error: "Invalid message." });
    res.json({ id: put(req.user.id, box, data) });
  });

  r.get("/", limiter, requireAuth, (req, res) => {
    const box = String(req.query.box || "");
    if (!BOXES.has(box)) return res.status(400).json({ error: "Invalid box." });
    const k = key(req.user.id, box), after = Number(req.query.after) || 0;
    const wait = Math.max(0, Math.min(Number(req.query.wait) || 0, 25)) * 1000;
    const pick = () => fresh(k).filter((m) => m.id > after).map(({ id, data }) => ({ id, data }));
    const now = pick();
    if (now.length || !wait) return res.json({ messages: now, cursor: seq });
    let done = false;
    const finish = () => {
      if (done) return; done = true; clearTimeout(t);
      waiters.set(k, (waiters.get(k) || []).filter((f) => f !== finish));
      if (!res.writableEnded) res.json({ messages: pick(), cursor: seq });
    };
    const t = setTimeout(finish, wait);
    waiters.set(k, [...(waiters.get(k) || []), finish]);
    res.on("close", () => { if (!done) { done = true; clearTimeout(t); waiters.set(k, (waiters.get(k) || []).filter((f) => f !== finish)); } });
  });
  return r;
}
