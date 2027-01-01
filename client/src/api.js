const BASE = (import.meta.env?.VITE_API_URL || globalThis.RTL_API_BASE || "").replace(/\/$/, "");
let token = null; // kept in memory; only the Command Center web tab also holds it in that tab's own session (keep.js)

export const setToken = (t) => { token = t; };
export const getToken = () => token;
export const hasToken = () => Boolean(token);

export class ApiError extends Error {
  constructor(msg, status, body) { super(msg); this.status = status; this.body = body; }
}

export async function api(path, { method = "GET", body, headers = {} } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
    credentials: "omit",
    cache: "no-store",
    referrerPolicy: "no-referrer",
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty */ }
  if (!res.ok) throw new ApiError(data?.error || `Request failed (${res.status})`, res.status, data);
  return data;
}

/** Binary request (encrypted file chunks). Returns the Response. */
export async function rawFetch(path, { method = "GET", body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(body ? { "Content-Type": "application/octet-stream" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body, credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer",
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try { msg = (await res.json()).error || msg; } catch { /* binary */ }
    throw new ApiError(msg, res.status);
  }
  return res;
}
