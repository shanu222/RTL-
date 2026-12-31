// Sign in from the phone: opens the site in the team's browser on this PC and streams small screenshots to the
// phone app (sealed with the vault key, through the relay). Taps and typing come back the same way. Nothing typed
// is stored anywhere; the session closes after "Done" or 5 idle minutes.

export async function startLogin({ profileDir, url, send, log, wide }) {
  const W = wide ? 1000 : 412, H = wide ? 760 : 820; // WhatsApp Web needs a wider page
  const { chromium } = await import("playwright");
  const opts = { headless: false, viewport: { width: W, height: H }, deviceScaleFactor: 1, isMobile: false,
    ignoreDefaultArgs: ["--enable-automation"], args: ["--disable-blink-features=AutomationControlled", `--window-size=${W + 20},${H + 120}`] };
  let ctx;
  for (let i = 0; i < 4 && !ctx; i++) {
    try { ctx = await chromium.launchPersistentContext(profileDir, { ...opts, channel: "chrome" }); }
    catch (e) {
      if (/already in use|ProcessSingleton|SingletonLock/i.test(e.message)) { if (i === 3) throw new Error("The team browser is busy (a job or the sign-in window is open). Close it and try again."); await new Promise((r) => setTimeout(r, 4000)); continue; }
      ctx = await chromium.launchPersistentContext(profileDir, opts);
    }
  }
  const page = ctx.pages()[0] || await ctx.newPage();
  ctx.on("page", (p) => { current = p; }); // pop-ups (Google sign-in windows) become the streamed page
  let current = page, alive = true, last = Date.now(), lastShot = "", bad = 0;
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 }).catch(() => {});
  log?.(`🔑 Phone sign-in opened: ${url}`);

  (async () => {
    while (alive) {
      try {
        if (current.isClosed()) current = ctx.pages().slice(-1)[0] || await ctx.newPage();
        const buf = await current.screenshot({ type: "jpeg", quality: 55, timeout: 8000 });
        const img = buf.toString("base64");
        if (img !== lastShot) { lastShot = img; await send({ type: "login-frame", img, url: current.url(), w: W, h: H }); }
        bad = 0;
      } catch (e) { if (++bad === 6) { log?.(`   the page can't be shown: ${e.message.split("\n")[0]}`); await send({ type: "login-error", error: "The page opened but can't be shown. Close this and try again in a minute." }).catch(() => {}); } }
      if (Date.now() - last > 5 * 60000) { log?.("🔑 Phone sign-in closed (idle)."); await end(); break; }
      await new Promise((r) => setTimeout(r, 900));
    }
  })();

  async function input(m) {
    last = Date.now();
    const p = current;
    try {
      if (m.kind === "tap") await p.mouse.click(Math.round(m.x), Math.round(m.y));
      else if (m.kind === "text") await p.keyboard.type(String(m.text || ""), { delay: 25 });
      else if (m.kind === "key") await p.keyboard.press(m.key);
      else if (m.kind === "scroll") await p.mouse.wheel(0, Number(m.dy) || 300);
      else if (m.kind === "back") await p.goBack().catch(() => {});
      else if (m.kind === "nav") await p.goto(m.url, { waitUntil: "domcontentloaded" }).catch(() => {});
    } catch (e) { log?.(`   sign-in input failed: ${e.message.split("\n")[0]}`); }
  }
  async function end() { if (!alive) return; alive = false; await ctx.close().catch(() => {}); await send({ type: "login-closed" }).catch(() => {}); }
  return { input, end, get alive() { return alive; } };
}
