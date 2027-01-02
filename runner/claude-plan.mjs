// His Claude plan is used first; when its limit is reached, its sign-in fails or it doesn't answer, the API key takes over at once.
// Claude Code itself would wait for the limit to renew (up to hours), so the messages it sends about that are watched here.
const LIMIT_TXT = /usage limit|limit reached|hit your .*limit|out of .*usage/i, AUTH_TXT = /isn't signed in|please run \/login|oauth token (has )?expired|authentication_error|invalid (bearer )?token/i;
const iso = (sec) => (Number(sec) > 0 ? new Date(Number(sec) * 1000).toISOString() : null);
export class PlanDown extends Error { constructor(why, until = null, text = "") { super(text || { limit: "Claude usage limit reached", auth: "auth: the plan sign-in was refused", silent: "the plan is not answering (overloaded)" }[why]); this.why = why; this.until = until; } }

// Does this message say that the plan can't be used now? null = all fine.
export function planTrouble(m) {
  if (m.type === "rate_limit_event") { const i = m.rate_limit_info || {}; return i.status === "rejected" && !i.isUsingOverage && !i.overageInUse && !/allowed/.test(i.overageStatus || "") ? new PlanDown("limit", iso(i.resetsAt)) : null; }
  if (m.type === "system" && m.subtype === "api_retry") {
    if (m.usage_limit) return new PlanDown("limit", iso(m.usage_limit.resets_at));
    if (/authentication_failed|oauth_org_not_allowed|account_on_hold|verification_required/.test(m.error || "")) return new PlanDown("auth");
    if (m.no_response || m.attempt >= 2) return new PlanDown("silent");
  }
  if (m.type === "assistant" && m.error) { if (m.error === "rate_limit" || m.error === "billing_error") return new PlanDown("limit"); if (/authentication_failed|oauth_org_not_allowed|account_on_hold|verification_required/.test(m.error)) return new PlanDown("auth"); if (/overloaded|server_error/.test(m.error)) return new PlanDown("silent"); }
  if (m.type === "result" && (m.subtype !== "success" || m.is_error)) { const t = String(m.result || (m.errors || []).join(" ")); if (t.length < 400) { if (LIMIT_TXT.test(t)) return new PlanDown("limit"); if (AUTH_TXT.test(t)) return new PlanDown("auth"); } }
  return null;
}
// Reads a Claude stream. With `plan` on, trouble ends it at once; with only `limit` on, just a reached limit does (so he is told, and can change accounts). `start` / `answer`: seconds for Claude to open / to begin answering.
export async function* watched(q, { plan = true, limit = false, start = 60, answer = 30 } = {}) {
  if (!plan && !limit) { yield* q; return; }
  const it = q[Symbol.asyncIterator](); let phase = plan ? "start" : "on";
  try {
    for (;;) {
      let t; const next = it.next(); next.catch(() => {});
      const r = phase === "on" ? await next : await Promise.race([next, new Promise((_, no) => { t = setTimeout(() => no(new PlanDown("silent")), (phase === "start" ? start : answer) * 1000); })]).finally(() => clearTimeout(t));
      if (r.done) return;
      const m = r.value, bad = planTrouble(m); if (bad && (plan || bad.why === "limit")) throw bad;
      if (m.type === "system" && m.subtype === "init") phase = phase === "start" ? "answer" : phase; else if (m.type === "stream_event" || m.type === "assistant" || m.type === "result") phase = "on";
      if (m.type !== "stream_event") yield m;
    }
  } finally { try { q.close?.(); } catch {} }
}
// An error thrown by Claude Code itself: is it about the plan?
export const asPlanDown = (e) => (e instanceof PlanDown ? e : LIMIT_TXT.test(e?.message) || /rate.?limit|\b429\b/i.test(e?.message) ? new PlanDown("limit", null, e.message) : AUTH_TXT.test(e?.message) || /^auth: /.test(e?.message) ? new PlanDown("auth", null, e.message) : /overloaded|\b(500|502|503|504|529)\b/i.test(e?.message) ? new PlanDown("silent", null, e.message) : null);
// When to try the plan again: at its reset time, else after half an hour (limit), 30 min (sign-in) or 10 min (no answer).
export const planBack = (d, now = Date.now()) => new Date(d.why === "limit" && Date.parse(d.until) > now ? Date.parse(d.until) + 30000 : now + (d.why === "silent" ? 10 : 30) * 60000).toISOString();
