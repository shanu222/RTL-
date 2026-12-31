// Used by the team to post to your Facebook Pages / Instagram from this PC (when Meta is reachable here).
//   node meta-publish.mjs <file> --to "Page name, other page" [--fb] [--ig] --caption "text"
// Page tokens come from your vault (Access → Meta API), passed in by the runner as META_PAGES.
import fs from "node:fs";
import path from "node:path";
import { metaPublish } from "./rb/meta.js";

const a = process.argv.slice(2), file = a[0];
const opt = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
const pages = JSON.parse(process.env.META_PAGES || "[]");
if (!file || !fs.existsSync(file)) { console.error("File not found."); process.exit(1); }
if (!pages.length) { console.error("Meta isn't connected — ask Shahnawaz to add the Meta token in the app (Access → Meta API)."); process.exit(1); }
const want = (opt("--to") || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
const chosen = want.length ? pages.filter((p) => want.some((w) => p.name.toLowerCase().includes(w) || p.ig?.username?.toLowerCase().includes(w))) : [];
if (!chosen.length) { console.error(`Say which page: ${pages.map((p) => `${p.name}${p.ig ? ` (@${p.ig.username})` : ""}`).join("; ")}`); process.exit(1); }
const fb = a.includes("--fb") || !a.includes("--ig"), ig = a.includes("--ig");
// A steady, human pace, so Meta doesn't see spam: at least 45 minutes between posts and at most 6 a day on one Page.
const LOG = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "meta-posts.json"), GAP = 45 * 60000, MAX = 6;
let done = []; try { done = JSON.parse(fs.readFileSync(LOG, "utf8")).filter((x) => Date.now() - x.at < 86400000); } catch {}
for (const p of chosen) { const l = done.filter((x) => x.page === p.id), last = Math.max(0, ...l.map((x) => x.at)); if (l.length >= MAX || Date.now() - last < GAP) { console.error(`WAIT: ${p.name} ${l.length >= MAX ? `already had ${MAX} posts in 24 hours` : `had a post ${Math.round((Date.now() - last) / 60000)} minutes ago`}. Posting too fast can get the account locked. Try again ${l.length >= MAX ? "tomorrow" : `in ${Math.ceil((GAP - (Date.now() - last)) / 60000)} minutes`}.`); process.exit(4); } }
const blob = new Blob([fs.readFileSync(file)], { type: /\.(mp4|mov|m4v|webm)$/i.test(file) ? "video/mp4" : "image/jpeg" });
try {
  const out = await metaPublish({ blob, name: path.basename(file), caption: opt("--caption") || "", targets: chosen.map((page) => ({ page, facebook: fb, instagram: ig })), onStep: (s) => console.log(s) });
  fs.writeFileSync(LOG, JSON.stringify([...done, ...chosen.map((p) => ({ page: p.id, at: Date.now() }))]));
  for (const o of out) console.log(`${o.ok ? "OK" : "FAILED"} ${o.text}`);
  process.exit(out.every((o) => o.ok) ? 0 : 2);
} catch (e) {
  console.error(/fetch failed|ENOTFOUND|ECONN|ETIMEDOUT/i.test(String(e.cause?.code || e.message)) ? "BLOCKED: Facebook can't be reached from this PC's network. Ask Shahnawaz to publish from his phone (Publish button in the app)." : e.message);
  process.exit(3);
}
