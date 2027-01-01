// The computers that do the team's work (PCs and the cloud server): which are on, how busy each is, which one takes the
// next task, and moving, scheduling and stopping tasks. Used by the app and by every runner, so all follow the same rules.
export const ALIVE = 5 * 60000;
const WAIT = "Waiting for PC runner", ACTIVE = /^(Running|Needs your yes)$/;
const fresh = (at, now) => now - Date.parse(at || 0) <= ALIVE;
export const perMachine = (c) => Math.max(1, Math.min(5, Number(c.parallelJobs ?? 3)));
export const totalCap = (c) => Math.max(1, Math.min(10, Number(c.totalJobs ?? 4))); // all machines together
export const isWaiting = (q) => q.status === WAIT;
export const isActive = (q) => ACTIVE.test(q.status);

export function machines(c, now = Date.now()) {
  const all = { ...(c.runners || {}) }, cur = c.runner;
  if (cur?.id) all[cur.id] = { ...(all[cur.id] || { host: cur.host, cloud: cur.cloud }), at: [all[cur.id]?.at, cur.lastSeen].filter(Boolean).sort().pop() };
  const act = (c.queue || []).filter(isActive), clouds = Object.values(all).some((r) => r.cloud);
  const list = Object.entries(all).map(([id, r]) => ({ id, name: r.cloud ? "Cloud server" : r.host || "PC", cloud: !!r.cloud, on: fresh(r.at, now), at: r.at, lead: cur?.id === id, cpu: r.cpu ?? null, mem: r.mem ?? null,
    ready: r.ready !== false, jobs: act.filter((q) => q.pc === id) }));
  const names = {}; for (const m of list) if (!m.cloud) (names[m.name] ||= []).push(m);
  for (const same of Object.values(names)) if (same.length > 1) same.sort((a, b) => a.id.localeCompare(b.id)).forEach((m, i) => { m.name = `${m.name} (${i + 1})`; });
  if (!clouds) list.push({ id: "cloud", name: "Cloud server", cloud: true, on: false, at: null, lead: false, cpu: null, mem: null, ready: true, jobs: [] });
  return list.sort((a, b) => a.cloud - b.cloud || b.on - a.on || a.name.localeCompare(b.name));
}
// Tasks a helping PC leaves to the leading one: posting keeps one steady pace per page, which only one PC can count.
export const leadOnly = (agent) => /social|post|meta|facebook|instagram/i.test(`${agent?.id} ${agent?.dept} ${agent?.role}`);
const pinned = (q, m) => !!q.on && (q.on === m.id || (q.on === "cloud" && m.cloud));
// Does this machine take tasks from the common line? PCs share unless it is switched off; the cloud costs money, so only when he allows it.
const shares = (c, m) => m.lead || (m.cloud ? !!c.cloudHelp : c.sharePcs !== false && c.preferRunner !== "cloud");
const hot = (m) => (m.cpu ?? 0) >= 92 || (m.mem ?? 0) >= 93;
const score = (m) => m.jobs.length + ((m.cpu ?? 0) >= 75 ? 1 : 0) + ((m.mem ?? 0) >= 85 ? 1 : 0) + (m.cloud ? 0.5 : 0) - (m.lead ? 0.1 : 0);
const room = (c, m) => m.on && m.ready && m.jobs.length < perMachine(c) && (!hot(m) || !m.jobs.length);
const since = (q) => Math.max(Date.parse(q.createdAt || 0) || 0, Date.parse(q.notBefore || 0) || 0, Date.parse(q.updatedAt || 0) || 0);

// The machine that takes this task now, or null when it has to wait.
export function bestFor(c, q, { now = Date.now(), leadOnly = false, list = machines(c, now) } = {}) {
  if (q.on) return list.find((m) => pinned(q, m) && m.on && m.jobs.length < perMachine(c)) || null;
  if (list.reduce((n, m) => n + m.jobs.length, 0) >= totalCap(c)) return null;
  return list.filter((m) => shares(c, m) && room(c, m) && (!leadOnly || m.lead)).sort((a, b) => score(a) - score(b) || a.id.localeCompare(b.id))[0] || null;
}
// May this runner take the task? Normally only the least busy one; after a minute any free one, so no task is left lying.
export function mayTake(c, me, q, o = {}) {
  const now = o.now ?? Date.now(), list = machines(c, now).map((m) => (m.id === me ? { ...m, ...(o.live || {}), on: true } : m)), best = bestFor(c, q, { ...o, now, list }), mine = list.find((m) => m.id === me);
  if (!mine) return false;
  if (best) return best.id === me || (!q.on && !!bestFor(c, q, { ...o, now, list: list.map((m) => (m.id === best.id ? { ...m, ready: false } : m)) }) && now - since(q) > 60000 && shares(c, mine) && room(c, mine) && (!o.leadOnly || mine.lead));
  return !q.on && mine.lead && !list.some((m) => m.on && m.ready) && !mine.jobs.length; // nobody is signed in to Claude: the leading one tries, and says what is missing
}
export const hasPin = (c, m) => (c.queue || []).some((q) => isWaiting(q) && pinned(q, m));

