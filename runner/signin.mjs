// Opens the runner's own browser (same profile the team uses) so you can sign in to your accounts once:
// Google accounts, Gmail, Drive, YouTube Studio, Flow, Play, Firebase, AdMob, Search Console, Analytics,
// Meta Business Suite, LinkedIn, TikTok, Canva, Vercel, Railway, GitHub and SECP — all at once, one tab each.
// Close the window when done — the sign-ins stay saved in "browser-profile" on this PC.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const profile = path.join(HERE, "browser-profile");
const opts = { headless: false, viewport: null, ignoreDefaultArgs: ["--enable-automation"], args: ["--disable-blink-features=AutomationControlled", "--start-maximized"] };
let ctx;
try { ctx = await chromium.launchPersistentContext(profile, { ...opts, channel: "chrome" }); }
catch { ctx = await chromium.launchPersistentContext(profile, opts); }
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
const first = ctx.pages()[0] || await ctx.newPage();
await first.goto(pages[0]).catch(() => {});
for (const u of pages.slice(1)) { const p = await ctx.newPage(); p.goto(u, { timeout: 30000 }).catch(() => {}); }
console.log(`Opened ${pages.length} tabs. Sign in on each one (skip any you don't use).`);
console.log("For more Google accounts, open accounts.google.com/AddSession again in a new tab.");
console.log("Sites blocked on this network (e.g. Facebook, LinkedIn) need your VPN — or sign in from the phone app.");
console.log("Close the browser window when you're done.");
await new Promise((r) => ctx.on("close", r));
