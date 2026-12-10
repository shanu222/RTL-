import { useMemo, useState } from "react";
import { Field, Select } from "./ui.jsx";
import Icon from "./icons.jsx";
import { blankRecord, normalize, uid } from "./schema.js";
import { generatePassword } from "./crypto.js";

const OWNER = "shanu222";
const ADMIN_EMAIL = "shahnawaz@sustainablesolution360.com";
const MAIL_DOMAIN = "sustainablesolution360.com";
const R2_ACCOUNT = "df11a2675ea1cd1802e49eab8310b35d";
const TYPES = ["Web app", "Android app", "Website", "Game", "Internal tool", "API / Backend"];

const slugify = (s) => s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 40);
const secret = (bytes = 48) => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export function plan(o) {
  const slug = slugify(o.name) || "new-app";
  const pkg = `com.resiliencetechlabs.${slug.replace(/-/g, "")}`;
  const web = o.frontend !== "None";
  const frontendUrl = o.domain ? `https://${o.domain}` : o.frontend === "Cloudflare Pages" ? `https://${slug}.pages.dev` : web ? `https://${slug}.vercel.app` : "";
  const apiUrl = o.backend ? `https://${slug}-api-production.up.railway.app` : "";
  return { slug, pkg, frontendUrl, apiUrl, repo: `https://github.com/${OWNER}/${slug}`, bucket: `${slug}-media`, service: `${slug}-api` };
}

export function buildProject(o) {
  const p = plan(o);
  const web = o.frontend !== "None";
  const r = normalize(blankRecord());
  const adminPassword = generatePassword(20);
  r.name = o.name.trim(); r.kind = o.kind; r.status = "Draft"; r.owner = "RTL"; r.summary = o.summary.trim(); r.tags = ["new"];
  r.repo = { url: p.repo, visibility: "Private", shouldBePrivate: false, branch: "main" };
  r.frontend = { stack: o.stack, host: o.frontend, url: p.frontendUrl, project: o.frontend === "None" ? "" : p.slug };
  r.backend = { has: o.backend, stack: o.backend ? "Node + Express" : "", host: "Railway", url: p.apiUrl, project: o.backend ? `${p.slug}/${p.service}` : "", database: o.database ? "Railway Postgres" : "" };
  r.domains = o.domain || "";
  if (o.android) r.android = { packageId: p.pkg, playStatus: "Not created", playUrl: "" };
  if (o.admin) r.admin = { has: true, url: p.frontendUrl ? `${p.frontendUrl}/admin` : "", username: ADMIN_EMAIL, password: adminPassword, notes: "Created by New project." };
  const env = [];
  const add = (key, value, where) => env.push({ id: uid(), key, value, where });
  if (o.backend) {
    add("NODE_ENV", "production", "Railway");
    if (o.database) add("DATABASE_URL", "${{Postgres.DATABASE_URL}}", "Railway");
    add("SESSION_SECRET", secret(), "Railway");
    add("JWT_SECRET", secret(), "Railway");
    add("ENCRYPTION_KEY", secret(32), "Railway");
    if (p.frontendUrl) { add("APP_URL", p.frontendUrl, "Railway"); add("CORS_ORIGINS", p.frontendUrl, "Railway"); }
    if (o.admin) { add("ADMIN_EMAIL", ADMIN_EMAIL, "Railway"); add("ADMIN_PASSWORD", adminPassword, "Railway"); }
    if (o.r2) { add("R2_ACCOUNT_ID", R2_ACCOUNT, "Railway"); add("R2_BUCKET", p.bucket, "Railway"); add("R2_ACCESS_KEY_ID", "", "Railway"); add("R2_SECRET_ACCESS_KEY", "", "Railway"); add("R2_PUBLIC_URL", "", "Railway"); }
    if (o.email) { add("RESEND_API_KEY", "", "Railway"); add("MAIL_FROM", `${o.name.trim()} <noreply@${MAIL_DOMAIN}>`, "Railway"); }
    if (o.ai) { add("OPENAI_API_KEY", "", "Railway"); add("GEMINI_API_KEY", "", "Railway"); }
  }
  if (o.frontend === "Vercel" && o.backend) add(o.stack.startsWith("Next") ? "NEXT_PUBLIC_API_URL" : "VITE_API_URL", p.apiUrl, "Vercel");
  if (o.frontend === "Cloudflare Pages" && o.backend) add("VITE_API_URL", p.apiUrl, "Cloudflare");
  r.env = env;
  const t = (label) => ({ id: uid(), label, done: false });
  r.tasks = [
    t(`Create private GitHub repo ${OWNER}/${p.slug}`),
    o.backend && t(`Railway: new project "${p.slug}" → deploy the repo → rename service to "${p.service}"`),
    o.database && t("Railway: add PostgreSQL to the project"),
    o.backend && t('Railway: paste variables (copy "Railway" below) and generate a domain'),
    o.backend && web && t("Update the frontend API URL if the Railway domain differs"),
    o.frontend === "Vercel" && t(`Vercel: import the repo as "${p.slug}" and paste variables (copy "Vercel")`),
    o.frontend === "Cloudflare Pages" && t(`Cloudflare Pages: connect the repo as "${p.slug}"`),
    o.r2 && t(`Cloudflare R2: create bucket "${p.bucket}" and a token (Object Read & Write, this bucket only)`),
    o.email && t(`Resend: create a sending key for ${MAIL_DOMAIN} and paste it into RESEND_API_KEY`),
    o.domain && t(`Point ${o.domain} to the frontend (DNS) and add it to CORS_ORIGINS`),
    o.android && t(`Play Console: create the app with package ${p.pkg}, add privacy policy URL`),
    o.android && t("Keep the signing keystore and its passwords in this record's Files"),
    t("Run Sync and a Security check"),
  ].filter(Boolean);
  r.notes = `Created ${new Date().toLocaleDateString()} with New project.`;
  return r;
}

