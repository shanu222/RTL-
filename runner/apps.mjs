// RTL apps registry: one entry per Play app / web app — where its real project and signing key are on this PC,
// the version live on Google Play, and how to reach its admin panel's API directly (no browser, no admin page).
// Paths and admin API details stay in apps.local.json on this PC (never committed); a summary without paths or
// secrets is copied into the vault so the phone app can show every app, its admin status and its assigned member.
import fs from "node:fs";
import path from "node:path";

export function makeApps(here) {
  const FILE = path.join(here, "apps.local.json");
  const load = () => { try { return JSON.parse(fs.readFileSync(FILE, "utf8")); } catch { return []; } };
  const save = (list) => fs.writeFileSync(FILE, JSON.stringify(list, null, 1));
  const key = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const find = (name) => { const k = key(name); return load().find((a) => key(a.name) === k || key(a.package) === k) || load().find((a) => key(a.name).includes(k) || k.includes(key(a.name))); };
  const tokens = new Map();

  return {
    file: FILE,
    list: load,
    replaceAll: (list) => Array.isArray(list) && save(list),
    find,
    update(name, patch) {
      const list = load(), k = key(name), i = list.findIndex((a) => key(a.name) === k);
      const clean = { ...patch }; for (const f of ["password", "keystorePassword", "keyPassword", "token", "secret"]) delete clean[f]; // never stored here
      if (i >= 0) list[i] = { ...list[i], ...clean, name: list[i].name, updatedAt: new Date().toISOString() };
      else list.push({ ...clean, name, updatedAt: new Date().toISOString() });
      save(list); return find(name);
    },
    // What the phone app shows: no paths, no secrets.
    summary: () => load().map((a) => ({ name: a.name, kind: a.kind, package: a.package || "", live: a.liveVersion || "", web: a.webUrl || "",
      admin: !!a.adminApi?.base, adminUrl: a.adminUrl || "", project: !!a.projectDir, file: a.bookFile || "", adminSaved: !!a.adminSaved, signing: !!a.keystore, updatedAt: a.updatedAt })),
    // Sends a file as the admin page does (multipart form), with the same admin sign-in.
    async upload(name, p, file, field, extra, login) {
      const fd = new FormData(); for (const [k, v] of Object.entries(extra || {})) fd.append(k, typeof v === "string" ? v : JSON.stringify(v));
      const ext = path.extname(file).toLowerCase(), type = { ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".pdf": "application/pdf", ".mp3": "audio/mpeg" }[ext] || "application/octet-stream";
      fd.append(field, new Blob([fs.readFileSync(file)], { type }), path.basename(file));
      return this.call(name, "POST", p, fd, login);
    },
    // Call an app's admin API with the admin login Shahnawaz saved in Connect (vault) — logs in once, keeps the token.
    async call(name, method, p, body, login) {
      const a = find(name);
      if (!a?.adminApi?.base) throw new Error(`${name}: admin API not connected yet (run "Scan my apps").`);
      const api = a.adminApi, url = (x) => api.base.replace(/\/$/, "") + "/" + String(x).replace(/^\//, "");
      const headers = { "content-type": "application/json", ...(api.headers || {}) };
      if (api.auth === "token" || api.auth === "bearer") {
        if (!login?.token) throw new Error(`${a.name}: add its admin key in Connect → Apps & admin panels.`);
        headers[api.tokenHeader || "authorization"] = api.tokenHeader ? login.token : `Bearer ${login.token}`;
      } else if (api.auth === "login") {
        if (!login?.user || !login?.password) throw new Error(`${a.name}: add its admin login in Connect → Apps & admin panels.`);
        let t = tokens.get(a.name);
        if (!t) {
          const r = await fetch(url(api.loginPath || "/api/admin/login"), { method: "POST", headers, body: JSON.stringify({ [api.userField || "email"]: login.user, [api.passField || "password"]: login.password }) });
          const j = await r.json().catch(() => ({}));
          t = (api.tokenField || "token").split(".").reduce((o, k) => o?.[k], j);
          const cookie = r.headers.get("set-cookie");
          if (!t && !cookie) throw new Error(`${a.name}: admin login failed (${r.status}).`);
          t = t ? { bearer: t } : { cookie: cookie.split(";")[0] }; tokens.set(a.name, t);
        }
        if (t.bearer) headers.authorization = `Bearer ${t.bearer}`; else headers.cookie = t.cookie;
      }
      const form = body instanceof FormData; if (form) delete headers["content-type"]; // fetch writes the form's own header
      const r = await fetch(url(p), { method, headers, body: form ? body : body && method !== "GET" ? JSON.stringify(body) : undefined });
      if (r.status === 401 || r.status === 403) tokens.delete(a.name);
      const text = await r.text();
      return `${r.status} ${r.statusText}\n${text.slice(0, 6000)}`;
    },
  };
}
