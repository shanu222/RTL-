import crypto from "node:crypto";

// Cloud runner switch: the PC runner pings every minute. When no PC has pinged for 5 minutes (PC off), the server
// starts the owner's Google Cloud server (Compute Engine VM), whose cloud runner then does the work. The cloud runner
// switches its own server off once a PC is back. Needs GCP_SA_KEY (service-account JSON with Compute Instance Admin
// on that VM), and optionally GCP_VM (default "rtl-runner") and GCP_ZONE (default "asia-south1-a"). Without the key
// it does nothing. Only liveness times are kept, in memory — no task or vault data.
const PC_QUIET = 5 * 60 * 1000, CLOUD_QUIET = 5 * 60 * 1000, RETRY = 15 * 60 * 1000, GONE = 45 * 1000;

export function makeCloudSwitch({ env = process.env, fetchImpl = fetch, now = () => Date.now(), log = console.log } = {}) {
  const started = now(), last = { pc: 0, cloud: 0 };
  let goneAt = 0, lastStart = -Infinity, token = null, tokenExp = 0, status = "idle", auto = true;
  const key = (() => { try { return env.GCP_SA_KEY ? JSON.parse(env.GCP_SA_KEY) : null; } catch { log("cloud switch: GCP_SA_KEY is not valid JSON"); return null; } })();
  const vm = env.GCP_VM || "rtl-runner", zone = env.GCP_ZONE || "asia-south1-a";

  async function accessToken() {
    if (token && now() < tokenExp - 60000) return token;
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"), iat = Math.floor(now() / 1000);
    const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: key.client_email, scope: "https://www.googleapis.com/auth/compute", aud: "https://oauth2.googleapis.com/token", iat, exp: iat + 3600 })}`;
    const sig = crypto.createSign("RSA-SHA256").update(unsigned).sign(key.private_key, "base64url");
    const r = await fetchImpl("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${sig}` }) });
    const j = await r.json(); if (!j.access_token) throw new Error(`token: ${j.error_description || j.error || r.status}`);
    token = j.access_token; tokenExp = now() + (j.expires_in || 3600) * 1000; return token;
  }
  const base = () => `https://compute.googleapis.com/compute/v1/projects/${key.project_id}/zones/${zone}/instances/${vm}`;
  async function vmCall(action) {
    const r = await fetchImpl(`${base()}/${action}`, { method: "POST", headers: { authorization: `Bearer ${await accessToken()}` } });
    if (!r.ok) throw new Error(`${action} ${r.status}: ${(await r.text()).slice(0, 200)}`);
  }
  const startVm = () => vmCall("start");
  async function vmInfo() {
    const r = await fetchImpl(base(), { headers: { authorization: `Bearer ${await accessToken()}` } });
    const j = await r.json().catch(() => ({}));
    return r.ok ? { status: j.status, machineType: String(j.machineType || "").split("/").pop() } : { status: `error ${r.status}` }; // RUNNING, STOPPING, TERMINATED (= off)…
  }
  const vmStatus = async () => (await vmInfo()).status;
  const SIZES = ["e2-standard-2", "e2-standard-4", "e2-standard-8"];
  let resizing = null;
  // Change the server size: switch off if on, set the new machine type, switch back on if it was on.
  async function resize(type) {
    if (!SIZES.includes(type)) throw new Error("Unknown size.");
    const was = await vmStatus();
    if (was === "RUNNING") { await vmCall("stop"); status = `resizing to ${type}: switching off…`; }
    for (let i = 0; i < 60; i++) { const st = await vmStatus(); if (st === "TERMINATED" || st === "STOPPED") break; await new Promise((r) => setTimeout(r, 5000)); }
    const r = await fetchImpl(`${base()}/setMachineType`, { method: "POST", headers: { authorization: `Bearer ${await accessToken()}`, "content-type": "application/json" }, body: JSON.stringify({ machineType: `zones/${zone}/machineTypes/${type}` }) });
    if (!r.ok) throw new Error(`resize ${r.status}: ${(await r.text()).slice(0, 200)}`);
    await new Promise((res) => setTimeout(res, 5000));
    if (was === "RUNNING") { await vmCall("start"); lastStart = now(); }
    status = `resized to ${type} ${new Date(now()).toISOString()}`;
  }
  async function tick() {
    if (!key || !auto) return;
    const t = now();
    const pcQuiet = t - Math.max(last.pc, started) > PC_QUIET || (goneAt > last.pc && t - goneAt > GONE), cloudQuiet = t - last.cloud > CLOUD_QUIET;
    if (!pcQuiet || !cloudQuiet || t - lastStart < RETRY) return;
    lastStart = t;
    try { await startVm(); status = `started ${new Date(t).toISOString()}`; log(`cloud switch: PC quiet — started VM ${vm}`); }
    catch (e) { status = `error: ${e.message}`; log("cloud switch:", e.message); }
  }
  return {
    ping(role, opts = {}) { if (role === "pc" || role === "cloud") last[role] = now(); if (typeof opts.auto === "boolean") auto = opts.auto; },
    tick,
    // Every PC runner closed or lost its connection: start the cloud server after 45 seconds (not after 5 minutes).
    pcGone() { goneAt = now(); if (goneAt - lastStart > 3 * 60000) lastStart = -Infinity; const t = setTimeout(() => tick().catch(() => {}), GONE + 1000); t.unref?.(); },
    // Manual control from the Command Center: start / stop the server, or turn the automatic switch on / off.
    async control(action) {
      if (action === "auto" || action === "manual") { auto = action === "auto"; return; }
      if (!key) throw new Error("Cloud server not connected (GCP_SA_KEY is not set on the Record Book server).");
      if (action === "start") { lastStart = now(); await vmCall("start"); status = `started by you ${new Date(now()).toISOString()}`; return; }
      if (action === "stop") { await vmCall("stop"); status = `stopped by you ${new Date(now()).toISOString()}`; return; }
      if (action.startsWith("size:")) {
        if (resizing) throw new Error("A size change is already running.");
        const type = action.slice(5); status = `resizing to ${type}…`;
        resizing = resize(type).catch((e) => { status = `resize error: ${e.message}`; }).finally(() => { resizing = null; });
        return;
      }
      throw new Error("Unknown action.");
    },
    async state() {
      let vmState = null, machineType = null; if (key) { try { const i = await vmInfo(); vmState = i.status; machineType = i.machineType; } catch (e) { vmState = `error: ${e.message.slice(0, 80)}`; } }
      return { enabled: !!key, auto, vm, zone, vmState, machineType, resizing: !!resizing, sizes: SIZES, pcLastPing: last.pc || null, cloudLastPing: last.cloud || null, status };
    },
  };
}
