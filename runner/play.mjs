// Google Play through the Play Developer API with the service account from the Record Book: read the live versions and
// upload a signed AAB to a track. The upload is one "edit": nothing changes on Play until it is committed.
import fs from "node:fs";
import crypto from "node:crypto";

const API = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications", UP = "https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications";
const b64 = (s) => Buffer.from(s).toString("base64url");
export async function playToken(saJson, f = fetch, scope = "https://www.googleapis.com/auth/androidpublisher") {
  const sa = typeof saJson === "string" ? JSON.parse(saJson) : saJson, now = Math.floor(Date.now() / 1000);
  const head = `${b64(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64(JSON.stringify({ iss: sa.client_email, scope, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3000 }))}`;
  const jwt = `${head}.${crypto.createSign("RSA-SHA256").update(head).sign(sa.private_key).toString("base64url")}`;
  const j = await (await f("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }) })).json();
  if (!j.access_token) throw new Error(`Google sign-in failed: ${j.error_description || j.error || "no token"}`); return j.access_token;
}
export async function playUpload({ saJson, pkg, aab, track = "internal", notes = "", draft = false, f = fetch }) {
  if (!/\.aab$/i.test(aab) || !fs.existsSync(aab)) throw new Error("Give the full path of the signed .aab file.");
  const H = { authorization: `Bearer ${await playToken(saJson, f)}` };
  const call = async (url, o = {}) => { const r = await f(url, { ...o, headers: { ...H, ...(o.headers || {}) } }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`Google Play said ${r.status}: ${j.error?.message || ""}`); return j; };
  const edit = await call(`${API}/${pkg}/edits`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  try {
    const b = await call(`${UP}/${pkg}/edits/${edit.id}/bundles?uploadType=media`, { method: "POST", headers: { "content-type": "application/octet-stream" }, body: fs.readFileSync(aab) });
    await call(`${API}/${pkg}/edits/${edit.id}/tracks/${encodeURIComponent(track)}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ track, releases: [{ versionCodes: [String(b.versionCode)], status: draft ? "draft" : "completed", ...(notes ? { releaseNotes: [{ language: "en-US", text: notes.slice(0, 490) }] } : {}) }] }) });
    await call(`${API}/${pkg}/edits/${edit.id}:commit`, { method: "POST" });
    return { versionCode: b.versionCode, track, draft };
  } catch (e) { await call(`${API}/${pkg}/edits/${edit.id}`, { method: "DELETE" }).catch(() => {}); throw e; }
}
// The live version of an app from the Record Book's last sync ("1.4 (code 12)").
export function liveVersion(play) {
  const t = (n) => play?.tracks?.find((x) => x.track === n)?.releases?.find((r) => r.status === "completed" || r.status === "inProgress"), r = t("production") || play?.tracks?.flatMap((x) => x.releases || []).find((x) => x.status === "completed");
  return r ? `${r.name || "?"} (code ${(r.versionCodes || []).slice(-1)[0] || "?"})${t("production") ? "" : " — testing"}` : "";
}
