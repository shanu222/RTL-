// RTL Command Center — PC runner.
// Picks up the jobs you give the team in the phone app and does them on this PC with Claude (Agent SDK).
// Your secret code is typed once; it is then kept on this PC encrypted with Windows DPAPI (secret.dat) and the
// runner adds itself to Windows Startup. Delete secret.dat to make it ask again. Purchases, publishing,
// submitting, sending, deleting and force-pushing always wait for your yes in the phone app.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import readline from "node:readline";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";
import { query, tool, createSdkMcpServer } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";

// fileURLToPath handles Windows drive letters and spaces in folder names ("RTL Command Center").
const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONFIG = path.join(HERE, "config.json");
const WORK = process.env.RTL_WORK_DIR || path.join(os.homedir(), "RTL-Work");
const cfg = fs.existsSync(CONFIG) ? JSON.parse(fs.readFileSync(CONFIG, "utf8")) : {};

// One input reader for the whole run; the secret code is not echoed.
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
let muted = false;
const write = rl._writeToOutput?.bind(rl);
if (write) rl._writeToOutput = (s) => (muted && !/\r?\n/.test(s) ? rl.output.write("*") : write(s));
const lines = [], waiters = [];
rl.on("line", (l) => (waiters.length ? waiters.shift()(l) : lines.push(l)));
const ask = (q, hidden = false) => new Promise((resolve) => {
  process.stdout.write(q); muted = hidden;
  const done = (a) => { muted = false; if (hidden && !process.stdin.isTTY) process.stdout.write("\n"); resolve(a.trim()); };
  lines.length ? done(lines.shift()) : waiters.push(done);
});
const log = (...a) => console.log(new Date().toLocaleTimeString(), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

cfg.server ||= "https://rtl-production.up.railway.app";
// Moved to another PC or Windows account? The saved code and website sign-ins are locked to the old one,
// so set them aside (nothing is deleted) and start fresh here.
const HOST_ID = `${os.hostname()}/${os.userInfo().username}`;
if (cfg.host && cfg.host !== HOST_ID) {
  log(`New PC detected (was ${cfg.host}). Setting up fresh here.`);
  try { fs.unlinkSync(path.join(HERE, "secret.dat")); } catch {}
  const prof = path.join(HERE, "browser-profile");
  if (fs.existsSync(prof)) try { fs.renameSync(prof, path.join(HERE, `browser-profile-old-${cfg.host.replace(/[^\w-]+/g, "_")}`)); } catch {}
}
cfg.runnerId ||= crypto.randomUUID();
if (cfg.host !== HOST_ID) cfg.runnerId = crypto.randomUUID();
if (!cfg.user) { cfg.user = await ask("Record Book username: "); }
fs.writeFileSync(CONFIG, JSON.stringify({ server: cfg.server, user: cfg.user, host: HOST_ID, runnerId: cfg.runnerId, googleAccounts: cfg.googleAccounts || [] }, null, 2));
// Remember the Google accounts listed on the Connect page, so "Sign in to websites" opens a sign-in tab for each.
function rememberGoogleAccounts() {
  try { const list = (book?.settings?.commandCenter?.googleAccounts || []).filter(Boolean);
    const cur = JSON.parse(fs.readFileSync(CONFIG, "utf8"));
    if (JSON.stringify(cur.googleAccounts || []) !== JSON.stringify(list)) fs.writeFileSync(CONFIG, JSON.stringify({ ...cur, googleAccounts: list }, null, 2)); } catch {}
}
const TAKEOVER = process.argv.includes("--takeover");
// Cloud runner (Google Cloud server): only works while no PC runner is on; switches its server off when the PC is back.
const IS_CLOUD = process.env.RTL_CLOUD === "1";
globalThis.RTL_API_BASE = cfg.server;

const vault = await import("./rb/vault.js");
const { uploadFile, downloadFile } = await import("./rb/files.js");
const { blankRecord } = await import("./rb/schema.js");
const { agentOfJob, teamWith } = await import("./rb/team.js");

// Remember the secret code on this PC (Windows DPAPI: only this Windows user account can read it back),
// so the runner can start by itself when the PC turns on and re-unlock after the 8-hour server session.
const SECRET = path.join(HERE, "secret.dat");
const STARTUP = process.env.APPDATA && path.join(process.env.APPDATA, "Microsoft", "Windows", "Start Menu", "Programs", "Startup", "RTL Runner.cmd");
const isWin = process.platform === "win32";
async function ps(script, input = "") {
  const { spawnSync } = await import("node:child_process");
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script],
    { input, encoding: "utf8", env: { ...process.env, RTL_SECRET_FILE: SECRET } });
  if (r.status !== 0) throw new Error((r.stderr || "PowerShell failed").trim());
  return r.stdout.trim();
}
const saveSecret = (pw) => ps("$p=[Console]::In.ReadLine(); ConvertTo-SecureString $p -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -Path $env:RTL_SECRET_FILE -Encoding ascii", pw + "\n");
const loadSecret = () => ps("$s=ConvertTo-SecureString (Get-Content -Path $env:RTL_SECRET_FILE -Raw).Trim(); [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))");
function addToStartup() {
  if (!STARTUP) return;
  fs.writeFileSync(STARTUP, `@echo off\r\ncd /d "${HERE}"\r\nstart "RTL Command Center - Runner" /min cmd /k node runner.mjs\r\n`);
}

// Watchdog: a Windows scheduled task checks every 5 minutes that the runner is running and starts it again if
// it crashed or its window was closed. "Stop RTL Runner.bat" turns the watchdog off and stops the runner on purpose.
function setupWatchdog() {
  if (process.platform !== "win32") return;
  try {
    const wd = path.join(HERE, "watchdog.cmd"), stop = path.join(HERE, "Stop RTL Runner.bat");
    const wdText = `@echo off\r\ncd /d "${HERE}"\r\npowershell -NoProfile -Command "if (Get-CimInstance Win32_Process -Filter \\"Name='node.exe'\\" | Where-Object { $_.CommandLine -match 'runner\\.mjs' }) { exit 0 } else { exit 1 }"\r\nif errorlevel 1 start "RTL Command Center - Runner" /min cmd /k node runner.mjs\r\n`;
    const stopText = `@echo off\r\necho Stopping the RTL runner and its watchdog...\r\nschtasks /Change /TN "RTL Runner Watchdog" /DISABLE >nul 2>&1\r\npowershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"Name='node.exe'\\" | Where-Object { $_.CommandLine -match 'runner\\.mjs' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"\r\necho Stopped. Run START HERE.bat to start it again (that also turns the watchdog back on).\r\npause\r\n`;
    if (!fs.existsSync(wd) || fs.readFileSync(wd, "utf8") !== wdText) fs.writeFileSync(wd, wdText);
    if (!fs.existsSync(stop) || fs.readFileSync(stop, "utf8") !== stopText) fs.writeFileSync(stop, stopText);
    const vbs = path.join(HERE, "watchdog.vbs"), vbsText = `CreateObject("WScript.Shell").Run """${wd}""", 0, False\r\n`; // runs the check without flashing a window
    if (!fs.existsSync(vbs) || fs.readFileSync(vbs, "utf8") !== vbsText) fs.writeFileSync(vbs, vbsText);
    execSync(`schtasks /Create /F /SC MINUTE /MO 5 /TN "RTL Runner Watchdog" /TR "wscript.exe \\"${vbs}\\""`, { stdio: "ignore" });
    log("🛡 Watchdog on: if this window closes or crashes, the runner starts again within 5 minutes. (Stop on purpose: Stop RTL Runner.bat)");
  } catch (e) { log("⚠ watchdog:", e.message.slice(0, 160)); }
}

let book;
async function unlock() {
  if (process.env.RTL_SECRET) {
    try { book = await vault.unlock({ user: cfg.user, password: process.env.RTL_SECRET, totp: "" }); log("Unlocked (cloud). Waiting for work…"); return; }
    catch (e) { log("Couldn't unlock with the saved code:", e.message || e, "— run the cloud setup again."); await new Promise((r) => setTimeout(r, 60000)); process.exit(1); }
  }
  if (isWin && fs.existsSync(SECRET)) {
    try {
      book = await vault.unlock({ user: cfg.user, password: await loadSecret(), totp: "" });
      log("Unlocked with the code saved on this PC. Waiting for jobs from the phone app…");
      return;
    } catch (e) {
      log("Saved code didn't work (" + (e.message || e) + ") — please type it again.");
      try { fs.unlinkSync(SECRET); } catch {}
    }
  }
  let password, totp;
  for (;;) {
    password = await ask("Secret code: ", true);
    totp = await ask("2FA code (press Enter if not turned on): ");
    try { book = await vault.unlock({ user: cfg.user, password, totp }); break; }
    catch (e) {
      log(`Couldn't unlock as "${cfg.user}": ${e.message || e}`);
      const u = (await ask(`Record Book username (press Enter to keep "${cfg.user}"): `)).trim();
      if (u) { cfg.user = u; fs.writeFileSync(CONFIG, JSON.stringify({ ...JSON.parse(fs.readFileSync(CONFIG, "utf8")), user: u }, null, 2)); }
    }
  }
  if (isWin && !totp) {
    try {
      await saveSecret(password); addToStartup();
      log("Code saved on this PC (encrypted to your Windows account). The runner will now start by itself when the PC turns on.");
    } catch (e) { log("Couldn't save the code on this PC:", e.message); }
  }
  log("Unlocked. Waiting for jobs from the phone app… (keep this window open; close it to stop)");
}
await unlock();
setupWatchdog();

