// Company memory: everything the team says and does is written to plain files, and the relevant parts are
// given back to every new job, so the team keeps getting better at Shahnawaz's work.
// If Google Drive for Desktop is installed, the folder lives inside "My Drive" and syncs to Google Drive.
import fs from "node:fs";
import path from "node:path";

const day = () => new Date().toISOString().slice(0, 10);
const time = () => new Date().toLocaleString("en-GB", { hour12: false });

function findDrive() {
  if (process.platform !== "win32") return null;
  for (const l of "GHIJKLMNOPQRSTUVWXYZ") {
    const p = `${l}:\\My Drive`;
    try { if (fs.existsSync(p)) return path.join(p, "RTL Command Center", "memory"); } catch {}
  }
  return null;
}

export function makeMemory(here, getSetting) {
  const dir = () => {
    const d = getSetting("memoryDir") || findDrive() || path.join(here, "company-memory");
    for (const sub of ["chats", "jobs", "members", "daily"]) fs.mkdirSync(path.join(d, sub), { recursive: true });
    return d;
  };
  const add = (rel, text) => { try { fs.appendFileSync(path.join(dir(), rel), text.endsWith("\n") ? text : text + "\n"); } catch {} };
  const read = (rel, max = 6000) => { try { const t = fs.readFileSync(path.join(dir(), rel), "utf8"); return t.length > max ? "…" + t.slice(-max) : t; } catch { return ""; } };

  return {
    where: () => dir(),
    onDrive: () => dir().includes("My Drive"),
    chat(who, text) { add(`chats/${day()}.md`, `[${time()}] ${who}: ${String(text).replace(/\s+/g, " ").trim()}`); },
    job(agent, q, status, result, lessons) {
      add(`jobs/${day()}.md`, `\n## [${time()}] ${agent.name} (${agent.role}) — ${status}\nTask: ${q.text}\nResult: ${String(result || "").slice(0, 1500)}\n`);
      add(`members/${agent.id}.md`, `\n[${day()}] ${status}: ${String(q.text).slice(0, 200)} → ${String(result || "").slice(0, 300)}`);
      if (lessons?.trim()) { add(`members/${agent.id}.md`, `Lessons (${day()}):\n${lessons.trim().slice(0, 1500)}`); add("lessons.md", `\n[${day()}] ${agent.name}: ${lessons.trim().slice(0, 1500)}`); }
    },
    note(agentId, text) { add(`members/${agentId}.md`, `Note (${day()}): ${text}`); add("lessons.md", `\n[${day()}] ${agentId}: ${text}`); },
    daily(text) { add(`daily/${day()}.md`, `\n# Daily update ${time()}\n${text}`); },
    member: (id) => read(`members/${id}.md`, 5000),
    company: () => read("lessons.md", 4000),
    recentChats: (max = 3000) => read(`chats/${day()}.md`, max),
    // Everything in the memory folder as { "chats/2026-12-31.md": "...", ... } — for the copy kept in the Record Book.
    exportAll() {
      const out = {}, root = dir();
      const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, f.name);
        if (f.isDirectory()) walk(p); else if (f.name.endsWith(".md")) out[path.relative(root, p).split(path.sep).join("/")] = fs.readFileSync(p, "utf8");
      } };
      try { walk(root); } catch {}
      return out;
    },
    importAll(files) {
      const root = dir();
      for (const [rel, text] of Object.entries(files || {})) {
        if (rel.includes("..")) continue;
        const p = path.join(root, ...rel.split("/")); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text);
      }
    },
    search(query, limit = 40) {
      const words = String(query).toLowerCase().split(/\s+/).filter((w) => w.length > 2);
      if (!words.length) return [];
      const hits = [];
      const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, f.name);
        if (f.isDirectory()) walk(p);
        else if (f.name.endsWith(".md")) for (const line of fs.readFileSync(p, "utf8").split("\n")) {
          const l = line.toLowerCase(), score = words.filter((w) => l.includes(w)).length;
          if (score) hits.push({ score, text: `${path.relative(dir(), p)}: ${line.slice(0, 300)}` });
        }
      } };
      try { walk(dir()); } catch {}
      return hits.sort((a, b) => b.score - a.score).slice(0, limit).map((h) => h.text);
    },
  };
}
