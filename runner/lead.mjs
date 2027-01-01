// Which runner does what. "lead" runs the team (mail, calls, schedules, background checks and tasks). With "All PCs work
// together" on, the other PCs "help": they take tasks from the same line. Otherwise they "wait" and take over when the
// leading one goes off. cc.preferRunner: "auto", "cloud", or "pc:<runner id>" for the PC Shahnawaz picked in the app.
export const ALIVE = 5 * 60000;
export function roleOf(cc, me, now = Date.now()) {
  const fresh = (at) => now - Date.parse(at || 0) <= ALIVE, cur = cc.runner;
  const alive = (id) => fresh(cc.runners?.[id]?.at) || (cur?.id === id && fresh(cur.lastSeen));
  const pref = cc.preferRunner || "auto", picked = pref.startsWith("pc:") ? pref.slice(3) : "";
  const second = () => (cc.sharePcs && !me.cloud ? "help" : "wait");
  if (picked) { if (picked === me.id) return "lead"; if (alive(picked)) return second(); } // the picked PC is off: as in automatic
  if (!cur?.id || cur.id === me.id || !alive(cur.id)) return "lead";
  if (me.cloud) return pref === "cloud" && !cur.cloud ? "lead" : "wait"; // the cloud takes over from a PC only when asked
  if (cur.cloud) return pref === "cloud" ? second() : "lead";
  return second();
}
// Tasks a helping PC leaves to the leading one: posting keeps one steady pace per page, which only one PC can count.
export const leadOnly = (agent) => /social|post|meta|facebook|instagram/i.test(`${agent?.id} ${agent?.dept} ${agent?.role}`);
