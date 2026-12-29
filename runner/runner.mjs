// RTL Command Center — PC runner.
// Picks up the jobs you give the team in the phone app and does them on this PC with Claude (Agent SDK).
// Your secret code is typed once; it is then kept on this PC encrypted with Windows DPAPI (secret.dat) and the
// runner adds itself to Windows Startup. Delete secret.dat to make it ask again. Purchases, publishing,
// submitting, sending, deleting and force-pushing always wait for your yes in the phone app.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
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
if (!cfg.user) { cfg.user = await ask("Record Book username: "); }
fs.writeFileSync(CONFIG, JSON.stringify({ server: cfg.server, user: cfg.user }, null, 2));
globalThis.RTL_API_BASE = cfg.server;

const vault = await import("./rb/vault.js");
const { uploadFile, downloadFile } = await import("./rb/files.js");
const { agentOfJob } = await import("./rb/team.js");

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

let book;
async function unlock() {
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
  const password = await ask("Secret code: ", true);
  const totp = await ask("2FA code (press Enter if not turned on): ");
  book = await vault.unlock({ user: cfg.user, password, totp });
  if (isWin && !totp) {
    try {
      await saveSecret(password); addToStartup();
      log("Code saved on this PC (encrypted to your Windows account). The runner will now start by itself when the PC turns on.");
    } catch (e) { log("Couldn't save the code on this PC:", e.message); }
  }
  log("Unlocked. Waiting for jobs from the phone app… (keep this window open; close it to stop)");
}
await unlock();
log(planLoggedIn() ? "Claude: using your Claude plan login on this PC (no extra bill)." : cc().anthropicKey ? "Claude: using the API key from the app (pay per use)." : "Claude: not logged in — double-click \"Log in to Claude.bat\" once.");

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
const patchJob = (id, p) => mutate((b) => { const q = (b.settings.commandCenter?.queue || []).find((x) => x.id === id); if (q) Object.assign(q, p, { updatedAt: new Date().toISOString() }); });

