// The computers that do the team's work (PCs and the cloud server): which are on, how busy each is, which one takes the
// next task, and moving, scheduling and stopping tasks. Used by the app and by every runner, so all follow the same rules.
export const ALIVE = 5 * 60000;
const WAIT = "Waiting for PC runner", ACTIVE = /^(Running|Needs your yes)$/;
const fresh = (at, now) => now - Date.parse(at || 0) <= ALIVE;
export const perMachine = (c) => Math.max(1, Math.min(5, Number(c.parallelJobs ?? 3)));
export const totalCap = (c) => Math.max(1, Math.min(10, Number(c.totalJobs ?? 4))); // all machines together
export const isWaiting = (q) => q.status === WAIT;
export const isActive = (q) => ACTIVE.test(q.status);

// What the server sees right now (ages in ms of each runner's last sign of life) beats the times saved in the vault.
export const LIVE = 50000;
export function withLive(c, live, now = Date.now()) {
  if (!c || !live) return c;
  const at = (id, old) => (live[id] == null ? old : live[id] <= LIVE ? new Date(now).toISOString() : new Date(Math.min(Date.parse(old || 0) || 0, now - 7 * 60000)).toISOString());
  return { ...c, runners: Object.fromEntries(Object.entries(c.runners || {}).map(([id, r]) => [id, { ...r, at: at(id, r.at) }])), ...(c.runner?.id ? { runner: { ...c.runner, lastSeen: at(c.runner.id, c.runner.lastSeen) } } : {}) };
}

// One computer, one entry. Starting the runner from a new folder (or setting the cloud server up again) used to add another one.
// r.mid: the computer's own number. Entries without it (older runners) count as the same computer when the name is the same.
const sameMachine = (a, b) => (a.cloud || b.cloud ? !!a.cloud && !!b.cloud : a.host === b.host && (!a.mid || !b.mid || a.mid === b.mid));
// Old entries of the same computer as `id`, now off: the runner clears them away (see notePresence).
export const oldEntries = (c, id, now = Date.now()) => Object.entries(c.runners || {}).filter(([k, r]) => k !== id && sameMachine(r, c.runners[id]) && !fresh(r.at, now)).map(([k]) => k);

export function machines(c, now = Date.now()) {
  const raw = { ...(c.runners || {}) }, cur = c.runner;
  if (cur?.id) raw[cur.id] = { ...(raw[cur.id] || { host: cur.host, cloud: cur.cloud }), at: [raw[cur.id]?.at, cur.lastSeen].filter(Boolean).sort().pop() };
  const all = {}, alias = {}; // newest first; an entry that is off disappears into a newer one of the same computer
  for (const [id, r] of Object.entries(raw).sort((a, b) => String(b[1].at || "").localeCompare(String(a[1].at || "")))) {
    const twin = Object.keys(all).find((k) => sameMachine(all[k], r)); if (twin && (r.cloud || !fresh(r.at, now))) alias[id] = twin; else all[id] = r;
  }
  if (cur?.id) all[cur.id] = { ...(all[cur.id] || { host: cur.host, cloud: cur.cloud }), at: [all[cur.id]?.at, cur.lastSeen].filter(Boolean).sort().pop() };
  const act = (c.queue || []).filter(isActive), clouds = Object.values(all).some((r) => r.cloud);
  const list = Object.entries(all).map(([id, r]) => ({ id, name: r.cloud ? "Cloud server" : r.host || "PC", cloud: !!r.cloud, on: fresh(r.at, now), at: r.at, ids: [id, ...Object.keys(alias).filter((k) => alias[k] === id)], lead: (alias[cur?.id] || cur?.id) === id, cpu: r.cpu ?? null, mem: r.mem ?? null,
    ready: r.ready !== false, claude: r.claude, login: r.login, canSignIn: !!r.canSignIn, using: r.using, jobs: act.filter((q) => (alias[q.pc] || q.pc) === id) }));
  const names = {}; for (const m of list) if (!m.cloud) (names[m.name] ||= []).push(m);
  for (const same of Object.values(names)) if (same.length > 1) same.sort((a, b) => a.id.localeCompare(b.id)).forEach((m, i) => { m.name = `${m.name} (${i + 1})`; });
  if (!clouds) list.push({ id: "cloud", name: "Cloud server", cloud: true, on: false, at: null, lead: false, cpu: null, mem: null, ready: true, jobs: [] });
  return list.sort((a, b) => a.cloud - b.cloud || b.on - a.on || a.name.localeCompare(b.name));
}
// Tasks a helping PC leaves to the leading one: posting keeps one steady pace per page, which only one PC can count.
export const leadOnly = (agent) => /social|post|meta|facebook|instagram/i.test(`${agent?.id} ${agent?.dept} ${agent?.role}`);
const pinned = (q, m) => !!q.on && (q.on === m.id || m.ids?.includes(q.on) || (q.on === "cloud" && m.cloud));
// He can pick one computer (or the cloud server) for all work. While that one is off, it goes on as in Automatic.
export const pickedOne = (c, list) => { const p = c.preferRunner || "auto"; return p === "cloud" ? list.find((m) => m.cloud && m.on) : p.startsWith("pc:") ? list.find((m) => (m.ids || [m.id]).includes(p.slice(3)) && m.on) : null; };
// Does this machine take tasks from the common line? Automatic: PCs share; the cloud server only takes what the PCs have no room for (he can switch that off).
const shares = (c, m, list) => { const one = pickedOne(c, list); return one ? one.id === m.id : m.lead || (m.cloud ? c.cloudHelp !== false : c.sharePcs !== false); };
const hot = (m) => (m.cpu ?? 0) >= 92 || (m.mem ?? 0) >= 93;
const score = (m) => m.jobs.length + ((m.cpu ?? 0) >= 75 ? 1 : 0) + ((m.mem ?? 0) >= 85 ? 1 : 0) + (m.cloud ? 0.5 : 0) - (m.lead ? 0.1 : 0);
const room = (c, m) => m.on && m.ready && m.jobs.length < perMachine(c) && (!hot(m) || !m.jobs.length);
const since = (q) => Math.max(Date.parse(q.createdAt || 0) || 0, Date.parse(q.notBefore || 0) || 0, Date.parse(q.updatedAt || 0) || 0);

