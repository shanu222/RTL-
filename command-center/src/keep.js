// Web only: refreshing the page doesn't ask for the secret code again while your own lock time (Settings) isn't over.
// What is kept: this tab's sign-in (sessionStorage, gone when the tab closes) and the vault key as a browser key object that
// no script can read out. Locking, the lock time, or closing the tab ends it. The secret code is never kept.
import * as vault from "@rb/vault.js";
import { getToken } from "@rb/api.js";
const TAB = "cc.held";
const db = () => new Promise((res, rej) => { const r = indexedDB.open("rtl-held", 1); r.onupgradeneeded = () => r.result.createObjectStore("k"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const act = async (mode, fn) => { const d = await db(); try { return await new Promise((res, rej) => { const t = d.transaction("k", mode), q = fn(t.objectStore("k")); t.oncomplete = () => res(q?.result); t.onerror = () => rej(t.error); }); } finally { d.close(); } };
const read = () => { try { return JSON.parse(sessionStorage.getItem(TAB) || "null"); } catch { return null; } };
const fresh = (h) => h && Date.now() - h.at < h.mins * 60000;
export const held = () => { const h = read(); if (h && !fresh(h)) { drop(); return false; } return !!h; };
export function drop() { const h = read(); try { sessionStorage.removeItem(TAB); } catch {} if (h) act("readwrite", (s) => s.delete(h.id)).catch(() => {}); }

export function keep(mins) {
  let end = false, last = Date.now(), id = read()?.id || crypto.randomUUID();
  const mark = () => { if (!end && vault.openKey().key) try { sessionStorage.setItem(TAB, JSON.stringify({ id, token: getToken(), user: vault.openKey().user, at: last, mins })); } catch {} };
  (async () => {
    try {
      let { key } = vault.openKey(); if (!key) return;
      if (key.extractable) key = await crypto.subtle.importKey("raw", await crypto.subtle.exportKey("raw", key), "AES-GCM", false, ["encrypt", "decrypt"]);
      if (end) return; await act("readwrite", (s) => { s.clear(); return s.put(key, id); }); mark();
    } catch { /* private window: a refresh asks for the code, as before */ }
  })();
  const used = () => { const n = Date.now(); if (n - last > 5000) { last = n; mark(); } }, EV = ["pointerdown", "keydown", "scroll", "touchstart", "cc-activity"];
  EV.forEach((e) => window.addEventListener(e, used, { passive: true }));
  return () => { end = true; EV.forEach((e) => window.removeEventListener(e, used)); };
}
export async function comeBack() {
  const h = read(); if (!fresh(h)) { drop(); return null; }
  try { const key = await act("readonly", (s) => s.get(h.id)); if (!key) throw new Error("gone"); return await vault.carryOn({ key, user: h.user, token: h.token }); } catch { drop(); return null; }
}
