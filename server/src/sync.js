// Sync relay. The browser (while unlocked) sends a provider request + the user's API token here;
// the server forwards it to a FIXED provider host and returns the JSON. Tokens are never stored or logged.
// Only these hosts/paths can be reached, so this can't be used to call anything else (no SSRF).
import express from "express";

const PROVIDERS = {
  github: { base: "https://api.github.com", path: /^\/(user\/repos|repos\/[\w.-]+\/[\w.-]+\/dependabot\/alerts|user)(\?[\w=&%.,:-]*)?$/,
    headers: (t) => ({ Authorization: `Bearer ${t}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "rtl-record-book" }) },
  vercel: { base: "https://api.vercel.com", path: /^\/(v2\/teams|v9\/projects|v9\/projects\/[\w.-]+\/domains|v10\/projects\/[\w.-]+\/env|v1\/projects\/[\w.-]+\/env\/[\w-]+)(\?[\w=&%.,:-]*)?$/,
    headers: (t) => ({ Authorization: `Bearer ${t}` }) },
  railway: { base: "https://backboard.railway.com", path: /^\/graphql\/v2$/, post: true,
    headers: (t) => ({ Authorization: `Bearer ${t}`, "Content-Type": "application/json" }) },
  cloudflare: { base: "https://api.cloudflare.com", path: /^\/client\/v4\/(accounts|zones|accounts\/[0-9a-f]{32}\/r2\/buckets)(\?[\w=&%.,:-]*)?$/,
    headers: (t) => ({ Authorization: `Bearer ${t}` }) },
};
const MAX_RESPONSE = 8 * 1024 * 1024;

export function syncRouter(requireAuth, limiter, fetchImpl = globalThis.fetch) {
  const r = express.Router();
  r.post("/proxy", limiter, requireAuth, async (req, res) => {
    const { provider, path, query, variables, token } = req.body || {};
    const p = PROVIDERS[provider];
    if (!p) return res.status(400).json({ error: "Unknown provider." });
    if (typeof path !== "string" || path.length > 300 || path.includes("..") || !p.path.test(path)) return res.status(400).json({ error: "Path not allowed." });
    if (typeof token !== "string" || token.length < 10 || token.length > 400 || /[\r\n\s]/.test(token)) return res.status(400).json({ error: "Missing or invalid token." });
    if (p.post && (typeof query !== "string" || query.length > 4000 || !/^\s*query\b/.test(query))) return res.status(400).json({ error: "Only read queries are allowed." });
    try {
      const upstream = await fetchImpl(p.base + path, {
        method: p.post ? "POST" : "GET",
        headers: p.headers(token),
        body: p.post ? JSON.stringify({ query, variables: variables || {} }) : undefined,
        redirect: "error",
        signal: AbortSignal.timeout(30_000),
      });
      const text = await upstream.text();
      if (text.length > MAX_RESPONSE) return res.status(502).json({ error: "Provider response too large." });
      let data = null;
      try { data = JSON.parse(text); } catch { data = null; }
      res.json({ status: upstream.status, data });
    } catch (e) {
      res.status(502).json({ error: `Could not reach ${provider}: ${e.name === "TimeoutError" ? "timed out" : "network error"}` });
    }
  });
  return r;
}
