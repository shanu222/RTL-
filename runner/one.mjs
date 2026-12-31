// One runner, one window.
// The first process only looks after the window: it closes every older runner window on this PC (also the finished
// ones that wait for a key), then runs the real runner inside this same window. After a self-update the runner ends
// with code 75 and is started again right here, so updates never open another window. The cloud server doesn't need it.
import net from "node:net";
import { spawn, spawnSync } from "node:child_process";

export const AGAIN = 75;
const RUNNER = /node(\.exe)?"?\s+"?runner\.mjs"?(\s+--[\w-]+)*\s*$/i;
const WINDOW = /runner\.mjs|(START HERE|Start RTL Runner|Make this PC the main runner)\.bat|RTL Runner\.cmd/i;

// list: [{ id, parent, name, cmd, at }]. Returns the ids to close: older runner windows, older runners and what they started.
// Never this process, the window it runs in, or anything started after it (the newest runner stays).
export function olderOnes(list, me) {
  const by = new Map(list.map((p) => [p.id, p])), self = by.get(me);
  if (!self) return [];
  const mine = new Set([me]);
  for (let p = self; p; ) { const up = by.get(p.parent); if (!up || up.at > p.at || mine.has(up.id) || (/^node\.exe$/i.test(up.name) && RUNNER.test(up.cmd || ""))) break; mine.add(up.id); p = up; }
  const older = (p) => !mine.has(p.id) && (p.at < self.at || (p.at === self.at && p.id < me));
  const windows = list.filter((p) => /^cmd\.exe$/i.test(p.name) && WINDOW.test(p.cmd || "") && older(p)).map((p) => p.id);
  const runners = list.filter((p) => /^node\.exe$/i.test(p.name) && RUNNER.test(p.cmd || "") && older(p)).map((p) => p.id);
  const out = [...new Set([...windows, ...runners])];
  for (let i = 0; i < out.length; i++) for (const p of list) if (p.parent === out[i] && p.at >= by.get(out[i]).at && !mine.has(p.id) && !out.includes(p.id)) out.push(p.id);
  return out;
}

function closeOlder() {
  const ps = (script) => spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { encoding: "utf8", windowsHide: true, timeout: 30000, maxBuffer: 32e6 });
  try {
    const r = ps("ConvertTo-Json -Compress @(Get-CimInstance Win32_Process | Where-Object { $_.CreationDate } | ForEach-Object { @{ id=[int64]$_.ProcessId; parent=[int64]$_.ParentProcessId; name=$_.Name; cmd=$_.CommandLine; at=$_.CreationDate.ToFileTimeUtc()/10000 } })");
    const ids = olderOnes([].concat(JSON.parse(r.stdout)), process.pid);
    if (!ids.length) return;
    // Ended with code 0, so Windows Terminal closes the tab too.
    ps(`foreach ($i in ${ids.map(Number).join(",")}) { Get-CimInstance Win32_Process -Filter "ProcessId=$i" | Invoke-CimMethod -MethodName Terminate -Arguments @{ Reason = [uint32]0 } -ErrorAction SilentlyContinue | Out-Null }`);
    console.log("Closed the older runner window(s). Only this one is running now.");
  } catch (e) { console.log("Couldn't check for older runner windows:", String(e.message).slice(0, 120)); }
}

// The running runner also answers on this PC only (127.0.0.1). That works when Windows hides its command line from the
// others (one started as administrator, one not): the watchdog asks "are you there", a newer runner says "close".
const PORT = Number(process.env.RTL_ONE_PORT) || 47613;
const say = (word) => new Promise((done) => {
  const c = net.connect(PORT, "127.0.0.1"); let got = "";
  const end = () => { c.destroy(); done(got === "RTL"); };
  c.setTimeout(3000, end); c.on("error", end); c.on("close", end); c.on("data", (d) => { got += d; if (got === "RTL") end(); }); c.on("connect", () => c.write(`RTL-RUNNER ${word}\n`));
});
function answer(quit) {
  const open = () => { const s = net.createServer((c) => {
    c.on("error", () => {}); c.setTimeout(3000, () => c.destroy());
    c.once("data", (d) => { const m = String(d); if (m === "RTL-RUNNER hello\n") c.end("RTL"); else if (m === "RTL-RUNNER close\n") { c.end("RTL"); quit(); } else c.destroy(); });
  }); s.on("error", () => setTimeout(open, 2000).unref()); s.listen(PORT, "127.0.0.1"); };
  open();
}

if (process.env.RTL_CLOUD !== "1" && !process.env.RTL_CHILD && /runner\.mjs$/.test(process.argv[1] || "")) {
  if (process.argv.includes("--if-none") && await say("hello")) process.exit(0); // the watchdog: one is already running
  if (process.platform === "win32") closeOlder();
  if (await say("close")) { console.log("Closed the older runner. Only this one is running now."); await new Promise((r) => setTimeout(r, 2500)); }
  for (const s of ["SIGINT", "SIGBREAK"]) process.on(s, () => {}); // the runner itself answers Ctrl+C, then this ends with it
  let args = process.argv.slice(2).filter((a) => a !== "--if-none"), child = null;
  answer(() => {
    if (process.platform === "win32" && child) spawnSync("taskkill", ["/T", "/F", "/PID", String(child.pid)], { windowsHide: true }); else child?.kill(); // with the browser it opened
    setTimeout(() => process.exit(0), 1500); });
  for (const s of ["SIGTERM", "SIGHUP"]) process.on(s, () => { child?.kill(); setTimeout(() => process.exit(0), 3000); });
  const run = () => {
    child = spawn(process.execPath, [...process.execArgv, "runner.mjs", ...args], { stdio: "inherit", env: { ...process.env, RTL_CHILD: "1" } });
    child.on("error", (e) => { console.error(e.message); process.exit(1); });
    child.on("exit", (code) => { if (code !== AGAIN) { process.exit(code ?? 0); } args = args.filter((a) => a !== "--takeover"); run(); });
  };
  run();
  await new Promise(() => {}); // the rest of runner.mjs runs only in the child
}