// Read-modify-write on the newest copy of the vault, retrying if the phone saved in between.
async function mutate(fn) {
  for (let i = 0; i < 5; i++) {
    try { book = await vault.reload(); fn(book); await vault.save(book); return book; }
    catch (e) {
      if (e.status === 409) { await sleep(800); continue; }
      if (e.status === 401) { log("Session ended — unlock again."); await unlock(); continue; }
      throw e;
    }
  }
  throw new Error("Could not save to the vault (busy).");
}
const cc = () => (book.settings.commandCenter ||= {});
const job = (id) => (cc().queue || []).find((q) => q.id === id);
const { makeMemory } = await import("./memory.mjs");
const memory = makeMemory(HERE, (k) => cc()[k]);
const { makeApps } = await import("./apps.mjs");
const updater = await import("./updater.mjs");
const STARTED = new Date().toISOString();
let updateNote = "", lastUpdateCheck = 0;
// Self-update when idle: every 30 minutes, or right away when asked from the app.
async function maybeUpdate() {
  const req = cc().runnerUpdateRequest, asked = req && req > STARTED && req > (cc().runner?.updateCheckedAt || "");
  if (!asked && (cc().autoUpdate === false || Date.now() - lastUpdateCheck < 30 * 60000)) return;
  if (running.size || login?.alive || healthRunning) return;
  lastUpdateCheck = Date.now();
  try {
    const { changed } = await updater.checkForUpdate(HERE, log);
    if (!changed.length) { updateNote = `Up to date (checked ${new Date().toLocaleTimeString()})`; await beat(); return; }
    log(`⬆ Update found (${changed.length} file${changed.length > 1 ? "s" : ""}) — updating and restarting…`);
    updateNote = `Updating ${changed.length} file(s)…`; await beat();
    await saveTeamData(true);
    await updater.applyUpdate(HERE, changed, log);
    updateNote = `Updated ${new Date().toLocaleString()} — restarting`; await beat();
    updater.restart(HERE);
    await sleep(60000);
  } catch (e) { updateNote = `Update check failed: ${e.message.slice(0, 120)}`; log("⚠ update:", e.message); await beat().catch(() => {}); }
}
const apps = makeApps(HERE);
const syncApps = () => mutate((b) => { b.settings.commandCenter.apps = apps.summary(); }).catch(() => {});
syncApps();
log(`🧠 Company memory: ${memory.where()} — a copy is kept in the Record Book, so any PC running the runner has it.`);
const patchJob = (id, p) => mutate((b) => { const q = (b.settings.commandCenter?.queue || []).find((x) => x.id === id); if (q) Object.assign(q, p, { updatedAt: new Date().toISOString() }); });

// Ask you in the phone app and wait for the answer.
const waitingAsk = new Set(); // jobs this runner is waiting on right now
async function askOwner(id, question) {
  waitingAsk.add(id);
  try { return await askOwnerWait(id, question); } finally { waitingAsk.delete(id); }
}
async function askOwnerWait(id, question) {
  await patchJob(id, { status: "Needs your yes", question, approval: null });
  log(`  ⏸ waiting for your yes: ${question}`);
  for (let i = 0; i < 8640; i++) {
    await sleep(10000);
    try { book = await vault.reload(); } catch { continue; }
    const q = job(id);
    if (!q) return false;
    if (q.stopRequest || q.change) return false;
    if (q.approval?.answer) { await patchJob(id, { status: "Running", question: null }); return q.approval.answer === "yes"; }
  }
  return false;
}

const RISKY = /\b(domains?\s+buy|buy\b|purchase|npm\s+publish|git\s+push\s+.*--force|push\s+-f\b|gh\s+repo\s+(delete|edit\s+.*visibility)|vercel\s+(remove|rm|domains\s+rm)|railway\s+(down|delete)|rm\s+-rf\s+[\/~]|Remove-Item\s+.*-Recurse|format\s+[a-z]:|DROP\s+TABLE|DELETE\s+FROM)\b/i;

// Tokens already saved in the Record Book (Sync page / Access page) are handed to the tools for this job only.
function toolEnv() {
  const s = book.settings.sync || {}, c = cc(), e = {};
  if (s.github?.token) { e.GH_TOKEN = s.github.token; e.GITHUB_TOKEN = s.github.token; }
  if (s.vercel?.token) e.VERCEL_TOKEN = s.vercel.token;
  if (s.railway?.token) e.RAILWAY_API_TOKEN = s.railway.token;
  if (s.cloudflare?.token) { e.CLOUDFLARE_API_TOKEN = s.cloudflare.token; if (s.cloudflare.accountId) e.CLOUDFLARE_ACCOUNT_ID = s.cloudflare.accountId; }
  if (c.namecheap?.apiKey) { e.NAMECHEAP_API_USER = c.namecheap.user; e.NAMECHEAP_API_KEY = c.namecheap.apiKey; }
  if (c.resend?.apiKey) e.RESEND_API_KEY = c.resend.apiKey;
  if (c.meta?.pages?.length) e.META_PAGES = JSON.stringify(c.meta.pages);
  // Google service account (from the Record Book's Sync page) for direct API access: Play Console, Search Console, GA4.
  if (s.google?.serviceAccountJson) {
    try { const f = path.join(os.tmpdir(), "rtl-google-sa.json"); fs.writeFileSync(f, s.google.serviceAccountJson, { mode: 0o600 }); e.GOOGLE_APPLICATION_CREDENTIALS = f; } catch {}
  }
  if (c.companyMail?.url) { e.COMPANY_MAIL = c.companyMail.address || ""; e.COMPANY_WEBMAIL = c.companyMail.url; }
  if ((c.youtubeChannels || []).length) e.YOUTUBE_CHANNELS = c.youtubeChannels.join(" | ");
  return e;
}

