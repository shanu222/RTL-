import { useState } from "react";
import { Field, SecretInput, Select } from "./ui.jsx";
import { KINDS, STATUSES, OWNERS, VISIBILITY, SEVERITIES, FINDING_STATUS, HOSTS, PLATFORMS, uid } from "./schema.js";
import { generatePassword } from "./crypto.js";

export default function RecordForm({ initial, onSave, onCancel }) {
  const [r, setR] = useState(() => structuredClone(initial));
  const [err, setErr] = useState("");
  const set = (path, value) => setR((prev) => {
    const next = structuredClone(prev);
    const keys = path.split(".");
    let o = next;
    for (const k of keys.slice(0, -1)) o = o[k];
    o[keys.at(-1)] = value;
    return next;
  });
  const listSet = (list, id, key, value) => setR((p) => ({ ...p, [list]: p[list].map((x) => (x.id === id ? { ...x, [key]: value } : x)) }));
  const listAdd = (list, item) => setR((p) => ({ ...p, [list]: [...p[list], { id: uid(), ...item }] }));
  const listDel = (list, id) => setR((p) => ({ ...p, [list]: p[list].filter((x) => x.id !== id) }));
  const t = (path) => ({ value: path.split(".").reduce((o, k) => o[k], r) ?? "", onChange: (e) => set(path, e.target.value) });

  function submit(e) {
    e.preventDefault();
    if (!r.name.trim()) return setErr("Give the product a name.");
    for (const u of [r.repo.url, r.frontend.url, r.backend.url, r.admin.url, r.android.playUrl, ...r.socials.map((x) => x.url)])
      if (u && !/^https?:\/\//i.test(u)) return setErr(`Links must start with https:// — check "${u}".`);
    onSave({ ...r, name: r.name.trim(), updatedAt: new Date().toISOString() });
  }

  return (
    <form className="detail form" onSubmit={submit} autoComplete="off">
      <div className="detail-head">
        <button type="button" className="ghost" onClick={onCancel}>Cancel</button>
        <div className="spacer" />
        <button className="primary">Save (encrypted)</button>
      </div>
      <h1>{initial.name ? `Edit ${initial.name}` : "New record"}</h1>
      {err && <p className="error">{err}</p>}

      <section className="card"><h3>Basics</h3>
        <div className="fields">
          <Field label="Name"><input {...t("name")} required /></Field>
          <Field label="Type"><Select value={r.kind} onChange={(v) => set("kind", v)} options={KINDS} /></Field>
          <Field label="Status"><Select value={r.status} onChange={(v) => set("status", v)} options={STATUSES} /></Field>
          <Field label="Owner"><Select value={r.owner} onChange={(v) => set("owner", v)} options={OWNERS} /></Field>
          <Field label="Short description" wide><textarea rows={2} {...t("summary")} /></Field>
          <Field label="Tags (comma separated)" wide>
            <input value={r.tags.join(", ")} onChange={(e) => set("tags", e.target.value.split(",").map((s) => s.trim()).filter(Boolean))} />
          </Field>
        </div>
      </section>

      <section className="card"><h3>Source code</h3>
        <div className="fields">
          <Field label="GitHub repository URL" wide><input {...t("repo.url")} placeholder="https://github.com/shanu222/…" /></Field>
          <Field label="Visibility"><Select value={r.repo.visibility} onChange={(v) => set("repo.visibility", v)} options={VISIBILITY} /></Field>
          <Field label="Branch"><input {...t("repo.branch")} /></Field>
          <label className="check"><input type="checkbox" checked={r.repo.shouldBePrivate} onChange={(e) => set("repo.shouldBePrivate", e.target.checked)} /> Should be private</label>
        </div>
      </section>

      <section className="card"><h3>Frontend</h3>
        <div className="fields">
          <Field label="Stack"><input {...t("frontend.stack")} placeholder="React + Vite" /></Field>
          <Field label="Host"><Select value={r.frontend.host} onChange={(v) => set("frontend.host", v)} options={HOSTS} /></Field>
          <Field label="Live URL" wide><input {...t("frontend.url")} placeholder="https://…" /></Field>
          <Field label="Hosting project name"><input {...t("frontend.project")} /></Field>
          <Field label="Custom domains"><input {...t("domains")} placeholder="example.com, www.example.com" /></Field>
        </div>
      </section>

      <section className="card"><h3>Backend</h3>
        <label className="check toggle"><input type="checkbox" checked={r.backend.has} onChange={(e) => set("backend.has", e.target.checked)} /> This product has a backend / API</label>
        {r.backend.has && <div className="fields">
          <Field label="Stack"><input {...t("backend.stack")} placeholder="Node + Express" /></Field>
          <Field label="Host"><Select value={r.backend.host} onChange={(v) => set("backend.host", v)} options={HOSTS} /></Field>
          <Field label="API URL" wide><input {...t("backend.url")} placeholder="https://…up.railway.app" /></Field>
          <Field label="Hosting project name"><input {...t("backend.project")} /></Field>
          <Field label="Database"><input {...t("backend.database")} placeholder="Railway Postgres" /></Field>
        </div>}
      </section>

      <section className="card"><h3>Android / Google Play</h3>
        <div className="fields">
          <Field label="Package name"><input {...t("android.packageId")} placeholder="com.example.app" /></Field>
          <Field label="Play status"><input {...t("android.playStatus")} placeholder="Production / Draft / In review" /></Field>
          <Field label="Play Store link" wide><input {...t("android.playUrl")} placeholder="https://play.google.com/store/apps/details?id=…" /></Field>
        </div>
      </section>

      <section className="card admin-card"><h3>Admin system</h3>
        <label className="check toggle"><input type="checkbox" checked={r.admin.has} onChange={(e) => set("admin.has", e.target.checked)} /> This product has an admin panel</label>
        {r.admin.has && <div className="fields">
          <Field label="Admin panel URL" wide><input {...t("admin.url")} placeholder="https://…/admin" /></Field>
          <Field label="Admin username / email"><input {...t("admin.username")} autoComplete="off" /></Field>
          <Field label="Admin password"><SecretInput value={r.admin.password} onChange={(v) => set("admin.password", v)} onGenerate={() => set("admin.password", generatePassword())} /></Field>
          <Field label="Notes (2FA, recovery codes location, who has access…)" wide><textarea rows={2} {...t("admin.notes")} /></Field>
        </div>}
      </section>

      <section className="card"><h3>Social media accounts</h3>
        {r.socials.map((x) => (
          <div className="sub" key={x.id}>
            <div className="fields">
              <Field label="Platform"><Select value={x.platform} onChange={(v) => listSet("socials", x.id, "platform", v)} options={PLATFORMS} /></Field>
              <Field label="Username / handle"><input value={x.handle} onChange={(e) => listSet("socials", x.id, "handle", e.target.value)} placeholder="@resilience_technologies_labs" /></Field>
              <Field label="Profile link" wide><input value={x.url} onChange={(e) => listSet("socials", x.id, "url", e.target.value)} placeholder="https://instagram.com/…" /></Field>
              <Field label="Login email"><input value={x.email} onChange={(e) => listSet("socials", x.id, "email", e.target.value)} autoComplete="off" /></Field>
              <Field label="Login phone"><input value={x.phone} onChange={(e) => listSet("socials", x.id, "phone", e.target.value)} autoComplete="off" /></Field>
              <Field label="Password"><SecretInput value={x.password} onChange={(v) => listSet("socials", x.id, "password", v)} onGenerate={() => listSet("socials", x.id, "password", generatePassword(20))} /></Field>
              <Field label="2FA / backup codes / recovery email"><textarea rows={2} value={x.twoFA} onChange={(e) => listSet("socials", x.id, "twoFA", e.target.value)} /></Field>
              <Field label="Notes (who manages it, Meta Business Suite, ads account…)" wide><input value={x.notes} onChange={(e) => listSet("socials", x.id, "notes", e.target.value)} /></Field>
            </div>
            <button type="button" className="ghost danger sm" onClick={() => listDel("socials", x.id)}>Remove</button>
          </div>
        ))}
        <button type="button" className="ghost" onClick={() => listAdd("socials", { platform: "Instagram", handle: "", url: "", email: "", phone: "", password: "", twoFA: "", notes: "" })}>+ Add social account</button>
      </section>

      <section className="card"><h3>Accounts & credentials</h3>
        {r.credentials.map((c) => (
          <div className="sub" key={c.id}>
            <div className="fields">
              <Field label="Label"><input value={c.label} onChange={(e) => listSet("credentials", c.id, "label", e.target.value)} placeholder="Railway Postgres, Firebase, Resend…" /></Field>
              <Field label="URL"><input value={c.url} onChange={(e) => listSet("credentials", c.id, "url", e.target.value)} /></Field>
              <Field label="Username / email"><input value={c.username} onChange={(e) => listSet("credentials", c.id, "username", e.target.value)} autoComplete="off" /></Field>
              <Field label="Password / key"><SecretInput value={c.password} onChange={(v) => listSet("credentials", c.id, "password", v)} onGenerate={() => listSet("credentials", c.id, "password", generatePassword())} /></Field>
              <Field label="Notes" wide><input value={c.notes} onChange={(e) => listSet("credentials", c.id, "notes", e.target.value)} /></Field>
            </div>
            <button type="button" className="ghost danger sm" onClick={() => listDel("credentials", c.id)}>Remove</button>
          </div>
        ))}
        <button type="button" className="ghost" onClick={() => listAdd("credentials", { label: "", url: "", username: "", password: "", notes: "" })}>+ Add account</button>
      </section>

      <section className="card"><h3>Environment variables</h3>
        {r.env.map((e) => (
          <div className="sub env-row" key={e.id}>
            <input value={e.key} onChange={(ev) => listSet("env", e.id, "key", ev.target.value.toUpperCase())} placeholder="NAME" />
            <SecretInput value={e.value} onChange={(v) => setR((p) => ({ ...p, env: p.env.map((x) => (x.id === e.id ? { ...x, value: v, auto: false } : x)) }))} placeholder="value (optional)" />
            <input value={e.where} onChange={(ev) => listSet("env", e.id, "where", ev.target.value)} placeholder="Railway / Vercel" />
            <button type="button" className="ghost danger sm" onClick={() => listDel("env", e.id)}>×</button>
          </div>
        ))}
        <button type="button" className="ghost" onClick={() => listAdd("env", { key: "", value: "", where: r.backend.has ? "Railway" : "Vercel" })}>+ Add variable</button>
      </section>

      <section className="card"><h3>Security findings</h3>
        {r.findings.map((f) => (
          <div className="sub" key={f.id}>
            <div className="fields">
              <Field label="Severity"><Select value={f.severity} onChange={(v) => listSet("findings", f.id, "severity", v)} options={SEVERITIES} /></Field>
              <Field label="Status"><Select value={f.status} onChange={(v) => listSet("findings", f.id, "status", v)} options={FINDING_STATUS} /></Field>
              <Field label="Title" wide><input value={f.title} onChange={(e) => listSet("findings", f.id, "title", e.target.value)} /></Field>
              <Field label="Details / how to fix" wide><textarea rows={3} value={f.detail} onChange={(e) => listSet("findings", f.id, "detail", e.target.value)} /></Field>
            </div>
            <button type="button" className="ghost danger sm" onClick={() => listDel("findings", f.id)}>Remove</button>
          </div>
        ))}
        <button type="button" className="ghost" onClick={() => listAdd("findings", { severity: "Medium", title: "", detail: "", status: "Open" })}>+ Add finding</button>
      </section>

      <section className="card"><h3>Notes</h3><textarea rows={4} {...t("notes")} /></section>
      <div className="detail-head"><div className="spacer" /><button className="primary">Save (encrypted)</button></div>
    </form>
  );
}
