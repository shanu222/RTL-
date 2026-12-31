// Self-update: the runner compares its own code with the RTL repo on GitHub (shanu222/RTL-, runner/ folder) and,
// when something changed, downloads only the changed files, installs packages if package.json changed, and
// restarts itself in a new window — so whichever PC runs it always has the latest changes.
// Only code files are updated; config, saved sign-ins, memory and the apps registry on the PC are never touched.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, execSync } from "node:child_process";

const REPO = "shanu222/RTL-", BRANCH = "main";
const SKIP = /(^|\/)(node_modules|browser-profile|whatsapp-profile|company-memory|outputs|work)\/|\.local\.json$|config\.json$|\.bat$|\.cmd$/i;
const gitSha = (buf) => crypto.createHash("sha1").update(Buffer.concat([Buffer.from(`blob ${buf.length}\0`), buf])).digest("hex");

export async function checkForUpdate(here, log, token = "") {
  const r = await fetch(`https://api.github.com/repos/${REPO}/git/trees/${BRANCH}?recursive=1`, { headers: { "user-agent": "rtl-runner", ...(token ? { authorization: `Bearer ${token}` } : {}) } }).then((x) => (token && x.status === 401 ? fetch(x.url, { headers: { "user-agent": "rtl-runner" } }) : x)); // with his GitHub token GitHub allows many more checks
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  const tree = (await r.json()).tree || [];
  const changed = [];
  for (const t of tree) {
    if (t.type !== "blob" || !t.path.startsWith("runner/")) continue;
    const rel = t.path.slice("runner/".length);
    if (SKIP.test(rel)) continue;
    const local = path.join(here, rel);
    let sha = ""; try { sha = gitSha(fs.readFileSync(local)); } catch {}
    if (sha !== t.sha) changed.push(rel);
  }
  return { changed, version: (tree.find((t) => t.path === "runner/runner.mjs")?.sha || "").slice(0, 7) };
}

export async function applyUpdate(here, changed, log) {
  for (const rel of changed) {
    const r = await fetch(`https://raw.githubusercontent.com/${REPO}/${BRANCH}/runner/${rel.split("/").map(encodeURIComponent).join("/")}`);
    if (!r.ok) throw new Error(`download ${rel}: ${r.status}`);
    const buf = Buffer.from(await r.arrayBuffer()), out = path.join(here, rel);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out + ".new", buf); fs.renameSync(out + ".new", out);
    log(`  ⬇ updated ${rel}`);
  }
  if (changed.includes("package.json")) { log("  installing packages…"); execSync("npm install --no-audit --no-fund", { cwd: here, stdio: "inherit" }); }
}

// Start a fresh runner in a new window, then this one exits (its window closes or shows "press any key").
export function restart(here) {
  if (process.env.RTL_CLOUD === "1") { setTimeout(() => process.exit(0), 1500); return; } // the cloud server's service starts it again
  const args = process.argv.slice(2).filter((a) => a !== "--takeover");
  if (process.platform === "win32") spawn("cmd", ["/c", "start", "RTL Runner", "cmd", "/k", "node", "runner.mjs", ...args], { cwd: here, detached: true, stdio: "ignore" }).unref();
  else spawn(process.execPath, ["runner.mjs", ...args], { cwd: here, detached: true, stdio: "inherit" }).unref();
  setTimeout(() => process.exit(0), 1500);
}

export const localVersion = (here) => { try { return gitSha(fs.readFileSync(path.join(here, "runner.mjs"))).slice(0, 7); } catch { return ""; } };
