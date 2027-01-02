// The two sign-in buttons of the app (Settings → Claude accounts). The runner opens a window on this PC, he signs in and allows it in the
// browser, and the result comes back to the runner. The token never touches the disk or the log: it is handed over inside this PC only.
//   "pc"    = claude auth login   → the sign-in on this PC
//   "token" = claude setup-token  → an account that also works on the cloud server
import http from "node:http";
import crypto from "node:crypto";
import readline from "node:readline/promises";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const ME = fileURLToPath(import.meta.url), CLI = process.env.RTL_CLAUDE_CLI || "npx -y @anthropic-ai/claude-code";

// The token in what Claude Code printed. A narrow window breaks it over two lines.
export function findToken(text) {
  const lines = String(text).replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "").replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "").split(/[\r\n]+/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = lines[i].match(/sk-ant-oat[\w-]+/); if (!m) continue;
    let t = m[0]; if (lines[i].trimEnd().endsWith(t)) for (let k = i + 1; k < lines.length && t.length < 108 && /^\s*[\w-]{2,}\s*$/.test(lines[k]); k++) t += lines[k].trim();
    if (t.length >= 90) return t;
  }
  return "";
}

// Runner side: opens the window and waits for the answer. Gives { token } or { ok: true }, or throws with the reason.
export function signInWindow(kind, { minutes = 15, open } = {}) {
  return new Promise((ok, no) => {
    const key = crypto.randomBytes(24).toString("hex"); let timer;
    const end = (fn, v) => { clearTimeout(timer); server.close(); server.closeAllConnections?.(); fn(v); };
    const server = http.createServer((req, res) => {
      if (req.method !== "POST" || req.url !== `/${key}`) { res.writeHead(404).end(); return; }
      let b = ""; req.on("data", (d) => { b += d; if (b.length > 5000) req.destroy(); });
      req.on("end", () => { let j = {}; try { j = JSON.parse(b); } catch {} res.end("ok", () => (j.error ? end(no, new Error(String(j.error).slice(0, 200))) : end(ok, j))); });
    });
    server.on("error", no);
    server.listen(0, "127.0.0.1", () => {
      timer = setTimeout(() => end(no, new Error("Nobody finished the sign-in on the PC.")), minutes * 60000);
      const env = { ...process.env, RTL_SIGNIN: `${server.address().port}/${key}` };
      for (const k of ["ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN", "RTL_SECRET"]) delete env[k];
      const p = open ? open(kind, env) : spawn("powershell", ["-NoProfile", "-Command", // a fresh window, also when the runner itself has none
        `$p = Start-Process -FilePath node -ArgumentList ('"' + $env:RTL_SIGNIN_FILE + '" ${kind}') -PassThru; $p.WaitForExit()`], { env: { ...env, RTL_SIGNIN_FILE: ME }, stdio: "ignore", windowsHide: true });
      p.on("error", (e) => end(no, e)); p.on("close", () => setTimeout(() => end(no, new Error("The window was closed before the sign-in was finished.")), 1500));
    });
  });
}

// The window itself.
if (process.argv[1] && ME === process.argv[1] && process.env.RTL_SIGNIN) {
  const kind = process.argv[2] === "token" ? "token" : "pc", env = { ...process.env }; delete env.RTL_SIGNIN;
  const tell = (o) => fetch(`http://127.0.0.1:${process.env.RTL_SIGNIN}`, { method: "POST", body: JSON.stringify(o) });
  console.log(kind === "pc" ? "Sign in to Claude on this PC.\nA browser opens: sign in with the account you want to use here.\n"
    : "Add a Claude account that also works on the cloud server.\nA browser opens: check that it shows the account you want to add, then allow it.\n");
  let out = "";
  const code = await new Promise((r) => {
    const p = spawn(`${CLI} ${kind === "pc" ? "auth login" : "setup-token"}`, { shell: true, env, stdio: kind === "pc" ? "inherit" : ["inherit", "pipe", "inherit"] });
    p.stdout?.on("data", (d) => { out += d; process.stdout.write(d); }); p.on("error", () => r(1)); p.on("close", r);
  });
  let token = kind === "token" ? findToken(out) : ""; out = "";
  if (kind === "token" && !token && code === 0) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    token = findToken((await rl.question("\nCopy the token above (it starts with sk-ant-oat), paste it here and press Enter: ")).replace(/\s/g, "")); rl.close();
  }
  const good = kind === "pc" ? code === 0 : !!token;
  try { await tell(good ? (token ? { token } : { ok: true }) : { error: "The sign-in was not finished." }); if (good && token) console.clear(); console.log(good ? "\nDone. This window closes by itself." : "\nThe sign-in was not finished. Tap the button in the app to try again."); }
  catch { console.log("\nThe runner didn't answer. Is it still open?"); }
  setTimeout(() => process.exit(0), 5000);
}
