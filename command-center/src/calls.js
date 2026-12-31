import { Capacitor, registerPlugin } from "@capacitor/core";
import { api } from "@rb/api.js";
import { WEB, getServer } from "./boot.js";

// Calls from the team. This device gets its own key that can only hear "ring" (never open the vault). On the phone a small
// background service waits for calls even when the app is closed; on the web the open page rings, also when it is locked.
export const Native = Capacitor.isNativePlatform() ? registerPlugin("CallAlerts") : null;
const KEY = "cc.ringToken";
export const ringToken = () => { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } };
const base = () => (WEB ? "" : getServer().replace(/\/$/, ""));

export async function registerCalls() {
  let t = ringToken();
  if (t) { const r = await fetch(`${base()}/api/ring/wait?wait=0&after=9e15`, { headers: { Authorization: `Bearer ${t}` } }).catch(() => null); if (r?.status === 401) t = ""; }
  if (!t) { t = (await api("/api/ring/devices", { method: "POST", body: { name: WEB ? `Web ${navigator.platform || ""}` : "Phone app" } })).token; try { localStorage.setItem(KEY, t); } catch {} }
  if (Native) await Native.start({ url: base(), token: t }).catch(() => {});
  return t;
}
// Lets this phone talk on its own call screen: it makes a key, keeps it in the phone's secure store, and the vault gets a copy.
export async function pairTalk(cc, setCC, lang) {
  const t = ringToken(); if (!Native?.talkSetup || !t) return;
  const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 16);
  const need = !cc.callKeys?.[h], r = await Native.talkSetup({ on: !cc.callTalkOff, lang, dev: h, renew: need });
  if (r?.key && !(await setCC((c) => ({ callKeys: Object.fromEntries([...Object.entries(c.callKeys || {}), [h, { key: r.key, at: new Date().toISOString() }]].slice(-12)) })))) await Native.talkSetup({ on: false, lang, dev: h, forget: true }).catch(() => {});
}
export async function answered(id) {
  const t = ringToken(); if (!t || !id) return;
  Native?.stopRinging().catch(() => {});
  await fetch(`${base()}/api/ring/answered`, { method: "POST", headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => {});
}
// Waits for calls while this page is open. Returns a stop function.
export function waitForCalls(onCall, onAnswered) {
  let on = true, cursor = 0; const ac = new AbortController();
  (async () => {
    while (on) {
      const t = ringToken(); if (!t) { await new Promise((r) => setTimeout(r, 5000)); continue; }
      try {
        const r = await fetch(`${base()}/api/ring/wait?after=${cursor}&wait=${cursor ? 45 : 0}`, { headers: { Authorization: `Bearer ${t}` }, signal: ac.signal });
        if (r.status === 401) { try { localStorage.removeItem(KEY); } catch {} continue; }
        if (!r.ok) throw new Error(String(r.status));
        const j = await r.json(), first = !cursor; cursor = j.cursor || cursor;
        for (const e of j.events) { if (e.type === "answered") onAnswered(e.id); else if (!first || Date.now() - e.at < 90000) onCall(e); }
      } catch { if (on) await new Promise((r) => setTimeout(r, 8000)); }
    }
  })();
  return () => { on = false; ac.abort(); };
}

let ctx = null, timer = null;
export function startTone() {
  stopTone();
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const ring = () => { for (const [at, f] of [[0, 660], [.18, 880], [.36, 660], [.54, 880]]) { const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + .02); g.gain.exponentialRampToValueAtTime(0.0001, t + .17); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + .18); } navigator.vibrate?.([300, 150, 300]); };
    ring(); timer = setInterval(ring, 2000);
  } catch {}
}
export function stopTone() { clearInterval(timer); timer = null; try { ctx?.close(); } catch {} ctx = null; navigator.vibrate?.(0); }
