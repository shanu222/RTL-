// Real connection check: tests every token against its service and opens each website in the team's browser
// profile (headless) to see whether it is signed in. Result is saved to the vault so the phone app can show it.
import path from "node:path";
import fs from "node:fs";

const SITES = [
  ["google", "https://myaccount.google.com/"],
  ["gmail", "https://mail.google.com/mail/u/0/"],
  ["youtube", "https://studio.youtube.com/"],
  ["drive", "https://drive.google.com/drive/my-drive"],
  ["flow", "https://labs.google/fx/tools/flow"],
  ["play", "https://play.google.com/console/"],
  ["firebase", "https://console.firebase.google.com/"],
  ["admob", "https://admob.google.com/v2/home"],
  ["meta", "https://business.facebook.com/latest/home"],
  ["canva", "https://www.canva.com/"],
  ["linkedin", "https://www.linkedin.com/feed/"],
  ["secp", "https://eservices.secp.gov.pk/eServices/"],
];
const LOGGED_OUT_URL = /accounts\.google\.com\/(v3\/)?signin|ServiceLogin|\/login|\/signin|facebook\.com\/login|canva\.com\/(login|signup)|linkedin\.com\/(authwall|uas\/login|checkpoint)/i;

async function tokens(sync, cc, planLoggedIn) {
  const out = {};
  const t = async (id, fn) => { try { out[id] = await fn(); } catch (e) { out[id] = { ok: false, detail: e.message.slice(0, 120) }; } };
  await Promise.all([
    t("claude", async () => planLoggedIn() ? { ok: true, detail: "Claude plan login on this PC" } : cc.anthropicKey ? { ok: true, detail: "API key saved" } : { ok: false, detail: "Run Log in to Claude.bat on the PC" }),
    t("github", async () => {
      if (!sync.github?.token) return { ok: false, detail: "No token in Record Book → Sync" };
      const r = await fetch("https://api.github.com/user", { headers: { Authorization: `Bearer ${sync.github.token}`, "User-Agent": "rtl-runner" } });
      if (!r.ok) return { ok: false, detail: `GitHub said ${r.status} — token wrong or expired` };
      const scopes = r.headers.get("x-oauth-scopes") || "", u = await r.json();
      const fine = /\brepo\b/.test(scopes) || !scopes; // fine-grained tokens report no scopes
      return { ok: fine, detail: fine ? `Signed in as ${u.login}` : `Token can only read — make a new one with "repo" and "workflow"` };
    }),
    t("vercel", async () => {
      if (!sync.vercel?.token) return { ok: false, detail: "No token in Record Book → Sync" };
      const r = await fetch("https://api.vercel.com/v2/user", { headers: { Authorization: `Bearer ${sync.vercel.token}` } });
      return r.ok ? { ok: true, detail: `Signed in as ${(await r.json()).user?.username || "you"}` } : { ok: false, detail: `Vercel said ${r.status}` };
    }),
    t("railway", async () => {
      if (!sync.railway?.token) return { ok: false, detail: "No token in Record Book → Sync" };
      const r = await fetch("https://backboard.railway.com/graphql/v2", { method: "POST", headers: { Authorization: `Bearer ${sync.railway.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ query: "{ me { email } }" }) });
      const j = await r.json().catch(() => ({}));
      return j?.data?.me ? { ok: true, detail: `Signed in as ${j.data.me.email}` } : r.ok ? { ok: true, detail: "Token works (team token)" } : { ok: false, detail: `Railway said ${r.status}` };
    }),
    t("cloudflare", async () => {
      if (!sync.cloudflare?.token) return { ok: false, detail: "No token in Record Book → Sync" };
      // User tokens verify at /user/tokens/verify, account-owned tokens at /accounts/<id>/tokens/verify;
      // as a last check, a real read (list accounts) — the same kind of call Sync makes.
      const H = { Authorization: `Bearer ${sync.cloudflare.token}` }, cf = (u) => fetch(`https://api.cloudflare.com/client/v4${u}`, { headers: H }).then((r) => r.json()).catch(() => ({}));
      if ((await cf("/user/tokens/verify"))?.success) return { ok: true, detail: "Token active" };
      if (sync.cloudflare.accountId && (await cf(`/accounts/${sync.cloudflare.accountId}/tokens/verify`))?.success) return { ok: true, detail: "Account token active" };
      const acc = await cf("/accounts?per_page=1");
      if (acc?.success) return { ok: true, detail: `Token works (${acc.result?.[0]?.name || "account"})` };
      return { ok: false, detail: `Cloudflare didn't accept the token${acc?.errors?.[0]?.message ? `: ${acc.errors[0].message}` : ""} — make a new API token in Cloudflare and paste it in Record Book → Sync` };
    }),
    t("resend", async () => {
      if (!cc.resend?.apiKey) return { ok: false, detail: "Add a Resend API key (Full access) on this page" };
      const r = await fetch("https://api.resend.com/domains", { headers: { Authorization: `Bearer ${cc.resend.apiKey}` } });
      const j = await r.json().catch(() => ({}));
      return r.ok ? { ok: true, detail: `Key works — ${(j.data || []).length} domain(s)` } : { ok: false, detail: r.status === 401 || r.status === 403 ? "Resend key not accepted (needs Full access, not Sending only)" : `Resend said ${r.status}` };
    }),
    t("metaapi", async () => {
      if (!cc.meta?.token) return { ok: false, detail: "Add the Meta token on this page (from your phone)" };
      try {
        const r = await fetch(`https://graph.facebook.com/v21.0/me?access_token=${encodeURIComponent(cc.meta.token)}`);
        const j = await r.json().catch(() => ({}));
        return j.id ? { ok: true, detail: `Token works — ${cc.meta.pages?.length || 0} page(s); the PC can post too` } : { ok: false, detail: `Meta didn't accept the token: ${j.error?.message || r.status}` };
      } catch { return { ok: false, blocked: true, detail: "Facebook is blocked on this PC's network — posts will go out from your phone" }; }
    }),
    t("namecheap", async () => cc.namecheap?.apiKey ? { ok: true, detail: `Saved for ${cc.namecheap.user}` } : { ok: false, detail: "Add username + API key on this page" }),
  ]);
  return out;
}

async function sites(profileDir, log) {
  const out = {};
  if (!fs.existsSync(profileDir)) { for (const [id] of SITES) out[id] = { ok: false, detail: "Not signed in yet — run Sign in to websites.bat" }; return out; }
  let chromium;
  try { ({ chromium } = await import("playwright")); } catch { for (const [id] of SITES) out[id] = { ok: false, detail: "Browser check needs Sign in to websites.bat once (installs the checker)" }; return out; }
  const opts = { headless: true, ignoreDefaultArgs: ["--enable-automation"], args: ["--disable-blink-features=AutomationControlled"] };
  let ctx;
  try { ctx = await chromium.launchPersistentContext(profileDir, { ...opts, channel: "chrome" }); }
  catch (e) {
    if (/already in use|ProcessSingleton|lock/i.test(e.message)) { for (const [id] of SITES) out[id] = { ok: null, detail: "Browser busy (a job or the sign-in window is open) — check again later" }; return out; }
    try { ctx = await chromium.launchPersistentContext(profileDir, opts); } catch (e2) { for (const [id] of SITES) out[id] = { ok: null, detail: `Couldn't open the browser: ${e2.message.slice(0, 80)}` }; return out; }
  }
  try {
    const page = await ctx.newPage();
    for (const [id, url] of SITES) {
      try {
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15000 });
        await page.waitForTimeout(1500);
        const now = page.url();
        const pw = await page.locator('input[type="password"]:visible').count().catch(() => 0);
        const signInBtn = id === "flow" || id === "canva" ? await page.getByRole("button", { name: /^(sign in|log in)$/i }).count().catch(() => 0) : 0;
        const ok = !LOGGED_OUT_URL.test(now) && !pw && !signInBtn;
        let detail = ok ? "Signed in" : "Not signed in — run Sign in to websites.bat and sign in here";
        if (ok && id === "google") {
          const html = await page.content();
          const emails = [...new Set((html.match(/[\w.+-]+@(gmail\.com|[\w-]+\.[\w.]+)/g) || []).filter((e) => !/google|gstatic|example/i.test(e)))].slice(0, 6);
          if (emails.length) detail = `Signed in: ${emails.join(", ")}`;
        }
        out[id] = { ok, detail };
      } catch (e) {
        const m = e.message || "";
        out[id] = /net::ERR_(CONNECTION|NAME|ADDRESS|TIMED_OUT|BLOCKED|TUNNEL|PROXY|CERT)|ERR_CONNECTION_CLOSED|Timeout/i.test(m)
          ? { ok: false, blocked: true, detail: "Can't reach this site from this PC's network (blocked or down). Use the phone for it, or a PC on another network." }
          : { ok: null, detail: `Couldn't check: ${m.split("\n")[0].slice(0, 80)}` };
      }
      log?.(`   ${out[id].ok ? "✓" : out[id].ok === false ? "✗" : "?"} ${id}`);
    }
    // Signed-in sessions (cookies) — saved encrypted in the vault so another PC can start already signed in.
    try { out.__state = await ctx.storageState(); } catch {}
  } finally { await ctx.close().catch(() => {}); }
  return out;
}

// On a new PC: put the saved sessions into this PC's (empty) team-browser profile.
export async function restoreSessions(profileDir, state, log) {
  const { chromium } = await import("playwright");
  const opts = { headless: true, ignoreDefaultArgs: ["--enable-automation"], args: ["--disable-blink-features=AutomationControlled"] };
  let ctx;
  try { ctx = await chromium.launchPersistentContext(profileDir, { ...opts, channel: "chrome" }); } catch { ctx = await chromium.launchPersistentContext(profileDir, opts); }
  try {
    await ctx.addCookies((state.cookies || []).filter((c) => !c.expires || c.expires < 0 || c.expires * 1000 > Date.now()));
    log?.(`   restored ${state.cookies?.length || 0} saved sign-in cookies`);
  } finally { await ctx.close().catch(() => {}); }
}

export async function checkHealth({ book, cc, planLoggedIn, profileDir, log }) {
  const sync = book.settings.sync || {};
  const t = await tokens(sync, cc, planLoggedIn);
  const s = await sites(profileDir, log);
  const state = s.__state; delete s.__state;
  return { at: new Date().toISOString(), items: { ...t, ...s }, state };
}