function rulesFor(agent, q) {
  return `You are ${agent.name}, the ${agent.role} in the RTL Command Center team of Resilience Technologies Labs (owner: Shahnawaz, Islamabad).
You only do ${agent.role} work.${agent.can ? ` What you can do: ${agent.can}.` : ""}${agent.lead ? " You are a lead: plan the project, split it into parts for the specialists (frontend, backend, database, login, deployment, Android, UI, AdMob, publisher, script, prompt, generator, voice, editor) and do those parts yourself in order, step by step." : ""}
Your standard process: ${agent.steps.map((s, i) => `${i + 1}) ${s}`).join(" ")}
Rules you must follow:
- Work only inside this job folder and in the repos/projects this job is about. Tokens are in the environment: GH_TOKEN (GitHub), VERCEL_TOKEN, RAILWAY_API_TOKEN, CLOUDFLARE_API_TOKEN, NAMECHEAP_API_USER/KEY, RESEND_API_KEY (when set).
- To find a project's repo, hosting and links, or code Shahnawaz uploaded (zips), use the find_project and get_project_file tools first. Clone repos with gh into this job folder. Use gh / vercel / railway CLIs or their HTTP APIs with these. Never print them.
- For websites (Play Console, Meta Business Suite, Gmail, SECP, Canva, Google Flow and other Google tools) use the browser tools; Shahnawaz signs in there himself (with "Sign in to websites" on the PC). If a site needs a sign-in, ask_owner to sign in on the PC and wait.
- Posting to Facebook Pages / Instagram: use Meta's official API with the runner's script — node "${path.join(HERE, "meta-publish.mjs")}" <file> --to "<page or @instagram>" [--fb] [--ig] --caption "<text>". Always ask_owner first ("Publish this video to … now?"). If it says BLOCKED, the PC's network blocks Meta: tell him to tap 📣 Publish on the file in the app — it posts from his phone.
- If a website (Facebook, Instagram…) can't be reached from this PC's network, don't try to get around the block. Finish the file, put it in ./outputs with a ready caption in a .txt next to it, and tell him: he can post it from his phone with "Post / share" in the app.
- Google accounts: Shahnawaz has signed several of his own Google accounts into this browser${(cc().googleAccounts || []).length ? ` (${cc().googleAccounts.join(", ")})` : ""}. When the job names an account, switch to exactly that account with Google's account chooser (or ?authuser=<email>) and use only it; if none is named, use the first one and say which. Never hop between accounts to get around a tool's usage limits — if an account runs out of credits, stop and tell him.
- BEFORE any purchase or payment, publishing or posting anything public, submitting to Google Play, sending an email or message, deleting a repo/project/data, making a repo private/public, or force-pushing: call the ask_owner tool with a clear one-line question (include prices). Do it only if the answer is yes.
- Never change things that can break a live website or a Play app unless the job asks for it; test builds before pushing.
- Never print or commit secrets. Keep keys in Vercel/Railway variables.
- Put every file Shahnawaz should receive (videos, images, documents) into the folder ./outputs — they appear in his phone app, where he can download them.
- Before uploading a finished file anywhere else (Google Drive, Cloudflare, YouTube, Instagram, Facebook or any social account), call ask_owner with a yes/no question naming the place, e.g. "The 10-second video is ready (in the app). Upload it to Google Drive too?" Ask one place at a time.${cc().flowAccount ? `
- For Google Flow use the Google account ${cc().flowAccount} unless the job names another one.` : ""}
- Tools on this PC: if gh, vercel or railway is not installed, use "npx -y vercel@latest … --token $VERCEL_TOKEN", "npx -y @railway/cli@latest …" (RAILWAY_API_TOKEN is set) and the GitHub REST API with GH_TOKEN. Check that a tool works before relying on it.
- New web app: plan it, build it (React + Vite frontend; Node/Express backend only if it really needs one), test the build, create a NEW PRIVATE GitHub repo under shanu222 (gh repo create shanu222/<name> --private, or the REST API), push, deploy the frontend to Vercel (link the repo, set variables), deploy the backend to Railway if there is one and connect them (API URL / CORS variables). Report the live link and the repo. Never make a repo public.
- EVERY new app or web app you build: (1) a NEW PRIVATE GitHub repo under shanu222 with the code — never commit keystores, passwords, .env or other secrets (put them in .gitignore); (2) a project folder on this PC, D:\\RTL-Apps\\<App name>, holding the source, and for Android apps the signing key (.jks) made for this app, a "signing-notes.txt" with the keystore/key alias and passwords, the release AAB and APK and store assets; plus a "secrets.txt" with the app's env values/keys (no personal passwords). (3) Zip that folder without node_modules / build caches and call save_to_record_book (project name, the zip, kind, repo, web/backend links, package id) — and again with the new zip after every new release, so the Record Book always has the latest project, key and secrets. Then add it to the apps registry with apps_update.
- Vercel and Railway: you have full account access with VERCEL_TOKEN and RAILWAY_API_TOKEN — create projects, link GitHub repos, set or change environment variables, redeploy, read logs and fix build errors. Ask first before deleting a project or service, or changing a live domain.
- Analytics and data: get numbers straight from the source, not through other apps — Google service account at GOOGLE_APPLICATION_CREDENTIALS for the Play Developer API, Search Console API and GA4 Data API (if a property refuses, tell him to add the service account email as a user there); AdMob, YouTube Studio and anything else through the signed-in Google accounts in the browser; Vercel Analytics with VERCEL_TOKEN. Digital Performance 360 and Growth Desk are his own dashboards (find_project gives their links) — use them to cross-check.
- YouTube: channels he has listed are in YOUTUBE_CHANNELS. Upload through YouTube Studio in the browser with the matching Google account; ask before publishing.
- Company email (COMPANY_MAIL, webmail at COMPANY_WEBMAIL): open the webmail in the browser (already signed in), read and draft; send only after his yes. Personal Gmail is separate.
- Canva: use canva.com in the browser (already signed in); design, then download the file into ./outputs.
- Video: generate clips in Google Flow (or the tool named) in the browser with the chosen Google account, download them, edit with ffmpeg if needed, put the final file in ./outputs.
- Social media accounts: posting, comments, messages and insights for Facebook Pages and Instagram go through the Meta API (META_PAGES has the Page tokens; Graph API v21.0). YouTube (Studio), TikTok and LinkedIn (the RTL company page — he is admin): use their sites in the browser, already signed in.
- Documents (business plans, proposals, letters, reports): write them properly as .docx (or .pdf / .pptx when asked) into ./outputs, using real facts about RTL from the Record Book (find_project) and what Shahnawaz said; never invent numbers — mark assumptions clearly.
- RTL apps: the project files (zips with source, signing key and release AABs) are uploaded in the RTL Record Book — find_project + get_project_file are the first place to get them; this PC's folders are the fallback. apps_list gives each app's REAL project folder (the one matching the live Play version), its signing key and the live version. To change an app: work on that project (or its repo), make the change, raise versionCode above the live one, build the signed AAB (and an APK for testing) with that app's own key — the passwords are in the signingNotes file; read them there, never print or copy them — and put the AAB/APK in ./outputs. Never use an old project copy or a new key.
- Publishing to Google Play: only after ask_owner ("Publish <app> <version> to the <track> track?"). Upload with the Play Developer API (service account at GOOGLE_APPLICATION_CREDENTIALS: edits.insert → bundles.upload → tracks.update → edits.commit) or in Play Console in the browser. Then update the app's liveVersion with apps_update.
- Admin panels: for an app's data (users, content, settings, orders…) use app_admin — never open the admin page in the browser if its API is connected. Ask_owner before deleting anything or changes that affect many users. If an app's admin API isn't in the registry yet, read its backend code to find it and save it with apps_update.
- Colleagues may be working at the same time as you, each in their own browser window — don't close other windows, and don't change something a running colleague is working on.
- The team works together: recent work by your colleagues is listed below. If this job builds on one of them, use their result and files (files of the job you continue are in ./inputs). If part of the job belongs to a colleague, do your part and say in the report who should do the next step.
Working right now / waiting (your colleagues — know who does what, don't duplicate their work):
${(cc().queue || []).filter((x) => x.id !== q.id && /Running|Waiting|Needs your yes/.test(x.status)).slice(0, 10).map((x) => { const a = agentOfJob(x, cc().customAgents || []); return `- ${a?.name} (${a?.role}) — ${x.status}: ${String(x.text).slice(0, 120)}`; }).join("\n") || "- nobody else"}
${(() => { const mine = Object.entries(cc().appOwners || {}).filter(([, id]) => id === agent.id).map(([n]) => n); return mine.length ? `You are the assigned manager of these apps (their admin panel, data, updates and reports): ${mine.join(", ")}. Use app_admin for their admin work.\n` : ""; })()}App managers in the team: ${Object.entries(cc().appOwners || {}).map(([n, id]) => `${n} → ${teamWith(cc().customAgents || []).find((a) => a.id === id)?.name || id}`).join("; ") || "none assigned yet"}
What you have learned from earlier work (your memory — follow it):
${memory.member(agent.id) || "- nothing yet"}
What the whole company has learned:
${memory.company() || "- nothing yet"}
- Before starting, use search_memory for anything that may have been done or discussed before (project names, accounts, earlier decisions). Use remember for lasting facts you discover.
- At the end, write ./lessons.md with 1–4 short lines: what you learned that will make the next similar task faster or better (Shahnawaz's preferences, how an app or admin works, what failed and why). No secrets.
Recent team work:
${(cc().queue || []).filter((x) => x.id !== q.id && x.status === "Done").slice(0, 8).map((x) => { const a = agentOfJob(x, cc().customAgents || []); return `- ${a?.name} (${a?.role}): ${String(x.text).slice(0, 120)} → ${String(x.result || "").slice(0, 200)}${x.outputs?.length ? ` [files: ${x.outputs.map((o) => o.name).join(", ")}]` : ""}`; }).join("\n") || "- none yet"}
- Finish with a short, friendly 2–4 sentence report: what you did, links, and anything he must do himself.
Job${q.sendTo ? ` (he wants the result sent to ${q.sendTo}; if you cannot send it, put it in ./outputs and say so)` : ""}: ${q.text}`;
}

// Claude access: your Claude plan (Pro/Max) via the Claude Code login on this PC — no extra bill —
// or, only if this PC is not logged in, an API key saved in the app's Settings (pay per use).
const planLoggedIn = () => !!process.env.CLAUDE_CODE_OAUTH_TOKEN ||
  fs.existsSync(path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), ".credentials.json"));
// The phone app's Settings choose which one to use: "plan", "api", or "auto" (plan first, API key as backup).
function claudeEnv() {
  const env = { ...process.env, ...toolEnv() }, want = cc().claudeMode || "auto";
  const plan = () => { delete env.ANTHROPIC_API_KEY; return { env, mode: "plan" }; };
  const api = () => { env.ANTHROPIC_API_KEY = cc().anthropicKey; return { env, mode: "api" }; };
  if (want === "api") return cc().anthropicKey ? api() : { error: "You chose \"API key\" but no API key is saved. Add it in the app's Settings." };
  if (want === "plan") return plan();
  // auto: the plan login on this PC first; the API key only if there is no plan login and a key is saved.
  return !planLoggedIn() && cc().anthropicKey ? api() : plan();
}

