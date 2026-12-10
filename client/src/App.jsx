import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api.js";
import * as vault from "./vault.js";
import LockScreen from "./LockScreen.jsx";
import RecordView from "./RecordView.jsx";
import RecordForm from "./RecordForm.jsx";
import SecurityView from "./SecurityView.jsx";
import SettingsView from "./SettingsView.jsx";
import SyncView from "./SyncView.jsx";
import { fetchAll, applySync, syncConfigured, defaultSyncSettings, reportSummary } from "./sync.js";
import { Badge, sevTone, statusTone } from "./ui.jsx";
import { KINDS, STATUSES, OWNERS, blankRecord, matches, openFindings, worstSeverity, sevRank } from "./schema.js";

export default function App() {
  const [phase, setPhase] = useState("loading"); // loading | setup | locked | open | offline
  const [setupEnabled, setSetupEnabled] = useState(false);
  const [book, setBook] = useState(null);
  const [view, setView] = useState({ name: "list" });
  const [query, setQuery] = useState("");
  const [inclSecrets, setInclSecrets] = useState(false);
  const [filters, setFilters] = useState({ kind: "", status: "", owner: "", admin: "", attention: false, pub: false });
  const [sort, setSort] = useState("name");
  const [toast, setToast] = useState("");
  const searchRef = useRef(null);
  const bookRef = useRef(null);
  bookRef.current = book;

  const notify = useCallback((m) => { setToast(m); setTimeout(() => setToast((t) => (t === m ? "" : t)), 4500); }, []);

  useEffect(() => {
    api("/api/auth/status")
      .then((s) => { setSetupEnabled(s.setupEnabled); setPhase(s.setupDone ? "locked" : "setup"); })
      .catch(() => setPhase("offline"));
  }, []);

  const doLock = useCallback(async (msg) => {
    await vault.lock();
    setBook(null); setView({ name: "list" }); setQuery("");
    setPhase("locked");
    if (msg) notify(msg);
  }, [notify]);

  // Auto-lock on inactivity, and wipe the decrypted copy from memory.
  useEffect(() => {
    if (phase !== "open") return;
    const ms = (book?.settings?.autoLockMinutes || 5) * 60_000;
    let timer = setTimeout(() => doLock("Locked after inactivity."), ms);
    const reset = () => { clearTimeout(timer); timer = setTimeout(() => doLock("Locked after inactivity."), ms); };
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

  const [syncing, setSyncing] = useState(false);
  const [syncLog, setSyncLog] = useState([]);
  const [undoInfo, setUndoInfo] = useState(null);
  const runSync = useCallback(async (startBook) => {
    const settings = { ...defaultSyncSettings(), ...(startBook?.settings?.sync || {}) };
    if (!syncConfigured(settings)) return notify("Add at least one token on the Sync page first.");
    setSyncing(true); setSyncLog(["Starting sync…"]);
    const log = (m) => setSyncLog((l) => [...l, m]);
    try {
      const data = await fetchAll(settings, log);
      const before = bookRef.current;
      const { book: applied, report } = applySync(before, data, settings);
      applied.settings = { ...applied.settings, sync: { ...settings, lastRun: new Date().toISOString(), lastReport: report } };
      if (await persist(applied)) {
        bookRef.current = applied; setBook(applied); setUndoInfo(before);
        log(`Done: ${reportSummary(report)}`);
        notify(`Sync finished — ${reportSummary(report)}`);
      }
    } catch (ex) { log(`⚠ ${ex.message}`); notify(`Sync failed: ${ex.message}`); }
    finally { setSyncing(false); }
  }, [notify, persist]);
  async function undoSync() {
    if (!undoInfo || !window.confirm("Put the record book back to how it was before the last sync?")) return;
    if (await persist(undoInfo)) { bookRef.current = undoInfo; setBook(undoInfo); setUndoInfo(null); notify("Last sync undone."); }
  }

  async function saveRecord(rec) {
    const exists = book.records.some((r) => r.id === rec.id);
    const next = { ...book, records: exists ? book.records.map((r) => (r.id === rec.id ? rec : r)) : [...book.records, rec] };
    if (await persist(next)) { setBook(next); setView({ name: "record", id: rec.id }); notify("Saved and encrypted."); }
  }
  // Used by the Files card: persist immediately, no navigation. Uses a ref so back-to-back uploads build on each other.
  async function updateRecord(rec) {
    const cur = bookRef.current;
    const next = { ...cur, records: cur.records.map((r) => (r.id === rec.id ? rec : r)) };
    if (await persist(next)) { bookRef.current = next; setBook(next); return true; }
    return false;
  }
  async function deleteRecord(rec) {
    if (!window.confirm(`Delete "${rec.name}" from the record book? (You can restore it from version history in Settings.)`)) return;
    const next = { ...book, records: book.records.filter((r) => r.id !== rec.id) };
    if (await persist(next)) { setBook(next); setView({ name: "list" }); notify("Deleted."); }
  }

  const records = book?.records || [];
  const shown = useMemo(() => {
    const list = records.filter((r) =>
      matches(r, query, inclSecrets) &&
      (!filters.kind || r.kind === filters.kind) &&
      (!filters.status || r.status === filters.status) &&
      (!filters.owner || r.owner === filters.owner) &&
      (!filters.admin || (filters.admin === "yes") === r.admin.has) &&
      (!filters.attention || openFindings(r).length > 0) &&
      (!filters.pub || r.repo.visibility === "Public"));
    const by = {
      name: (a, b) => a.name.localeCompare(b.name),
      updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
      risk: (a, b) => sevRank(worstSeverity(a) || "zz") - sevRank(worstSeverity(b) || "zz") || a.name.localeCompare(b.name),
    }[sort];
    return [...list].sort(by);
  }, [records, query, inclSecrets, filters, sort]);

  if (phase === "loading") return <div className="lock-wrap"><p className="muted">Connecting…</p></div>;
  if (phase === "offline") return <div className="lock-wrap"><div className="lock-card"><h2>Can't reach the server</h2><p className="muted">Check that the backend is running and that VITE_API_URL / ALLOWED_ORIGINS are set correctly.</p><button className="primary" onClick={() => location.reload()}>Retry</button></div></div>;
  if (phase === "setup" || phase === "locked")
    return <LockScreen mode={phase} setupEnabled={setupEnabled} onOpen={(b) => {
      setBook(b); bookRef.current = b; setPhase("open");
      if (b.settings?.sync?.autoOnUnlock && syncConfigured(b.settings.sync)) setTimeout(() => runSync(b), 300);
    }} />;

  const current = view.id ? records.find((r) => r.id === view.id) : null;
  const totalOpen = records.reduce((n, r) => n + openFindings(r).length, 0);
  const F = (k, v) => setFilters((f) => ({ ...f, [k]: f[k] === v ? "" : v }));

  return (
    <div className="app">
      <header className="top">
        <button className="brand" onClick={() => setView({ name: "list" })}><img src="/favicon.svg" alt="" /><span><b>RTL Record Book</b><small>Resilience Technologies Labs</small></span></button>
        <div className="search">
          <input ref={searchRef} value={query} placeholder="Search everything — name, URL, package, stack, env var, finding…  (Ctrl+K)"
            onChange={(e) => { setQuery(e.target.value); if (view.name !== "list") setView({ name: "list" }); }} spellCheck={false} />
          <label className="check tiny" title="Also match inside passwords and secret values"><input type="checkbox" checked={inclSecrets} onChange={(e) => setInclSecrets(e.target.checked)} /> search secrets</label>
        </div>
        <nav>
          <button className={view.name === "security" ? "on" : ""} onClick={() => setView({ name: "security" })}>Security {totalOpen > 0 && <span className="pill">{totalOpen}</span>}</button>
          <button className={view.name === "sync" ? "on" : ""} onClick={() => setView({ name: "sync" })}>{syncing ? "⟳ Syncing…" : "Sync"}</button>
          <button className={view.name === "settings" ? "on" : ""} onClick={() => setView({ name: "settings" })}>Settings</button>
          <button className="lockbtn" onClick={() => doLock()}>🔒 Lock</button>
        </nav>
      </header>

      <div className="body">
        <aside className="side">
          <button className="primary block" onClick={() => setView({ name: "edit", rec: blankRecord() })}>+ Add app / website</button>
          <div className="facet"><h4>Type</h4>{KINDS.map((k) => {
            const n = records.filter((r) => r.kind === k).length;
            return n ? <button key={k} className={filters.kind === k ? "on" : ""} onClick={() => { F("kind", k); setView({ name: "list" }); }}>{k}<span>{n}</span></button> : null;
          })}</div>
          <div className="facet"><h4>Status</h4>{STATUSES.map((k) => {
            const n = records.filter((r) => r.status === k).length;
            return n ? <button key={k} className={filters.status === k ? "on" : ""} onClick={() => { F("status", k); setView({ name: "list" }); }}>{k}<span>{n}</span></button> : null;
          })}</div>
          <div className="facet"><h4>Owner</h4>{OWNERS.map((k) => {
            const n = records.filter((r) => r.owner === k).length;
            return n ? <button key={k} className={filters.owner === k ? "on" : ""} onClick={() => { F("owner", k); setView({ name: "list" }); }}>{k}<span>{n}</span></button> : null;
          })}</div>
          <div className="facet"><h4>Admin panel</h4>
            <button className={filters.admin === "yes" ? "on" : ""} onClick={() => F("admin", "yes")}>Has admin<span>{records.filter((r) => r.admin.has).length}</span></button>
            <button className={filters.admin === "no" ? "on" : ""} onClick={() => F("admin", "no")}>No admin<span>{records.filter((r) => !r.admin.has).length}</span></button>
          </div>
          <div className="facet"><h4>Attention</h4>
            <button className={filters.attention ? "on" : ""} onClick={() => setFilters((f) => ({ ...f, attention: !f.attention }))}>Open security findings</button>
            <button className={filters.pub ? "on" : ""} onClick={() => setFilters((f) => ({ ...f, pub: !f.pub }))}>Public repos</button>
          </div>
        </aside>

        <main className="main">
          {view.name === "list" && (
            <>
              <div className="listhead">
                <span>{shown.length} of {records.length} records</span>
                <div className="spacer" />
                <label className="tiny">Sort <select value={sort} onChange={(e) => setSort(e.target.value)}><option value="name">Name</option><option value="updated">Recently updated</option><option value="risk">Highest risk</option></select></label>
              </div>
              {records.length === 0 && (
                <div className="empty card"><h3>Your record book is empty</h3>
                  <p>Add your first app or website, or go to <b>Settings → Import records</b> to load the starter inventory file.</p></div>
              )}
              <div className="cards">
                {shown.map((r) => {
                  const ws = worstSeverity(r);
                  return (
                    <button key={r.id} className="rcard" onClick={() => setView({ name: "record", id: r.id })}>
                      <div className="rc-top"><b>{r.name}</b>{ws && <Badge tone={sevTone(ws)} title="Open security findings · worst severity">{openFindings(r).length} open · {ws.toLowerCase()}</Badge>}</div>
                      <div className="rc-sub">{r.summary || <span className="muted">No description</span>}</div>
                      <div className="badges">
                        <Badge>{r.kind}</Badge><Badge tone={statusTone(r.status)}>{r.status}</Badge>
                        {r.backend.has && <Badge tone="info">Backend</Badge>}
                        {r.admin.has && <Badge tone="info">Admin</Badge>}
                        {r.android.packageId && <Badge>Play</Badge>}
                        {r.socials.length > 0 && <Badge tone="info">{r.socials.length} social</Badge>}
                        {r.attachments.length > 0 && <Badge>📦 {r.attachments.length}</Badge>}
                        {r.repo.visibility === "Public" && <Badge tone={r.repo.shouldBePrivate ? "warn" : "neutral"}>Public repo</Badge>}
                      </div>
                      <div className="rc-links muted tiny">{[r.frontend.host !== "None" && r.frontend.url && r.frontend.host, r.backend.has && r.backend.host].filter(Boolean).join(" · ")}</div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {view.name === "record" && current && (
            <RecordView r={current} notify={notify} onBack={() => setView({ name: "list" })}
              onEdit={() => setView({ name: "edit", rec: current })} onDelete={() => deleteRecord(current)} onUpdate={updateRecord} />
          )}
          {view.name === "edit" && <RecordForm initial={view.rec} onSave={saveRecord}
            onCancel={() => setView(records.some((r) => r.id === view.rec.id) ? { name: "record", id: view.rec.id } : { name: "list" })} />}
          {view.name === "security" && <SecurityView records={records} onOpen={(id) => setView({ name: "record", id })} />}
          {view.name === "sync" && <SyncView book={book} setBook={setBook} persist={persist} notify={notify} runSync={runSync} syncing={syncing} syncLog={syncLog} undoInfo={undoInfo} onUndo={undoSync} />}
          {view.name === "settings" && <SettingsView book={book} setBook={setBook} persist={persist} notify={notify} />}
        </main>
      </div>
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
