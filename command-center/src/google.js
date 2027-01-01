// "Connect with Google": he picks the account and taps Allow; no password, app password or 2-step setup needed.
import { api } from "@rb/api.js";
import { rpc } from "./voice.js";
export const REDIRECT = "https://rtl-production.up.railway.app/api/google/callback";
const b64 = (u) => btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), rnd = () => b64(crypto.getRandomValues(new Uint8Array(32)));
export function readClient(text) {
  let j; try { j = JSON.parse(text); } catch {} const w = j?.web;
  if (!w?.client_id || !w.client_secret) throw new Error('This isn\'t the right file. It must be the JSON of a "Web application" client.');
  if (!(w.redirect_uris || []).includes(REDIRECT)) throw new Error(`The client needs this redirect address: ${REDIRECT}`);
  return { id: w.client_id, secret: w.client_secret };
}
export const GMAIL = { scope: "openid email https://mail.google.com/", op: "google-connect" }, YOUTUBE = { scope: "openid email https://www.googleapis.com/auth/youtube", op: "yt-connect" };
export async function connectGoogle(clientId, hint, alive = () => true, what = GMAIL) {
  const state = rnd(), verifier = rnd(), win = window.open("", "_blank"); // opened at the tap, or the browser blocks it
  try {
    const challenge = b64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
    await api("/api/google/start", { method: "POST", body: { state } });
    const url = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: clientId, redirect_uri: REDIRECT, response_type: "code", scope: what.scope, access_type: "offline", prompt: hint ? "consent" : "select_account consent", ...(hint ? { login_hint: hint } : {}), state, code_challenge: challenge, code_challenge_method: "S256" })}`;
    if (win) win.location.href = url; else window.open(url, "_blank");
  } catch (e) { win?.close(); throw e; }
  for (const end = Date.now() + 5 * 60000; Date.now() < end && alive();) {
    await new Promise((r) => setTimeout(r, 2500)); const r = await api(`/api/google/result?state=${state}`).catch(() => ({ waiting: true }));
    if (r.gone) break; if (r.error) throw new Error(r.error); if (r.code) return rpc(what.op, { code: r.code, verifier, redirect: REDIRECT }, 60000);
  }
  throw new Error("Google's page wasn't finished in time. Try again.");
}
