import express from "express";

// Short-lived, end-to-end encrypted message relay between the owner's phone app and PC runner
// (voice conversations). The server only sees ciphertext sealed with the vault key; messages live in
// memory for 10 minutes and are never written to disk. GET supports long-polling (wait up to 25 s).
const BOXES = new Set(["runner", "phone"]);
const TTL = 10 * 60 * 1000, MAX = 50;

const OFF = 50_000; // a runner asks again at least every 25 s; silent for this long = off

// getVersion(userId): the vault's current version, so an app or runner can wait for a change instead of asking every few seconds.
export function relayRouter(requireAuth, limiter, cloud = null, getVersion = null) {
  const r = express.Router();
  // ── Changes at once: every open app and runner waits here; a save, or a computer going on or off, wakes them all. ──
  // Only the version number and which runners are connected are known here, in memory.
  const live = new Map(), watchers = new Map(); // user → runner id → { at, cloud, off } ; user → callbacks
  const wake = (u) => { const l = watchers.get(u) || []; watchers.set(u, []); for (const f of l) f(); };
  const ages = (u) => Object.fromEntries([...(live.get(u) || new Map())].map(([id, x]) => [id, Date.now() - x.at]));
  const gone = (u) => { const l = [...(live.get(u) || new Map()).values()].filter((x) => !x.cloud); if (l.length && l.every((x) => x.off)) cloud?.pcGone?.(); };
  setInterval(() => { for (const [u, m] of live) { let ch = false; for (const [id, x] of m) { const age = Date.now() - x.at; if (!x.off && age > OFF) { x.off = true; ch = true; } if (age > 86400000) m.delete(id); } if (ch) { gone(u); wake(u); } } }, 3000).unref();
  r.saved = (u) => wake(u);
  r.get("/changes", limiter, requireAuth, async (req, res) => {
    if (!getVersion) return res.status(404).json({ error: "Not available." });
    const u = req.user.id, pc = String(req.query.pc || "").slice(0, 64), isCloud = req.query.role === "cloud", since = Number(req.query.since) || 0, wait = Math.max(0, Math.min(Number(req.query.wait) || 0, 25)) * 1000;
    if (pc) { const m = live.get(u) || new Map(); live.set(u, m); const old = m.get(pc); m.set(pc, { at: Date.now(), cloud: isCloud, off: false }); if (m.size > 50) m.delete(m.keys().next().value); cloud?.ping(isCloud ? "cloud" : "pc"); if (!old || old.off) wake(u); }
    let done = false, t;
    const finish = async () => { if (done) return; done = true; clearTimeout(t); watchers.set(u, (watchers.get(u) || []).filter((f) => f !== finish)); try { const version = await getVersion(u); if (!res.writableEnded) res.json({ version, live: ages(u) }); } catch { if (!res.writableEnded) res.status(503).json({ error: "Try again." }); } };
    watchers.set(u, [...(watchers.get(u) || []), finish]); // first listen, then look, so no change is missed in between
    t = setTimeout(finish, wait || 1);
    res.on("close", () => { if (done) return; done = true; clearTimeout(t); watchers.set(u, (watchers.get(u) || []).filter((f) => f !== finish)); const x = pc && live.get(u)?.get(pc); if (x) x.at = Math.min(x.at, Date.now() - OFF + 10_000); }); // closed: off in 10 s unless it asks again
    try { if ((await getVersion(u)) !== since) finish(); } catch { finish(); }
  });
  // The runner's window is being closed: the others take over straight away.
  r.post("/bye", limiter, requireAuth, (req, res) => { const u = req.user.id, x = live.get(u)?.get(String(req.body?.pc || "")); if (x) { x.at = 0; x.off = true; gone(u); wake(u); } res.json({ ok: true }); });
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
