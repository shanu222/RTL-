// Opens the runner's own browser (same profile the team uses) so you can sign in to your accounts once:
// Google accounts, Gmail, Drive, YouTube Studio, Flow, Play, Firebase, AdMob, Search Console, Analytics,
// Meta Business Suite, LinkedIn, TikTok, Canva, Vercel, Railway, GitHub and SECP — all at once, one tab each.
// Close the window when done — the sign-ins stay saved in "browser-profile" on this PC.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import fs from "node:fs";
import { execSync } from "node:child_process";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const profile = path.join(HERE, "browser-profile");
const opts = { headless: false, viewport: null, ignoreDefaultArgs: ["--enable-automation"], args: ["--disable-blink-features=AutomationControlled", "--start-maximized"] };
// The team's browser can only be open once. Close any copy left open by the runner (only browsers using the
// team profile — your own Chrome is not touched) and clear a stale lock, then open it.
function freeProfile() {
  if (process.platform === "win32") {
    try {
      const ps = `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${profile.replace(/'/g, "''")}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;
      execSync(`powershell -NoProfile -Command "${ps.replace(/"/g, '\\"')}"`, { stdio: "ignore" });
    } catch {}
  }
  for (const f of ["SingletonLock", "SingletonCookie", "SingletonSocket", "lockfile"]) { try { fs.rmSync(path.join(profile, f), { force: true }); } catch {} }
}
async function open() {
  try { return await chromium.launchPersistentContext(profile, { ...opts, channel: "chrome" }); }
  catch { return await chromium.launchPersistentContext(profile, opts); }
}
let ctx;
try { ctx = await open(); }
catch {
  console.log("The team browser was still open — closing it and trying again…");
  freeProfile(); await new Promise((r) => setTimeout(r, 3000));
  try { ctx = await open(); }
  catch (e) {
    console.log("\nCouldn't open the team browser. Close the RTL Runner window, wait 10 seconds and run this again.");
    console.log("(If it still fails, restart the PC once — a hidden browser is holding the profile.)\n", e.message.split("\n")[0]);
    process.exit(1);
  }
}
// Every site the team uses, each in its own tab: sign in once on each (you type passwords and codes yourself).
const pages = [
  "https://accounts.google.com/AddSession",       // Google (add each of your Google accounts here)
  "https://mail.google.com/",                     // Gmail
  "https://drive.google.com/",                    // Google Drive
  "https://studio.youtube.com/",                  // YouTube Studio
  "https://labs.google/fx/tools/flow",            // Google Flow (video)
  "https://play.google.com/console",              // Play Console
  "https://console.firebase.google.com/",         // Firebase
  "https://apps.admob.com/",                      // AdMob
  "https://search.google.com/search-console",     // Search Console
  "https://analytics.google.com/",                // Google Analytics
  "https://business.facebook.com/",               // Meta Business Suite (Facebook + Instagram)
  "https://www.linkedin.com/login",               // LinkedIn
  "https://www.tiktok.com/login",                 // TikTok
  "https://www.canva.com/login",                  // Canva
  "https://vercel.com/login",                     // Vercel (the team also has the token)
  "https://railway.com/login",                    // Railway (the team also has the token)
  "https://github.com/login",                     // GitHub (the team also has the token)
  "https://eservices.secp.gov.pk/",               // SECP
];
// One "add account" tab for every Google account listed on the Connect page (no signing out in between).
try {
  const cfg = JSON.parse(fs.readFileSync(path.join(HERE, "config.json"), "utf8"));
  const extra = (cfg.googleAccounts || []).map((e) => `https://accounts.google.com/AddSession?Email=${encodeURIComponent(e)}&continue=https://myaccount.google.com/`);
  if (extra.length) pages.splice(0, 1, ...extra);
} catch {}
const first = ctx.pages()[0] || await ctx.newPage();
await first.goto(pages[0]).catch(() => {});
for (const u of pages.slice(1)) { const p = await ctx.newPage(); p.goto(u, { timeout: 30000 }).catch(() => {}); }
console.log(`Opened ${pages.length} tabs. Sign in on each one (skip any you don't use).`);
console.log("Google: one tab per account you listed on the Connect page — sign in on each; no need to sign out of the others.");
console.log("For another Google account later: click your picture (top right) → Add another account.");
console.log("Sites blocked on this network (e.g. Facebook, LinkedIn) need your VPN — or sign in from the phone app.");
console.log("Close the browser window when you're done.");
await new Promise((r) => ctx.on("close", r));
