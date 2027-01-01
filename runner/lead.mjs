// Which runner does what. "lead" runs the team (mail, calls, schedules, background checks and tasks). The others "help"
// (take tasks from the same line) or "wait", and one of them takes over when the leading one goes off.
// cc.preferRunner: "auto", "cloud", or "pc:<runner id>" for the PC Shahnawaz picked in the app.
import { ALIVE, hasPin } from "./rb/machines.js";
export { leadOnly } from "./rb/machines.js";
export function roleOf(cc, me, now = Date.now()) {
  const fresh = (at) => now - Date.parse(at || 0) <= ALIVE, cur = cc.runner;
  const alive = (id) => fresh(cc.runners?.[id]?.at) || (cur?.id === id && fresh(cur.lastSeen));
  const pref = cc.preferRunner || "auto", picked = pref.startsWith("pc:") ? pref.slice(3) : "";
  const cloudOn = Object.entries(cc.runners || {}).some(([id, r]) => r.cloud && alive(id)), one = (picked && (picked === me.id || alive(picked))) || (pref === "cloud" && cloudOn); // he picked one for all work, and it is on
  const second = () => (hasPin(cc, me) || (!one && (me.cloud ? cc.cloudHelp !== false : cc.sharePcs !== false)) ? "help" : "wait");
  if (picked) { if (picked === me.id) return "lead"; if (alive(picked)) return second(); } // the picked PC is off: as in automatic
  if (!cur?.id || cur.id === me.id || !alive(cur.id)) return "lead";
  if (me.cloud) return pref === "cloud" && !cur.cloud ? "lead" : second(); // the cloud takes over from a PC only when asked
  if (cur.cloud) return pref === "cloud" ? second() : "lead";
  return second();
}
