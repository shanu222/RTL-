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
  cloudflare: { base: "https://api.cloudflare.com", path: /^\/client\/v4\/(accounts|zones|accounts\/[0-9a-f]{32}\/(r2\/buckets|pages\/projects|workers\/scripts))(\?[\w=&%.,:-]*)?$/,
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
  // ---- Google Play (service account). The browser signs the JWT with the private key, so the key never
  // reaches this server; only the short-lived access token passes through. Every URL is built here.
  const PKG = /^[a-zA-Z][\w]*(\.[\w]+)+$/;
  r.post("/google", limiter, requireAuth, async (req, res) => {
    const { op, token, assertion, pkg, editId, start, end } = req.body || {};
    const AP = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications";
    const RP = "https://playdeveloperreporting.googleapis.com/v1beta1";
    let url, method = "GET", body, headers = {};
    if (op === "token") {
      if (typeof assertion !== "string" || assertion.length > 4000 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(assertion)) return res.status(400).json({ error: "Bad assertion." });
      url = "https://oauth2.googleapis.com/token"; method = "POST";
      headers["Content-Type"] = "application/x-www-form-urlencoded";
      body = new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString();
    } else {
      if (typeof token !== "string" || token.length < 20 || token.length > 4000 || /\s/.test(token)) return res.status(400).json({ error: "Missing access token." });
      headers.Authorization = `Bearer ${token}`;
      const needPkg = op !== "apps";
      if (needPkg && (typeof pkg !== "string" || !PKG.test(pkg))) return res.status(400).json({ error: "Bad package name." });
      const okEdit = typeof editId === "string" && /^[\w-]{1,64}$/.test(editId);
      const date = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || "") ? { year: +d.slice(0, 4), month: +d.slice(5, 7), day: +d.slice(8, 10) } : null);
      switch (op) {
        case "apps": url = `${RP}/apps:search?pageSize=1000`; break;
        case "crash": case "anr": {
          const s = date(start), e = date(end);
          if (!s || !e) return res.status(400).json({ error: "Bad dates." });
          url = `${RP}/apps/${pkg}/${op === "crash" ? "crashRateMetricSet" : "anrRateMetricSet"}:query`; method = "POST";
          headers["Content-Type"] = "application/json";
          body = JSON.stringify({ timelineSpec: { aggregationPeriod: "DAILY", startTime: { ...s, timeZone: { id: "America/Los_Angeles" } }, endTime: { ...e, timeZone: { id: "America/Los_Angeles" } } },
            metrics: op === "crash" ? ["crashRate", "userPerceivedCrashRate", "distinctUsers"] : ["anrRate", "userPerceivedAnrRate", "distinctUsers"] });
          break;
        }
        case "editInsert": url = `${AP}/${pkg}/edits`; method = "POST"; headers["Content-Type"] = "application/json"; body = "{}"; break; // temporary, never committed
        case "tracks": if (!okEdit) return res.status(400).json({ error: "Bad edit." }); url = `${AP}/${pkg}/edits/${editId}/tracks`; break;
        case "editDelete": if (!okEdit) return res.status(400).json({ error: "Bad edit." }); url = `${AP}/${pkg}/edits/${editId}`; method = "DELETE"; break;
        case "reviews": url = `${AP}/${pkg}/reviews?maxResults=100`; break;
        default: return res.status(400).json({ error: "Unknown operation." });
      }
    }
    try {
      const up = await fetchImpl(url, { method, headers, body, redirect: "error", signal: AbortSignal.timeout(30_000) });
      const text = await up.text();
      let data = null; try { data = text ? JSON.parse(text) : {}; } catch { data = null; }
      res.json({ status: up.status, data });
    } catch { res.status(502).json({ error: "Could not reach Google." }); }
  });
  return r;
}