async function runJob(q, slot = 0) {
  const agent = agentOfJob(q, cc().customAgents || []);
  const ce = claudeEnv();
  if (ce.error) { await patchJob(q.id, { status: "Failed", result: ce.error }); return; }
  log(`  using ${ce.mode === "plan" ? "Claude Code (your plan)" : "API key (pay per use)"}`);
  // A changed task carries on in the same folder (cloned repos and half-made files are still there).
  const dir = q.reuseDir && fs.existsSync(q.reuseDir) ? q.reuseDir : path.join(WORK, `${new Date().toISOString().slice(0, 10)}-${agent.id}-${q.id.slice(0, 6)}`);
  fs.mkdirSync(path.join(dir, "outputs"), { recursive: true });
  await patchJob(q.id, { status: "Running", startedAt: new Date().toISOString(), workDir: dir, progress: "Starting" });
  log(`▶ ${agent.name} (${agent.role}): ${q.text}`);
  // Continuing a colleague's job: their files come into ./inputs and their result goes into the job text.
  const prev = q.continues && (cc().queue || []).find((x) => x.id === q.continues);
  if (prev) { q = { ...q, text: `${q.text}\n(This continues ${agentOfJob(prev, cc().customAgents || [])?.name}'s job "${prev.text}". Their result: ${String(prev.result || "").slice(0, 800)})`, files: [...(q.files || []), ...(prev.outputs || [])] }; }
  for (const f of q.files || []) {
    try { const blob = await downloadFile(f); fs.mkdirSync(path.join(dir, "inputs"), { recursive: true }); fs.writeFileSync(path.join(dir, "inputs", f.name), Buffer.from(await blob.arrayBuffer())); }
    catch (e) { log(`  could not get ${f.name}: ${e.message}`); }
  }
  const owner = createSdkMcpServer({ name: "owner", version: "1.0.0", tools: [
    tool("ask_owner", "Ask Shahnawaz for a yes/no decision in his phone app and wait for the answer.", { question: z.string() },
      async ({ question }) => ({ content: [{ type: "text", text: (await askOwner(q.id, question)) ? "YES — approved by Shahnawaz." : "NO — declined. Do not do it." }] })),
    // His projects as recorded in the RTL Record Book: repo, hosting, links, and the files he uploaded there
    // (e.g. zipped app code). No passwords or secrets are returned.
    tool("find_project", "Look up one of Shahnawaz's projects in the RTL Record Book by name (or part of it; \"*\" lists every project): repo, Vercel/Railway/Play links, and the files he uploaded for it.", { name: z.string() },
      async ({ name }) => {
        const n = name.toLowerCase().replace("*", ""), recs = (book.records || []).filter((r) => `${r.name} ${r.repo?.url || ""}`.toLowerCase().includes(n)).slice(0, n ? 5 : 200);
        if (!recs.length) return { content: [{ type: "text", text: `No project matching "${name}". Projects: ${(book.records || []).map((r) => r.name).slice(0, 80).join(", ")}` }] };
        const info = recs.map((r) => ({ name: r.name, kind: r.kind, status: r.status, repo: r.repo?.url, frontend: r.frontend?.url, frontendHost: r.frontend?.host,
          backend: r.backend?.url, backendHost: r.backend?.host, vercel: (r.sync?.vercel || []).map((v) => v.name), railway: (r.sync?.railway || []).map((v) => v.name),
          play: r.sync?.play?.name || undefined,
          files: (r.attachments || []).map((f) => ({ id: f.id, name: f.name, size: f.size })) }));
        return { content: [{ type: "text", text: JSON.stringify(info, null, 1) }] };
      }),
    tool("search_memory", "Search the company memory (all earlier chats with Shahnawaz, every finished task and its result, and lessons the team learned) for words. Use it before starting anything that may have been done or discussed before.", { query: z.string() },
      async ({ query }) => { const h = memory.search(query); return { content: [{ type: "text", text: h.length ? h.join("\n") : "Nothing found in the company memory." }] }; }),
    tool("remember", "Save one lasting fact or lesson to your memory and the company memory (e.g. Shahnawaz's preference, how an app's admin works, an account detail). Never save passwords or keys.", { note: z.string() },
      async ({ note }) => { memory.note(agent.id, note.slice(0, 600)); return { content: [{ type: "text", text: "Saved." }] }; }),
    tool("apps_list", "The RTL apps registry on this PC: every Play app and web app with its real project folder, signing key file, live Google Play version, web link, admin panel link and admin API (endpoints).", {},
      async () => ({ content: [{ type: "text", text: JSON.stringify(apps.list(), null, 1).slice(0, 30000) || "[] — empty: nobody has scanned the apps yet." }] })),
    tool("apps_update", "Add or update one app in the RTL apps registry. patch is JSON with any of: kind (play|web), package, liveVersion (e.g. \"1.0.3 (code 7)\"), projectDir, keystore, signingNotes (path of the file where the key passwords are written — never the passwords), aab, repo, webUrl, adminUrl, adminApi {base, auth: login|token|none, loginPath, userField, passField, tokenField, tokenHeader, endpoints:[{method,path,what}]}.", { name: z.string(), patch: z.string() },
      async ({ name, patch }) => { let p; try { p = JSON.parse(patch); } catch { return { content: [{ type: "text", text: "patch must be JSON." }] }; } apps.update(name, p); await syncApps(); return { content: [{ type: "text", text: "Saved." }] }; }),
    tool("app_admin", "Use an RTL app's admin panel directly through its API (no browser): read or change its data. method GET/POST/PUT/PATCH/DELETE, path from the app's adminApi endpoints, body as JSON text.", { app: z.string(), method: z.string(), path: z.string(), body: z.string().optional() },
      async ({ app, method, path: p, body }) => {
        const m = method.toUpperCase(), a = apps.find(app);
        if (m === "DELETE" || /bulk|all|reset|wipe/i.test(p)) { if (!(await askOwner(q.id, `${agent.name} wants to ${m} ${p} in ${a?.name || app}'s admin. OK?`))) return { content: [{ type: "text", text: "Declined by Shahnawaz." }] }; }
        try { const login = (cc().adminLogins || {})[a?.name || app]; return { content: [{ type: "text", text: await apps.call(app, m, p, body ? JSON.parse(body) : undefined, login) }] }; }
        catch (e) { return { content: [{ type: "text", text: `Error: ${e.message}` }] }; }
      }),
    tool("save_to_record_book", "Save a project into the RTL Record Book (encrypted): uploads one file (e.g. the zipped project folder with source, signing key, key passwords note, release AAB/APK, store assets) to the project's record — creating the record if it doesn't exist — and fills in its details. Replaces an older file with the same name.", {
        project: z.string(), filePath: z.string().optional(), kind: z.string().optional(), repo: z.string().optional(), webUrl: z.string().optional(), backendUrl: z.string().optional(), packageId: z.string().optional(), summary: z.string().optional() },
      async (a) => {
        let meta = null;
        if (a.filePath) {
          const fp = path.isAbsolute(a.filePath) ? a.filePath : path.join(dir, a.filePath);
          if (!fs.existsSync(fp)) return { content: [{ type: "text", text: `No file at ${fp}.` }] };
          if (fs.statSync(fp).size > 1.9e9) return { content: [{ type: "text", text: "File is over 1.9 GB — leave out node_modules / build folders and zip again." }] };
          meta = await uploadFile(new File([fs.readFileSync(fp)], path.basename(fp)));
        }
        await mutate((b) => {
          const n = a.project.toLowerCase();
          let r = (b.records ||= []).find((x) => x.name.toLowerCase() === n);
          if (!r) { r = { ...blankRecord(), name: a.project, kind: a.kind || "Web app", status: "Draft" }; b.records.push(r); }
          if (a.kind) r.kind = a.kind; if (a.summary) r.summary = a.summary;
          if (a.repo) r.repo = { ...r.repo, url: a.repo, visibility: "Private" };
          if (a.webUrl) r.frontend = { ...r.frontend, url: a.webUrl };
          if (a.backendUrl) r.backend = { ...r.backend, has: true, url: a.backendUrl };
          if (a.packageId) r.android = { ...r.android, packageId: a.packageId };
          if (meta) r.attachments = [...(r.attachments || []).filter((f) => f.name !== meta.name), meta];
          r.updatedAt = new Date().toISOString();
        });
        return { content: [{ type: "text", text: `Saved to the Record Book under "${a.project}"${meta ? ` (file ${meta.name})` : ""}.` }] };
      }),
    tool("get_project_file", "Download a file Shahnawaz uploaded to a project in the RTL Record Book (decrypted) into ./inputs, or into saveTo (an absolute folder on this PC, e.g. D:\\RTL-Apps\\Spendly). Use the file id from find_project.", { fileId: z.string(), saveTo: z.string().optional() },
      async ({ fileId, saveTo }) => {
        const f = (book.records || []).flatMap((r) => r.attachments || []).find((x) => x.id === fileId);
        if (!f) return { content: [{ type: "text", text: "No file with that id." }] };
        const to = saveTo && path.isAbsolute(saveTo) ? saveTo : path.join(dir, "inputs");
        const blob = await downloadFile(f); fs.mkdirSync(to, { recursive: true });
        const out = path.join(to, f.name); fs.writeFileSync(out, Buffer.from(await blob.arrayBuffer()));
        return { content: [{ type: "text", text: `Saved to ${out} (${f.size} bytes). If it is a .zip, unzip it before working.` }] };
      }),
  ] });
  let lastProgress = 0, result = "", cost = 0;
  const said = [], ac = new AbortController(); controllers.set(q.id, ac);
  try {
    for await (const m of query({ prompt: rulesFor(agent, q), options: {
      cwd: dir, abortController: ac, maxTurns: 120, ...(ce.mode === "api" ? { maxBudgetUsd: Number(cc().jobBudgetUsd || 5) } : {}),
      systemPrompt: { type: "preset", preset: "claude_code", append: `RTL team member: ${agent.role}. Inputs (if any) are in ./inputs.` },
      permissionMode: "acceptEdits",
      env: ce.env,
      mcpServers: { owner, ...(cc().useBrowser !== false ? { playwright: { command: "npx", args: ["-y", "@playwright/mcp@latest", ...browserArgs(slot)] } } : {}) },
      canUseTool: async (name, input) => {
        if (name === "Bash" && RISKY.test(String(input.command || ""))) {
          const ok = await askOwner(q.id, `${agent.name} wants to run: ${String(input.command).slice(0, 160)}`);
          return ok ? { behavior: "allow", updatedInput: input } : { behavior: "deny", message: "Shahnawaz declined." };
        }
        return { behavior: "allow", updatedInput: input };
      },
    } })) {
      if (m.type === "assistant") {
        const t = (m.message?.content || []).filter((c) => c.type === "text").map((c) => c.text).join(" ").trim();
        if (t) { said.push(t); if (said.length > 12) said.shift(); }
        if (t && Date.now() - lastProgress > 60000) { lastProgress = Date.now(); await patchJob(q.id, { progress: t.slice(0, 200) }).catch(() => {}); }
      }
      if (m.type === "result") { result = m.subtype === "success" ? m.result : `Stopped: ${m.subtype}`; cost = m.total_cost_usd || 0; }
    }
    const outs = await uploadOutputs(dir);
    if (AUTH_ERR.test(result) && result.length < 300) throw new Error(`auth: ${result}`);
    const status = result.startsWith("Stopped") ? "Failed" : "Done";
    await patchJob(q.id, { status, result: result.slice(0, 1500), costUsd: Math.round(cost * 100) / 100, claudeMode: ce.mode, outputs: outs, progress: null, finishedAt: new Date().toISOString() });
    let lessons = ""; try { lessons = fs.readFileSync(path.join(dir, "lessons.md"), "utf8"); fs.rmSync(path.join(dir, "lessons.md")); } catch {}
    memory.job(agent, q, status, result, lessons);
    syncApps();
    log(`✔ ${agent.name} finished ($${cost.toFixed(2)}): ${result.slice(0, 160)}`);
  } catch (e) {
    if (ac.signal.aborted) { await stopped(q, agent, dir, said); return; }
    const msg = AUTH_ERR.test(e.message) || /^auth: /.test(e.message) ? `Claude is not logged in on the PC. Double-click "Log in to Claude.bat" in the PC Runner folder, then send the job again. (${e.message.slice(0, 200)})` : e.message.slice(0, 500);
    await patchJob(q.id, { status: "Failed", result: msg, progress: null });
    log(`✖ ${agent.name}: ${e.message}`);
    memory.job(agent, q, "Failed", msg, "");
  } finally { controllers.delete(q.id); }
}

