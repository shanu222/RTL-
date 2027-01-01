// How each virtual employee does, from real tasks only, and the weekly certificates. Used by the app and the runner.
// The task list keeps only the newest 200 tasks, so the runner adds each finished task to cc.perf[week][member] once.
const DAY = 86400000, pad = (n) => String(n).padStart(2, "0");
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const weekOf = (d) => { const x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return ymd(x); }; // its Monday
const END = /^(Done|Failed|Stopped)$/, blank = () => ({ done: 0, failed: 0, stopped: 0, mins: 0, files: 0, up: 0, down: 0 });
const put = (o, q) => {
  o[q.status.toLowerCase()]++; if (q.status === "Done") o.files += (q.outputs || []).length;
  const m = (Date.parse(q.finishedAt) - Date.parse(q.startedAt)) / 60000; if (m > 0) o.mins += Math.min(600, Math.round(m));
};
export function tally(c) {
  let n = 0; c.perf ||= {};
  for (const q of c.queue || []) if (q.finishedAt && END.test(q.status) && q.agent && !q.tallied) { const w = (c.perf[weekOf(q.finishedAt)] ||= {}); put((w[q.agent] ||= blank()), q); q.tallied = true; n++; }
  const keep = Object.keys(c.perf).sort().slice(-26); c.perf = Object.fromEntries(keep.map((k) => [k, c.perf[k]])); return n;
}
// Score of 100: finished without failing (60), how much was done (25), what Shahnawaz thought of it (15; 10 when he said nothing).
export function scoreOf(o) {
  const all = o.done + o.failed; if (!all) return null; const said = o.up + o.down;
  return Math.round(60 * (o.done / all) + Math.min(25, o.done * 5) + (said ? 15 * (o.up / said) : 10));
}
export const gradeOf = (s) => (s == null ? "No tasks" : s >= 90 ? "Excellent" : s >= 75 ? "Good" : s >= 55 ? "Fair" : "Needs work");
export function perfOf(c, week) {
  const w = Object.fromEntries(Object.entries(c.perf?.[week] || {}).map(([k, v]) => [k, { ...blank(), ...v }]));
  for (const q of c.queue || []) if (q.finishedAt && END.test(q.status) && q.agent && !q.tallied && weekOf(q.finishedAt) === week) put((w[q.agent] ||= blank()), q);
  for (const [k, v] of Object.entries(c.praise?.[week] || {})) Object.assign((w[k] ||= blank()), { up: v.up || 0, down: v.down || 0 });
  return Object.entries(w).map(([agent, o]) => ({ agent, ...o, rate: o.done + o.failed ? o.done / (o.done + o.failed) : null, score: scoreOf(o) })).sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.done - a.done || a.failed - b.failed);
}
export const weeksBack = (n, now = new Date()) => Array.from({ length: n }, (_, i) => weekOf(now.getTime() - i * 7 * DAY));
const long = (d) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
export const weekText = (w) => { const a = new Date(`${w}T12:00`), b = new Date(a.getTime() + 6 * DAY); return `${a.getFullYear() === b.getFullYear() ? a.toLocaleDateString("en-GB", { day: "numeric", month: "long" }) : long(a)} to ${long(b)}`; };
export const earns = (r) => r.done >= 3 && r.rate >= .9 && r.down <= r.up;
export const certOf = (r, member, week, top, n, at = new Date()) => ({ id: `cert-${week}-${r.agent}`, no: `RTL-VE-${week.replace(/-/g, "")}-${pad(n)}`, week, agent: r.agent, name: member?.name || "Team member", role: member?.role || "Virtual employee", title: top ? "Virtual Employee of the Week" : "Excellent Performance", done: r.done, failed: r.failed, files: r.files, score: r.score, at: at.toISOString() });
// Once a week, from Sunday 18:00: the best one and up to two more who did really well. Returns the new certificates.
export function weekly(c, team, now = new Date()) {
  const sunday = now.getDay() === 0 && now.getHours() >= 18, week = sunday ? weekOf(now) : weekOf(now.getTime() - 7 * DAY);
  if ((c.certWeek || "") >= week) return null;
  const had = new Set((c.certs || []).filter((x) => x.week === week).map((x) => x.agent)), l = perfOf(c, week).filter((r) => earns(r) && !had.has(r.agent)).slice(0, 3);
  return { week, list: l.map((r, i) => certOf(r, team.find((a) => a.id === r.agent), week, i === 0 && !had.size, had.size + i + 1, now)) };
}
export const certCaption = (x) => `${x.title}: ${x.name}, ${x.role}.\n\n${x.name} is one of the virtual employees (AI agents) at Resilience Technologies Labs. In the week of ${weekText(x.week)}, ${x.name} completed ${x.done} ${x.done === 1 ? "task" : "tasks"}${x.failed ? ` with a ${Math.round((x.done / (x.done + x.failed)) * 100)}% success rate` : " without a single failure"}.\n\nWe build AI agents that do real work, and we measure them like any team member.\n\nsustainablesolution360.com\n\n#AIAgents #VirtualEmployee #ResilienceTechnologiesLabs #Automation #Pakistan`;
