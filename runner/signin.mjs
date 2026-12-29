// Opens the runner's own browser (same profile the team uses) so you can sign in to your accounts once:
// all your Google accounts, Play Console, Meta Business Suite, Gmail, YouTube, Google Flow, Canva, SECP.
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
const pages = [
  "https://accounts.google.com/AddSession",
  "https://play.google.com/console",
  "https://business.facebook.com/",
  "https://labs.google/fx/tools/flow",
  "https://www.canva.com/login",
  "https://eservices.secp.gov.pk/",
];
const first = ctx.pages()[0] || await ctx.newPage();
await first.goto(pages[0]).catch(() => {});
for (const u of pages.slice(1)) { const p = await ctx.newPage(); p.goto(u).catch(() => {}); }
console.log("Sign in on each tab. For more Google accounts, open accounts.google.com/AddSession again.");
console.log("Close the browser window when you're done.");
await new Promise((r) => ctx.on("close", r));