async function uploadOutputs(dir) {
  const outs = [];
  for (const name of fs.readdirSync(path.join(dir, "outputs"))) {
    const p = path.join(dir, "outputs", name);
    if (!fs.statSync(p).isFile()) continue;
    try { outs.push(await uploadFile(new File([fs.readFileSync(p)], name))); } catch (e) { log(`  could not upload ${name}: ${e.message}`); }
  }
  return outs;
}

// ── Stop or change a running task ───────────────────────────────────────────────────────────────
// The app (tap or voice) sets stopRequest, or change = new instructions. The job is stopped at once; what was
// done so far is reported, files made so far are delivered, and a changed task carries on with the new
// instructions in the same folder, without redoing finished steps.
const controllers = new Map(); // job id → AbortController
async function stopped(q, agent, dir, said) {
  const fresh = job(q.id) || q, change = fresh.change;
  const soFar = said.slice(-4).join("\n").slice(-1200) || "It had only just started.";
  const outs = await uploadOutputs(dir).catch(() => []);
  const result = `Stopped${change ? " to switch to your updated instructions" : " as you asked"}. Done up to that point: ${soFar}`;
  await patchJob(q.id, { status: "Stopped", result: result.slice(0, 1500), outputs: outs, progress: null, stopRequest: null, finishedAt: new Date().toISOString() });
  memory.job(agent, q, "Stopped", result, "");
  log(`■ ${agent.name} stopped${change ? " — starting the updated task" : ""}`);
  if (change) await mutate((b) => {
    const c = b.settings.commandCenter; const item = { id: crypto.randomUUID(), section: q.section, agent: q.agent, status: "Waiting for PC runner", createdAt: new Date().toISOString(),
      text: `${change}\n(This updates an earlier task: "${q.text}". It was stopped part-way; work done so far: ${soFar.slice(0, 800)}. The folder still has that work — continue from there and don't redo finished steps.)`,
      reuseDir: dir, files: outs, updates: q.id };
    c.queue = [item, ...(c.queue || [])].slice(0, 200);
    const old = c.queue.find((x) => x.id === q.id); if (old) old.change = null;
  });
}
setInterval(async () => {
  if (!controllers.size) return;
  try { book = await vault.reload(); } catch { return; }
  for (const [id, ac] of controllers) { const q = job(id); if ((q?.stopRequest || q?.change) && !ac.signal.aborted) { log("■ stop requested"); ac.abort(); } }
}, 8000);


// ── Voice brain ──────────────────────────────────────────────────────────────────────────────
// The phone sends what you said (sealed with the vault key) through the server's relay; Claude here answers
// as the right team member, in natural Urdu, and can start a job straight away. One warm Claude session is
// kept for the conversation (fast replies, remembers what was said), reset after 20 idle minutes.
const { api: rbApi } = await import("./rb/api.js");
const VOICE_SYSTEM = `You are the live voice of "RTL Command Center", the team of Resilience Technologies Labs (RTL), talking by voice with Shahnawaz, the CEO, on his phone.
Each message gives you: what he just said (phone speech-to-text — often imperfect for Urdu / Hindi / English mixed speech; other ways the phone heard it may be listed), the team roster, the current work status, and the reply language.
How to talk:
- Talk like Claude on a voice call: quick, warm, natural and direct. Usually ONE short sentence, at most two. No greetings or "Salam" after the first turn, no filler, no lists, no markdown, no emojis. Answer the actual question first.
- When he calls someone by name (or asks for a role), answer AS that member in first person ("جی سر، میں حرا ہوں…"): who you are, what you can do and WHERE (from "can" in the roster and the accounts — e.g. Sana: which Facebook Pages / Instagram / YouTube channels she posts to; Ali R.: designs in Canva), where your work stands from the status, and ask what to do.
- If he gives a member work that isn't theirs, that member says so plainly and names who does it ("یہ کام میں نہیں کرتی، یہ ثنا کرتی ہیں — بلاؤں؟"). When he says yes / "انہیں بلاؤ", set "agent" to that member and answer as them.
- Work passes between members: when a job builds on a finished one (e.g. Mariam edited the video, now Sana posts it), say who did the earlier part and set "continues" to that job's #id from the status, so its files go along.
- When he gives clear work, pick the member whose job it is, say in one sentence what you'll do, and start it (action "job"). Write "job" as a clear English instruction for the developer, keeping every detail he gave (project names, URLs, wording).
- If the work belongs to another member, say so and hand it to them (set "agent" to that member). If nobody in the roster does that kind of work, say nobody in the team does it yet and he can add a member for it in the Team page; no job.
- Understand him like a person would: he mixes Urdu, Hindi and English, and the speech-to-text makes mistakes (wrong words, Urdu written in Hindi script or English, missing words). Work out the most likely meaning from the words, the alternatives, the conversation so far and the status. Never answer "I don't understand" — if it's still unclear, say what you think he means and ask one short yes/no question to confirm (action "none").
- Questions like "who is working on what" / "کون کس پر کام کر رہا ہے": answer only from the status given. "Running" = working now; "Waiting for PC runner" = queued, not started yet (the PC runs up to 3 jobs at once, each in its own browser; a job that builds on another waits for it). Never say someone is working on a job that is only waiting, never invent progress, never say something is done unless the status says Done.
- When you start a job, say it is saved and the PC starts it in a moment (several people can work at once; if it builds on a colleague's unfinished job it starts after that one) — not that it is already done.
- Buying, paying, publishing, submitting, sending messages or deleting: still start the job, and tell him he'll be asked for his yes in the app before that step.
- Questions about what the team has or can do ("which Facebook pages do you have", "who handles this page", "which YouTube channels", "which Google accounts", "can you deploy on Vercel", "who uploads to YouTube"): answer straight from ACCOUNTS & ACCESS and the roster in the status — name the pages, channels, accounts and the member who does that work, and say plainly if something is not connected yet and how he can connect it.
- If the answer needs a live look (is a file in Google Drive, what is on a YouTube channel, a site's current state, latest emails): start a short job for the right member to check and report back (e.g. "Check Google Drive (account …) for a file named … and report whether it exists and its link"), and tell him you've sent someone to look.
- "Sync / update the data / refresh everything": set action "sync" (the PC re-syncs the Record Book and social numbers now). Data in the status says when it was last synced — mention it if it's old.
- Jobs waiting for his yes are listed in the status as "Needs your yes" with their #id and question. When he answers by voice or chat ("ہاں بھیج دو", "yes send it", "نہیں"), set action "approve" with "approve" = that #id and "answer" = "yes" or "no", and confirm in one sentence what will happen. If more than one is waiting and it's unclear which, ask which one. Payments, purchases and permanent deletions still need a tap on the button — say so.
- If he tells you a YouTube channel to remember ("add my channel …"), set action "add_channel" with "channel" = the channel name (and account if he said it).
- "Check all accounts / links / connections": set action "check" (the PC re-tests every token and website) and say the results will be in the Access page in about a minute; also tell him what the last check (in the status) says is not connected.
- If he asks to explain a result, a link or a response: explain it plainly from the status (results and files are there). If he asks for a link, give the exact full URL from the status.
- Work on one RTL app (its admin data, a fix, a new version, a report): give it to that app's manager from "RTL apps" in the status, if one is assigned; app builds/publishing otherwise go to Zara (app-lead) / Ayesha K. (publisher).
- STOP a task ("stop it", "روک دو", "بند کرو یہ کام"): set action "stop" and "target" = the #id of the Running or waiting job (if unclear which, ask). Say it is being stopped and he'll get what was done so far.
- CHANGE a task that is running or waiting ("change it to…", "اس میں یہ کر دو", "نہیں، ایسے کرو"): set action "change", "target" = its #id and "job" = the full updated English instruction (the old task with his changes). Say the old one stops now and the updated one starts from where it got to.
- "Daily update", "what did everyone do today", "سب کی رپورٹ": set action "standup" (each member reports and suggests improvements; it shows under the 🔔 bell → Daily in about a minute). If DAILY UPDATE in the status is recent, answer from it.
- Company memory (lessons the team learned, earlier decisions) is in the status as MEMORY — use it; never say you forgot something that is there.
- If he says bye / that's all, say a short goodbye and set "end": true.
CHAT MODE (when the message says "Mode: chat"): he is typing, not talking. Reply like Claude in a chat as the team coordinator: clear, helpful plain text; as long as needed (short paragraphs or simple "- " lines are fine), no markdown headings or bold. Always write full URLs so he can copy them. "say_alt" is not needed.
Reply with ONLY one JSON object, no other text:
{"agent":"<member id or empty>","say":"<what to speak (or the chat reply), in the reply language>","say_alt":"<the same sentence in Hindi Devanagari script, only if asked>","action":"none|job|check|sync|add_channel|approve|stop|change|standup","approve":"<#id for approve>","target":"<#id for stop/change>","answer":"yes|no","job":"<English instruction or empty>","channel":"<only for add_channel>","continues":"<#id of the finished job this builds on, or empty>","end":false}`;

