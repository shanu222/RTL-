import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api.js";
import * as vault from "./vault.js";
import LockScreen from "./LockScreen.jsx";
import RecordView from "./RecordView.jsx";
import RecordForm from "./RecordForm.jsx";
import SecurityView from "./SecurityView.jsx";
import SettingsView from "./SettingsView.jsx";
import SyncView from "./SyncView.jsx";
import ProjectWizard from "./ProjectWizard.jsx";
import { syncMutedToServer } from "./security.js";
import * as uploads from "./uploads.js";
import UploadsPanel from "./UploadsPanel.jsx";
import { fetchAll, applySync, syncConfigured, defaultSyncSettings, reportSummary } from "./sync.js";
import { mergeScan, infraChecks, importMonitorReport, repoKey } from "./security.js";
import { api as apiCall } from "./api.js";
import { Badge, sevTone, statusTone } from "./ui.jsx";
import Icon from "./icons.jsx";
import { KINDS, STATUSES, OWNERS, GROUPS, groupOf, platformOf, isEmptyRepo, mergeRecords, playState, liveOn, isLive, blankRecord, matches, openFindings, worstSeverity, sevRank, isAccount } from "./schema.js";

export default function App() {
  const [phase, setPhase] = useState("loading"); // loading | setup | locked | open | offline
  const [setupEnabled, setSetupEnabled] = useState(false);
  const [book, setBook] = useState(null);
  const [view, setView] = useState({ name: "list" });
  const [query, setQuery] = useState("");
  const [inclSecrets, setInclSecrets] = useState(false);
  const [filters, setFilters] = useState({ kind: "", status: "", owner: "", admin: "", live: "", attention: false, pub: false });
  const [sort, setSortState] = useState("order");
  const [toast, setToast] = useState("");
  const [navOpen, setNavOpen] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [layout, setLayoutState] = useState("table");
  const [group, setGroup] = useState(""); // "" = all sections, or one of GROUPS
  const searchRef = useRef(null);
  const bookRef = useRef(null);
  bookRef.current = book;
  const persistRef = useRef(null);

  const notify = useCallback((m) => { setToast(m); setTimeout(() => setToast((t) => (t === m ? "" : t)), 4500); }, []);

  useEffect(() => {
    api("/api/auth/status")
      .then((s) => { setSetupEnabled(s.setupEnabled); setPhase(s.setupDone ? "locked" : "setup"); })
      .catch(() => setPhase("offline"));
  }, []);

  const doLock = useCallback(async (msg) => {
    uploads.cancelAll();
    await vault.lock();
    setBook(null); setView({ name: "list" }); setQuery("");
    setPhase("locked");
    if (msg) notify(msg);
  }, [notify]);

  // Auto-lock on inactivity, and wipe the decrypted copy from memory.
  useEffect(() => {
    if (phase !== "open") return;
    const ms = (book?.settings?.autoLockMinutes || 5) * 60_000;
    // Running uploads count as activity, so a long upload isn't cut off by the auto-lock.
    const fire = () => (uploads.activeCount() ? reset() : doLock("Locked after inactivity."));
    let timer = setTimeout(fire, ms);
    const reset = () => { clearTimeout(timer); timer = setTimeout(fire, ms); };
    const evs = ["mousemove", "keydown", "pointerdown", "scroll", "touchstart"];
    evs.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    return () => { clearTimeout(timer); evs.forEach((e) => window.removeEventListener(e, reset)); };
  }, [phase, book?.settings?.autoLockMinutes, doLock]);

  useEffect(() => {
    const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); searchRef.current?.focus(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const persist = useCallback(async (next) => {
    try { await vault.save(next); return true; } catch (ex) {
      if (ex.status === 401) { vault.forget(); setBook(null); setPhase("locked"); notify("Session expired — unlock again. Your last change was not saved."); }
      else if (ex.status === 409) {
        notify("Changed on another device. Loading the latest copy — redo your last edit.");
        setBook(await vault.reload());
      } else notify(ex.message);
      return false;
    }
  }, [notify]);
  persistRef.current = persist;

  const [syncing, setSyncing] = useState(false);
  const [syncLog, setSyncLog] = useState([]);
  const [undoInfo, setUndoInfo] = useState(null);
  const runSync = useCallback(async (startBook) => {
    const settings = { ...defaultSyncSettings(), ...(startBook?.settings?.sync || {}) };
    if (!syncConfigured(settings)) return notify("Add at least one token on the Sync page first.");
    setSyncing(true); setSyncLog(["Starting sync…"]);
    const log = (m) => setSyncLog((l) => [...l, m]);
    try {
      const data = await fetchAll({ ...settings, knownPackages: (bookRef.current?.records || []).map((r) => r.android?.packageId).filter(Boolean) }, log);
      const before = bookRef.current;
      const { book: applied, report } = applySync(before, data, settings);
      applied.settings = { ...applied.settings, sync: { ...settings, lastRun: new Date().toISOString(), lastReport: report } };
      if (await persist(applied)) {
        bookRef.current = applied; setBook(applied); setUndoInfo(before);
        log(`Done: ${reportSummary(report)}`);
        notify(`Sync complete: ${reportSummary(report)}`);
      }
    } catch (ex) { log(`⚠ ${ex.message}`); notify(`Sync failed: ${ex.message}`); }
    finally { setSyncing(false); }
  }, [notify, persist]);
  const [checking, setChecking] = useState(false);
  const [checkLog, setCheckLog] = useState([]);
  const runCheck = useCallback(async (onlyIds) => {
    const token = bookRef.current?.settings?.sync?.github?.token;
    setChecking(true); setCheckLog(["Starting security check…"]);
    const log = (m) => setCheckLog((l) => [...l, m]);
    try {
      let next = structuredClone(bookRef.current);
      const targets = next.records.filter((r) => repoKey(r.repo.url) && (!onlyIds || onlyIds.includes(r.id)));
      if (!token) log("⚠ No GitHub token on the Sync page — skipping code scans, running configuration checks only.");
      else for (const r of targets) {
        try {
          const res = await apiCall("/api/scan/github", { method: "POST", body: { token, repo: repoKey(r.repo.url) } });
          const c = mergeScan(r, res);
          log(`${r.name}: ${res.findings.length} open (${res.fileCount} files)${c.added ? ` · ${c.added} new` : ""}${c.fixed ? ` · ${c.fixed} fixed` : ""}`);
        } catch (e) { log(`⚠ ${r.name}: ${e.message}`); }
      }
      const inf = infraChecks(next); next = inf.book;
      log(`Configuration checks: ${inf.report.added} new, ${inf.report.fixed} fixed`);
      next.settings = { ...next.settings, lastSecurityCheck: new Date().toISOString() };
      const latest = bookRef.current;
      // keep edits made meanwhile: only take findings/repo visibility/sync.scan from the checked copy
      const merged = { ...latest, settings: { ...latest.settings, lastSecurityCheck: next.settings.lastSecurityCheck }, records: latest.records.map((r) => {
        const c = next.records.find((x) => x.id === r.id);
        return c ? { ...r, findings: c.findings, repo: { ...r.repo, visibility: c.repo.visibility, shouldBePrivate: c.repo.shouldBePrivate }, sync: { ...(r.sync || {}), ...(c.sync?.scan ? { scan: c.sync.scan } : {}) } } : r;
      }) };
      if (await persist(merged)) { bookRef.current = merged; setBook(merged); log("Done — results saved (encrypted)."); notify("Security check complete."); }
    } finally { setChecking(false); }
  }, [notify, persist]);

  async function undoSync() {
    if (!undoInfo || !window.confirm("Put the record book back to how it was before the last sync?")) return;
    if (await persist(undoInfo)) { bookRef.current = undoInfo; setBook(undoInfo); setUndoInfo(null); notify("Last sync undone."); }
  }

  async function saveRecord(rec) {
    const exists = book.records.some((r) => r.id === rec.id);
    const next = { ...book, records: exists ? book.records.map((r) => (r.id === rec.id ? rec : r)) : [...book.records, rec] };
    if (await persist(next)) { setBook(next); setView({ name: "record", id: rec.id }); notify("Saved."); }
  }
  // Used by the Files card: persist immediately, no navigation. Uses a ref so back-to-back uploads build on each other.
  async function updateRecord(rec) {
    const cur = bookRef.current;
    const next = { ...cur, records: cur.records.map((r) => (r.id === rec.id ? rec : r)) };
    if (await persist(next)) { bookRef.current = next; setBook(next); return true; }
    return false;
  }
  // Background uploads and file deletes: apply a change to the newest copy of one record and save it.
  useEffect(() => {
    uploads.setMutateHandler(async (recId, fn) => {
      const cur = bookRef.current;
      const rec = cur?.records.find((r) => r.id === recId);
      if (!rec || !persistRef.current) return false;
      const next = { ...cur, records: cur.records.map((r) => (r.id === recId ? fn(r) : r)) };
      if (await persistRef.current(next)) { bookRef.current = next; setBook(next); return true; }
      return false;
    });
    return () => uploads.setMutateHandler(null);
  }, []);
  // Warn before closing or reloading the tab while files are still uploading.
  useEffect(() => {
    const onUnload = (e) => { if (uploads.activeCount()) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, []);
  // Browser/phone Back moves between pages inside the app instead of leaving it (which would stop uploads).
  // Only the page name and record id go into browser history — never record contents.
  useEffect(() => {
    const onPop = (e) => {
      const v = e.state?.rtlView;
      if (!v) return;
      setView(v.name === "edit" ? (v.id ? { name: "record", id: v.id } : { name: "list" }) : v);
      setNavOpen(false); window.scrollTo?.(0, 0);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => { if (phase === "open") history.replaceState({ rtlView: { name: "list" } }, ""); }, [phase]);
  // Accept / ignore / reopen a finding. Muted findings stay on the record but leave the counts and e-mails.
  async function setFindingStatus(recId, findingId, status) {
    const cur = bookRef.current, at = new Date().toISOString();
    const next = { ...cur, records: cur.records.map((r) => (r.id !== recId ? r : { ...r, updatedAt: at,
      findings: r.findings.map((f) => (f.id === findingId ? { ...f, status, decidedAt: status === "Open" ? undefined : at } : f)) })) };
    if (await persist(next)) {
      bookRef.current = next; setBook(next);
      notify(status === "Open" ? "Issue reopened." : status === "Ignored" ? "Issue ignored." : "Risk accepted.");
      syncMutedToServer(next);
    }
  }
  // Join another record into this one (app + web app of the same product); the other record is removed.
  async function mergeInto(keepId, dropId) {
    const cur = bookRef.current, keep = cur.records.find((r) => r.id === keepId), drop = cur.records.find((r) => r.id === dropId);
    if (!keep || !drop || !window.confirm(`Merge "${drop.name}" into "${keep.name}"? "${drop.name}" will be removed after its data is copied. (Undo: Settings → version history.)`)) return;
    const merged = mergeRecords(keep, drop);
    const next = { ...cur, records: cur.records.filter((r) => r.id !== dropId).map((r) => (r.id === keepId ? merged : r)) };
    if (await persist(next)) { bookRef.current = next; setBook(next); notify(`Merged ${drop.name} into ${keep.name}.`); }
  }
  async function deleteRecord(rec) {
    if (!window.confirm(`Delete "${rec.name}" from the record book? (You can restore it from version history in Settings.)`)) return;
    const next = { ...book, records: book.records.filter((r) => r.id !== rec.id) };
    if (await persist(next)) { setBook(next); setView({ name: isAccount(rec) ? "accounts" : "list" }); notify("Deleted."); }
  }

  const records = book?.records || [];
  const inAccounts = view.name === "accounts";
  const pool = useMemo(() => records.filter((r) => isAccount(r) === inAccounts), [records, inAccounts]);
  // Manual order: ids in the order you set. Records not listed yet (new, synced) follow, by name.
  const savedOrder = book?.settings?.order;
  const rank = useMemo(() => new Map((savedOrder || []).map((id, i) => [id, i])), [savedOrder]);
  const byOrder = useCallback((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9) || a.name.localeCompare(b.name), [rank]);
  const shown = useMemo(() => {
    const list = pool.filter((r) =>
      matches(r, query, inclSecrets) &&
      (inAccounts || !group || groupOf(r) === group) &&
      (!filters.kind || r.kind === filters.kind) &&
      (!filters.status || r.status === filters.status) &&
      (!filters.owner || r.owner === filters.owner) &&
      (!filters.admin || (filters.admin === "yes") === r.admin.has) &&
      (!filters.live || (filters.live === "live") === isLive(r)) &&
      (!filters.attention || openFindings(r).length > 0) &&
      (!filters.pub || r.repo.visibility === "Public"));
    const by = {
      order: byOrder,
      name: (a, b) => a.name.localeCompare(b.name),
      updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
      risk: (a, b) => sevRank(worstSeverity(a) || "zz") - sevRank(worstSeverity(b) || "zz") || a.name.localeCompare(b.name),
    }[sort];
    const gi = (r) => (inAccounts ? 0 : GROUPS.indexOf(groupOf(r)));
    return [...list].sort((a, b) => gi(a) - gi(b) || (by || byOrder)(a, b));
  }, [pool, query, inclSecrets, filters, sort, byOrder, group, inAccounts]);
  // Section heading before the first record of each group (Records page only).
  const hasWebPlatform = (r) => ["Web app + App", "Web app only"].includes(platformOf(r));
  const groupStart = (i) => !inAccounts && (i === 0 || groupOf(shown[i - 1]) !== groupOf(shown[i])) ? groupOf(shown[i]) : null;
  const groupCount = (g) => shown.filter((r) => groupOf(r) === g).length;
  // Sections open and close like folders (closed at first). While searching, every section opens.
  const [openGroups, setOpenGroups] = useState(() => new Set());
  const groupOpen = (g) => inAccounts || !!query || !!group || openGroups.has(g);
  const toggleGroup = (g) => setOpenGroups((s0) => { const s1 = new Set(s0); s1.has(g) ? s1.delete(g) : s1.add(g); return s1; });
  const GroupHead = ({ g, as = "h4", className = "group-head" }) => {
    const Tag = as;
    return <Tag className={`${className} fold-head ${groupOpen(g) ? "open" : ""}`} role="button" tabIndex={0} aria-expanded={groupOpen(g)}
      onClick={() => toggleGroup(g)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleGroup(g); } }}>
      <Icon name="chevron" size={15} className="fold-chev" />{g} <span className="count">{groupCount(g)}</span></Tag>;
  };

  // Restore the list preferences saved in the (encrypted) record book.
  const prefSort = book?.settings?.listSort, prefLayout = book?.settings?.listLayout;
  useEffect(() => { if (prefSort) setSortState(prefSort); }, [prefSort]);
  useEffect(() => { if (prefLayout) setLayoutState(prefLayout); }, [prefLayout]);
  const savePrefs = useCallback(async (patch) => {
    const cur = bookRef.current;
    if (!cur) return;
    const next = { ...cur, settings: { ...cur.settings, ...patch } };
    bookRef.current = next; setBook(next);
    await persist(next);
  }, [persist]);
  const setSort = (v) => { setSortState(v); savePrefs({ listSort: v }); };
  const setLayout = (v) => { setLayoutState(v); savePrefs({ listLayout: v }); };

  /**
   * Move a record to position `pos` (1 = top) among the records shown, and save the order in the vault.
   * With a search or filter active, only the shown records swap places; hidden ones keep their spots.
   */
  const moveTo = async (id, pos) => {
    const cur = bookRef.current;
    const full = [...cur.records].sort(byOrder).map((r) => r.id);
    const vis = shown.map((r) => r.id);
    const from = vis.indexOf(id);
    const to = Math.max(0, Math.min(vis.length - 1, Math.round(pos) - 1));
    if (from < 0 || Number.isNaN(to) || from === to) return;
    const reordered = vis.filter((x) => x !== id);
    reordered.splice(to, 0, id);
    const visSet = new Set(vis);
    let k = 0;
    const order = full.map((x) => (visSet.has(x) ? reordered[k++] : x));
    const next = { ...cur, settings: { ...cur.settings, order, listSort: "order" } };
    bookRef.current = next; setBook(next); setSortState("order");
    if (!(await persist(next))) notify("Order not saved — try again.");
  };
  const Reorder = ({ r, i, compact }) => sort !== "order" ? null : (
    <span className={`reorder ${compact ? "compact" : ""}`} onClick={(e) => e.stopPropagation()}>
      <input
        key={`${r.id}-${i}`}
        className="pos" type="number" inputMode="numeric" min={1} max={shown.length} defaultValue={i + 1}
        aria-label={`Position of ${r.name} (1 = top)`} title="Type a position and press Enter (1 = top)"
        onClick={(e) => e.currentTarget.select()}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { e.currentTarget.value = String(i + 1); e.currentTarget.blur(); } }}
        onBlur={(e) => { const n = Number(e.currentTarget.value); if (n && n !== i + 1) moveTo(r.id, n); else e.currentTarget.value = String(i + 1); }}
      />
      <span className="mv-col">
        <button type="button" className="mv" aria-label={`Move ${r.name} up`} title="Move up" disabled={i === 0} onClick={() => moveTo(r.id, i)}><Icon name="up" size={14} /></button>
        <button type="button" className="mv" aria-label={`Move ${r.name} down`} title="Move down" disabled={i === shown.length - 1} onClick={() => moveTo(r.id, i + 2)}><Icon name="down" size={14} /></button>
      </span>
      {!compact && <span className="mv-col">
        <button type="button" className="mv" aria-label={`Move ${r.name} to the top`} title="Move to top" disabled={i === 0} onClick={() => moveTo(r.id, 1)}><Icon name="top" size={14} /></button>
        <button type="button" className="mv" aria-label={`Move ${r.name} to the bottom`} title="Move to bottom" disabled={i === shown.length - 1} onClick={() => moveTo(r.id, shown.length)}><Icon name="bottom" size={14} /></button>
      </span>}
    </span>
  );

  if (phase === "loading") return <div className="lock-wrap"><div className="loader" /></div>;
  if (phase === "offline") return <div className="lock-wrap"><div className="lock-card"><h2>Server unavailable</h2><button className="btn-primary w100" onClick={() => location.reload()}>Retry</button></div></div>;
  if (phase === "setup" || phase === "locked")
    return <LockScreen mode={phase} setupEnabled={setupEnabled} onOpen={(b) => {
      setBook(b); bookRef.current = b; setPhase("open");
      importMonitorReport(b).then(async (res) => {
        if (!res) return;
        const cur = bookRef.current;
        const merged = { ...cur, settings: { ...cur.settings, monitor: res.book.settings.monitor }, records: cur.records.map((r) => { const c = res.book.records.find((x) => x.id === r.id); return c ? { ...r, findings: c.findings, repo: { ...r.repo, visibility: c.repo.visibility }, sync: { ...(r.sync || {}), ...(c.sync?.scan ? { scan: c.sync.scan } : {}) } } : r; }) };
        if (await persist(merged)) { bookRef.current = merged; setBook(merged); notify(`Monitoring: ${res.summary.added} new, ${res.summary.fixed} fixed.`); }
      }).catch(() => {});
    }} />;

  const current = view.id ? records.find((r) => r.id === view.id) : null;
  const totalOpen = records.reduce((n, r) => n + openFindings(r).length, 0);
  const setF = (k, v) => setFilters((f) => ({ ...f, [k]: v }));
  const go = (v) => {
    setView(v); setNavOpen(false); window.scrollTo?.(0, 0);
    history.pushState({ rtlView: v.rec ? { name: v.name, id: v.rec.id } : { name: v.name, ...(v.id ? { id: v.id } : {}) } }, "");
  };
  const nav = [
    { id: "list", label: "Records", icon: "grid", count: records.filter((r) => !isAccount(r)).length },
    { id: "accounts", label: "Accounts", icon: "user", count: records.filter(isAccount).length },
    { id: "security", label: "Security", icon: "shield", count: totalOpen, alert: totalOpen > 0 },
    { id: "sync", label: syncing ? "Syncing…" : "Sync", icon: "sync" },
    { id: "settings", label: "Settings", icon: "gear" },
  ];
  const active = view.name === "record" && current && isAccount(current) ? "accounts" : ["record", "edit", "wizard"].includes(view.name) ? "list" : view.name;
  const poolOpen = pool.reduce((n, r) => n + openFindings(r).length, 0);
  const stat = (label, value, tone) => <div className={`kpi ${tone || ""}`}><span>{label}</span><b>{value}</b></div>;
  const activeFilters = Object.values(filters).filter(Boolean).length;

  return (
    <div className={`app ${navOpen ? "nav-open" : ""}`}>
      <aside className="sidebar">
        <div className="brand"><img src="/favicon.svg" alt="" /><div><b>RTL Record Book</b><small>Resilience Technologies Labs</small></div></div>
        <nav className="nav">
          {nav.map((n) => (
            <button key={n.id} className={active === n.id ? "on" : ""} onClick={() => go({ name: n.id })}>
              <Icon name={n.icon} className={n.id === "sync" && syncing ? "spin" : ""} /><span>{n.label}</span>
              {n.count > 0 && <em className={n.alert ? "alert" : ""}>{n.count}</em>}
            </button>
          ))}
          {/* The RTL Command Center (same agents as the phone app) — a separate app served by this server, opens in its own tab. */}
          <a className="nav-cc" href="/command/" target="_blank" rel="noopener"><Icon name="external" /><span>RTL Command Center</span></a>
        </nav>
        <div className="side-foot">
          <div className="who"><span className="avatar">{(vault.currentUser() || "A").slice(0, 1).toUpperCase()}</span><div><b>{vault.currentUser()}</b><small>Administrator</small></div></div>
          <button className="btn-ghost w100" onClick={() => { if (!uploads.activeCount() || window.confirm("Files are still uploading. Lock anyway and cancel them?")) doLock(); }}><Icon name="lock" size={16} /> Lock</button>
        </div>
      </aside>
      <div className="scrim" onClick={() => setNavOpen(false)} />

      <div className="shell">
        <header className="topbar">
          <button className="icon-btn only-mobile" onClick={() => setNavOpen(true)} aria-label="Menu"><Icon name="menu" /></button>
          <div className="searchbox">
            <Icon name="search" size={17} />
            <input ref={searchRef} value={query} placeholder="Search records" spellCheck={false}
              onChange={(e) => { setQuery(e.target.value); if (view.name !== "list" && view.name !== "accounts") setView({ name: "list" }); }} />
            <kbd className="hide-mobile">Ctrl K</kbd>
          </div>
          <label className="switch hide-mobile" title="Include passwords and secret values in search"><input type="checkbox" checked={inclSecrets} onChange={(e) => setInclSecrets(e.target.checked)} /><span /> Secrets</label>
        </header>

        <main className="content">
          {(view.name === "list" || inAccounts) && (
            <>
              <div className="page-head"><div><h1>{inAccounts ? "Accounts" : "Records"}</h1><p className="sub-title">{shown.length === pool.length ? (inAccounts ? `${pool.length} platform, company and social accounts` : `${pool.length} repos, apps and websites`) : `${shown.length} of ${pool.length} shown`}</p></div><div className="spacer" />
                <button className="btn-ghost" onClick={() => go({ name: "edit", rec: blankRecord() })}><Icon name="plus" size={16} /><span className="hide-mobile">Add record</span><span className="only-mobile-inline">Record</span></button>
                <button className="btn-primary" onClick={() => go({ name: "wizard" })}><Icon name="plus" size={16} /><span className="hide-mobile">New project</span><span className="only-mobile-inline">Project</span></button></div>
              {!inAccounts && <div className="kpis">
                {stat("Total", pool.length)}
                {stat("Live on web", pool.filter(isLive).length, "ok")}
                {stat("Live on Play", pool.filter((r) => playState(r)?.label === "Live on Play").length, "ok")}
                {stat("Repo only", pool.filter((r) => groupOf(r) === "Repo only").length)}
                {stat("Empty repos", pool.filter((r) => groupOf(r) === "Empty repos").length)}
                {stat("Open issues", poolOpen, poolOpen ? "bad" : "ok")}
                {stat("Public repos", pool.filter((r) => r.repo.visibility === "Public").length, pool.some((r) => r.repo.visibility === "Public") ? "warn" : "ok")}
              </div>}
              {!inAccounts && <div className="group-tabs" role="tablist">
                {["", ...GROUPS].map((g) => (
                  <button key={g || "all"} role="tab" aria-selected={group === g} className={group === g ? "on" : ""} onClick={() => setGroup(g)}>
                    {g || "All"} <span className="count">{g ? pool.filter((r) => groupOf(r) === g).length : pool.length}</span>
                  </button>
                ))}
                {!group && !query && <button className="ghost sm expand-groups" onClick={() => setOpenGroups(openGroups.size ? new Set() : new Set(GROUPS))}>{openGroups.size ? "Collapse all" : "Expand all"}</button>}
              </div>}
              <div className={`toolbar ${showFilters ? "open" : ""}`}>
                <button className="btn-ghost only-mobile filter-toggle" onClick={() => setShowFilters(!showFilters)}><Icon name="filter" size={15} />Filters{activeFilters ? ` (${activeFilters})` : ""}</button>
                <select value={filters.kind} onChange={(e) => setF("kind", e.target.value)}><option value="">All types</option>{KINDS.filter((k) => records.some((r) => r.kind === k)).map((k) => <option key={k}>{k}</option>)}</select>
                <select value={filters.status} onChange={(e) => setF("status", e.target.value)}><option value="">All statuses</option>{STATUSES.filter((k) => records.some((r) => r.status === k)).map((k) => <option key={k}>{k}</option>)}</select>
                <select value={filters.owner} onChange={(e) => setF("owner", e.target.value)}><option value="">All owners</option>{OWNERS.filter((k) => records.some((r) => r.owner === k)).map((k) => <option key={k}>{k}</option>)}</select>
                <select value={filters.admin} onChange={(e) => setF("admin", e.target.value)}><option value="">Admin: any</option><option value="yes">Has admin</option><option value="no">No admin</option></select>
                {!inAccounts && <select value={filters.live} onChange={(e) => setF("live", e.target.value)}><option value="">Live + repo only</option><option value="live">Live</option><option value="repo">Repo only (not deployed)</option></select>}
                <button className={`chip ${filters.attention ? "on" : ""}`} onClick={() => setF("attention", !filters.attention)}>Has issues</button>
                <button className={`chip ${filters.pub ? "on" : ""}`} onClick={() => setF("pub", !filters.pub)}>Public repo</button>
                {activeFilters > 0 && <button className="link" onClick={() => setFilters({ kind: "", status: "", owner: "", admin: "", live: "", attention: false, pub: false })}>Clear</button>}
                <div className="spacer" />
                <select value={sort} onChange={(e) => setSort(e.target.value)}><option value="order">Sort: My order</option><option value="name">Sort: Name</option><option value="updated">Sort: Updated</option><option value="risk">Sort: Risk</option></select>
                <div className="seg hide-mobile">
                  <button className={layout === "table" ? "on" : ""} onClick={() => setLayout("table")} aria-label="Table"><Icon name="list" size={16} /></button>
                  <button className={layout === "grid" ? "on" : ""} onClick={() => setLayout("grid")} aria-label="Cards"><Icon name="cards" size={16} /></button>
                </div>
              </div>

              {pool.length === 0 ? (
                <div className="empty"><b>No records yet</b><span>Add a record or import from Settings.</span></div>
              ) : shown.length === 0 ? (
                <div className="empty"><b>No matches</b><span>Try another search or clear filters.</span></div>
              ) : layout === "table" ? (<>
                <div className="table-wrap">
                  <table className="rtable">
                    <thead><tr>{sort === "order" && <th className="th-order" aria-label="Order" />}<th>Name</th><th>Platform</th><th title="Running on Vercel, Railway or Cloudflare (from the last sync)">Web (Vercel / Railway)</th><th title="Google Play state (from the last sync)">Android (Play)</th><th className="hide-md">Repo</th><th>Issues</th><th className="hide-md">Updated</th></tr></thead>
                    <tbody>
                      {shown.map((r, i) => {
                        const ws = worstSeverity(r), n = openFindings(r).length, gs = groupStart(i);
                        return (<Fragment key={r.id}>
                          {gs && <tr className="group-row"><td colSpan={sort === "order" ? 8 : 7}><GroupHead g={gs} as="span" className="" /></td></tr>}
                          {groupOpen(groupOf(r)) && <tr onClick={() => go({ name: "record", id: r.id })}>
                            {sort === "order" && <td className="td-order"><Reorder r={r} i={i} /></td>}
                            <td><div className="cell-name"><span className={`dot k-${r.kind.split(" ")[0].toLowerCase()}`}>{r.name.slice(0, 1)}</span><div><b>{r.name}</b><small>{r.frontend.url ? r.frontend.url.replace(/^https?:\/\//, "") : r.android.packageId || "—"}</small></div></div></td>
                            <td>{platformOf(r)}<small className="muted block">{r.kind}</small></td>
                            <td>{isLive(r) ? <><Badge tone="ok">Live</Badge><small className="muted block">on {liveOn(r).join(", ")}</small></> : hasWebPlatform(r) && !r.repo.url ? <Badge tone="neutral">Not deployed</Badge> : isEmptyRepo(r) ? <Badge tone="neutral">Empty repo</Badge> : r.repo.url ? <Badge tone="neutral">Repo only</Badge> : <span className="muted">—</span>}</td>
                            <td>{playState(r) ? <Badge tone={playState(r).tone}>{playState(r).label}</Badge> : <span className="muted">No app</span>}</td>
                            <td className="hide-md">{r.repo.url ? <Badge tone={r.repo.visibility === "Public" ? "warn" : "neutral"}>{r.repo.visibility}</Badge> : "—"}</td>
                            <td>{n ? <Badge tone={sevTone(ws)}>{n} · {ws}</Badge> : <span className="ok-text">None</span>}</td>
                            <td className="hide-md muted">{new Date(r.updatedAt).toLocaleDateString()}</td>
                          </tr>}
                        </Fragment>);
                      })}
                    </tbody>
                  </table>
                </div>
              </>) : null}
              {shown.length > 0 && (
                <div className="mlist">
                  {shown.map((r, i) => {
                    const ws = worstSeverity(r), n = openFindings(r).length;
                    const gs = groupStart(i);
                    return (<Fragment key={r.id}>
                      {gs && <GroupHead g={gs} />}
                      {groupOpen(groupOf(r)) && <div className="mrow-wrap">
                        <button className="mrow" onClick={() => go({ name: "record", id: r.id })}>
                          <span className={`dot k-${r.kind.split(" ")[0].toLowerCase()}`}>{r.name.slice(0, 1)}</span>
                          <span className="mrow-main"><b>{r.name}</b><small><i className={`sdot s-${statusTone(r.status)}`} />{isLive(r) ? `Live · ${liveOn(r).join(", ")}` : r.repo.url ? "Repo only" : r.status} · {groupOf(r)}</small></span>
                          {n > 0 && <Badge tone={sevTone(ws)}>{n}</Badge>}
                          {sort !== "order" && <Icon name="chevron" size={16} className="muted" />}
                        </button>
                        <Reorder r={r} i={i} compact />
                      </div>}
                    </Fragment>);
                  })}
                </div>
              )}
              {layout === "grid" && shown.length > 0 && (
                <div className="cards">
                  {shown.map((r, i) => {
                    const ws = worstSeverity(r), n = openFindings(r).length;
                    const gs = groupStart(i);
                    return (<Fragment key={r.id}>
                      {gs && <GroupHead g={gs} className="group-head cards-head" />}
                      {groupOpen(groupOf(r)) && <div className="rcard-wrap">
                        <button className="rcard" onClick={() => go({ name: "record", id: r.id })}>
                          <div className="rc-top"><span className={`dot k-${r.kind.split(" ")[0].toLowerCase()}`}>{r.name.slice(0, 1)}</span><div><b>{r.name}</b><small>{platformOf(r)} · {r.kind}</small></div></div>
                          <div className="rc-meta">{isLive(r) ? <Badge tone="ok">Live · {liveOn(r).join(", ")}</Badge> : r.repo.url ? <Badge tone="neutral">Repo only</Badge> : null}{playState(r) && <Badge tone={playState(r).tone}>{playState(r).label}</Badge>}{n > 0 && <Badge tone={sevTone(ws)}>{n} {n === 1 ? "issue" : "issues"}</Badge>}{r.admin.has && <Badge>Admin</Badge>}</div>
                        </button>
                        <Reorder r={r} i={i} compact />
                      </div>}
                    </Fragment>);
                  })}
                </div>
              )}
            </>
          )}
          {view.name === "record" && current && (
            <RecordView r={current} notify={notify} onBack={() => go({ name: isAccount(current) ? "accounts" : "list" })} backLabel={isAccount(current) ? "Accounts" : "Records"} onFindingStatus={(fid, st) => setFindingStatus(current.id, fid, st)}
              onEdit={() => go({ name: "edit", rec: current })} onDelete={() => deleteRecord(current)} onUpdate={updateRecord}
              others={records.filter((x) => x.id !== current.id && !isAccount(x))} onMerge={(id) => mergeInto(current.id, id)}
              onScan={() => runCheck([current.id])} checking={checking} />
          )}
          {view.name === "wizard" && <ProjectWizard onCancel={() => go({ name: "list" })} onCreate={(rec) => saveRecord(rec)} />}
          {view.name === "edit" && <RecordForm initial={view.rec} onSave={saveRecord}
            onCancel={() => go(records.some((r) => r.id === view.rec.id) ? { name: "record", id: view.rec.id } : { name: "list" })} />}
          {view.name === "security" && <SecurityView onFindingStatus={setFindingStatus} book={book} setBook={setBook} persist={persist} notify={notify} onOpen={(id) => go({ name: "record", id })} runCheck={runCheck} checking={checking} checkLog={checkLog} />}
          {view.name === "sync" && <SyncView book={book} setBook={setBook} persist={persist} notify={notify} runSync={runSync} syncing={syncing} syncLog={syncLog} undoInfo={undoInfo} onUndo={undoSync} />}
          {view.name === "settings" && <SettingsView book={book} setBook={setBook} persist={persist} notify={notify} />}
        </main>
      </div>
      <UploadsPanel onOpen={(id) => go({ name: "record", id })} />
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
