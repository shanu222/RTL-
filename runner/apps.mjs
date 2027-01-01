// RTL apps registry: one entry per Play app / web app — where its real project and signing key are on this PC,
// the version live on Google Play, and how to reach its admin panel's API directly (no browser, no admin page).
// Paths and admin API details stay in apps.local.json on this PC (never committed); a summary without paths or
// secrets is copied into the vault so the phone app can show every app, its admin status and its assigned member.
import fs from "node:fs";
import path from "node:path";
import { mapFor, V as MAP_V } from "./admin-map.mjs";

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
      admin: !!a.adminApi?.base, adminOk: a.adminOk ?? null, adminError: a.adminError || "", hasAdmin: a.hasAdmin !== false && !!(a.hasAdmin || a.adminApi?.base || a.adminUrl), adminUrl: a.adminUrl || "", project: !!a.projectDir, file: a.bookFile || "", adminSaved: !!a.adminSaved, signing: !!a.keystore, updatedAt: a.updatedAt })),
    // What the "Admin panels" page shows: the lists that can be read, and what may be changed in each.
    resources(name) {
      const a = find(name), api = a?.adminApi || {}; if (Array.isArray(api.resources) && api.resources.length) return api.resources.slice(0, 60);
      const eps = [], add = (m, p, field) => { if (p && /^\//.test(p)) eps.push({ m: String(m || "GET").toUpperCase(), p: p.split(/[?\s]/)[0].replace(/\{(\w+)\}|<(\w+)>/g, ":$1$2"), field }); };
      const walk = (e) => {
        if (!e) return;
        if (typeof e === "string") { for (const m of e.matchAll(/\b(GET|POST|PUT|PATCH|DELETE)\b[\s:]+(\/[^\s,;)]*)/gi)) add(m[1], m[2]); if (/^\//.test(e)) add("GET", e); }
        else if (Array.isArray(e)) e.forEach(walk);
        else if (e.path) for (const m of String(e.method || e.methods || "GET").split(/[\s,/|]+/)) add(m, e.path, e.fileField || e.field);
        else for (const [k, v] of Object.entries(e)) { const h = k.match(/^(GET|POST|PUT|PATCH|DELETE)\s+(\/\S+)/i); if (h) add(h[1], h[2]); else walk(v); }
      };
      walk(api.endpoints);
      const out = new Map();
      for (const e of eps) {
        const base = e.p.replace(/\/:\w+$/, ""), item = base !== e.p; if (/:/.test(base) || /log(in|out)|\/auth\/|session/i.test(base)) continue;
        const r = out.get(base) || { name: base.split("/").filter((x) => x && !/^(api|admin|v\d)$/i.test(x)).join(" ").replace(/[-_]/g, " ") || base };
        if (e.m === "GET" && !item) r.list = base;
        if (item && /PUT|PATCH/.test(e.m)) { r.item = e.p; r.save = e.m; }
        if (item && e.m === "DELETE") { r.item ||= e.p; r.del = true; }
        if (e.m === "POST" && !item) { r.add = base; if (e.field) r.upload = { path: base, field: e.field }; }
        out.set(base, r);
      }
      return [...out.values()].filter((r) => r.list || r.upload || r.add).slice(0, 60);
    },
    // Fills in the admin connections that were read from the apps' code. What already works is left alone.
    // Returns the apps to test now, each once per map version, so a wrong password is never tried again and again.
    applyMap() {
      const test = [];
      for (const a of load()) {
        const m = mapFor(a); if (!m || a.mapV === (m.v || MAP_V)) continue;
        if (m.none) { if (!a.adminOk) this.update(a.name, { mapV: m.v || MAP_V, hasAdmin: false }); }
        else if (a.adminOk) this.update(a.name, { mapV: m.v || MAP_V, hasAdmin: true, ...(a.adminApi?.resources?.length ? {} : { adminApi: { ...m.adminApi, base: a.adminApi.base } }) }); // it works: only add the lists it lacks
        else { this.update(a.name, { mapV: m.v || MAP_V, hasAdmin: true, adminApi: m.adminApi, adminOk: null, adminError: m.keyAt ? "Waiting for its key" : "" }); if (!m.keyAt) test.push(a.name); }
      }
      return test;
    },
    // Tries the connection with one harmless read and remembers whether it works.
    async check(name, login) {
      const a = find(name), r = this.resources(name).find((x) => x.list); if (!a?.adminApi?.base || !r) return { ok: false, error: "Its admin API isn't mapped yet." };
      let ok = false, error = ""; try { const s = Number((await this.call(name, "GET", r.list, undefined, login)).slice(0, 3)); ok = s >= 200 && s < 300; if (!ok) error = `The server answered ${s}.`; } catch (e) { error = e.message; }
      this.update(a.name, { adminOk: ok, adminError: error.slice(0, 160) }); return { ok, error };
    },
    // Sends a file as the admin page does (multipart form), with the same admin sign-in.
    async upload(name, p, file, field, extra, login) {
      const fd = new FormData(); for (const [k, v] of Object.entries(extra || {})) fd.append(k, typeof v === "string" ? v : JSON.stringify(v));
      const ext = path.extname(file).toLowerCase(), type = { ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".pdf": "application/pdf", ".mp3": "audio/mpeg" }[ext] || "application/octet-stream";
      fd.append(field, new Blob([fs.readFileSync(file)], { type }), path.basename(file));
      return this.call(name, "POST", p, fd, login);
    },
    // Call an app's admin API with the admin login Shahnawaz saved in Connect (vault) — logs in once, keeps the token.
    async call(name, method, p, body, login, max = 6000) {
      if (/^https?:|^\/\/|\.\.|[\s\\]/i.test(String(p))) throw new Error("Only paths of this app are allowed.");
      const a = find(name), act = method !== "GET" && a?.adminApi?.actions?.[String(p).replace(/\/[^/]+$/, "")]; // some apps change things through one address with an "action"
      if (act) { const id = decodeURIComponent(String(p).split("/").pop()), del = method === "DELETE"; if (del && !act[2]) throw new Error("This can't be deleted here."); body = { action: del ? act[2] : act[0], [act[1]]: id, ...(del ? {} : { fields: body || {} }) }; method = "POST"; p = a.adminApi.actionPath; }
      if (!a?.adminApi?.base) throw new Error(`${name}: admin API not connected yet (run "Scan my apps").`);
      const api = a.adminApi, url = (x) => api.base.replace(/\/$/, "") + "/" + String(x).replace(/^\//, "");
      const headers = { "content-type": "application/json", ...(api.headers || {}) };
      let fresh = false;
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
          const cookie = r.headers.get("set-cookie"), at = (f) => f.split(".").reduce((o, k) => o?.[k], j);
          if (!r.ok) throw new Error(`${a.name}: the saved admin login was not accepted (${r.status}${typeof j.error === "string" ? `: ${j.error.slice(0, 90)}` : ""}).`);
          if (j.twoFactor) throw new Error(`${a.name}: its admin asks for an emailed code at every sign-in (2FA is on), so it can't be opened from here.`);
          if (!t && !cookie) throw new Error(`${a.name}: admin login failed (${r.status}).`);
          t = t ? { bearer: t } : { cookie: cookie.split(";")[0], csrf: api.csrfField ? at(api.csrfField) : "" }; fresh = true; tokens.set(a.name, t);
        }
        if (t.bearer) headers.authorization = `Bearer ${t.bearer}`; else { headers.cookie = t.cookie; if (t.csrf) headers["x-csrf-token"] = t.csrf; }
      }
      const form = body instanceof FormData; if (form) delete headers["content-type"]; // fetch writes the form's own header
      const r = await fetch(url(p), { method, headers, body: form ? body : body && method !== "GET" ? JSON.stringify(body) : undefined });
      if (r.status === 401 || r.status === 403) { tokens.delete(a.name); if (r.status === 401 && api.auth === "login" && !fresh) return this.call(name, method, p, body, login, max); } // the old session ended: sign in once more
      const text = await r.text();
      return `${r.status} ${r.statusText}\n${text.slice(0, max)}`;
    },
  };
}