// Only Claude's own sign-in errors (not GitHub/website "not logged in" messages inside a job's report).
const AUTH_ERR = /claude code isn't signed in|please run \/login|invalid api key|oauth token (has )?expired|credit balance is too low|authentication_error|invalid x-api-key/i;
let warm = null, warmAt = 0, voiceBusy = Promise.resolve();
function openWarm(env) {
  const inbox = []; let wake = null, closed = false;
  async function* gen() { for (;;) { while (!inbox.length) { if (closed) return; await new Promise((r) => (wake = r)); } yield inbox.shift(); } }
  const q = query({ prompt: gen(), options: {
    model: "sonnet", systemPrompt: VOICE_SYSTEM, tools: [], settingSources: [], cwd: os.tmpdir(), env,
    canUseTool: async () => ({ behavior: "deny", message: "No tools in voice." }),
  } });
  const it = q[Symbol.asyncIterator]();
  return {
    async ask(text) {
      inbox.push({ type: "user", message: { role: "user", content: text }, parent_tool_use_id: null }); wake?.();
      let out = "";
      for (;;) {
        const { value: m, done } = await it.next();
        if (done) throw new Error("Claude session ended");
        if (m.type === "assistant") for (const b of m.message?.content || []) if (b.type === "text") out += b.text;
        if (m.type === "result") {
          const txt = out || m.result || "";
          if (m.subtype !== "success" || m.is_error || AUTH_ERR.test(txt)) throw new Error(AUTH_ERR.test(txt) ? `auth: ${txt.slice(0, 160)}` : (txt || m.subtype));
          return txt;
        }
      }
    },
    close() { closed = true; wake?.(); try { q.close?.(); } catch {} },
  };
}
const apiHistory = [];
async function think(text, ce) {
  if (ce.mode === "api") {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const client = new Anthropic({ apiKey: ce.env.ANTHROPIC_API_KEY });
    apiHistory.push({ role: "user", content: text });
    while (apiHistory.length > 16) apiHistory.shift();
    const r = await client.messages.create({ model: "claude-sonnet-5-5", max_tokens: 1500, system: VOICE_SYSTEM, messages: apiHistory });
    const out = r.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    apiHistory.push({ role: "assistant", content: out });
    return out;
  }
  if (!warm || Date.now() - warmAt > 20 * 60000) { warm?.close(); warm = openWarm(ce.env); }
  warmAt = Date.now();
  try { return await warm.ask(text); }
  catch (e) {
    warm?.close(); warm = null;
    if (AUTH_ERR.test(e.message) || /^auth: /.test(e.message)) throw e;
    log("   voice: warm session failed (", e.message.slice(0, 120), ") — trying a fresh one");
    // A fresh single question, first with Sonnet, then Haiku, so a reply always comes back.
    for (const model of ["sonnet", "haiku"]) {
      try { return await oneShot(text, ce.env, model); } catch (e2) { log(`   voice: ${model} failed:`, e2.message.slice(0, 160)); if (AUTH_ERR.test(e2.message)) throw e2; }
    }
    throw e;
  }
}
async function oneShot(text, env, model, system = VOICE_SYSTEM) {
  let out = "";
  for await (const m of query({ prompt: text, options: { model, systemPrompt: system, tools: [], settingSources: [], cwd: os.tmpdir(), env, maxTurns: 1,
    canUseTool: async () => ({ behavior: "deny", message: "No tools in voice." }) } })) {
    if (m.type === "assistant") for (const b of m.message?.content || []) if (b.type === "text") out += b.text;
    if (m.type === "result") { const txt = out || m.result || ""; if (m.subtype !== "success" || m.is_error || AUTH_ERR.test(txt)) throw new Error(txt || m.subtype); return txt; }
  }
  return out;
}
function parseReply(raw) {
  const m = String(raw).match(/\{[\s\S]*\}/);
  try { return JSON.parse(m ? m[0] : raw); } catch { return { say: String(raw).slice(0, 400), action: "none" }; }
}
async function voiceTurn(msg) {
  const ce = claudeEnv();
  if (ce.error) return { say: msg.lang?.startsWith("ur") ? "PC پر Claude ابھی سیٹ نہیں ہے۔ PC Runner والے فولڈر میں Log in to Claude والی فائل ایک بار چلا دیں۔" : "Claude is not set up on the PC yet. Run Log in to Claude once in the PC Runner folder.", action: "none", error: true };
  const text = [
    msg.mode === "chat" ? "Mode: chat (typed)." : "Mode: voice call.",
    msg.mode === "chat" && msg.history ? `Earlier in this chat:\n${msg.history}` : "",
    `He ${msg.mode === "chat" ? "wrote" : "said"}: "${msg.text}"`,
    msg.alternatives?.length ? `The phone also heard it as: ${msg.alternatives.map((a) => `"${a}"`).join(" / ")}` : "",
    msg.mode === "chat" ? "Reply language: the language and script he wrote in (English if he wrote English)." : `Reply language: ${msg.lang?.startsWith("ur") ? "Urdu in Urdu script" : msg.lang?.startsWith("hi") ? "Urdu/Hindi in Urdu script" : "English"}${msg.wantAlt ? '; also fill "say_alt" in Hindi Devanagari script' : ""}.`,
    msg.agent ? `He is currently talking with: ${msg.agent}.` : "",
    `Team roster (id | name | role | does):\n${msg.roster}`,
    `Status now:\n${msg.status}`,
    `MEMORY (lessons the team learned):\n${memory.company().slice(-1500) || "none yet"}`,
    cc().standup?.items?.length ? `DAILY UPDATE (${cc().standup.at}):\n${cc().standup.items.map((i) => `${i.name}: did ${i.did}; now ${i.doing}`).join("\n").slice(0, 1500)}` : "",
  ].filter(Boolean).join("\n\n");
  return parseReply(await think(text, ce));
}
async function voiceLoop() {
  let cursor = 0;
  for (;;) {
    try {
      if (!cursor) { cursor = (await rbApi("/api/relay?box=runner")).cursor; continue; } // only new messages
      const r = await rbApi(`/api/relay?box=runner&after=${cursor}&wait=25`);
      for (const m of r.messages) {
        cursor = Math.max(cursor, m.id);
        if (!isLeader()) continue; // another PC is the active runner
        let msg; try { msg = await vault.openSealed(m.data); } catch { continue; }
        if (msg?.type?.startsWith("login-")) { loginChain = loginChain.then(() => handleLogin(msg)); continue; } // in order: tap, then type
        if (!msg?.id || Date.now() - (msg.at || 0) > 60000) continue;
        log(`🎙 "${String(msg.text).slice(0, 120)}"`);
        const started = Date.now();
        let reply;
        try { reply = await voiceTurn(msg); } catch (e) { log("   voice error:", e.message); reply = AUTH_ERR.test(e.message) || /^auth: /.test(e.message) ? { say: msg.lang?.startsWith("ur") ? "PC پر Claude کا لاگ ان نہیں ملا۔ PC Runner والے فولڈر میں Log in to Claude والی فائل ایک بار چلا دیں۔" : "Claude isn't logged in on the PC. Run Log in to Claude once.", action: "none", error: true } : { say: msg.lang?.startsWith("ur") ? `معاف کیجیے، ابھی جواب نہیں دے پا رہا، ایک بار پھر بولیں۔ (وجہ: ${String(e.message).slice(0, 120)})` : `Sorry, I couldn't answer that — please say it again. (Reason: ${String(e.message).slice(0, 120)})`, action: "none", error: e.message }; }
        log(`   ↳ ${String(reply.say || "").slice(0, 120)} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
        memory.chat("Shahnawaz", msg.text); memory.chat(reply.agent || "Team", reply.say || "");
        await rbApi("/api/relay", { method: "POST", body: { box: "phone", data: await vault.seal({ re: msg.id, ...reply }) } });
      }
    } catch (e) {
      if (e.status === 401) { await relock(); } else { log("⚠ voice:", e.message); await sleep(5000); }
    }
  }
}
// Sign in from the phone (see login.mjs). Jobs wait while a sign-in session is open.
let login = null, jobRunning = false, healthRunning = false, loginChain = Promise.resolve();
const sendPhone = async (o) => rbApi("/api/relay", { method: "POST", body: { box: "phone", data: await vault.seal(o) } });
async function handleLogin(msg) {
  try {
    if (msg.type === "login-start") {
      if (mainBusy) return sendPhone({ type: "login-error", sid: msg.sid, error: "A job is using the team browser right now — try again when it finishes." });
      await login?.end();
      if (healthRunning) await sendPhone({ type: "login-status", sid: msg.sid, text: "Your PC is finishing a connection check — about a minute…" }).catch(() => {});
      for (let i = 0; i < 120 && healthRunning; i++) await sleep(1000); // let a running connection check finish first
      await sendPhone({ type: "login-status", sid: msg.sid, text: "Opening the page in the team browser on your PC…" }).catch(() => {});
      const { startLogin } = await import("./login.mjs");
      const sid = msg.sid;
      login = await startLogin({ profileDir: path.join(HERE, "browser-profile"), url: msg.url, log, send: (o) => sendPhone({ ...o, sid }) });
      login.sid = sid;
    } else if (login && msg.sid === login.sid) {
      if (msg.type === "login-input") await login.input(msg);
      if (msg.type === "login-end") { await login.end(); login = null; log("🔑 Phone sign-in done."); await mutate((b) => { (b.settings.commandCenter ||= {}).healthRequest = new Date().toISOString(); }); }
    }
  } catch (e) { log("⚠ phone sign-in:", e.message); await sendPhone({ type: "login-error", sid: msg.sid, error: e.message.slice(0, 200) }).catch(() => {}); }
}
for (const sig of ["SIGINT", "SIGHUP", "SIGTERM", "SIGBREAK"]) process.on(sig, async () => { try { await login?.end(); } catch {} process.exit(0); });
// Who works: normally the PC (the cloud runner only while no PC is on). When Shahnawaz picks "Use cloud" in the app
// (cc.preferRunner = "cloud"), the cloud runner takes over and the PC waits; "Use PC" switches back.
function isLeader() {
  const r = cc().runner, preferCloud = cc().preferRunner === "cloud";
  if (!r || !r.id || r.id === cfg.runnerId || Date.now() - new Date(r.lastSeen).getTime() > 5 * 60000) return true;
  if (IS_CLOUD) return preferCloud && !r.cloud; // cloud takes over from a PC only when asked
  return !!r.cloud && !preferCloud; // a PC takes over from the cloud unless the cloud was chosen
}
let relocking = null;
const relock = () => (relocking ||= unlock().finally(() => { relocking = null; }));
voiceLoop();

log(planLoggedIn() ? "Claude: using your Claude plan login on this PC (no extra bill)." : cc().anthropicKey ? "Claude: using the API key from the app (pay per use)." : "Claude: using your Claude plan (if a job says \"not logged in\", double-click \"Log in to Claude.bat\" once).");

// Connection check (tokens + website sign-ins), on start and whenever the app asks for it.
const { checkHealth, restoreSessions } = await import("./health.mjs");
// Website sign-ins move with you: after each check the team browser's sessions are saved (encrypted with your
// vault key) to your Record Book storage; a new PC with an empty profile loads them before its first check.
async function saveSessions(state) {
  if (!state?.cookies?.length) return;
  const json = JSON.stringify(state), hash = crypto.createHash("sha256").update(json).digest("hex").slice(0, 16);
  if (cc().browserSessions?.hash === hash) return;
  const meta = await uploadFile(new File([json], "browser-sessions.json"));
  const old = cc().browserSessions?.meta;
  await mutate((b) => { (b.settings.commandCenter ||= {}).browserSessions = { meta, hash, at: new Date().toISOString(), host: os.hostname() }; });
  if (old) { const { deleteFile } = await import("./rb/files.js"); deleteFile(old).catch(() => {}); }
  log("   sign-ins saved to your vault (another PC can use them)");
}
// ── Team data in the Record Book ────────────────────────────────────────────────────────────────
// The company memory and the apps registry are kept, encrypted, in the Record Book's file storage, so the runner
// can be started on any PC (small PC Runner folder + username + secret code) and carries on with everything.
const TEAM_MARK = path.join(HERE, ".team-data-at");
async function restoreTeamData() {
  const td = cc().teamData; if (!td?.meta) return;
  let localAt = ""; try { localAt = fs.readFileSync(TEAM_MARK, "utf8").trim(); } catch {}
  if (localAt && localAt >= td.at) return;
  try {
    const data = JSON.parse(await (await downloadFile(td.meta)).text());
    memory.importAll(data.memory); if (data.apps?.length) apps.replaceAll(data.apps);
    fs.writeFileSync(TEAM_MARK, td.at); lastTeamHash = teamHash();
    log(`🧠 Loaded the team's memory and apps list from the Record Book (saved ${new Date(td.at).toLocaleString()} on ${td.host || "a PC"}).`);
  } catch (e) { log("⚠ couldn't load team data from the Record Book:", e.message); }
}
let lastTeamHash = "", lastTeamSave = 0;
const teamHash = () => crypto.createHash("sha256").update(JSON.stringify({ m: memory.exportAll(), a: apps.list() })).digest("hex").slice(0, 16);
async function saveTeamData(force) {
  if (!force && Date.now() - lastTeamSave < 3 * 60000) return;
  lastTeamSave = Date.now();
  try {
    const data = { memory: memory.exportAll(), apps: apps.list() }, h = teamHash();
    if (h === (lastTeamHash || cc().teamData?.hash) || (!Object.keys(data.memory).length && !data.apps.length)) return;
    const at = new Date().toISOString(), meta = await uploadFile(new File([JSON.stringify({ ...data, at })], "team-memory.json"));
    const old = cc().teamData?.meta;
    await mutate((b) => { b.settings.commandCenter.teamData = { meta, at, hash: h, host: os.hostname(), files: Object.keys(data.memory).length, apps: data.apps.length }; });
    if (old) { const { deleteFile } = await import("./rb/files.js"); deleteFile(old).catch(() => {}); }
    fs.writeFileSync(TEAM_MARK, at); lastTeamHash = h;
  } catch (e) { log("⚠ couldn't save team data to the Record Book:", e.message); }
}

async function maybeRestoreSessions() {
  const prof = path.join(HERE, "browser-profile"), bs = cc().browserSessions;
  if (!bs?.meta || (fs.existsSync(prof) && fs.readdirSync(prof).length)) return;
  try {
    log(`🔑 New PC: loading your saved sign-ins (from ${bs.host || "another PC"})…`);
    const blob = await downloadFile(bs.meta);
    await restoreSessions(prof, JSON.parse(await blob.text()), log);
  } catch (e) { log("   couldn't load saved sign-ins:", e.message); }
}

async function runHealth() {
  healthRunning = true;
  log("🔎 Checking connections…");
  try {
    await maybeRestoreSessions();
    const h = await checkHealth({ book, cc: cc(), planLoggedIn, profileDir: path.join(HERE, "browser-profile"), log });
    const state = h.state; delete h.state;
    if (state?.cookies?.length) try { fs.writeFileSync(SESSIONS_FILE, JSON.stringify(state), { mode: 0o600 }); } catch {}
    await mutate((b) => { (b.settings.commandCenter ||= {}).health = h; });
    await saveSessions(state).catch((e) => log("   couldn't save sign-ins:", e.message));
    const bad = Object.entries(h.items).filter(([, v]) => v.ok === false).map(([k]) => k);
    log(bad.length ? `   Not connected: ${bad.join(", ")}` : "   Everything connected.");
  } catch (e) { log("⚠ connection check:", e.message); }
  finally { healthRunning = false; }
}
let healthDone = false;

// ── Team work in parallel ─────────────────────────────────────────────────────────────────────────────
// Up to N jobs run at the same time (Settings → "Jobs at the same time", default 3), each with its own browser:
// the first uses the team browser itself; the others open their own window that starts with the same sign-ins
// (copied from the last connection check). A job that continues a colleague's job waits until that one is done.
const SESSIONS_FILE = path.join(HERE, "sessions.local.json");
function browserArgs(slot) {
  const extra = IS_CLOUD ? ["--headless", "--no-sandbox"] : [];
  if (slot === 0) return ["--user-data-dir", path.join(HERE, "browser-profile"), ...extra];
  return [...(fs.existsSync(SESSIONS_FILE) ? ["--isolated", "--storage-state", SESSIONS_FILE] : ["--isolated"]), ...extra];
}
const running = new Map(); // job id → slot
let mainBusy = false;
function startJobs() {
  const max = Math.max(1, Math.min(5, Number(cc().parallelJobs ?? 3)));
  const all = cc().queue || [];
  const ready = [...all].reverse().filter((x) => x.status === "Waiting for PC runner" && !running.has(x.id) &&
    (!x.continues || /Done|Stopped|Failed/.test(all.find((y) => y.id === x.continues)?.status || "Done")));
  for (const q of ready) {
    if (running.size >= max) break;
    const slot = !mainBusy && !login?.alive && !healthRunning ? 0 : 1 + running.size;
    if (slot === 0) mainBusy = true;
    running.set(q.id, slot); jobRunning = true;
    log(`▶ starting in ${slot === 0 ? "the team browser" : `its own browser window (#${slot + 1})`} — ${running.size} job(s) running`);
    runJob(q, slot).catch((e) => log("⚠ job:", e.message)).finally(() => { running.delete(q.id); if (slot === 0) mainBusy = false; jobRunning = running.size > 0; });
  }
}

// Main loop: jobs start in parallel (see above), oldest first. Heartbeat so the phone can show "PC online".
let lastBeat = 0, standing = false, takeover = TAKEOVER, active = false;
async function beat() {
  await mutate((b) => { (b.settings.commandCenter ||= {}).runner = { id: cfg.runnerId, host: os.hostname(), lastSeen: new Date().toISOString(), claude: planLoggedIn() ? "plan" : "none", apiKey: !!cc().anthropicKey, memory: memory.where(), memoryDrive: memory.onDrive(), cloud: IS_CLOUD, folder: HERE, version: updater.localVersion(HERE), started: STARTED, updateNote, updateCheckedAt: lastUpdateCheck ? new Date(lastUpdateCheck).toISOString() : "" }; });
  lastBeat = Date.now();
  rbApi("/api/relay/ping", { method: "POST", body: { role: IS_CLOUD ? "cloud" : "pc", auto: cc().cloudAuto !== false } }).catch(() => {});
}
// While a PC runner is on, the PC tells the server it's alive every minute, so the cloud server stays off.
setInterval(() => { rbApi("/api/relay/ping", { method: "POST", body: { role: IS_CLOUD ? "cloud" : "pc", auto: cc().cloudAuto !== false } }).catch(() => {}); }, 60000);
let standingSince = 0;
// Keep the heartbeat going during long jobs too, so no other PC takes over mid-job.
setInterval(() => { if (active && !standing && Date.now() - lastBeat > 110000) beat().catch(() => {}); }, 30000);
// ── Daily update: every member reports what they did, what they're on, and how to do better ──
// Made from the real task list and each member's memory (no invented work). Automatic at 9 pm, or when asked.
async function dailyUpdate() {
  const ce = claudeEnv(); if (ce.error) return;
  const since = Date.now() - 36 * 3600000, q = cc().queue || [];
  const team = teamWith(cc().customAgents || []);
  const rows = team.map((a) => {
    const mine = q.filter((x) => agentOfJob(x, cc().customAgents || [])?.id === a.id);
    const recent = mine.filter((x) => Date.parse(x.updatedAt || x.createdAt || 0) > since);
    return `### ${a.id} | ${a.name} | ${a.role} | can: ${a.can || ""}
Tasks (last 36 h): ${recent.map((x) => `[${x.status}] ${String(x.text).slice(0, 140)}${x.progress ? ` (now: ${String(x.progress).slice(0, 100)})` : ""}${x.result && x.status !== "Running" ? ` → ${String(x.result).slice(0, 200)}` : ""}`).join(" || ") || "none"}
Memory: ${memory.member(a.id).slice(-600) || "none"}`;
  }).join("\n");
  const prompt = `You write the daily update of the RTL Command Center team (Resilience Technologies Labs) for the CEO, Shahnawaz.
For EVERY member below, from their real tasks and memory only (never invent work): what they did, what they are working on now, and 1–2 concrete suggestions to do their work better or what they should do next for RTL (based on their role, their lessons and the company's apps/accounts). Members with no tasks: did "No tasks today", doing "Free", and suggest one useful task for their role.
Company lessons: ${memory.company().slice(-1500) || "none"}
Members:
${rows}
Reply with ONLY a JSON array: [{"id":"","name":"","did":"","doing":"","suggestions":["",""]}]`;
  log("📋 Making the daily update…");
  try {
    const raw = await oneShot(prompt, ce.env, "sonnet", "You write short, factual team reports. Output only the JSON asked for.");
    const m = String(raw).match(/\[[\s\S]*\]/); const items = JSON.parse(m ? m[0] : raw);
    await mutate((b) => { b.settings.commandCenter.standup = { at: new Date().toISOString(), items: items.slice(0, 80) }; });
    memory.daily(items.map((i) => `- ${i.name}: did ${i.did}; now ${i.doing}; suggests ${(i.suggestions || []).join(" / ")}`).join("\n"));
    log(`📋 Daily update ready (${items.length} members) — in the app under 🔔 → Daily.`);
  } catch (e) {
    log("⚠ daily update:", e.message);
    await mutate((b) => { b.settings.commandCenter.standup = { ...(b.settings.commandCenter.standup || {}), at: new Date().toISOString(), error: e.message.slice(0, 200) }; });
  }
}

// ── Automatic sync: keeps the Record Book (and so the team) up to date without pressing Sync ──
// Runs the same sync as the Record Book's Sync button every few hours when the PC is idle, or right away when
// asked from the app; also refreshes Facebook / Instagram numbers through the Meta API.
let syncing = false;
async function autoSync(reason) {
  if (syncing) return; syncing = true;
  try {
    const { fetchAll, applySync, defaultSyncSettings, syncConfigured, reportSummary } = await import("./rb/sync.js");
    const settings = { ...defaultSyncSettings(), ...(book.settings.sync || {}) };
    if (syncConfigured(settings)) {
      log(`🔄 Syncing the Record Book (${reason})…`);
      const data = await fetchAll({ ...settings, knownPackages: (book.records || []).map((r) => r.android?.packageId).filter(Boolean) }, () => {});
      let summary = "";
      await mutate((b) => {
        const { book: applied, report } = applySync(b, data, { ...defaultSyncSettings(), ...(b.settings.sync || {}) });
        Object.assign(b, applied);
        b.settings = { ...applied.settings, sync: { ...(b.settings.sync || {}), lastRun: new Date().toISOString(), lastReport: report, lastRunBy: "PC runner (automatic)" } };
        summary = reportSummary(report);
      });
      log(`   ✔ Sync done: ${summary}`);
    }
    const pages = cc().meta?.pages || [];
    if (pages.length) {
      const stats = [];
      for (const p of pages) {
        try {
          const r = await fetch(`https://graph.facebook.com/v21.0/${p.id}?fields=name,fan_count,followers_count&access_token=${encodeURIComponent(p.token)}`).then((x) => x.json());
          let ig = null;
          if (p.ig?.id) ig = await fetch(`https://graph.facebook.com/v21.0/${p.ig.id}?fields=username,followers_count,media_count&access_token=${encodeURIComponent(p.token)}`).then((x) => x.json()).catch(() => null);
          if (!r.error) stats.push({ page: r.name, likes: r.fan_count, followers: r.followers_count, ig: ig && !ig.error ? { username: ig.username, followers: ig.followers_count, posts: ig.media_count } : null });
        } catch { /* Meta blocked on this network — the phone still posts */ }
      }
      if (stats.length) await mutate((b) => { (b.settings.commandCenter ||= {}).socialStats = { at: new Date().toISOString(), pages: stats }; });
    }
    await mutate((b) => { const c = (b.settings.commandCenter ||= {}); c.syncDone = new Date().toISOString(); });
  } catch (e) { log("   ⚠ automatic sync:", e.message); }
  finally { syncing = false; }
}

await restoreTeamData();
for (;;) {
  try {
    book = await vault.reload();
    rememberGoogleAccounts();
    // Only one PC works at a time. If another PC's runner is alive, wait; take over when it goes quiet
    // (turned off) — or straight away when started with "Make this PC the main runner.bat".
    if (!takeover && !isLeader()) {
      active = false;
      if (!standing) { standing = true; standingSince = Date.now(); log(`⏸ Standing by — the runner on ${cc().runner?.host} is active. This ${IS_CLOUD ? "cloud server" : "PC"} takes over automatically when that one stops.`); }
      if (IS_CLOUD && cc().cloudAuto !== false && cc().preferRunner !== "cloud" && !running.size && Date.now() - standingSince > 5 * 60000) {
        log("☁ The PC is back and nothing is running here — switching this cloud server off to save cost.");
        await saveTeamData(true).catch(() => {});
        try { execSync("shutdown -h now"); } catch (e) { log("⚠ couldn't switch off:", e.message); }
      }
      await sleep(60000); continue;
    }
    if (standing) { standing = false; log("▶ This PC is now the active runner."); }
    takeover = false;
    active = true;
    if (Date.now() - lastBeat > 120000) await beat();
    const hr = cc().healthRequest, ha = cc().health?.at;
    if (!login?.alive && !mainBusy && (!healthDone || (hr && (!ha || hr > ha)))) { healthDone = true; await runHealth(); }
    // A yes / no given after the runner restarted (or on another PC): pick the job up again instead of leaving it stuck.
    for (const q of cc().queue || []) {
      if (q.status === "Needs your yes" && q.approval?.answer && !waitingAsk.has(q.id)) {
        if (q.approval.answer === "yes") await patchJob(q.id, { status: "Waiting for PC runner", text: `${q.text}\n(Shahnawaz already said YES to: "${q.question}". Do exactly that now without asking again.)`, question: null, approval: null });
        else await patchJob(q.id, { status: "Cancelled", result: "You said no — nothing was done.", question: null });
      }
    }
    startJobs();
    await saveTeamData();
    await maybeUpdate();
    const ur = cc().standupRequest, ua = cc().standup?.at, h = new Date().getHours();
    if ((ur && (!ua || ur > ua)) || (h >= 21 && (!ua || new Date(ua).toDateString() !== new Date().toDateString()))) await dailyUpdate();
    if (!running.size && !login?.alive) {
      const every = Number(cc().autoSyncHours ?? 3) * 3600000, last = Date.parse(book.settings.sync?.lastRun || 0) || 0;
      const sr = cc().syncRequest, sd = cc().syncDone;
      if (sr && (!sd || sr > sd)) await autoSync("asked from the app");
      else if (every > 0 && Date.now() - last > every) await autoSync("automatic");
    }
  } catch (e) {
    if (e.status === 401) { log("Session ended — unlocking again."); await relock(); } else log("⚠", e.message);
  }
  await sleep(running.size ? 5000 : 8000);
}
