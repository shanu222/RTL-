import crypto from "node:crypto";

// Cloud runner switch: the PC runner pings every minute. When no PC has pinged for 10 minutes (PC off), the server
// starts the owner's Google Cloud server (Compute Engine VM), whose cloud runner then does the work. The cloud runner
// switches its own server off once a PC is back. Needs GCP_SA_KEY (service-account JSON with Compute Instance Admin
// on that VM), and optionally GCP_VM (default "rtl-runner") and GCP_ZONE (default "asia-south1-a"). Without the key
// it does nothing. Only liveness times are kept, in memory — no task or vault data.
const PC_QUIET = 10 * 60 * 1000, CLOUD_QUIET = 5 * 60 * 1000, RETRY = 15 * 60 * 1000;

export function makeCloudSwitch({ env = process.env, fetchImpl = fetch, now = () => Date.now(), log = console.log } = {}) {
  const started = now(), last = { pc: 0, cloud: 0 };
  let lastStart = -Infinity, token = null, tokenExp = 0, status = "idle";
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
  async function startVm() {
    const url = `https://compute.googleapis.com/compute/v1/projects/${key.project_id}/zones/${zone}/instances/${vm}/start`;
    const r = await fetchImpl(url, { method: "POST", headers: { authorization: `Bearer ${await accessToken()}` } });
    if (!r.ok) throw new Error(`start ${r.status}: ${(await r.text()).slice(0, 200)}`);
  }
  async function tick() {
    if (!key) return;
    const t = now();
    const pcQuiet = t - Math.max(last.pc, started) > PC_QUIET, cloudQuiet = t - last.cloud > CLOUD_QUIET;
    if (!pcQuiet || !cloudQuiet || t - lastStart < RETRY) return;
    lastStart = t;
    try { await startVm(); status = `started ${new Date(t).toISOString()}`; log(`cloud switch: PC quiet — started VM ${vm}`); }
    catch (e) { status = `error: ${e.message}`; log("cloud switch:", e.message); }
  }
  return {
    ping(role) { if (role === "pc" || role === "cloud") last[role] = now(); },
    tick,
    state: () => ({ enabled: !!key, vm, zone, pcLastPing: last.pc || null, cloudLastPing: last.cloud || null, status }),
  };
}
