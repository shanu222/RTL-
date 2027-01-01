// Talking on the phone's own call screen, without opening the app. The phone has its own small key (made on the phone,
// kept in the vault), so the server between them sees only ciphertext. It works only for a call the team really made in
// the last 30 minutes, and because the phone may be locked it can't say yes to anything that waits for his approval.
import { expenseTotals, money } from "./rb/desks.js";
import crypto from "node:crypto";
import { machineLines, whereIs, moveJob, laterJob, startNow, parseAt, findMachine, isActive, isWaiting } from "./rb/machines.js";
const AAD = Buffer.from("rtl-call/v1");
export function sealFor(key, o) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", Buffer.from(key, "base64"), iv); c.setAAD(AAD); return Buffer.concat([iv, c.update(JSON.stringify(o), "utf8"), c.final(), c.getAuthTag()]).toString("base64"); }
export function openFrom(key, s) { const b = Buffer.from(s, "base64"), d = crypto.createDecipheriv("aes-256-gcm", Buffer.from(key, "base64"), b.subarray(0, 12)); d.setAAD(AAD); d.setAuthTag(b.subarray(-16)); return JSON.parse(Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString("utf8")); }

const TTL = 30 * 60000;
export function makeCallTalk({ cc, mutate, reload, turn, team, agentOfJob, send, log, noCredit = () => null }) {
  const seen = new Map(), talks = new Map();
  const status = () => {
    const c = cc(), l = team();
    return [`COMPANY: Resilience Technologies Labs.`,
      `RTL apps: ${(c.apps || []).map((x) => `${x.name}${x.adminOk ? " [admin connected]" : ""}${c.appOwners?.[x.name] ? ` — managed by ${l.find((m) => m.id === c.appOwners[x.name])?.name}` : ""}`).join("; ")}`,
      `COMPUTERS: ${machineLines(c)}`, `NEXT TASK GOES TO: ${whereIs(c, { status: "Waiting for PC runner" })}`,
      (() => { const e = expenseTotals(c.expenses, new Date(), c.moneyOff || []); return `MONEY (real spending; moves between his own accounts and payments reported twice are already left out): came in this month ${money(e.income)}; spent this month ${money(e.month)}; spent today ${money(e.today)}`; })(),
      `MAIL: ${(c.mailAccounts || []).map((a) => `${a.address}: ${(c.mail?.[a.id]?.items || []).filter((x) => x.urgent && !x.doneAt).slice(0, 5).map((x) => `${x.from}: ${x.subject} — ${x.why}`.slice(0, 200)).join(" | ") || "nothing urgent"}`).join("\n")}`,
      `SECURITY: ${(c.guard?.items || []).map((x) => x.title).join("; ") || "nothing suspicious"}`,
      ...(c.queue || []).slice(0, 12).map((q) => { const a = agentOfJob(q, c.customAgents || []); return `[#${String(q.id).slice(0, 6)}] ${a?.name || "?"}: ${q.status} (${whereIs(c, q)})${q.status === "Needs your yes" ? ` — QUESTION: ${String(q.question || "").slice(0, 300)}` : ""} — ${String(q.title || q.text || "").slice(0, 160)}${q.progress ? ` [now: ${String(q.progress).slice(0, 120)}]` : ""}${q.result && q.status !== "Running" ? ` [result: ${String(q.result).slice(0, 700)}]` : ""}`; })].join("\n");
  };
  async function act(o, t) { // what may be done from a phone that may be locked
    const c = cc(), l = team(), who = l.find((x) => x.id === o.agent) || l.find((x) => x.id === t.agent), at = new Date().toISOString();
    const find = (id) => (c.queue || []).find((q) => (isActive(q) || isWaiting(q)) && String(q.id).startsWith(String(id || "").replace("#", "")) && id);
    if (o.action === "job" && o.job && who) { const prev = o.continues && (c.queue || []).find((q) => String(q.id).startsWith(String(o.continues).replace("#", ""))); await mutate((b) => { const k = b.settings.commandCenter; k.queue = [{ id: crypto.randomUUID(), section: who.id, agent: who.id, text: String(o.job).slice(0, 6000), status: "Waiting for PC runner", createdAt: at, from: "call", ...(prev ? { continues: prev.id } : {}), ...(o.slow === true ? { slow: true } : {}), ...(findMachine(k, o.on) ? { on: findMachine(k, o.on) } : {}), ...(o.at && parseAt(o.at) ? { notBefore: parseAt(o.at), planned: true } : {}) }, ...(k.queue || [])].slice(0, 200); }); return true; }
    if (o.action === "stop" || (o.action === "change" && o.job)) { const j = find(o.target); if (!j) return false; await mutate((b) => { const q = b.settings.commandCenter.queue.find((x) => x.id === j.id); if (!q) return; if (q.status === "Running") { if (o.action === "stop") q.stopRequest = at; else q.change = String(o.job).slice(0, 6000); } else if (o.action === "stop") Object.assign(q, { status: "Stopped", result: "Stopped before it started.", updatedAt: at }); else q.text = String(o.job).slice(0, 6000); }); return true; }
    if (["move", "later", "now"].includes(o.action)) {
      const j = find(o.target), to = findMachine(c, o.on), at = parseAt(o.at); if (!j || (o.action === "move" && to === null) || (o.action === "later" && !at)) return false;
      await mutate((b) => { const k = b.settings.commandCenter; Object.assign(k, o.action === "move" ? moveJob(k, j.id, to) : o.action === "later" ? laterJob(k, j.id, at) : startNow(k, j.id)); }); return true;
    }
    return true;
  }
  return async function onCall(m) {
    let key = cc().callKeys?.[m.dev]?.key; if (!key) { await reload().catch(() => {}); key = cc().callKeys?.[m.dev]?.key; } if (!key) return;
    let msg; try { msg = openFrom(key, m.data); } catch { return; }
    if (!msg?.id || Math.abs(Date.now() - msg.at) > 90000 || seen.has(msg.id)) return;
    seen.set(msg.id, Date.now()); for (const [k, v] of seen) if (Date.now() - v > 10 * 60000) seen.delete(k);
    const reply = (o) => send(m.dev, sealFor(key, { re: msg.id, ...o })).catch((e) => log("⚠ call:", e.message)), ur = !/^en/i.test(msg.lang || "ur");
    try {
      let a = (cc().alerts || []).find((x) => x.id === msg.callId); if (!a) { await reload(); a = (cc().alerts || []).find((x) => x.id === msg.callId); }
      const test = /^test-(\d+)$/.exec(msg.callId || ""); if (!a && test && Math.abs(Date.now() - Number(test[1])) < TTL) a = { id: msg.callId, at: new Date(Number(test[1])).toISOString(), title: "Test call", text: "This is a test call. Talking on the call screen works on this phone." };
      const t = a && (talks.get(m.dev + a.id) || { log: [], agent: a.agent, until: Date.now() + TTL });
      if (!a || (Date.now() - Date.parse(a.at) > TTL && !talks.has(m.dev + a.id)) || Date.now() > t.until || cc().callTalkOff) return reply({ say: ur ? "یہ کال ختم ہو چکی ہے۔ ایپ کھول لیں۔" : "This call has ended. Please open the app.", say_alt: ur ? "यह कॉल ख़त्म हो चुकी है। ऐप खोल लें।" : "", end: true });
      talks.set(m.dev + a.id, t);
      const l = team(), first = msg.op === "start", text = first ? `(You called him and he just picked up, on the phone's call screen. In 2–3 short sentences tell him this in plain words, with the solution if there is one, then ask what he wants next. Don't start a job.) ${a.title}. ${a.text || ""}` : String(msg.text || "").slice(0, 3000);
      if (first && !test) mutate((b) => { const x = (b.settings.commandCenter.alerts || []).find((y) => y.id === a.id); if (x) x.answered = true; }).catch(() => {});
      log(first ? `📞 answered: ${a.title}` : `📞 "${text.slice(0, 120)}"`);
      const o = await turn({ text, alternatives: msg.alternatives, lang: msg.lang, wantAlt: ur, agent: l.find((x) => x.id === t.agent)?.name,
        roster: l.map((x) => `${x.id} | ${x.name} | ${x.role} | can: ${String(x.can || "").slice(0, 160)}`).join("\n"),
        status: `THIS CALL is about: ${a.title}. ${a.text || ""}\nSaid so far in this call:\n${t.log.slice(-8).join("\n") || "nothing yet"}\nOn this call screen he can hear, ask, start, stop, move, schedule and change jobs. A yes to something waiting for his approval must be given in the opened app: say so if he says yes. Files, saving notes and checks also need the app.\n\n${status()}` });
      let say = o.say || (ur ? "جی" : "Yes"), alt = o.say_alt || "";
      if (!first && o.agent && l.some((x) => x.id === o.agent)) t.agent = o.agent;
      if (["approve", "save", "file", "sync", "check", "standup", "add_channel"].includes(o.action) && !first) { say = ur ? "اس کے لیے ایپ کھول لیں، وہاں یہ ایک بٹن سے ہو جائے گا۔" : "Please open the app for this; it takes one tap there."; alt = ur ? "इसके लिए ऐप खोल लें, वहाँ यह एक बटन से हो जाएगा।" : ""; }
      else if (!first && !(await act(o, t))) { say = ur ? "مجھے وہ کام نہیں ملا۔ کون سا کام؟" : "I couldn't find that task. Which one?"; alt = ur ? "मुझे वह काम नहीं मिला। कौन सा काम?" : ""; }
      t.log.push(...(first ? [] : [`He: ${text.slice(0, 300)}`]), `You: ${say.slice(0, 400)}`);
      await reply({ say, say_alt: alt, who: l.find((x) => x.id === t.agent)?.name || "", end: !first && o.end === true });
    } catch (e) { log("⚠ call:", e.message); const nc = noCredit(e); if (nc) return reply({ say: ur ? nc.ur : nc.en, say_alt: nc.hi, end: true }); await reply({ say: ur ? "معاف کیجیے، ابھی جواب نہیں دے پا رہی۔ ایک بار پھر بولیں۔" : "Sorry, I can't answer right now. Please say it again.", say_alt: ur ? "माफ़ कीजिए, अभी जवाब नहीं दे पा रही। एक बार फिर बोलिए।" : "" }); }
  };
}