// Ask you in the phone app and wait for the answer.
async function askOwner(id, question) {
  await patchJob(id, { status: "Needs your yes", question, approval: null });
  log(`  ⏸ waiting for your yes: ${question}`);
  for (let i = 0; i < 8640; i++) {
    await sleep(10000);
    try { book = await vault.reload(); } catch { continue; }
    const q = job(id);
    if (!q) return false;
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
  return e;
}

function rulesFor(agent, q) {
  return `You are ${agent.name}, the ${agent.role} in the RTL Command Center team of Resilience Technologies Labs (owner: Shahnawaz, Islamabad).
You only do ${agent.role} work.${agent.lead ? " You are a lead: plan the project, split it into parts for the specialists (frontend, backend, database, login, deployment, Android, UI, AdMob, publisher, script, prompt, generator, voice, editor) and do those parts yourself in order, step by step." : ""}
Your standard process: ${agent.steps.map((s, i) => `${i + 1}) ${s}`).join(" ")}
Rules you must follow:
- Work only inside this job folder and in the repos/projects this job is about. Tokens are in the environment: GH_TOKEN (GitHub), VERCEL_TOKEN, RAILWAY_API_TOKEN, CLOUDFLARE_API_TOKEN, NAMECHEAP_API_USER/KEY (when set). Use gh / vercel / railway CLIs or their HTTP APIs with these. Never print them.
- For websites (Play Console, Meta Business Suite, Gmail, SECP, Canva, Google tools) use the browser tools; Shahnawaz signs in there himself. If a site needs a sign-in, ask_owner to sign in on the PC and wait.
- BEFORE any purchase or payment, publishing or posting anything public, submitting to Google Play, sending an email or message, deleting a repo/project/data, making a repo private/public, or force-pushing: call the ask_owner tool with a clear one-line question (include prices). Do it only if the answer is yes.
- Never change things that can break a live website or a Play app unless the job asks for it; test builds before pushing.
- Never print or commit secrets. Keep keys in Vercel/Railway variables.
- Put any files Shahnawaz should receive into the folder ./outputs.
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
  if (want === "plan") return planLoggedIn() ? plan() : { error: "You chose \"Claude Code (my plan)\" but Claude is not logged in on the PC. Double-click \"Log in to Claude.bat\" in the PC Runner folder once." };
  if (want === "api") return cc().anthropicKey ? api() : { error: "You chose \"API key\" but no API key is saved. Add it in the app's Settings." };
  if (planLoggedIn()) return plan();
  if (cc().anthropicKey) return api();
  return { error: "Claude is not set up on the PC. Double-click \"Log in to Claude.bat\" in the PC Runner folder once, or add an API key in Settings." };
}

async function runJob(q) {
  const agent = agentOfJob(q, cc().customAgents || []);
  const ce = claudeEnv();
  if (ce.error) { await patchJob(q.id, { status: "Failed", result: ce.error }); return; }
  log(`  using ${ce.mode === "plan" ? "Claude Code (your plan)" : "API key (pay per use)"}`);
  const dir = path.join(WORK, `${new Date().toISOString().slice(0, 10)}-${agent.id}-${q.id.slice(0, 6)}`);
  fs.mkdirSync(path.join(dir, "outputs"), { recursive: true });
  await patchJob(q.id, { status: "Running", startedAt: new Date().toISOString(), workDir: dir, progress: "Starting" });
  log(`▶ ${agent.name} (${agent.role}): ${q.text}`);
  for (const f of q.files || []) {
    try { const blob = await downloadFile(f); fs.mkdirSync(path.join(dir, "inputs"), { recursive: true }); fs.writeFileSync(path.join(dir, "inputs", f.name), Buffer.from(await blob.arrayBuffer())); }
    catch (e) { log(`  could not get ${f.name}: ${e.message}`); }
  }
  const owner = createSdkMcpServer({ name: "owner", version: "1.0.0", tools: [
    tool("ask_owner", "Ask Shahnawaz for a yes/no decision in his phone app and wait for the answer.", { question: z.string() },
      async ({ question }) => ({ content: [{ type: "text", text: (await askOwner(q.id, question)) ? "YES — approved by Shahnawaz." : "NO — declined. Do not do it." }] })),
  ] });
  let lastProgress = 0, result = "", cost = 0;
  try {
    for await (const m of query({ prompt: rulesFor(agent, q), options: {
      cwd: dir, maxTurns: 120, ...(ce.mode === "api" ? { maxBudgetUsd: Number(cc().jobBudgetUsd || 5) } : {}),
      systemPrompt: { type: "preset", preset: "claude_code", append: `RTL team member: ${agent.role}. Inputs (if any) are in ./inputs.` },
      permissionMode: "acceptEdits",
      env: ce.env,
      mcpServers: { owner, ...(cc().useBrowser !== false ? { playwright: { command: "npx", args: ["-y", "@playwright/mcp@latest", "--user-data-dir", path.join(HERE, "browser-profile")] } } : {}) },
      canUseTool: async (name, input) => {
        if (name === "Bash" && RISKY.test(String(input.command || ""))) {
          const ok = await askOwner(q.id, `${agent.name} wants to run: ${String(input.command).slice(0, 160)}`);
          return ok ? { behavior: "allow", updatedInput: input } : { behavior: "deny", message: "Shahnawaz declined." };
        }
        return { behavior: "allow", updatedInput: input };
      },
    } })) {
      if (m.type === "assistant" && Date.now() - lastProgress > 60000) {
        const t = (m.message?.content || []).filter((c) => c.type === "text").map((c) => c.text).join(" ").trim();
        if (t) { lastProgress = Date.now(); await patchJob(q.id, { progress: t.slice(0, 200) }).catch(() => {}); }
      }
      if (m.type === "result") { result = m.subtype === "success" ? m.result : `Stopped: ${m.subtype}`; cost = m.total_cost_usd || 0; }
    }
    const outs = [];
    for (const name of fs.readdirSync(path.join(dir, "outputs"))) {
      const p = path.join(dir, "outputs", name);
      if (!fs.statSync(p).isFile()) continue;
      try { outs.push(await uploadFile(new File([fs.readFileSync(p)], name))); } catch (e) { log(`  could not upload ${name}: ${e.message}`); }
    }
    await patchJob(q.id, { status: result.startsWith("Stopped") ? "Failed" : "Done", result: result.slice(0, 1500), costUsd: Math.round(cost * 100) / 100, claudeMode: ce.mode, outputs: outs, progress: null, finishedAt: new Date().toISOString() });
    log(`✔ ${agent.name} finished ($${cost.toFixed(2)}): ${result.slice(0, 160)}`);
  } catch (e) {
    await patchJob(q.id, { status: "Failed", result: e.message.slice(0, 500), progress: null });
    log(`✖ ${agent.name}: ${e.message}`);
  }
}

// Main loop: one job at a time, oldest first. Heartbeat so the phone can show "PC online".
let lastBeat = 0;
for (;;) {
  try {
    book = await vault.reload();
    if (Date.now() - lastBeat > 120000) { await mutate((b) => { (b.settings.commandCenter ||= {}).runner = { host: os.hostname(), lastSeen: new Date().toISOString(), claude: planLoggedIn() ? "plan" : "none", apiKey: !!cc().anthropicKey }; }); lastBeat = Date.now(); }
    const next = [...(cc().queue || [])].reverse().find((x) => x.status === "Waiting for PC runner");
    if (next) await runJob(next);
  } catch (e) {
    if (e.status === 401) { log("Session ended — unlock again."); await unlock(); } else log("⚠", e.message);
  }
  await sleep(15000);
}