const when = (at) => { const d = new Date(at), t = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); return d.toDateString() === new Date().toDateString() ? t : `${d.toLocaleDateString([], { day: "numeric", month: "short" })}, ${t}`; };
// One short line: where this task is, or why it waits.
export function whereIs(c, q, now = Date.now(), lead = false) {
  const list = machines(c, now), on = list.find((m) => m.id === q.pc), to = q.on && (list.find((m) => pinned(q, m)) || { name: "the chosen PC" });
  if (isActive(q)) return q.stopRequest ? "Stopping" : q.moveRequest ? `Moving to ${to ? to.name : "another PC"}` : q.pauseRequest ? `Pausing until ${when(q.pauseRequest)}` : `${q.status === "Needs your yes" ? "Waiting for your yes" : "Running"} on ${on?.name || q.host || "the PC"}`;
  if (!isWaiting(q)) return q.pc || q.host ? `${q.status} on ${on?.name || q.host}` : q.status;
  if (q.notBefore && Date.parse(q.notBefore) > now) return `Starts ${when(q.notBefore)}${to ? ` on ${to.name}` : ""}`;
  if (to && !to.on) return `Waits for ${to.name} (it is off)`;
  const b = bestFor(c, q, { now, list, leadOnly: lead }); if (b) return `Starts now on ${b.name}`;
  return list.some((m) => m.on) ? "In line: everyone is busy" : "In line: starts when a PC or the cloud server is on";
}
// For the voice and chat: which machine is on and how busy it is.
export const machineLines = (c, now = Date.now()) => machines(c, now).map((m) => `${m.id === "cloud" || m.cloud ? "cloud" : m.id} = ${m.name}: ${m.on ? `on, ${m.jobs.length} of ${perMachine(c)} tasks${m.lead ? ", main" : ""}${m.cpu != null ? `, CPU ${m.cpu}%, memory ${m.mem}%` : ""}${m.ready ? "" : ", not signed in to Claude"}` : "off"}`).join("; ") + `. Most tasks at once, all together: ${totalCap(c)}. Cloud helps when the PCs are busy: ${c.cloudHelp ? "yes" : "no"}.`;

// ── What he can do with a task (by tap or by voice). Each takes the queue and gives back the new one. ──
const edit = (c, id, fn) => ({ queue: (c.queue || []).map((q) => (q.id === id ? { ...q, ...fn(q), updatedAt: new Date().toISOString() } : q)) });
export const moveJob = (c, id, to) => edit(c, id, (q) => (isActive(q) ? (to && q.pc === to ? {} : { on: to || null, moveRequest: new Date().toISOString() }) : { on: to || null }));
export const laterJob = (c, id, at) => edit(c, id, (q) => (isActive(q) ? { pauseRequest: at } : { notBefore: at, planned: true }));
export const startNow = (c, id) => edit(c, id, () => ({ notBefore: null, planned: null }));
// "2027-01-02T21:00" without a zone means Pakistan time.
export const parseAt = (s) => { const t = Date.parse(/Z$|[+-]\d\d:?\d\d$/.test(String(s)) ? s : `${String(s).slice(0, 16)}+05:00`); return Number.isFinite(t) && t > Date.now() - 60000 ? new Date(t).toISOString() : null; };
// A machine as he names it: its id, "cloud", "any", or part of its name.
export const findMachine = (c, s) => { const t = String(s || "").trim().toLowerCase(); if (!t || t === "any") return ""; const l = machines(c); return /cloud/.test(t) ? "cloud" : (l.find((m) => m.id === t) || l.find((m) => m.id.startsWith(t) && t.length > 5) || l.find((m) => !m.cloud && m.name.toLowerCase().includes(t)))?.id || null; };
