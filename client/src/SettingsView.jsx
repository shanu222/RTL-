import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { api } from "./api.js";
import { changePassword, startTotp, enableTotp, disableTotp, exportBackup, readBackup, listHistory, readHistory } from "./vault.js";
import { strengthBits } from "./crypto.js";
import { normalize, uid } from "./schema.js";

function download(name, obj) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(obj)], { type: "application/json" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function SettingsView({ book, setBook, persist, notify }) {
  const [account, setAccount] = useState(null);
  const [cur, setCur] = useState(""); const [n1, setN1] = useState(""); const [n2, setN2] = useState("");
  const [tfPw, setTfPw] = useState(""); const [tf, setTf] = useState(null); const [code, setCode] = useState("");
  const [history, setHistory] = useState([]);
  const [busy, setBusy] = useState("");

  const refresh = () => api("/api/account").then(setAccount).catch(() => {});
  useEffect(() => { refresh(); listHistory().then(setHistory).catch(() => {}); }, []);

  const run = (label, fn) => async (e) => {
    e?.preventDefault?.();
    setBusy(label);
    try { await fn(); } catch (ex) { notify(ex.message); } finally { setBusy(""); }
  };

  const onChangePw = run("pw", async () => {
    if (n1 !== n2) throw new Error("New passwords don't match.");
    if (n1.length < 14 || strengthBits(n1) < 70) throw new Error("New master password is too weak (14+ characters, mixed).");
    await changePassword(cur, n1);
    setCur(""); setN1(""); setN2("");
    notify("Master password changed. Other signed-in devices were signed out.");
  });

  const onStart2fa = run("2fa", async () => {
    const r = await startTotp(tfPw);
    setTf({ ...r, qr: await QRCode.toDataURL(r.uri, { margin: 1, width: 200 }) });
  });
  const onEnable2fa = run("2fa", async () => {
    await enableTotp(code);
    setTf(null); setCode(""); setTfPw(""); refresh();
    notify("Two-factor sign-in is on.");
  });
  const onDisable2fa = run("2fa", async () => {
    await disableTotp(tfPw, code);
    setCode(""); setTfPw(""); refresh();
    notify("Two-factor sign-in is off.");
  });

  const onExport = run("export", async () => {
    download(`rtl-record-book-backup-${new Date().toISOString().slice(0, 10)}.json`, await exportBackup(book));
    const nb = { ...book, settings: { ...book.settings, lastBackupAt: new Date().toISOString() } };
    if (await persist(nb)) setBook(nb);
    notify("Encrypted backup downloaded. It can only be opened with your master password.");
  });

  async function onImport(e) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setBusy("import");
    try {
      const parsed = JSON.parse(await f.text());
      let incoming;
      if (parsed.app === "rtl-record-book-backup") {
        const pw = window.prompt("Master password that was used for this backup:");
        if (!pw) return;
        incoming = (await readBackup(parsed, pw)).records;
      } else if (Array.isArray(parsed.records)) {
        incoming = parsed.records.map(normalize);
      } else throw new Error("Unrecognised file. Use a record-book backup or a { \"records\": [...] } file.");
      const names = new Set(book.records.map((r) => r.name.toLowerCase()));
      const add = incoming.filter((r) => !names.has(r.name.toLowerCase())).map((r) => ({ ...r, id: uid() }));
      const next = { ...book, records: [...book.records, ...add] };
      await persist(next);
      setBook(next);
      notify(`Imported ${add.length} record(s); skipped ${incoming.length - add.length} that already exist.` +
        (parsed.app ? "" : " Delete the plain-text import file from your computer now."));
    } catch (ex) { notify(ex.message); } finally { setBusy(""); }
  }

  async function onRestore(v) {
    if (!window.confirm(`Restore version ${v}? The current version stays in history, so you can undo this.`)) return;
    const old = await readHistory(v);
    await persist(old); setBook(old);
    listHistory().then(setHistory);
    notify(`Restored version ${v}.`);
  }

  return (
    <div className="detail">
      <h1>Settings</h1>
      <section className="card">
        <h3>Account</h3>
        <p>Signed in as <b>{account?.username}</b>. Key derivation: PBKDF2-SHA256 × {account?.iterations?.toLocaleString()}.</p>
        <label className="field inline"><span className="field-label">Auto-lock after (minutes idle)</span>
          <input type="number" min={1} max={60} value={book.settings.autoLockMinutes}
            onChange={(e) => setBook({ ...book, settings: { ...book.settings, autoLockMinutes: Math.max(1, Math.min(60, Number(e.target.value) || 5)) } })}
            onBlur={() => persist(book)} /></label>
      </section>

      <section className="card">
        <h3>Change master password</h3>
        <form className="fields" onSubmit={onChangePw} autoComplete="off">
          <label className="field"><span className="field-label">Current</span><input type="password" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" /></label>
          <label className="field"><span className="field-label">New</span><input type="password" value={n1} onChange={(e) => setN1(e.target.value)} autoComplete="new-password" /></label>
          <label className="field"><span className="field-label">Repeat new</span><input type="password" value={n2} onChange={(e) => setN2(e.target.value)} autoComplete="new-password" /></label>
          <div><button className="primary" disabled={busy === "pw"}>{busy === "pw" ? "Re-encrypting key…" : "Change password"}</button></div>
        </form>
      </section>

      <section className="card">
        <h3>Two-factor sign-in (authenticator app) {account?.totpEnabled ? <span className="badge badge-ok">On</span> : <span className="badge badge-warn">Off</span>}</h3>
        {!account?.totpEnabled && !tf && (
          <form className="fields" onSubmit={onStart2fa}>
            <label className="field"><span className="field-label">Master password</span><input type="password" value={tfPw} onChange={(e) => setTfPw(e.target.value)} /></label>
            <div><button className="primary" disabled={busy === "2fa"}>Set up 2FA</button></div>
          </form>
        )}
        {tf && (
          <form onSubmit={onEnable2fa} className="tf">
            <img src={tf.qr} alt="Scan this QR code with Google Authenticator, Authy or Microsoft Authenticator" />
            <div>
              <p className="small">Scan with Google Authenticator / Microsoft Authenticator, or type this key:</p>
              <code className="wrap">{tf.secret}</code>
              <label className="field"><span className="field-label">6-digit code</span><input inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} /></label>
              <button className="primary">Turn on 2FA</button>
            </div>
          </form>
        )}
        {account?.totpEnabled && (
          <form className="fields" onSubmit={onDisable2fa}>
            <label className="field"><span className="field-label">Master password</span><input type="password" value={tfPw} onChange={(e) => setTfPw(e.target.value)} /></label>
            <label className="field"><span className="field-label">Current code</span><input inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} /></label>
            <div><button className="ghost danger">Turn off 2FA</button></div>
          </form>
        )}
      </section>

      <section className="card">
        <h3>Backup & import</h3>
        <p className="muted small">The backup file is encrypted exactly like the server copy — keep one offline (USB / Google Drive). Import accepts a backup file or a plain <code>{"{ \"records\": [...] }"}</code> file such as the starter inventory; plain files should be deleted right after importing.</p>
        <div className="btnrow">
          <button className="primary" onClick={onExport} disabled={busy === "export"}>Download encrypted backup</button>
          <label className="ghost filebtn">{busy === "import" ? "Importing…" : "Import records…"}<input type="file" accept="application/json,.json" onChange={onImport} hidden /></label>
        </div>
      </section>

      <section className="card">
        <h3>Version history</h3>
        <p className="muted small">The server keeps the last saved versions (encrypted). Restore if something was deleted by mistake.</p>
        {history.length ? history.slice(0, 15).map((h) => (
          <div key={h.version} className="hist"><span>Version {h.version}</span><span className="muted">{new Date(h.updatedAt).toLocaleString()}</span>
            <button className="ghost sm" onClick={() => onRestore(h.version)}>Restore</button></div>
        )) : <p className="muted">No earlier versions yet.</p>}
      </section>
    </div>
  );
}