// The machine that takes this task now, or null when it has to wait.
export function bestFor(c, q, { now = Date.now(), leadOnly = false, list = machines(c, now) } = {}) {
  if (c.workHold) return null; // he stopped all work
  if (q.on) return list.find((m) => pinned(q, m) && m.on && m.jobs.length < perMachine(c)) || null;
  if (list.reduce((n, m) => n + m.jobs.length, 0) >= totalCap(c)) return null;
  const free = list.filter((m) => shares(c, m, list) && room(c, m) && (!leadOnly || m.lead)), pcs = free.filter((m) => !m.cloud);
  return (pcs.length ? pcs : free).sort((a, b) => score(a) - score(b) || a.id.localeCompare(b.id))[0] || null;
}
// May this runner take the task? Normally only the least busy one; after a minute any free one, so no task is left lying.
export function mayTake(c, me, q, o = {}) {
  if (c.workHold) return false;
  const now = o.now ?? Date.now(), list = machines(c, now).map((m) => (m.id === me ? { ...m, ...(o.live || {}), on: true } : m)), best = bestFor(c, q, { ...o, now, list }), mine = list.find((m) => m.id === me);
  if (!mine) return false;
  if (best) return best.id === me || (!q.on && !!bestFor(c, q, { ...o, now, list: list.map((m) => (m.id === best.id ? { ...m, ready: false } : m)) }) && now - since(q) > 60000 && shares(c, mine, list) && room(c, mine) && (!o.leadOnly || mine.lead));
  return !q.on && mine.lead && !list.some((m) => m.on && m.ready) && !mine.jobs.length; // nobody is signed in to Claude: the leading one tries, and says what is missing
}
export const hasPin = (c, m) => (c.queue || []).some((q) => isWaiting(q) && pinned(q, m));

