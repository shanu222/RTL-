import { PcCard } from "./PcCard.jsx";
import { RunCard, NewPcCard } from "./RunCard.jsx";
import { JobTools, Where, wakeCloud } from "./JobTools.jsx";
import { machineLines, whereIs, moveJob, laterJob, startNow, parseAt, findMachine, isActive, isWaiting, leadOnly, withLive, nowLine } from "./machines.js";
import { CloudCard } from "./CloudCard.jsx";
import Desks, { findFiles } from "./Desks.jsx";
import { held, keep, comeBack, drop } from "./keep.js";
import { RecordButton } from "./Recorder.jsx";
import { CertificatePop } from "./Performance.jsx";
import { perfOf, weekOf, certCaption } from "./perf.js";
import { DOC_FETCH, deskById, expenseTotals, costTotals, money, BACKGROUND } from "./desks.js";
import { Ring } from "./Ring.jsx";
import { useTidy } from "./fold.js";
import { registerCalls, ringToken, pairTalk } from "./calls.js";
import { LockTime, CallsCard, PlanCard } from "./SettingsMore.jsx";
import { shareOutput, saveOutput } from "./FileActions.jsx";
import { api } from "@rb/api.js";
import { Bell, stopJob, changeJob } from "./Bell.jsx";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { App as CapApp } from "@capacitor/app";
import * as vault from "@rb/vault.js";
import { groupOf, platformOf, liveOn, isLive, playState, openFindings, sevRank, isAccount, uid } from "@rb/schema.js";
import { fixGuide } from "@rb/fixguide.js";
import { uploadFile, downloadFile, formatSize } from "@rb/files.js";
import { Capacitor } from "@capacitor/core";
import { SERVER_KEY, USER_KEY, getServer, getUser, WEB } from "./boot.js";

const SEV_TONE = { Critical: "danger", High: "danger", Medium: "warn", Low: "info", Info: "neutral" };
const Badge = ({ tone = "neutral", children }) => <span className={`badge ${tone}`}>{children}</span>;

import { DEPTS, teamWith, agentById as agentByIdRaw, agentOfJob as agentOfJobRaw, checkScope } from "./team.js";
import SecureDocs from "./SecureDocs.jsx";
import Access, { accessStatus } from "./Access.jsx";
import { Intro, VoiceStage } from "./Voice.jsx";
import { Desk } from "./Desk.jsx";
import MetaPublish from "./MetaPublish.jsx";
import { YoutubePublish } from "./Youtube.jsx";
import { Linkify, copyText } from "./Chat.jsx";
import { lazy, Suspense } from "react";
const Building3D = lazy(() => import("./Building3D.jsx"));
const GlobeHome = lazy(() => import("./GlobeHome.jsx")); // web only
import { bioAvailable, bioOn, bioSave, bioLoad, bioClear } from "./bio.js";
let CUSTOM = [];
const agentById = (id) => agentByIdRaw(id, CUSTOM), agentOfJob = (q) => agentOfJobRaw(q, CUSTOM);
const teamNow = () => teamWith(CUSTOM);

function updateFrom(agent, items) {
  const mine = items.filter((q) => agentOfJob(q).id === agent.id);
  if (!mine.length) return `Salam! I'm ${agent.name}, your ${agent.role}. No jobs with me right now. ${agent.hello || `Give me ${agent.role} work and I will take care of it.`}`;
  const run = mine.filter((q) => q.status === "Running"), wait = mine.filter((q) => q.status === "Waiting for PC runner"), done = mine.filter((q) => q.status === "Done"), fail = mine.filter((q) => q.status === "Failed");
  const parts = [`Salam! ${agent.name} here.`];
  if (run.length) parts.push(`I'm working on "${run[0].title || run[0].text}"${run[0].progress ? ` — ${run[0].progress}` : ""}.`);
  if (wait.length) parts.push(`${wait.length} job${wait.length > 1 ? "s are" : " is"} waiting — I start as soon as your PC is on and the runner is connected.`);
  if (done.length) parts.push(`Finished: "${done[0].title || done[0].text}"${done[0].result ? ` — ${done[0].result}` : ""}.`);
  if (fail.length) parts.push(`One job needs you: "${fail[0].title || fail[0].text}"${fail[0].result ? ` (${fail[0].result})` : ""}.`);
  return parts.join(" ");
}