export default function ProjectWizard({ onCreate, onCancel }) {
  const [o, setO] = useState({ name: "", kind: "Web app", summary: "", stack: "React + Vite", frontend: "Vercel", backend: true, database: true, admin: true, r2: false, email: false, ai: false, android: false, domain: "" });
  const set = (k, v) => setO((x) => ({ ...x, [k]: v, ...(k === "kind" && (v === "Android app" || v === "Game") ? { android: true } : {}), ...(k === "kind" && v === "API / Backend" ? { frontend: "None", backend: true } : {}) }));
  const p = useMemo(() => plan(o), [o]);
  const Toggle = ({ k, label }) => <label className="check"><input type="checkbox" checked={o[k]} onChange={(e) => set(k, e.target.checked)} />{label}</label>;

  return (
    <div className="detail">
      <div className="detail-head"><button className="ghost" onClick={onCancel}><Icon name="back" size={16} /><span>Records</span></button></div>
      <h1>New project</h1>
      <div className="wizard">
        <form className="card" onSubmit={(e) => { e.preventDefault(); if (o.name.trim()) onCreate(buildProject(o)); }}>
          <div className="fields">
            <Field label="Project name"><input value={o.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Smart Tutor" required autoFocus /></Field>
            <Field label="Type"><Select value={o.kind} onChange={(v) => set("kind", v)} options={TYPES} /></Field>
            <Field label="Short description" wide><input value={o.summary} onChange={(e) => set("summary", e.target.value)} /></Field>
            <Field label="Frontend stack"><Select value={o.stack} onChange={(v) => set("stack", v)} options={["React + Vite", "Next.js", "React + Vite + Capacitor", "Static HTML"]} /></Field>
            <Field label="Frontend hosting"><Select value={o.frontend} onChange={(v) => set("frontend", v)} options={["Vercel", "Cloudflare Pages", "None"]} /></Field>
            <Field label="Custom domain (optional)" wide><input value={o.domain} onChange={(e) => set("domain", e.target.value.trim().replace(/^https?:\/\//, ""))} placeholder="app.sustainablesolution360.com" /></Field>
          </div>
          <h4>Includes</h4>
          <div className="toggles">
            <Toggle k="backend" label="Backend API (Railway)" />
            {o.backend && <Toggle k="database" label="PostgreSQL database" />}
            <Toggle k="admin" label="Admin panel" />
            {o.backend && <Toggle k="r2" label="File storage (Cloudflare R2)" />}
            {o.backend && <Toggle k="email" label="Email (Resend)" />}
            {o.backend && <Toggle k="ai" label="AI keys" />}
            <Toggle k="android" label="Android app (Google Play)" />
          </div>
          <div className="detail-head" style={{ marginTop: 18 }}><div className="spacer" /><button type="button" className="ghost" onClick={onCancel}>Cancel</button><button className="primary" disabled={!o.name.trim()}>Create project</button></div>
        </form>
        <aside className="card plan">
          <h3>Names</h3>
          <dl>
            <dt>Repository</dt><dd>{OWNER}/{p.slug}</dd>
            {o.frontend !== "None" && <><dt>{o.frontend}</dt><dd>{p.slug}</dd><dt>Website</dt><dd>{p.frontendUrl}</dd></>}
            {o.backend && <><dt>Railway service</dt><dd>{p.service}</dd><dt>API</dt><dd>{p.apiUrl}</dd></>}
            {o.backend && o.r2 && <><dt>R2 bucket</dt><dd>{p.bucket}</dd></>}
            {o.android && <><dt>Package</dt><dd>{p.pkg}</dd></>}
            {o.admin && <><dt>Admin login</dt><dd>{ADMIN_EMAIL}</dd></>}
          </dl>
          <p className="muted small">Secrets and the admin password are generated and saved encrypted.</p>
        </aside>
      </div>
    </div>
  );
}