const when = (at) => { const d = new Date(at), t = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); return d.toDateString() === new Date().toDateString() ? t : `${d.toLocaleDateString([], { day: "numeric", month: "short" })}, ${t}`; };
// One short line: where this task is, or why it waits.
export function whereIs(c, q, now = Date.now(), lead = false) {
  const list = machines(c, now), on = list.find((m) => m.id === q.pc || m.ids?.includes(q.pc)), to = q.on && (list.find((m) => pinned(q, m)) || { name: "the chosen PC" });
  if (isActive(q)) return q.stopRequest ? "Stopping" : q.moveRequest ? `Moving to ${to ? to.name : "another PC"}` : q.pauseRequest ? `Pausing until ${when(q.pauseRequest)}` : `${q.status === "Needs your yes" ? "Waiting for your yes" : "Running"} on ${on?.name || q.host || "the PC"}`;
  if (!isWaiting(q)) return q.pc || q.host ? `${q.status} on ${on?.name || q.host}` : q.status;
  if (c.workHold) return "All work is stopped. It goes on when you tap Start work again";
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
// Stop all: every running task stops with its place saved, and nothing new starts on any computer until he starts the work again.
export function holdAll(c) { const at = new Date().toISOString(); return { workHold: at, queue: (c.queue || []).map((q) => (isActive(q) && !q.stopRequest ? { ...q, pauseRequest: at, updatedAt: at } : q)) }; }
export const goOn = (c, now = Date.now()) => ({ workHold: null, // a task that waited for his yes where no computer holds it any more just keeps waiting for it
  queue: (c.queue || []).map((q) => (q.status === "Needs your yes" && q.pauseRequest === c.workHold && now - Date.parse(c.workHold) > 60000 ? { ...q, pauseRequest: null } : q)) });
export const startNow = (c, id) => edit(c, id, () => ({ notBefore: null, planned: null }));
// "2027-01-02T21:00" without a zone means Pakistan time.
export const parseAt = (s) => { const t = Date.parse(/Z$|[+-]\d\d:?\d\d$/.test(String(s)) ? s : `${String(s).slice(0, 16)}+05:00`); return Number.isFinite(t) && t > Date.now() - 60000 ? new Date(t).toISOString() : null; };
// A machine as he names it: its id, "cloud", "any", or part of its name.
export const findMachine = (c, s) => { const t = String(s || "").trim().toLowerCase(); if (!t || t === "any") return ""; const l = machines(c); return /cloud/.test(t) ? "cloud" : (l.find((m) => m.id === t) || l.find((m) => m.id.startsWith(t) && t.length > 5) || l.find((m) => !m.cloud && m.name.toLowerCase().includes(t)))?.id || null; };

// ── His Claude accounts ──
// c.claudeAccounts: [{ name, token }]. The one in use is c.claudeToken ("" = the sign-in on each PC itself), so older apps and runners follow too.
// Names: the one he typed, else the account's own name as Claude gives it (c.claudeWho[id] = { org, email, plan }; for the sign-in on a PC: runners[id].who).
// c.claudeOuts: account id → { why, until, at } while its limit is reached. He changes accounts himself; nothing changes them by itself.
export const accountId = (token) => (token ? String(token).slice(-12) : "pc");
const ownName = (w) => w?.org || w?.email || "";
function pcWho(c) { // who is signed in on the PCs: the ones that are on, else the last one seen
  const l = Object.values(c.runners || {}).filter((r) => r.who && r.login).sort((a, b) => String(b.at || "").localeCompare(String(a.at || ""))), on = l.filter((r) => fresh(r.at, Date.now()));
  return on.length ? on.map((r) => r.who) : l.slice(0, 1).map((r) => r.who);
}
export function claudeAccounts(c) {
  const saved = (c.claudeAccounts || []).filter((a) => a?.token), now = c.claudeToken || "", pcs = pcWho(c);
  if (now && !saved.some((a) => a.token === now)) saved.unshift({ name: c.claudeAccount || "", token: now }); // saved with the older app
  const pcName = [...new Set(pcs.map(ownName).filter(Boolean))].join(" / ");
  return [...saved, { name: c.claudePcName || "", token: "", pc: true }].map((a, i) => { const id = accountId(a.token), active = a.token === now, who = a.pc ? pcs[0] : c.claudeWho?.[id], own = a.pc ? pcName : ownName(who);
    const out = [c.claudeOuts?.[id], active && c.planOut].find((x) => x && Date.parse(x.until) > Date.now()); return { ...a, typed: a.name || "", own, email: who?.email || "", plan: who?.plan || "", name: a.name || own || (a.pc ? "Sign-in on the PC" : `Account ${i + 1}`), id, active, out: out || null }; });
}
// Saved tokens whose own name is not known yet.
export const lacksName = (c) => claudeAccounts(c).filter((a) => !a.pc && !a.own).map((a) => a.token);
export const activeAccount = (c) => claudeAccounts(c).find((a) => a.active);
const keepList = (c) => claudeAccounts(c).filter((a) => !a.pc).map(({ typed, token }) => ({ name: typed, token }));
export const LIMIT_WAIT = /usage limit|credit is used up/i;
// Change to this account: the next work uses it, running tasks change over, and tasks that waited for the limit start at once.
export function useAccount(c, id) {
  const a = claudeAccounts(c).find((x) => x.id === id); if (!a) return {};
  return { claudeAccounts: keepList(c), claudeToken: a.token, planOut: a.out, ...(a.out ? {} : freeWaiting(c, a.name)) };
}
const freeWaiting = (c, name) => ({ queue: (c.queue || []).map((q) => (isWaiting(q) && q.notBefore && LIMIT_WAIT.test(q.progress || "") ? { ...q, notBefore: null, tries: 0, progress: `Carrying on with ${name}`, updatedAt: new Date().toISOString() } : q)) });
// The two sign-in buttons: a PC that is on opens the sign-in window. state: asked → open → done / failed.
export const SIGNIN_ASK = 3 * 60000, SIGNIN_OPEN = 16 * 60000;
export const signInPcs = (c) => machines(c).filter((m) => !m.cloud && m.on && m.canSignIn).sort((a, b) => b.lead - a.lead);
export const askSignIn = (kind, pc) => ({ claudeSignIn: { id: `${Date.now()}`, kind, pc, at: new Date().toISOString(), state: "asked" } });
export const signInBusy = (c, now = Date.now()) => { const s = c.claudeSignIn; return !!s && ((s.state === "asked" && now - Date.parse(s.at) < SIGNIN_ASK) || (s.state === "open" && now - Date.parse(s.at) < SIGNIN_OPEN)); };
// Somebody signed in on a PC again: an old limit of the sign-in there may belong to another account.
export function pcSignedIn(c) { const outs = { ...(c.claudeOuts || {}) }; delete outs.pc; return { claudeOuts: outs, ...(c.claudeToken ? {} : { planOut: null, ...freeWaiting(c, "the new sign-in on the PC") }) }; }
export function addAccount(c, name, token) {
  const list = keepList(c), i = list.findIndex((a) => a.token === token), x = { name: name || list[i]?.name || "", token };
  if (i >= 0) list[i] = x; else list.push(x);
  return { claudeAccounts: list };
}
// His own name for an account; empty = the account's own name again.
export const renameAccount = (c, id, name) => (id === "pc" ? { claudePcName: name } : { claudeAccounts: keepList(c).map((a) => (accountId(a.token) === id ? { ...a, name } : a)) });
export const removeAccount = (c, id) => ({ claudeAccounts: keepList(c).filter((a) => accountId(a.token) !== id), ...(accountId(c.claudeToken) === id ? { claudeToken: "", claudeAccount: "", planOut: null } : {}) });
// A limit was reached on the account with this token.
export const noteLimit = (c, token, out) => ({ claudeOuts: { ...Object.fromEntries(Object.entries(c.claudeOuts || {}).filter(([, x]) => Date.parse(x.until) > Date.now())), [accountId(token)]: out }, ...((c.claudeToken || "") === (token || "") ? { planOut: out } : {}) });

// ── Which Claude can run where ──
// plan = his own Claude plan; api = the paid API key. Each: { ok, why } for this machine ({ cloud: true } when it was never on).
const signedIn = (m) => m.login ?? m.claude === "plan"; // signed in on that computer itself
export function claudeOn(c, m) {
  const name = m.cloud ? "the cloud server" : m.name;
  return { plan: c.claudeToken || signedIn(m) ? { ok: true } : { ok: false, why: `Your Claude plan can't run on ${name} yet: ${m.cloud ? "it needs your plan token once (Claude accounts, below)" : "sign in to Claude there, or save your plan token once (Claude accounts, below)"}.` },
    api: c.anthropicKey ? { ok: true, why: Date.now() - Date.parse(c.noCredit || 0) < 86400000 ? "The API key had no credit when it was last used." : "" } : { ok: false, why: "No API key is saved." } };
}
// Can this choice work? "" = yes, else the reason to show.
export function choiceProblem(c, pref, mode) {
  const list = machines(c), target = pref === "cloud" ? list.find((m) => m.cloud) : pref.startsWith("pc:") ? list.find((m) => (m.ids || [m.id]).includes(pref.slice(3))) : null;
  if (mode === "api") return c.anthropicKey ? "" : "No API key is saved. Add it below first.";
  if (!target) return mode === "plan" && !c.claudeToken && !list.some(signedIn) ? "No computer is signed in to your Claude plan yet." : "";
  const o = claudeOn(c, target);
  return mode === "plan" ? (o.plan.ok ? "" : o.plan.why) : o.plan.ok || (o.api.ok && !o.api.why) ? "" : `${o.plan.why} ${o.api.why || ""}`.trim();
}
export const planOutUntil = (c) => (Date.parse(c.planOut?.until || 0) > Date.now() ? c.planOut.until : null);
// One line: where work runs now and with which Claude.
export function nowLine(c) {
  const list = machines(c), on = list.filter((m) => m.on), one = pickedOne(c, list), lead = one || on.find((m) => m.lead) || on[0];
  if (!lead) return "Nothing is on: open the runner on a PC, or start the cloud server.";
  const mode = c.claudeMode || "auto", using = mode === "api" ? "api" : mode === "plan" ? "plan" : planOutUntil(c) ? "api" : lead.using || (claudeOn(c, lead).plan.ok ? "plan" : "api");
  const names = one || c.sharePcs === false ? lead.name : on.filter((m) => !m.cloud || m.lead || c.cloudHelp !== false).map((m) => m.name).join(" + ");
  const can = on.some((m) => { const o = claudeOn(c, m); return o.plan.ok || o.api.ok; }); if (!can) return `${names || lead.name}. Claude isn't signed in there yet.`;
  return `${names || lead.name}, with ${using === "plan" ? `your Claude plan (${activeAccount(c).name})` : `the API key${mode === "auto" && planOutUntil(c) ? ` until ${when(planOutUntil(c))} (plan limit reached)` : ""}`}`;
}
