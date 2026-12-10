// Printable HTML reports (open in a browser, or Print → Save as PDF). Secret values are masked unless you
// explicitly choose to include them — a report with secrets is a plain file, so keep it safe and delete it after use.
import { sevRank } from "./schema.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const SEVC = { Critical: "#b91c1c", High: "#dc2626", Medium: "#d97706", Low: "#2563eb", Info: "#64748b" };
const sec = (v, show) => (!v ? '<span class="m">—</span>' : show ? `<code>${esc(v)}</code>` : '<span class="m">•••••• (hidden)</span>');
const row = (k, v) => (v ? `<tr><th>${esc(k)}</th><td>${v}</td></tr>` : "");
const link = (u) => (u ? `<a href="${esc(u)}">${esc(u)}</a>` : "");

function recordHtml(r, show) {
  const open = r.findings.filter((f) => f.status === "Open" || f.status === "In progress").sort((a, b) => sevRank(a.severity) - sevRank(b.severity));
  return `<section class="rec"><h2>${esc(r.name)} <small>${esc(r.kind)} · ${esc(r.status)} · ${esc(r.owner)}</small></h2>
  ${r.summary ? `<p>${esc(r.summary)}</p>` : ""}
  <table class="kv">
    ${row("Repository", `${link(r.repo.url)} ${r.repo.url ? `(${esc(r.repo.visibility)}, ${esc(r.repo.branch)})` : ""}`)}
    ${row("Frontend", [r.frontend.stack, r.frontend.host, link(r.frontend.url), r.frontend.project].filter(Boolean).map((x) => (x.startsWith("<a") ? x : esc(x))).join(" · "))}
    ${r.backend.has ? row("Backend", [r.backend.stack, r.backend.host, link(r.backend.url), r.backend.project, r.backend.database].filter(Boolean).map((x) => (x.startsWith("<a") ? x : esc(x))).join(" · ")) : ""}
    ${row("Domains", esc(r.domains))}
    ${row("Google Play", r.android.packageId ? `${esc(r.android.packageId)} · ${esc(r.android.playStatus)}` : "")}
    ${r.admin.has ? row("Admin panel", `${link(r.admin.url) || "URL not recorded"}<br>User: ${sec(r.admin.username, show)} · Password: ${sec(r.admin.password, show)}${r.admin.notes ? `<br><span class="m">${esc(r.admin.notes)}</span>` : ""}`) : ""}
  </table>
  ${(r.sync?.vercel?.length || r.sync?.railway?.length) ? `<h3>Live infrastructure</h3><table class="list">${(r.sync.vercel || []).map((v) => `<tr><td>Vercel · ${esc(v.name)}</td><td>${link(v.url)}</td><td>${esc(v.state)}</td></tr>`).join("")}${(r.sync.railway || []).map((v) => `<tr><td>Railway · ${esc(v.project)}/${esc(v.service)}</td><td>${v.domains?.[0] ? link(`https://${v.domains[0]}`) : ""}</td><td>${esc(v.status)}</td></tr>`).join("")}</table>` : ""}
  ${r.socials.length ? `<h3>Social media</h3><table class="list">${r.socials.map((x) => `<tr><td>${esc(x.platform)} ${esc(x.handle)}</td><td>${link(x.url)}</td><td>${sec(x.email, show)} / ${sec(x.password, show)}</td></tr>`).join("")}</table>` : ""}
  ${r.credentials.length ? `<h3>Accounts</h3><table class="list">${r.credentials.map((c) => `<tr><td>${esc(c.label)}</td><td>${link(c.url)}</td><td>${sec(c.username, show)} / ${sec(c.password, show)}</td></tr>`).join("")}</table>` : ""}
  ${r.env.length ? `<h3>Environment variables (${r.env.length})</h3><table class="list">${r.env.map((e) => `<tr><td><code>${esc(e.key)}</code>${e.stale ? " (removed)" : ""}</td><td>${sec(e.value, show)}</td><td class="m">${esc(e.where)}</td></tr>`).join("")}</table>` : ""}
  <h3>Security (${open.length} open)</h3>${open.length ? `<table class="list">${open.map((f) => `<tr><td><span class="sev" style="background:${SEVC[f.severity]}">${esc(f.severity)}</span></td><td><b>${esc(f.title)}</b><div class="pre">${esc(f.detail)}</div></td><td class="m">${esc(f.status)}</td></tr>`).join("")}</table>` : '<p class="ok">No open findings ✔</p>'}
  ${r.notes ? `<h3>Notes</h3><div class="pre">${esc(r.notes)}</div>` : ""}</section>`;
}

export function buildReport(records, { title, includeSecrets = false } = {}) {
  const open = records.flatMap((r) => r.findings.filter((f) => f.status === "Open" || f.status === "In progress"));
  const c = (s) => open.filter((f) => f.severity === s).length;
  const pub = records.filter((r) => r.repo.url && r.repo.visibility === "Public").length;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>${esc(title)}</title><style>
  body{font-family:Segoe UI,Arial,sans-serif;color:#1b2333;margin:0;background:#f4f6fb}main{max-width:1000px;margin:0 auto;padding:28px}
  header{background:#0b1220;color:#fff;padding:22px 28px;border-radius:12px}header small{color:#8fdacd}
  .warn{background:#fff4e5;border:1px solid #f5c26b;padding:10px 14px;border-radius:8px;margin:14px 0}
  .cards{display:flex;gap:10px;margin:16px 0;flex-wrap:wrap}.card{background:#fff;border-radius:10px;padding:12px 16px;min-width:110px}.card b{font-size:22px;display:block}
  .rec{background:#fff;border-radius:12px;padding:18px 22px;margin:16px 0;page-break-inside:avoid}h2{margin:0 0 6px}h2 small{color:#64748b;font-weight:400;font-size:13px}
  h3{font-size:14px;margin:16px 0 6px;color:#334155}table{width:100%;border-collapse:collapse;font-size:13px}th{text-align:left;width:140px;color:#64748b;font-weight:500;vertical-align:top}
  td,th{padding:5px 6px;border-bottom:1px solid #eef1f6;vertical-align:top}code{background:#f1f5f9;padding:1px 5px;border-radius:4px;font-size:12px;word-break:break-all}
  .m{color:#64748b}.sev{color:#fff;border-radius:99px;padding:1px 8px;font-size:11px;font-weight:600}.pre{white-space:pre-wrap;color:#475569;font-size:12px}.ok{color:#15803d}
  a{color:#0f766e;word-break:break-all}@media print{body{background:#fff}.rec{border:1px solid #ddd}}</style></head><body><main>
  <header><b style="font-size:20px">${esc(title)}</b><br><small>Resilience Technologies Labs · generated ${new Date().toLocaleString()}</small></header>
  ${includeSecrets ? '<div class="warn"><b>This report contains passwords and secret values in plain text.</b> Store it encrypted (e.g. upload it to the record book Files) and delete local copies.</div>' : ""}
  <div class="cards"><div class="card"><b>${records.length}</b>records</div><div class="card"><b style="color:#b91c1c">${c("Critical")}</b>critical</div><div class="card"><b style="color:#dc2626">${c("High")}</b>high</div><div class="card"><b style="color:#d97706">${c("Medium")}</b>medium</div><div class="card"><b style="color:#2563eb">${c("Low")}</b>low</div><div class="card"><b>${pub}</b>public repos</div></div>
  ${records.map((r) => recordHtml(r, includeSecrets)).join("")}
  </main></body></html>`;
}

export function downloadReport(records, opts) {
  const html = buildReport(records, opts);
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const name = `${opts.title.replace(/[^\w -]+/g, "").replace(/\s+/g, "-")}-${new Date().toISOString().slice(0, 10)}.html`;
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
