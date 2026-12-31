// The return address of "Connect with Google". Google sends the owner's browser here with a one-time code; the Command
// Center picks it up with the state it made itself. The code is useless without the verifier and client secret, which
// never pass through here. Kept in memory for five minutes, given out once.
import { Router } from "express";
const TTL = 5 * 60000, OK = /^[\w-]{43,128}$/;
export function googleRouter(requireAuth, limiter) {
  const r = Router(), waiting = new Map();
  const sweep = () => { for (const [k, v] of waiting) if (Date.now() - v.at > TTL) waiting.delete(k); };
  r.post("/start", limiter, requireAuth, (req, res) => {
    const s = String(req.body?.state || ""); if (!OK.test(s)) return res.status(400).json({ error: "Bad request." });
    sweep(); if (waiting.size > 50) return res.status(429).json({ error: "Try again in a few minutes." });
    waiting.set(s, { at: Date.now(), user: req.user.id }); res.json({ ok: true });
  });
  r.get("/callback", limiter, (req, res) => {
    sweep(); const w = waiting.get(String(req.query.state || "")), ok = w && !w.code && typeof req.query.code === "string" && req.query.code.length < 1000;
    if (ok) w.code = req.query.code; else if (w && req.query.error) w.error = "Not allowed in Google.";
    res.setHeader("Cache-Control", "no-store"); res.setHeader("Referrer-Policy", "no-referrer");
    res.status(ok ? 200 : 400).type("html").send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>RTL Command Center</title><body style="font:18px/1.5 system-ui;padding:40px 24px;max-width:480px;margin:auto"><h1 style="font-size:24px">${ok ? "Google said yes" : "Not connected"}</h1><p>${ok ? "Close this page and go back to RTL Command Center. It finishes by itself." : "Go back to RTL Command Center and try again."}</p>`);
  });
  r.get("/result", limiter, requireAuth, (req, res) => {
    sweep(); const k = String(req.query.state || ""), w = waiting.get(k); if (!w || w.user !== req.user.id) return res.json({ gone: true });
    if (!w.code && !w.error) return res.json({ waiting: true });
    waiting.delete(k); res.json({ code: w.code, error: w.error });
  });
  return r;
}
