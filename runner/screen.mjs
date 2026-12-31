// The cloud server has no monitor, and some sites (WhatsApp Web, Google sign-in) need a normal browser window. A virtual
// screen (Xvfb) gives the team's browser one. On a PC this does nothing.
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";

export const SCREEN = ":97";
let proc = null;
export async function ensureScreen(log = () => {}) {
  if (process.platform !== "linux" || (process.env.DISPLAY && process.env.DISPLAY !== SCREEN)) return true;
  if (proc && proc.exitCode === null) return true;
  const has = () => { try { execFileSync("sh", ["-c", "command -v Xvfb"], { stdio: "ignore" }); return true; } catch { return false; } };
  if (!has()) { try { log("Installing the virtual screen (once)…"); execFileSync("sh", ["-c", "apt-get update -y && apt-get install -y xvfb"], { stdio: "ignore", timeout: 240000, env: { ...process.env, DEBIAN_FRONTEND: "noninteractive" } }); } catch {} }
  if (!has()) { log("⚠ No virtual screen on this server: browser windows can't open."); return false; }
  const n = SCREEN.slice(1); try { fs.rmSync(`/tmp/.X${n}-lock`, { force: true }); } catch {}
  proc = spawn("Xvfb", [SCREEN, "-screen", "0", "1366x960x24", "-nolisten", "tcp"], { stdio: "ignore" }); proc.on("error", () => {}); proc.on("exit", () => { proc = null; });
  for (let i = 0; i < 40 && !fs.existsSync(`/tmp/.X11-unix/X${n}`); i++) await new Promise((r) => setTimeout(r, 150));
  process.env.DISPLAY = SCREEN; return !!proc;
}
// The browser the runner itself uses (Playwright's Chromium); downloaded if an update changed its version.
export async function chromiumPath(log = () => {}) {
  const { chromium } = await import("playwright"), p = chromium.executablePath();
  if (!fs.existsSync(p)) { log("Downloading the team browser (once)…"); execFileSync("npx", ["-y", "playwright", "install", "chromium"], { cwd: import.meta.dirname, stdio: "ignore", timeout: 600000 }); }
  return p;
}