export default function App() {
  const [server, setServerState] = useState(getServer());
  const [phase, setPhase] = useState(server ? (WEB && held() ? "back" : "locked") : "setup");
  const [book, setBook] = useState(null);
  const [tab, setTab] = useState("home");
  const [saving, setSaving] = useState(0);
  const [intro, setIntro] = useState(false), [voice, setVoice] = useState(false), [teamSel, setTeamSel] = useState(null), [desk, setDesk] = useState(null), [callId, setCallId] = useState(null);
  const [toast, setToast] = useState("");
  const bookRef = useRef(null); bookRef.current = book;
  useEffect(() => { const f = () => setGlobe(WEB); window.addEventListener("cc-globe", f); return () => window.removeEventListener("cc-globe", f); }, []);
  const notify = useCallback((m) => { setToast(m); setTimeout(() => setToast((t) => (t === m ? "" : t)), 3500); }, []);
  useEffect(() => { const f = (e) => notify(e.detail); window.addEventListener("cc-toast", f); return () => window.removeEventListener("cc-toast", f); }, [notify]);

  // Shut down: stop listening and speaking, close the app fully so it uses no battery (phone); on the web, lock.
  const shutdown = useCallback(async () => {
    setVoice(false);
    try { const v = await import("./voice.js"); v.cancelListening(); v.stopSpeaking(); } catch {}
    if (Capacitor.isNativePlatform()) { try { await CapApp.exitApp(); return; } catch {} }
    drop(); try { await vault.lock(); } catch { vault.forget(); } setBook(null); setPhase("locked"); setTab("home");
  }, []);
  const lock = useCallback(async (msg) => { drop(); try { sessionStorage.removeItem("cc.in"); } catch {} setGlobe(WEB); try { await vault.lock(); } catch { vault.forget(); } setBook(null); setPhase("locked"); setTab("home"); if (msg) notify(msg); }, [notify]);

  // Web: a refresh of this tab comes back open, as long as your own lock time isn't over (see keep.js).
  useEffect(() => { if (phase === "back") comeBack().then((b) => { if (b) { setTab(sessionStorage.getItem("cc.tab") || "home"); setBook(b); setPhase("open"); } else setPhase("locked"); }); }, []);
  useEffect(() => { if (WEB && phase === "open") { try { sessionStorage.setItem("cc.tab", tab); } catch {} } }, [phase, tab]);
  useEffect(() => { if (WEB && phase === "open") return keep(Number(book?.settings?.commandCenter?.autoLock) || 5); }, [phase, book?.settings?.commandCenter?.autoLock]);

  // Lock when the app goes to the background and after inactivity: the decrypted copy never stays in memory.
  useEffect(() => {
    if (phase !== "open") return;
    // Your own lock time (Settings): counted from the last use, also while you are in another app.
    const mins = Number(book?.settings?.commandCenter?.autoLock) || 5;
    api("/api/session/idle", { method: "POST", body: { minutes: mins + 5 } }).catch(() => {});
    let away = 0;
    const sub = CapApp.addListener("appStateChange", ({ isActive }) => { if (!isActive) away = Date.now(); else { if (away && Date.now() - away > mins * 60000) lock(); away = 0; } });
    let t = setTimeout(() => lock("Locked after inactivity."), mins * 60000);
    const reset = () => { clearTimeout(t); t = setTimeout(() => lock("Locked after inactivity."), mins * 60000); };
    const EV = ["pointerdown", "keydown", "scroll", "touchstart", "cc-activity"]; // cc-activity: talking to the team counts as use
    EV.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    return () => { clearTimeout(t); sub.then((s) => s.remove()).catch(() => {}); EV.forEach((e) => window.removeEventListener(e, reset)); };
  }, [phase, book?.settings?.commandCenter?.autoLock, lock]);

  // This device can ring from now on (its own small key; see calls.js).
  useEffect(() => { if (phase === "open") registerCalls().then(() => setRingReady(true)).catch(() => {}); }, [phase]);
  const [ringReady, setRingReady] = useState(false), ccNow = book?.settings?.commandCenter;
  useEffect(() => { if (phase === "open" && ringReady) pairTalk(ccNow || {}, setCC, ccNow?.voiceLang || "ur-PK").catch(() => {}); }, [phase, ringReady, ccNow?.callTalkOff, ccNow?.voiceLang]);
  const [globe, setGlobe] = useState(() => { try { return WEB && !sessionStorage.getItem("cc.in"); } catch { return WEB; } });
  const [live, setLive] = useState(null); // which computers the server sees right now
  const bodyRef = useRef(null); useTidy(bodyRef, `${phase}:${tab}`, tab === "access" || tab === "set");
  // A call was answered: get its message and open the talk screen with it (after unlocking, if it was locked).
  const [talkCall, setTalkCall] = useState(null);
  useEffect(() => { if (phase !== "open" || !callId) return; (async () => {
    let b = bookRef.current, a = (b.settings.commandCenter?.alerts || []).find((x) => x.id === callId);
    if (!a) try { b = await vault.reload(); bookRef.current = b; setBook(b); a = (b.settings.commandCenter?.alerts || []).find((x) => x.id === callId); } catch {}
    setCallId(null); setIntro(false); setTalkCall(a || { id: callId, title: "Test call", text: "This is a test call from your team. Calls work on this device." }); setVoice("call");
  })(); }, [phase, callId]);
  // Keep jobs, progress and the PC-online light fresh while the app is open.
  useEffect(() => {
    if (phase !== "open") return;
    // The server answers the moment another app or a computer changes something. Older servers: every 30 seconds.
    let end = false, fails = 0; const rest = (ms) => new Promise((r) => setTimeout(r, ms));
    const load = async () => { const fresh = await vault.reload(); if (!end) { bookRef.current = fresh; setBook(fresh); } };
    (async () => { let first = true; while (!end) {
      if (document.hidden) { first = true; await rest(1500); continue; }
      try { const r = await api(`/api/relay/changes?since=${vault.currentVersion()}&wait=${first ? 0 : 25}`); first = false; fails = 0; if (end) return; setLive(r.live); if (r.version !== vault.currentVersion()) await load(); await rest(400); }
      catch (e) { if (e.status === 404) { await rest(30000); await load().catch(() => {}); } else await rest(Math.min(15000, 2000 * ++fails)); }
    } })();
    return () => { end = true; };
  }, [phase]);

  // `next` can be a book or a function of the latest book. A function is re-applied after a conflict
  // (the PC runner saves often), so a new job or setting is never lost.
  async function persist(next) {
    setSaving((n) => n + 1);
    try {
      for (let i = 0; i < 8; i++) {
        if (i > 1) await new Promise((r) => setTimeout(r, 150 * i + Math.random() * 200));
        const b = typeof next === "function" ? next(bookRef.current) : next;
        try { await vault.save(b); bookRef.current = b; setBook(b); return true; }
        catch (e) {
          if (e.status === 401) { lock("Session ended — unlock again."); return false; }
          if (e.status !== 409) { notify(e.message); return false; }
          const fresh = await vault.reload(); bookRef.current = fresh; setBook(fresh);
          if (typeof next !== "function") { notify("Updated on another device — reloaded. Try again."); return false; }
        }
      }
      notify("Couldn't save — please try again."); return false;
    } finally { setSaving((n) => Math.max(0, n - 1)); }
  }
  const cc = withLive(book?.settings?.commandCenter || {}, live);
  CUSTOM = cc.customAgents || [];
  const setCC = (patch) => persist((b) => { const c = b.settings.commandCenter || {}; return { ...b, settings: { ...b.settings, commandCenter: { ...c, ...(typeof patch === "function" ? patch(c) : patch) } } }; });
  const queueCommand = async (section, text, extra = {}) => {
    if (extra.continues) { const prev = (bookRef.current.settings.commandCenter?.queue || []).find((q) => String(q.id).startsWith(String(extra.continues).replace("#", ""))); extra = { ...extra, continues: prev?.id || undefined }; }
    // "Post Arslan's certificate on LinkedIn", said or typed: the picture and its caption go along.
    if (/certificate|سرٹیفکیٹ|سرٹیفیکیٹ/i.test(text) && !extra.files?.length && section === "social") { const l = (bookRef.current.settings.commandCenter?.certs || []).filter((x) => x.file), c = l.find((x) => text.toLowerCase().includes(x.name.toLowerCase())) || l[0]; if (c) { extra = { ...extra, files: [c.file] }; if (!/CAPTION/.test(text)) text = `${text}\nThe certificate picture is attached. Suggested caption:\n${certCaption(c)}`; } }
    const item = { id: uid(), section, agent: agentById(section).id, text, status: "Waiting for PC runner", createdAt: new Date().toISOString(), ...extra };
    const ok = await setCC((c) => ({ queue: [item, ...(c.queue || [])].slice(0, 200) }));
    if (ok && !extra.slow) notify(`Task saved. ${whereIs(bookRef.current.settings.commandCenter || {}, item, Date.now(), leadOnly(agentById(section)))}.`); return ok && item.id;
  };

  if (phase === "setup") return <Setup onSave={(u) => { try { localStorage.setItem(SERVER_KEY, u); } catch {} globalThis.RTL_API_BASE = u; setServerState(u); location.reload(); }} />;
  if (phase === "back") return <div className="gate" aria-busy="true"><p className="muted center-t">Opening…</p></div>;
  if (phase === "locked" && WEB) return <div className="hq-lock"><Ring locked={phase !== "open"} onAnswer={setCallId} find={() => null} /><Suspense fallback={null}><Building3D team={teamNow()} queue={[]} awake={[]} mode="outside" /></Suspense><Lock server={server} onChangeServer={() => setPhase("setup")} onOpen={(b, note) => { setBook(b); setPhase("open"); setIntro(true); if (note) setTimeout(() => notify(note), 2800); }} /></div>;
  if (phase === "locked") return <><Ring locked={phase !== "open"} onAnswer={setCallId} find={() => null} /><Lock server={server} onChangeServer={() => setPhase("setup")} onOpen={(b, note) => { setBook(b); setPhase("open"); setIntro(true); if (note) setTimeout(() => notify(note), 2800); }} /></>;
  const pcOnline = cc.runner?.lastSeen && Date.now() - new Date(cc.runner.lastSeen).getTime() < 6 * 60000;
  const summary = () => {
    const q = cc.queue || [], n = (s) => q.filter((x) => x.status === s).length, yes = n("Needs your yes");
    return `${pcOnline ? "Your PC runner is online." : "Your PC runner is offline, so no job can start until you turn it on."} ${n("Running")} job${n("Running") === 1 ? " is" : "s are"} running, ${n("Waiting for PC runner")} waiting${yes ? `, and ${yes} need${yes === 1 ? "s" : ""} your yes in the app` : ""}. Say a team member's name to talk to them.`;
  };
  // What Claude on the PC is told each turn: the team, what each one is doing, and what was finished (with links).
  const context = () => ({
    roster: teamNow().map((a) => `${a.id} | ${a.name} | ${a.role} | can: ${a.can || (a.steps || []).slice(0, 2).join("; ")}`).join("\n"),
    status: [pcOnline ? "PC runner: online" : "PC runner: offline",
      (cc.googleAccounts || []).length ? `Google accounts signed in on the PC: ${cc.googleAccounts.join(", ")}` : "No Google accounts listed yet",
      `ACCOUNTS & ACCESS the team has (answer "which pages / channels / accounts do you have" from here):`,
      `- Facebook Pages connected through the Meta API (Sana, Social Media Manager, posts to them): ${(cc.meta?.pages || []).map((p) => `${p.name}${p.ig ? ` (Instagram @${p.ig.username})` : " (no Instagram linked)"}`).join("; ") || "none yet"}`,
      `- YouTube channels connected for direct upload (any member can upload there after his yes): ${(cc.ytChannels || []).map((c) => c.title).join("; ") || "none yet (he connects each once: Connect → YouTube channels)"}${(cc.youtubeChannels || []).length ? `. Channels he listed: ${cc.youtubeChannels.join("; ")}` : ""}`,
      `- Google accounts signed in on the PC browser (Gmail, Drive, YouTube, Flow, Play, Firebase, AdMob): ${(cc.googleAccounts || []).join(", ") || "not listed yet"}${cc.flowAccount ? `; Flow uses ${cc.flowAccount}` : ""}${cc.driveAccount ? `; Drive uses ${cc.driveAccount}` : ""}`,
      `- RTL apps (registry on the PC): ${(cc.apps || []).map((x) => `${x.name}${x.live ? ` live ${x.live}` : ""}${x.admin ? " [admin API connected]" : ""}${(cc.appOwners || {})[x.name] ? ` — managed by ${teamNow().find((m) => m.id === cc.appOwners[x.name])?.name || "?"}` : ""}`).join("; ") || "not scanned yet (Connect → Apps & admin panels → Scan my apps)"}. Work on an app goes to its manager if one is assigned.`,
      `COMPUTERS: ${machineLines(cc)}`, `NEXT TASK GOES TO: ${whereIs(cc, { status: "Waiting for PC runner" })}`,
      `- Record Book data last synced: ${book.settings.sync?.lastRun ? new Date(book.settings.sync.lastRun).toLocaleString() : "never"} (the PC syncs automatically every ${cc.autoSyncHours ?? 3} h)`,
      `- Facebook / Instagram numbers${cc.socialStats?.at ? ` (as of ${new Date(cc.socialStats.at).toLocaleString()})` : ""}: ${(cc.socialStats?.pages || []).map((p) => `${p.page}: ${p.followers ?? p.likes ?? "?"} followers${p.ig ? `, Instagram @${p.ig.username} ${p.ig.followers} followers / ${p.ig.posts} posts` : ""}`).join("; ") || "not fetched yet"}`,
      `- LinkedIn, TikTok and Canva have no API connection: for their latest numbers or files the team opens them in the PC browser (start a short job).`,
      `- Company email ${cc.companyMail?.address || "shahnawaz@sustainablesolution360.com"}: Zoya handles it${cc.companyMail?.url ? ` (webmail ${cc.companyMail.url}${cc.accessDone?.companymail ? ", signed in on the PC" : ", not signed in yet"})` : " — not connected yet (Connect page → Company email)"}. Personal Gmail: Huma.`,
      `- Analytics: Noor reads Search Console, GA4, Play Console and AdMob directly (Google service account ${book.settings.sync?.google?.serviceAccountJson ? "available" : "not added"} + the signed-in Google accounts), plus Vercel Analytics, Digital Performance 360 and Growth Desk.`,
      `- Tokens: GitHub ${book.settings.sync?.github?.token ? "yes (repos, push)" : "no"}, Vercel ${book.settings.sync?.vercel?.token ? "yes (deploy, domains — Saad / Kamran)" : "no"}, Railway ${book.settings.sync?.railway?.token ? "yes (backends — Faisal / Saad)" : "no"}, Cloudflare ${book.settings.sync?.cloudflare?.token ? "yes" : "no"}, Namecheap ${cc.namecheap?.apiKey ? "yes" : "no"}, Resend ${cc.resend?.apiKey ? "yes" : "no"}, Play service account ${book.settings.sync?.google?.serviceAccountJson ? "yes" : "no"}`,
      `- Projects in the Record Book (${book.records.filter((r) => !isAccount(r)).length}): ${book.records.filter((r) => !isAccount(r)).slice(0, 60).map((r) => `${r.name}${r.frontend?.host ? ` [${r.frontend.host}]` : ""}${r.backend?.host ? ` [api ${r.backend.host}]` : ""}${r.android?.packageId ? " [Play]" : ""}`).join("; ")}`,
      `MAIL: ${(cc.mailAccounts || []).map((a) => { const m = cc.mail?.[a.id]; return `${a.address} (${teamNow().find((x) => x.id === a.agentId)?.name || "Huma"}): ${m?.error ? `not working: ${m.error}` : `last read ${m?.at ? new Date(m.at).toLocaleTimeString() : "not yet"}; ${(m?.items || []).filter((x) => (x.urgent && !x.doneAt) || Date.now() - Date.parse(x.date) < 86400000).slice(0, 8).map((x) => `[${x.urgent ? "URGENT " : ""}${x.tag}] ${x.from}: ${x.subject} — ${x.why}`.slice(0, 220)).join(" | ") || "nothing new today"}`}`; }).join("\n") || "no inbox connected directly yet (Connect → Inboxes)"}`,
      (() => { const e = expenseTotals(cc.expenses, new Date(), cc.moneyOff || []); return `MONEY (real spending; money moved between his own accounts (HBL, Meezan, Easypaisa, JazzCash, NayaPay) and the same payment reported twice are already left out, so give these totals as they are): came in this month ${money(e.income)}; moved between own accounts ${money(e.moved)} (not spending); spent today ${money(e.today)}; this month ${money(e.month)}; by category ${Object.entries(e.cats).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round(v)}`).join(", ") || "none"}`; })(),
      (() => { const t = costTotals(cc.costs); return `COMPANY COSTS: ${money(t.month)} a month; per app: ${Object.entries(t.apps).map(([k, v]) => `${k} ${money(v)}`).join(", ") || "not collected yet"}; per platform: ${Object.entries(t.services).map(([k, v]) => `${k} ${money(v)}`).join(", ") || "none"}`; })(),
      `DESKS: ${Object.entries(cc.desk || {}).filter(([k]) => !["company", "docs", "diary"].includes(k)).map(([k, l]) => `${deskById(k)?.title || k}: ${l.slice(0, 8).map((x) => `${x.title}${x.status ? ` (${x.status}${x.due ? `, by ${x.due}` : ""})` : ""}`).join("; ")}`.slice(0, 700)).join("\n") || "empty"}`,
      `COMPANY FACTS (${(cc.desk?.company || []).length}): ${(cc.desk?.company || []).slice(0, 60).map((x) => `${x.title} → ${String(x.text || x.note || "").slice(0, 260)}`).join("\n").slice(0, 14000) || "being prepared"}`,
      `BACKGROUND WORK: ${BACKGROUND.map((b) => { const q = (cc.queue || []).find((x) => x.bg === b.id && /Running|Waiting/.test(x.status)); return `${b.title}: ${q ? `${q.status === "Running" ? "working now" : "partly done"}, ${q.parts || 0} parts done, ${q.progress || ""}${q.checkpoint?.next ? `; left: ${q.checkpoint.next.slice(0, 160)}` : ""}` : cc.bgRuns?.[b.id] ? `ready since ${cc.bgRuns[b.id].slice(0, 10)}` : "not started yet"}`; }).join(" | ")}`,
      `PERFORMANCE this week: ${perfOf(cc, weekOf(new Date())).slice(0, 12).map((r) => `${teamNow().find((a) => a.id === r.agent)?.name || r.agent} score ${r.score ?? "-"} (${r.done} done, ${r.failed} failed)`).join("; ") || "no finished tasks yet"}. CERTIFICATES: ${(cc.certs || []).slice(0, 6).map((x) => `${x.name}, ${x.title}, week ${x.week}${x.posted?.length ? " (posted)" : ""}`).join("; ") || "none yet"} (to post one: a job for Sana that names the person and the account)`,
      `SECURITY: ${cc.guard?.at ? `${(cc.guard.items || []).map((x) => x.title).join("; ") || "nothing suspicious"} (checked ${new Date(cc.guard.at).toLocaleTimeString()})` : "not checked yet"}`,
      `Connections: ${accessStatus(book).map((i) => `${i.id} ${i.ok ? "OK" : "NOT connected"}${i.checked?.detail ? ` (${String(i.checked.detail).slice(0, 60)})` : ""}`).join("; ")}${cc.health?.at ? ` — last checked ${new Date(cc.health.at).toLocaleString()}` : ""}`,
      ...[...(cc.queue || [])].sort((a, b) => (isActive(b) || isWaiting(b)) - (isActive(a) || isWaiting(a))).slice(0, 16).map((q) => { const a = agentOfJob(q); return `[#${String(q.id).slice(0, 6)}] ${a?.name || "?"} (${a?.role || ""}): ${q.status} (${whereIs(cc, q)})${q.status === "Needs your yes" ? ` — QUESTION: ${String(q.question || "").slice(0, 300)}${q.approval ? ` (already answered: ${q.approval.answer})` : ""}` : ""} — ${String(q.title || q.text || "").slice(0, 160)}${q.progress ? ` [now: ${String(q.progress).slice(0, 120)}]` : ""}${q.result && q.status !== "Running" ? ` [result: ${String(q.result).slice(0, 700)}]` : ""}${q.outputs?.length ? ` [files: ${q.outputs.map((o) => o.name).join(", ")}]` : ""}`; })].join("\n"),
  });
  // "500 petrol", "walked 30 minutes", "DigitalOcean 12 dollars for MITO360": kept straight away, no job needed.
  const saveItem = async (section, it) => {
    const at = new Date().toISOString(), id = uid(), n = Number(it.amount);
    if (section === "expenses" && n > 0) return (await setCC((c) => ({ expenses: [{ id, date: at, amount: n, currency: String(it.currency || "PKR").toUpperCase(), merchant: it.merchant || "", category: it.category || "Other", dir: it.dir === "in" ? "in" : "out", kind: it.dir === "in" ? "income" : it.category === "Transfer" ? "own_transfer" : it.category === "Cash withdrawal" ? "cash" : "purchase", by: "me" }, ...(c.expenses || [])].slice(0, 2000) }))) && `✓ Added: ${it.currency || "PKR"} ${n} (${it.category || "Other"})`;
    if (section === "costs" && n > 0) return (await setCC((c) => ({ costs: [{ id, at, service: it.service || "Other", app: it.app || "Shared", amount: n, currency: String(it.currency || "USD").toUpperCase(), cycle: ["monthly", "yearly", "once"].includes(it.cycle) ? it.cycle : "monthly", source: "You said it", by: "me" }, ...(c.costs || [])].slice(0, 400) }))) && `✓ Company cost added: ${it.service} ${it.currency || "USD"} ${n}`;
    const d = deskById(section); if (!d || !it.title) return "";
    return (await setCC((c) => ({ desk: { ...(c.desk || {}), [section]: [{ id, at, status: d.statuses[0], by: "me", title: String(it.title).slice(0, 600), due: it.due || undefined, note: it.note || undefined }, ...(c.desk?.[section] || [])].slice(0, 400) } }))) && `✓ Saved in ${d.title}`;
  };
  const docFinder = (t) => findFiles(bookRef.current, t); docFinder.job = DOC_FETCH;
  // Web: after unlocking, first the globe; "Enter" (or a refresh later) opens the Command Center itself.
  const enter = () => { try { sessionStorage.setItem("cc.in", "1"); } catch {} setGlobe(false); setIntro(false); };
  if (WEB && globe) return <Suspense fallback={<div className="globe" />}><GlobeHome now={nowLine(cc)} jobs={(cc.queue || []).filter((q) => q.status === "Running").map((q) => ({ id: q.id, name: agentOfJob(q)?.name || "Agent", text: String(q.title || q.text || "").slice(0, 46) }))} onEnter={enter} /><Ring onAnswer={(id) => { enter(); setCallId(id); }} find={(id) => (cc.alerts || []).find((x) => x.id === id)} /></Suspense>;
  const requestCheck = () => setCC({ healthRequest: new Date().toISOString() });
  const wakeAgent = (a) => { const aw = cc.awake || []; if (!aw.includes(a.id)) setCC({ awake: [...aw, a.id] }); };

  return (
    <div className="shell">
      {saving > 0 && <div className="savebar" role="status" aria-label="Saving" />}
            {intro && !WEB && <Intro team={teamNow()} greet={cc.voiceGreeting !== false && cc.voiceOnOpen === false} onDone={() => { setIntro(false); if (cc.voiceOnOpen !== false) setVoice("auto"); }} />}
      <VoiceStage open={!!voice} startWith={typeof voice === "string" && !["auto", "call"].includes(voice) ? voice : null} call={voice === "call" ? talkCall : null} saveItem={saveItem} findFiles={docFinder} onAnswered={(c) => { setTalkCall(null); setCC((x) => ({ alerts: (x.alerts || []).map((y) => (y.id === c.id ? { ...y, answered: true } : y)) })); }} greet={voice === "auto"} onClose={() => setVoice(false)} team={teamNow()} items={cc.queue || []} custom={CUSTOM} settings={cc}
        queue={(id, text, extra) => queueCommand(id, text, extra || {})} wake={wakeAgent} updateFrom={updateFrom} summary={summary}
        openAgent={(id) => { setTeamSel(id); setTab("cmd"); }}
        brainOnline={!!pcOnline}
        refresh={async () => { const fresh = await vault.reload(); bookRef.current = fresh; setBook(fresh); const r = fresh.settings?.commandCenter?.runner; return !!(r?.lastSeen && Date.now() - new Date(r.lastSeen).getTime() < 6 * 60000); }}
        context={context} requestCheck={requestCheck} onShutdown={shutdown} requestSync={() => setCC({ syncRequest: new Date().toISOString() })}
        findJob={(id) => (bookRef.current.settings.commandCenter?.queue || []).find((x) => /Running|Waiting|Needs your yes/.test(x.status) && String(x.id).startsWith(String(id || "").replace("#", "")))}
        planJob={async (o, j) => {
          const c = bookRef.current.settings.commandCenter || {}, to = findMachine(c, o.on), at = parseAt(o.at);
          if (o.action === "move" && to === null) return "I don't know that computer. Say its name, or “cloud”.";
          if (o.action === "later" && !at) return "I need a time that is still to come.";
          if (!(await setCC((k) => (o.action === "move" ? moveJob(k, j.id, to) : o.action === "later" ? laterJob(k, j.id, at) : startNow(k, j.id))))) return "Couldn't save that. Open 🔔 and do it there.";
          const note = o.action === "move" && to === "cloud" ? await wakeCloud() : "", n = (bookRef.current.settings.commandCenter.queue || []).find((x) => x.id === j.id);
          return `✓ ${n ? whereIs(bookRef.current.settings.commandCenter, n) : "Saved"}. ${note}`.trim();
        }} placeJob={(o) => { const c = bookRef.current.settings.commandCenter || {}, on = findMachine(c, o.on), at = parseAt(o.at); if (on === "cloud") wakeCloud(); return { ...(on ? { on } : {}), ...(o.at && at ? { notBefore: at, planned: true } : {}) }; }}
        whereJob={(id) => { const c = bookRef.current.settings.commandCenter || {}, j = (c.queue || []).find((x) => x.id === id); return j ? whereIs(c, j, Date.now(), leadOnly(agentOfJob(j))) : ""; }}
        stopJob={(id) => stopJob(setCC, id)} changeJob={(id, t) => changeJob(setCC, id, t)} requestStandup={() => setCC({ standupRequest: new Date().toISOString() })} approveJob={async (id, ans) => {
          const q = (bookRef.current.settings.commandCenter?.queue || []).find((x) => x.status === "Needs your yes" && String(x.id).startsWith(String(id || "").replace("#", "")));
          if (!q) return "none";
          if (/\b(pay|payment|purchase|buy|charge|card|transfer money|delete permanently|permanently delete|drop table)\b/i.test(q.question || "") && ans === "yes") return "tap";
          return (await setCC((c) => ({ queue: (c.queue || []).map((x) => (x.id === q.id ? { ...x, approval: { answer: ans === "yes" ? "yes" : "no", at: new Date().toISOString(), by: "voice" } } : x)) }))) ? "ok" : "fail";
        }} addChannel={(ch) => setCC((c) => ({ youtubeChannels: [...new Set([...(c.youtubeChannels || []), String(ch).trim()])].filter(Boolean) }))} />
      <Ring onAnswer={setCallId} find={(id) => { const a = (cc.alerts || []).find((x) => x.id === id); return a && { ...a, who: teamNow().find((m) => m.id === a.agent)?.name }; }} />
      <header className="top"><div className="brand"><img className="brand-logo" src="./rtl-logo.png" alt="" /><div><b>RTL Command Center</b><small>Resilience Technologies Labs</small></div></div>
        <div className="actions"><RecordButton cc={cc} setCC={setCC} notify={notify} /><Bell cc={cc} setCC={setCC} notify={notify} /><button className="ghost sm" onClick={() => lock()}>Lock</button><button className="ghost sm" title="Shut down the app" aria-label="Shut down" onClick={() => shutdown()}>⏻</button></div></header>
      <main className="body" ref={bodyRef}>
        <CertificatePop cc={cc} setCC={setCC} queue={queueCommand} notify={notify} />
        {tab === "home" && <Home book={book} cc={cc} go={setTab} setCC={setCC} talk={() => setVoice(true)} openAgent={(id) => { setTeamSel(id); setTab("cmd"); }} talkTo={(id) => setVoice(id)} />}
        {tab === "maint" && <Maintenance book={book} persist={persist} queue={queueCommand} />}
        {tab === "cmd" && <Team cc={cc} queue={queueCommand} setCC={setCC} sel={teamSel} setSel={setTeamSel} talkTo={(id) => setVoice(id)} />}
        {tab === "desks" && <Desks book={book} cc={cc} setCC={setCC} queue={queueCommand} notify={notify} talkTo={(id) => setVoice(id)} view={desk} setView={(v) => { setDesk(v); scrollTo(0, 0); }} goAccess={() => setTab("access")} />}
        {tab === "upd" && <Updates book={book} cc={cc} queue={queueCommand} />}
        {tab === "docs" && <SecureDocs cc={cc} setCC={setCC} notify={notify} />}
        {tab === "access" && <Access book={book} setCC={setCC} notify={notify} queue={queueCommand} />}
        {tab === "set" && <Settings goAccess={() => setTab("access")} cc={cc} setCC={setCC} server={server} onChangeServer={() => { lock(); setPhase("setup"); }} notify={notify} />}
      </main>
      <nav className="tabs">
        {[["home", "⌂", "Command"], ["cmd", "✦", "Team"], ["desks", "▦", "Desks"], ["access", "🔌", "Connect"], ["maint", "⚙", "Fixes"], ["docs", "🔒", "Docs"], ["upd", "◷", "Updates"], ["set", "≡", "Settings"]].map(([k, i, l]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => { setTab(k); if (k === "desks") setDesk(null); }}><span>{i}</span>{l}</button>
        ))}
      </nav>
      {!voice && <button className="mic-fab" aria-label="Talk to your team" onClick={() => setVoice(true)}>🎙</button>}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function Setup({ onSave }) {
  const [u, setU] = useState(getServer() || "https://");
  const ok = /^https:\/\/[\w.-]+(:\d+)?\/?$/.test(u.trim());
  return (
    <div className="center"><div className="card lockcard">
      <div className="logo rtl-logo"><img className="logo-img" src="./rtl-logo.png" alt="RTL — Resilience Technologies Labs" /></div><h1>RTL Command Center</h1>
      <p className="muted">Enter your Record Book server address (the Railway link). Only this address is saved on the phone.</p>
      <input value={u} onChange={(e) => setU(e.target.value)} placeholder="https://your-record-book.up.railway.app" autoCapitalize="off" autoCorrect="off" inputMode="url" />
      <button className="primary" disabled={!ok} onClick={() => onSave(u.trim().replace(/\/$/, ""))}>Save</button>
    </div></div>
  );
}

function Lock({ server, onOpen, onChangeServer }) {
  const saved = getUser();
  const [user, setUser] = useState(saved), [code, setCode] = useState(""), [totp, setTotp] = useState(""), [show2fa, setShow2fa] = useState(false);
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [editUser, setEditUser] = useState(!saved), [bio, setBio] = useState(false);
  const fail = (ex) => {
    const m = ex.message || "";
    if (/2fa|totp|authenticator|code required/i.test(m)) { setShow2fa(true); setErr("Enter the 6-digit code from your authenticator app."); }
    else setErr(ex.status === 401 || ex.status === 400 ? "Wrong secret code." : /fetch/i.test(m) ? "Can't reach the server — check your internet." : m);
  };
  async function open(u, pw, viaBio) {
    setBusy(true); setErr("");
    try {
      const b = await vault.unlock({ user: u, password: pw, totp: totp.trim() });
      try { localStorage.setItem(USER_KEY, u); } catch {}
      // First code unlock on a phone with fingerprint/face: remember the code in the Keystore behind biometrics.
      let note = "";
      if (!viaBio && localStorage.getItem("cc.bioOff") !== "1" && await bioAvailable()) { const was = bioOn(); try { await bioSave(u, pw); if (!was) note = "Next time, just use your phone lock (pattern, PIN or fingerprint)."; } catch {} }
      setCode(""); onOpen(b, note);
    } catch (ex) { if (viaBio && (ex.status === 401 || ex.status === 400)) await bioClear(); fail(ex); }
    finally { setBusy(false); }
  }
  async function useBio() {
    setErr("");
    try { const c = await bioLoad(); await open(c.username || saved, c.password, true); }
    catch (ex) { if (/no saved code/i.test(ex.message || "")) { await bioClear(); setBio(false); return; } if (!/cancel|negative|user/i.test(ex.message || "")) setErr("Phone-lock unlock didn't work — enter your secret code."); }
  }
  useEffect(() => { (async () => { const ok = bioOn() && saved && await bioAvailable(); setBio(!!ok); if (ok) useBio(); })(); }, []);
  return (
    <div className="space">
      <div className="stars s1" /><div className="stars s2" /><div className="stars s3" />
      <form className="gate" onSubmit={(e) => { e.preventDefault(); open(user.trim(), code); }} autoComplete="off">
        <div className="orbit"><span className="o1" /><span className="o2" /><span className="o3" /><div className="logo big rtl-logo"><img className="logo-img" src="./rtl-logo.png" alt="RTL — Resilience Technologies Labs" /></div></div>
        <h1 className="gate-title">RTL COMMAND CENTER</h1>
        <p className="gate-sub">{editUser ? "Secure access · first time on this phone" : `Secure access · ${saved}`}</p>
        {bio && !busy && <button type="button" className="bio-btn" onClick={useBio}><span>◉</span>Unlock with phone lock</button>}
        {editUser && <input value={user} onChange={(e) => setUser(e.target.value)} placeholder="Record Book username" autoCapitalize="off" autoCorrect="off" />}
        <input type="password" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Secret code" />
        {show2fa && <input value={totp} onChange={(e) => setTotp(e.target.value)} placeholder="2FA code" inputMode="numeric" maxLength={8} />}
        {err && <p className="error">{err}</p>}
        <button className="primary launch" disabled={busy || !user || !code}>{busy ? "Connecting…" : "Enter"}</button>
        <div className="lock-links">
          {!show2fa && <button type="button" className="link" onClick={() => setShow2fa(true)}>2FA code</button>}
          {!editUser && <button type="button" className="link" onClick={() => setEditUser(true)}>Not {saved}?</button>}
          <button type="button" className="link" onClick={onChangeServer}>Server</button>
        </div>
      </form>
    </div>
  );
}

function Home({ book, cc, go, setCC, talk, openAgent, talkTo }) {
  const pcOnline = cc.runner?.lastSeen && Date.now() - new Date(cc.runner.lastSeen).getTime() < 6 * 60000;
  const recs = book.records.filter((r) => !isAccount(r));
  const open = recs.flatMap((r) => openFindings(r).map((f) => ({ r, f })));
  const crit = open.filter(({ f }) => f.severity === "Critical" || f.severity === "High").length;
  const lastSync = recs.map((r) => r.sync?.lastSync).filter(Boolean).sort().pop();
  const pending = (cc.queue || []).filter((q) => q.status !== "Done").length;
  const tiles = [
    ["Live on web", recs.filter(isLive).length, "ok"], ["Live on Play", recs.filter((r) => playState(r)?.label === "Live on Play").length, "ok"],
    ["Critical / High issues", crit, crit ? "danger" : "ok"], ["Repo only", recs.filter((r) => groupOf(r) === "Repo only").length, "neutral"],
    ["Commands waiting", pending, pending ? "warn" : "neutral"], ["Projects", recs.length, "neutral"],
  ];
  return (
    <>
      {WEB && <Suspense fallback={<div className="hq hq-loading">Opening RTL Headquarters…</div>}><Building3D team={teamNow()} queue={cc.queue || []} awake={cc.awake || []} onTalk={talkTo} onOpenChat={talk} agentOf={(q) => agentOfJob(q)?.id} /></Suspense>}
      {WEB && <div className="actions"><button className="ghost sm" onClick={() => window.dispatchEvent(new Event("cc-globe"))}>🌍 Globe view</button></div>}
      <div className="home-grid"><div>
      <section className="hero"><h2>Command Center</h2><p>{lastSync ? `Last sync ${new Date(lastSync).toLocaleString()}` : "Run Sync in the Record Book to load live data."}</p>
        <p className={`pc ${pcOnline ? "on" : ""}`}>{pcOnline ? `● ${nowLine(cc)}` : "◌ Runner offline: start it on your PC, or start the cloud server in Settings"}</p>
        <button className="talk" onClick={talk}><span className="talk-mic">🎙</span><span><b>Talk to your team</b><small>Say a name: “Hira”, “Bilal aa jao”, or “Hamza, fix the Spendly issues”</small></span></button></section>
      {(() => { const a = accessStatus(book), n = a.filter((i) => !i.ok).length; return n ? <button className="card setup-banner" onClick={() => go("access")}><b>Finish setup — {a.length - n}/{a.length} access ready</b><small>Give the team everything it needs once, so no job stops later.</small></button> : null; })()}
      <Approvals cc={cc} setCC={setCC} />
      <div className="tiles">{tiles.map(([l, n, t]) => <div key={l} className={`tile ${t}`}><b>{n}</b><span>{l}</span></div>)}</div>
      {!WEB && <><h3 className="sec">Your team</h3>
      <div className="team-strip">{teamNow().filter((a) => a.lead || ["security", "social", "office", "domain"].includes(a.id)).map((a) => { const busy = (cc.queue || []).some((q) => agentOfJob(q).id === a.id && q.status === "Running"); const awake = (cc.awake || []).includes(a.id); return (
        <button key={a.id} className="mini-agent" onClick={() => openAgent(a.id)}><Avatar a={a} state={busy ? "working" : awake ? "awake" : "asleep"} /><b>{a.name}</b><small>{a.role}</small></button>); })}</div></>}
      </div><div>
      {open.length > 0 && <><h3 className="sec">Top issues</h3>
        {open.sort((a, b) => sevRank(a.f.severity) - sevRank(b.f.severity)).slice(0, 5).map(({ r, f }) => (
          <div key={f.id} className="row"><Badge tone={SEV_TONE[f.severity]}>{f.severity}</Badge><div><b>{r.name}</b><small>{f.title}</small></div></div>
        ))}<div><button className="ghost wide" onClick={() => go("maint")}>All issues</button></div></>}
      </div></div>
    </>
  );
}

function Maintenance({ book, persist, queue }) {
  const [q, setQ] = useState(""), [open, setOpen] = useState(null);
  const items = useMemo(() => book.records.filter((r) => !isAccount(r)).flatMap((r) => openFindings(r).map((f) => ({ r, f })))
    .filter(({ r, f }) => !q || `${r.name} ${f.title}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => sevRank(a.f.severity) - sevRank(b.f.severity)), [book, q]);
  async function setStatus(r, f, status) {
    const at = new Date().toISOString();
    const next = { ...book, records: book.records.map((x) => (x.id !== r.id ? x : { ...x, updatedAt: at, findings: x.findings.map((y) => (y.id === f.id ? { ...y, status, decidedAt: at } : y)) })) };
    await persist(next);
  }
  return (
    <>
      <h2 className="title">Maintenance <span className="count">{items.length} open</span></h2>
      <p className="muted small">Issues found by the Record Book's sync and code scans, with how each is fixed and what that does to the live web app and the Play app.</p>
      <input className="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search project or issue" />
      {items.map(({ r, f }) => { const g = fixGuide(f, r); const isOpen = open === f.id; return (
        <div key={f.id} className="card issue">
          <button className="issue-head" onClick={() => setOpen(isOpen ? null : f.id)}>
            <Badge tone={SEV_TONE[f.severity]}>{f.severity}</Badge><div><b>{r.name}</b><small>{f.title}</small></div><span className="chev">{isOpen ? "▾" : "▸"}</span>
          </button>
          {isOpen && <div className="issue-body">
            <div className="badges"><Badge tone={g.tone}>{g.label}</Badge>{g.safe && <Badge tone="ok">Safe — no effect on live</Badge>}</div>
            <p><b>Effect:</b> {g.effect}</p><p><b>How to fix:</b> {g.steps}</p>{g.note && <p className="muted">{g.note}</p>}
            <div className="actions">
              <button className="primary sm" onClick={() => queue("maintenance", `Fix on ${r.name}: ${f.title}`, { recordId: r.id, findingId: f.id, safeOnly: true })}>Ask Claude to fix</button>
              <button className="ghost sm" onClick={() => setStatus(r, f, "Accepted risk")}>Accept</button>
              <button className="ghost sm" onClick={() => setStatus(r, f, "Ignored")}>Ignore</button>
            </div>
          </div>}
        </div>); })}
      {!items.length && <p className="muted center-t">No open issues.</p>}
    </>
  );
}

function DomainList({ book, queue }) {
  const [edit, setEdit] = useState(null), [dom, setDom] = useState(""), [bought, setBought] = useState(true);
  const recs = book.records.filter((r) => !isAccount(r) && (r.frontend.url || r.domains || r.sync?.vercel?.length)).sort((a, b) => a.name.localeCompare(b.name));
  const addr = (r) => (r.domains || r.frontend.url || "").replace(/^https?:\/\//, "").split(/[,/]/)[0] || "—";
  return recs.map((r) => (
    <div key={r.id} className="row dom"><div className="grow"><b>{r.name}</b><small>{addr(r)}{/vercel\.app|railway\.app/.test(addr(r)) ? " · free address" : ""}</small>
      {edit === r.id && <div className="dom-edit">
        <input value={dom} onChange={(e) => setDom(e.target.value.trim().toLowerCase())} placeholder="new domain, e.g. spendly.pk" autoCapitalize="off" />
        <label className="chk"><input type="checkbox" checked={bought} onChange={(e) => setBought(e.target.checked)} /> I already bought it</label>
        <button className="primary sm" disabled={!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(dom)} onClick={() => { queue("domain", `Move ${r.name} to ${dom}${bought ? " (already bought)" : " (buy it — show me the price first)"}`, { recordId: r.id, domain: dom, purchase: !bought }); setEdit(null); setDom(""); }}>Give Kamran this job</button>
      </div>}</div>
      {edit !== r.id && <button className="ghost xs" onClick={() => { setEdit(r.id); setDom(""); }}>Change</button>}</div>));
}

// Jobs waiting for your yes (purchases, publishing, submitting, sending, deleting…).
function Approvals({ cc, setCC }) {
  const list = (cc.queue || []).filter((q) => q.status === "Needs your yes");
  if (!list.length) return null;
  const answer = (q, a) => setCC((c) => ({ queue: (c.queue || []).map((x) => (x.id === q.id ? { ...x, approval: { answer: a, at: new Date().toISOString() } } : x)) }));
  return list.map((q) => { const ag = agentOfJob(q); return (
    <div key={q.id} className="card approve" style={{ "--c": ag.color }}>
      <div className="row-h"><Avatar a={ag} state="working" /><div><b>{ag.name} needs your yes</b><small>{ag.role}</small></div></div>
      <p className="pre">{q.question}</p><p className="muted small">Job: {q.title || q.text}</p>
      <div className="actions">{q.approval ? <Badge tone="info">✓ You said {q.approval.answer} — your PC carries on within a few seconds</Badge> : <>
        <button className="primary sm" onClick={() => answer(q, "yes")}>Yes, do it</button>
        <button className="ghost sm danger" onClick={() => answer(q, "no")}>No</button></>}</div>
    </div>); });
}

function AddMember({ cc, setCC }) {
  const [open, setOpen] = useState(false), [f, setF] = useState({ name: "", role: "", keywords: "" });
  if (!open) return <button className="ghost wide" onClick={() => setOpen(true)}>＋ Add a team member</button>;
  const ok = f.name.trim() && f.role.trim().length > 3;
  return (
    <div className="card form"><b>New team member</b>
      <label>Name<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Tariq" /></label>
      <label>Job (one job only)<input value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} placeholder="e.g. Tax Filing Assistant" /></label>
      <label>Words that describe their work<input value={f.keywords} onChange={(e) => setF({ ...f, keywords: e.target.value })} placeholder="e.g. tax, fbr, return, wealth statement" /></label>
      <div className="actions"><button className="primary sm" disabled={!ok} onClick={() => setCC({ customAgents: [...(cc.customAgents || []), { id: `c-${uid().slice(0, 8)}`, name: f.name.trim(), role: f.role.trim(), keywords: f.keywords.trim() }] }).then((s) => s && (setOpen(false), setF({ name: "", role: "", keywords: "" })))}>Add</button>
        <button className="ghost sm" onClick={() => setOpen(false)}>Cancel</button></div>
    </div>
  );
}

function Updates({ book, cc, queue }) {
  const apps = book.records.filter((r) => r.sync?.play);
  const web = book.records.filter((r) => !isAccount(r) && isLive(r));
  const pct = (x) => (x == null ? "—" : `${(x * 100).toFixed(2)}%`);
  return (
    <>
      <h2 className="title">Updates</h2>
      <div className="card links">
        <b>Company dashboards</b>
        <p className="muted small">Revenue, AdMob and analytics live in Digital Performance 360; intern activity lives in Growth Desk. Add their links in Settings to open them from here.</p>
        <div className="actions">
          <a className="ghost sm" href={dashLink(book, "dp360")} target="_blank" rel="noreferrer">Digital Performance 360</a>
          <a className={`ghost sm ${dashLink(book, "growth") ? "" : "disabled"}`} href={dashLink(book, "growth") || undefined} target="_blank" rel="noreferrer">Growth Desk</a>
        </div>
      </div>
      <h3 className="sec">Google Play <span className="count">{apps.length}</span></h3>
      {apps.map((r) => { const p = r.sync.play, ps = playState(r); return (
        <div key={r.id} className="row"><div className="grow"><b>{r.name}</b><small>Crash {pct(p.crash?.userPerceived)} · ANR {pct(p.anr?.userPerceived)} · Users/day {p.crash?.users != null ? Math.round(p.crash.users) : "—"} · Rating {p.reviews?.avg ? p.reviews.avg.toFixed(1) + "★" : "—"}</small></div>
          {ps && <Badge tone={ps.tone}>{ps.label}</Badge>}</div>); })}
      {!apps.length && <p className="muted small">Run Sync in the Record Book to load Play data.</p>}
      <h3 className="sec">Domains</h3>
      <DomainList book={book} queue={queue} />
      <h3 className="sec">Live websites <span className="count">{web.length}</span></h3>
      {web.map((r) => <div key={r.id} className="row"><div className="grow"><b>{r.name}</b><small>{platformOf(r)} · on {liveOn(r).join(", ")}</small></div>{r.frontend.url && <a className="ghost xs" href={r.frontend.url} target="_blank" rel="noreferrer">Open</a>}</div>)}
    </>
  );
}

// This month: what plan jobs would have cost on the API (the SDK reports an API-price figure for every job)
// vs what API jobs really cost, against the plan's monthly price, so the cheaper way is clear.
function CostCompare({ cc, setCC, notify }) {
  const m = new Date().toISOString().slice(0, 7);
  const jobs = (cc.queue || []).filter((q) => q.finishedAt?.startsWith(m) && q.costUsd);
  const sum = (mode) => jobs.filter((q) => (q.claudeMode || "api") === mode).reduce((a, q) => a + q.costUsd, 0);
  const planV = sum("plan"), apiV = sum("api"), total = planV + apiV, fee = Number(cc.planMonthlyUsd || 18);
  const nPlan = jobs.filter((q) => q.claudeMode === "plan").length, nApi = jobs.length - nPlan;
  const verdict = !jobs.length ? "No finished jobs this month yet — the comparison appears after the first jobs."
    : total > fee ? `If all ${jobs.length} jobs ran on the API they would cost about $${total.toFixed(2)} — more than your plan ($${fee}). Claude Code (plan) is cheaper for you.`
    : `All ${jobs.length} jobs together are worth about $${total.toFixed(2)} at API prices — less than your plan ($${fee}). For this little work the API alone would be cheaper.`;
  return (
    <div className="card">
      <b>Cost comparison — {m}</b>
      <p className="small">Plan jobs: {nPlan} (would cost ${planV.toFixed(2)} on the API) · API jobs: {nApi} (charged ${apiV.toFixed(2)})</p>
      <p className="small">{verdict}</p>
      <label className="small">My Claude plan per month (USD)
        <input type="number" defaultValue={fee} onBlur={(e) => Number(e.target.value) > 0 && setCC({ planMonthlyUsd: Number(e.target.value) }).then((ok) => ok && notify("Saved."))} /></label>
      <p className="muted small">API figures are estimates from Claude's own price count. Plan usage also uses your plan's limits.</p>
    </div>
  );
}

function BioToggle({ notify }) {
  const [on, setOn] = useState(bioOn()), [avail, setAvail] = useState(null);
  useEffect(() => { bioAvailable().then(setAvail); }, []);
  if (avail === false) return <p className="muted small">Set a screen lock (pattern, PIN or fingerprint) in your phone's settings to open this app without the secret code.</p>;
  return <label className="chk"><input type="checkbox" checked={on} onChange={async (e) => {
    if (!e.target.checked) { await bioClear(); try { localStorage.setItem("cc.bioOff", "1"); } catch {} setOn(false); notify("Phone-lock unlock turned off."); }
    else { try { localStorage.removeItem("cc.bioOff"); } catch {} notify("Lock the app and enter your secret code once — phone-lock unlock turns on after that."); }
  }} /> Open with the phone lock — pattern, PIN, fingerprint or face (the secret code is kept in the phone's secure Keystore)</label>;
}

// Links to the DP360 and Growth Desk dashboards: taken from your Record Book records when not set by hand.
export function dashLink(book, which) {
  const cc = book.settings.commandCenter || {};
  if (which === "dp360" && cc.dp360Url) return cc.dp360Url;
  if (which === "growth" && cc.growthDeskUrl) return cc.growthDeskUrl;
  const re = which === "dp360" ? /digital.?performance|dp360/i : /growth.?desk|social.?media.?tracker/i;
  for (const r of book.records || []) {
    if (!re.test(`${r.name} ${r.repo?.url || ""}`)) continue;
    const v = (r.sync?.vercel || []).find((x) => x.url || x.domains?.length);
    const u = r.frontend?.url || (v && (v.domains?.find((d) => !d.endsWith(".vercel.app")) ? `https://${v.domains.find((d) => !d.endsWith(".vercel.app"))}` : v.url));
    if (u) return /^https?:/.test(u) ? u : `https://${u}`;
  }
  return which === "dp360" ? "https://digital-performance-360.vercel.app" : "";
}

function Settings({ cc, setCC, server, onChangeServer, notify, goAccess }) {
  const [f, setF] = useState({ claudeAccount: cc.claudeAccount || "", anthropicKey: "", dp360Url: cc.dp360Url || "", growthDeskUrl: cc.growthDeskUrl || "",  });
  const upd = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save() {
    const patch = { claudeAccount: f.claudeAccount.trim(), dp360Url: f.dp360Url.trim(), growthDeskUrl: f.growthDeskUrl.trim() };
    if (f.anthropicKey.trim()) patch.anthropicKey = f.anthropicKey.trim();
    if (f.claudeToken?.trim()) { if (!/^sk-ant-oat/.test(f.claudeToken.trim())) return notify("This isn't a plan token. It starts with sk-ant-oat."); patch.claudeToken = f.claudeToken.replace(/\s/g, ""); patch.noCredit = null; }
    if (await setCC(patch)) { setF({ ...f, claudeToken: "", anthropicKey: "" }); notify("Saved (encrypted in your vault)."); }
  }
  return (
    <>
      <h2 className="title">Settings</h2>
      <RunCard cc={cc} setCC={setCC} notify={notify} />
      <NewPcCard cc={cc} web={WEB} server={globalThis.RTL_API_BASE || location.origin} />
      <div className="card form">
        <b>Claude</b>
        <label>Account name (label)<input value={f.claudeAccount} onChange={upd("claudeAccount")} placeholder="e.g. RTL main" /></label>
        <p className="small">{cc.runner?.claude === "plan" ? <Badge tone="ok">PC logged in to your Claude plan</Badge> : <Badge tone="warn">{cc.runner?.cloud ? "Cloud server: not signed in to your plan" : "PC not logged in — run \"Log in to Claude.bat\""}</Badge>}</p>
        <label>Tasks at the same time on each computer
          <select value={String(cc.parallelJobs ?? 3)} onChange={(e) => setCC({ parallelJobs: Number(e.target.value) }).then((ok) => ok && notify("Saved."))}>
            <option value="1">1 — one after another</option><option value="2">2 at once</option><option value="3">3 at once (recommended)</option><option value="4">4 at once</option><option value="5">5 at once (fast PC only)</option>
          </select></label>
        <p className="muted small">Each job gets its own browser window with your sign-ins. A job that builds on another (e.g. "post the video Mariam made") waits for it automatically. More at once uses more of your Claude plan and your PC's memory.</p>
        <div className="card"><b>PC runner</b>
          {cc.runner?.host ? <>
            <p className="small">Running on <b>{cc.runner.host}</b>{cc.runner.cloud ? " ☁ (cloud server — your PC is off)" : ""}{cc.runner.lastSeen && ` · last seen ${new Date(cc.runner.lastSeen).toLocaleTimeString()}`}</p>
            {cc.runner.folder && <p className="small muted">Folder: {cc.runner.folder}<br />Start it with “START HERE.bat” in that folder.</p>}
            <p className="small">Version {cc.runner.version || "old (before self-update)"}{cc.runner.updateNote ? ` · ${cc.runner.updateNote}` : ""}</p>
          </> : <p className="small muted">No PC runner has connected yet.</p>}
          <div className="row"><button className="primary xs" disabled={!cc.runner?.version} onClick={() => setCC({ runnerUpdateRequest: new Date().toISOString() }).then((ok) => ok && notify("The PC updates itself from GitHub and restarts in the same window."))}>Update the PC runner now</button>
            <label className="small"><input type="checkbox" checked={cc.autoUpdate !== false} onChange={(e) => setCC({ autoUpdate: e.target.checked })} style={{ width: "auto" }} /> Update by itself (every 30 min when idle)</label></div>
          {!cc.runner?.version && cc.runner?.host && <p className="muted small">This runner is older than self-update: copy the new runner files into its folder once and restart it — after that it updates itself.</p>}
          <p className="muted small">Cloud server (Google Cloud): if it is set up, it switches on by itself when your PC runner has been off for 5 minutes, does the work, and switches off again when the PC is back.</p>
        </div>
        <PcCard cc={cc} setCC={setCC} notify={notify} />
        <CloudCard cc={cc} setCC={setCC} notify={notify} />
        <p className="small"><b>Company memory</b> (every chat, task and lesson — used in future tasks): {cc.teamData?.at ? <>kept in the Record Book <Badge tone="ok">safe</Badge> — {cc.teamData.files} files, {cc.teamData.apps} apps · saved {new Date(cc.teamData.at).toLocaleString()} from {cc.teamData.host}</> : "saved to the Record Book once the PC runner has something to remember"}</p>
        <p className="muted small">Any PC can run the team: copy the small PC Runner folder, run START HERE.bat, type your username and secret code — memory, sign-ins and the apps list come from the Record Book.</p>
        <CostCompare cc={cc} setCC={setCC} notify={notify} />
        <label>Claude plan token (so the cloud server uses your plan) {cc.claudeToken ? <Badge tone="ok">saved</Badge> : <Badge tone="warn">not set</Badge>}
          <input type="password" value={f.claudeToken || ""} onChange={upd("claudeToken")} placeholder="sk-ant-oat…" autoComplete="off" /></label>
        <p className="muted small">Double-click "Claude plan for the cloud.bat" in the PC Runner folder, sign in, copy the token it shows, paste it here and tap Save. Without it the cloud server uses the API key, which costs money for every job.</p>
        <label>Claude API key {cc.anthropicKey ? <Badge tone="ok">saved ••••{cc.anthropicKey.slice(-4)}</Badge> : <Badge tone="warn">not set</Badge>}
          <input type="password" value={f.anthropicKey} onChange={upd("anthropicKey")} placeholder="Paste a new key to replace" autoComplete="off" /></label>
        <p className="muted small">Kept only inside your encrypted Record Book vault. The PC runner reads it after you unlock.</p>
        <b>Google accounts</b>
        <label>Google account for Flow videos
          <select value={cc.flowAccount || ""} onChange={(e) => setCC({ flowAccount: e.target.value })}>
            <option value="">First signed-in account</option>
            {(cc.googleAccounts || []).map((g) => <option key={g} value={g}>{g}</option>)}
          </select></label>
        <label>Google account for Drive (sending you files)
          <select value={cc.driveAccount || ""} onChange={(e) => setCC({ driveAccount: e.target.value })}>
            <option value="">First signed-in account</option>
            {(cc.googleAccounts || []).map((g) => <option key={g} value={g}>{g}</option>)}
          </select></label>
        {!(cc.googleAccounts || []).length && <p className="muted small">List your Google accounts on the Access page to choose one here. You can also just say “use the … account” in a job.</p>}
        <b>Unlock</b>
        <BioToggle notify={notify} />
        <b>Voice</b>
        <label>I speak in
          <select value={cc.voiceLang || "ur-PK"} onChange={(e) => setCC({ voiceLang: e.target.value })}>
            <option value="ur-PK">Urdu (team answers in Urdu)</option>
            <option value="en-IN">English / Roman Urdu mix</option>
            <option value="hi-IN">Hindi</option>
            <option value="en-US">English (US)</option>
          </select></label>
        <label>Phone listens with
          <select value={cc.hearLang || ""} onChange={(e) => setCC({ hearLang: e.target.value || null })}>
            <option value="">Best for spoken Urdu (Hindi recogniser — recommended)</option>
            <option value="ur-PK">Urdu recogniser</option>
            <option value="en-IN">English (India / Pakistan accent)</option>
            <option value="en-US">English (US)</option>
          </select></label>
        <label>In a call, answer me after
          <select value={String(cc.callPause ?? "")} onChange={(e) => setCC({ callPause: e.target.value === "" ? "" : Number(e.target.value) })}>
            <option value="">A short pause (like Claude)</option><option value="4">4 seconds of silence</option><option value="8">8 seconds of silence</option><option value="0">Only when I tap Send now or say “over”</option>
          </select></label>
        <p className="muted small">Spoken Urdu and Hindi sound the same, and the phone's Hindi recogniser hears it much better; the team still answers in Urdu.</p>
        <label className="chk"><input type="checkbox" checked={cc.voiceOnOpen !== false} onChange={(e) => setCC({ voiceOnOpen: e.target.checked })} /> Start listening as soon as the app opens (works with "Hey Google, open RTL Command Center")</label>
        <label className="chk"><input type="checkbox" checked={cc.voiceGreeting !== false} onChange={(e) => setCC({ voiceGreeting: e.target.checked })} /> Say "Welcome back" when the app opens</label>
        <b>Dashboards</b>
        <label>Digital Performance 360 link<input value={f.dp360Url} onChange={upd("dp360Url")} placeholder="Auto: digital-performance-360.vercel.app" inputMode="url" /></label>
        <label>Growth Desk link<input value={f.growthDeskUrl} onChange={upd("growthDeskUrl")} placeholder="Auto from your Record Book (or paste the link)" inputMode="url" /></label>
        <b>Security</b>
        <LockTime cc={cc} setCC={setCC} notify={notify} />
        <button className="primary wide" onClick={save}>Save</button>
        {cc.anthropicKey && <button className="ghost wide danger" onClick={() => setCC({ anthropicKey: "" }).then((ok) => ok && notify("API key removed."))}>Remove API key</button>}
      </div>
      <CallsCard cc={cc} setCC={setCC} notify={notify} />
      <PlanCard cc={cc} setCC={setCC} />
      <button className="ghost wide" onClick={goAccess}>Access for the team</button>
      <div className="card"><b>Server</b><p className="muted small">{server}</p><button className="ghost sm" onClick={onChangeServer}>Change server</button>
        <p className="muted small">The app locks when you leave it or after the time above. Version 2.8.0</p></div>
    </>
  );
}

function Avatar({ a, state = "asleep", big }) {
  return <span className={`avatar ${state} ${big ? "big" : ""}`} style={{ "--c": a.color }}>{a.name[0]}<i /></span>;
}

function Team({ cc, queue, setCC, sel, setSel, talkTo }) {
  const [pub, setPub] = useState(null);
  const [text, setText] = useState(""), [said, setSaid] = useState({}), [compose, setCompose] = useState(false), [open, setOpen] = useState(null), [about, setAbout] = useState(false);
  const [files, setFiles] = useState([]), [sendTo, setSendTo] = useState(""), [busy, setBusy] = useState("");
  const items = cc.queue || [], awake = cc.awake || [];
  const runningOf = (a) => items.find((q) => agentOfJob(q).id === a.id && q.status === "Running");
  const stateOf = (a) => (runningOf(a) ? "working" : awake.includes(a.id) ? "awake" : "asleep");
  const wake = (a) => setCC({ awake: [...new Set([...awake, a.id])] }).then((ok) => ok && setSaid({ ...said, [a.id]: `I am up! ${a.hello || `Ready for ${a.role} work.`}` }));
  const sleep = (a) => setCC({ awake: awake.filter((x) => x !== a.id) });
  if (sel) {
    const a = teamNow().find((x) => x.id === sel), s = a;
    if (!a) return <button className="link back" onClick={() => setSel(null)}>‹ Team</button>;
    const st = stateOf(a);
    const mine = items.filter((q) => agentOfJob(q).id === a.id);
    if (pub?.yt) return <YoutubePublish file={pub.file} job={pub.job} cc={cc} onClose={() => setPub(null)} notify={(m) => window.dispatchEvent(new CustomEvent("cc-toast", { detail: m }))} />;
    if (pub) return <MetaPublish file={pub.file} job={pub.job} cc={cc} setCC={setCC} onClose={() => setPub(null)} notify={(m) => window.dispatchEvent(new CustomEvent("cc-toast", { detail: m }))} />;
    const waiting = mine.filter((q) => q.status === "Waiting for PC runner").length;
    return (
      <div className="ws" style={{ "--c": a.color }}>
        <div className="ws-top">
          <button className="link back" onClick={() => { setSel(null); setSaid({}); setCompose(false); }}>‹ Team</button>
          {a.custom && <button className="ghost xs" onClick={() => window.confirm(`Remove ${a.name} from the team?`) && setCC({ customAgents: (cc.customAgents || []).filter((x) => x.id !== a.id) }).then(() => setSel(null))}>Remove</button>}
        </div>
        <Desk a={a} state={st} job={runningOf(a)} />
        <h2 className="ws-name">{a.name}</h2>
        <p className="ws-role">{a.role}{waiting ? ` · ${waiting} in line` : ""}</p>
        {said[a.id] && <div className="bubble" style={{ "--c": a.color }}>{said[a.id]}</div>}
        {said[`route-${a.id}`] && <div className="actions center-a"><button className="primary sm" onClick={() => { const o = agentById(said[`route-${a.id}`]); setSaid({}); setSel(o.id); }}>Give it to {agentById(said[`route-${a.id}`]).name}</button></div>}
        <div className="ws-actions">
          <button className="ws-btn main" onClick={() => talkTo(a.id)}><span>🎙</span>Talk</button>
          <button className={`ws-btn ${compose ? "on" : ""}`} onClick={() => setCompose(!compose)}><span>✎</span>Type a job</button>
          <button className="ws-btn" onClick={() => setSaid({ ...said, [a.id]: updateFrom(a, items) })}><span>↻</span>Update</button>
          {st === "asleep" ? <button className="ws-btn" onClick={() => wake(a)}><span>☀</span>Wake</button> : <button className="ws-btn" onClick={() => sleep(a)}><span>☾</span>Rest</button>}
        </div>
        {compose && <div className="card ws-compose">
          <textarea rows={3} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={s.placeholder} />
          <div className="ws-row">
            <label className="attach">＋ Files<input type="file" multiple hidden onChange={(e) => { setFiles([...files, ...e.target.files]); e.target.value = ""; }} /></label>
            <input value={sendTo} onChange={(e) => setSendTo(e.target.value)} placeholder="Send result to (optional)" />
          </div>
          {files.map((f, i) => <div key={i} className="file-chip">{f.name} <small>{formatSize(f.size)}</small><button className="link" onClick={() => setFiles(files.filter((_, j) => j !== i))}>✕</button></div>)}
          {busy && <p className="muted small">{busy}</p>}
          <button className="primary wide" disabled={text.trim().length < 5 || !!busy} onClick={async () => {
            const job = text.trim(); let metas = [];
            const sc = checkScope(a, job, CUSTOM);
            if (sc.other) { setSaid({ ...said, [a.id]: `That's ${sc.other.name}'s work (${sc.other.role}), not mine.`, [`route-${a.id}`]: sc.other.id }); return; }
            if (sc.none) { setSaid({ ...said, [a.id]: `Nobody in the team does this yet — add a team member for it.` }); return; }
            try { for (const f of files) { setBusy(`Uploading ${f.name}…`); metas.push(await uploadFile(f)); } }
            catch (ex) { setBusy(""); setSaid({ ...said, [a.id]: `I couldn't receive the file: ${ex.message}` }); return; }
            setBusy("");
            await queue(a.id, job, { files: metas, sendTo: sendTo.trim() || undefined });
            if (!awake.includes(a.id)) setCC({ awake: [...awake, a.id] });
            setSaid({ ...said, [a.id]: `Got it. I'm on it.` });
            setText(""); setFiles([]); setSendTo(""); setCompose(false);
          }}>Give {a.name} this job</button>
        </div>}
        <Approvals cc={{ ...cc, queue: mine }} setCC={setCC} />
        {mine.length > 0 && <h3 className="sec">Work <span className="count">{mine.length}</span></h3>}
        <div className="ws-jobs">{mine.map((c) => { const tone = c.status === "Done" ? "ok" : c.status === "Failed" ? "danger" : c.status === "Running" ? "info" : "warn"; return (
          <div key={c.id} role="button" tabIndex={0} className={`ws-job ${tone}`} onClick={() => setOpen(open === c.id ? null : c.id)} onKeyDown={(e) => { if (e.key === "Enter") setOpen(open === c.id ? null : c.id); }}>
            <span className="dot" /><span className="t">{c.title || c.text}</span><span className="s">{c.status === "Waiting for PC runner" ? (c.notBefore && Date.parse(c.notBefore) > Date.now() ? "Scheduled" : "In line") : c.status}</span>
            {open === c.id && <span className="more">
              {(isActive(c) || isWaiting(c)) && <><small><Where cc={cc} q={c} /></small><JobTools cc={cc} setCC={setCC} notify={(m) => window.dispatchEvent(new CustomEvent("cc-toast", { detail: m }))} q={c} /></>}
              {c.progress && <small>⏳ {c.progress}</small>}{c.result && <small className="res" onClick={(e) => e.stopPropagation()}><Linkify text={c.result} /> <button className="copy-chip" onClick={() => copyText(c.result)}>Copy all</button></small>}
              {c.outputs?.length > 0 && <span className="outs">{c.outputs.map((o) => <span key={o.id || o.name} className="out-row">
                <span className="link" onClick={(e) => { e.stopPropagation(); saveOutput(o); }}>⬇ {o.name}{o.size ? ` (${formatSize(o.size)})` : ""}</span>
                <span className="link" onClick={(e) => { e.stopPropagation(); setPub({ file: o, job: c }); }}>📣 Publish</span>
                {/\.(mp4|mov|webm|mkv|avi|m4v)$/i.test(o.name) && <span className="link" onClick={(e) => { e.stopPropagation(); setPub({ file: o, job: c, yt: true }); }}>▶ YouTube</span>}
                {Capacitor.isNativePlatform() && <span className="link" onClick={(e) => { e.stopPropagation(); shareOutput(o); }}>↗ Share</span>}</span>)}</span>}
              {c.published?.length > 0 && <small className="ok-t">{c.published.join(" · ")}</small>}
              <small className="muted">{new Date(c.createdAt).toLocaleString()}{c.host && !isWaiting(c) ? ` · on ${c.host}` : ""}{c.costUsd ? (c.claudeMode === "plan" ? " · on your plan" : ` · $${c.costUsd} API`) : ""}</small>
              {!isActive(c) && !isWaiting(c) && <span className="link" onClick={(e) => { e.stopPropagation(); setCC((cur) => ({ queue: (cur.queue || []).filter((x) => x.id !== c.id) })); }}>Remove</span>}
            </span>}
          </div>); })}</div>
        <button className="link ws-about" onClick={() => setAbout(!about)}>{about ? "Hide" : `What ${a.name} does`}</button>
        {about && <ol className="steps">{s.steps.map((x) => <li key={x}>{x}</li>)}</ol>}
      </div>
    );
  }
  return (
    <>
      <h2 className="title">Your team</h2>
      <p className="muted small">{teamNow().length} people · {items.filter((q) => q.status === "Running").length} working now</p>
      <AddMember cc={cc} setCC={setCC} />
      {DEPTS.map((d) => { const members = teamNow().filter((a) => a.dept === d.id); if (!members.length) return null; return (
        <div key={d.id} className="dept"><h3 className="sec">{d.title} <span className="count">{members.length}</span></h3>
          <div className="team-grid">{members.map((a) => { const st = stateOf(a); const n = items.filter((q) => agentOfJob(q).id === a.id && q.status !== "Done").length; return (
            <button key={a.id} className="card agent" onClick={() => setSel(a.id)} style={{ "--c": a.color }}>
              <Desk a={a} state={st} small /><b>{a.name}</b><small>{a.role}</small>
              {st === "working" ? <span className="state working on1">● {String(runningOf(a)?.title || runningOf(a)?.text || "").slice(0, 38)}</span> : <span className={`state ${st}`}>{st === "awake" ? "● Ready" : "◌ Resting"}</span>}{n > 0 && <span className="jobs">{n}</span>}
            </button>); })}</div></div>); })}
    </>
  );
}
