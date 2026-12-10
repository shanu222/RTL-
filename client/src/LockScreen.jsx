import { useState } from "react";
import { setupOwner, unlock } from "./vault.js";
import { strengthBits } from "./crypto.js";

export default function LockScreen({ mode, setupEnabled, onOpen }) {
  const [user, setUser] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [token, setToken] = useState("");
  const [totp, setTotp] = useState("");
  const [needTotp, setNeedTotp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const bits = strengthBits(pw);

  async function submit(e) {
    e.preventDefault();
    setErr("");
    if (mode === "setup") {
      if (pw.length < 14) return setErr("Use a master password of at least 14 characters (a long passphrase is best).");
      if (bits < 70) return setErr("That master password is too easy to guess. Make it longer or mix in more character types.");
      if (pw !== pw2) return setErr("The two passwords don't match.");
    }
    setBusy(true);
    try {
      const book = mode === "setup"
        ? await setupOwner({ user, password: pw, setupToken: token })
        : await unlock({ user, password: pw, totp: needTotp ? totp : undefined });
      setPw(""); setPw2(""); setTotp("");
      onOpen(book);
    } catch (ex) {
      if (ex.body?.needTotp) setNeedTotp(true);
      setErr(ex.name === "OperationError" ? "Could not decrypt the record book with that password." : ex.message);
    } finally { setBusy(false); }
  }

  return (
    <div className="lock-wrap">
      <form className="lock-card" onSubmit={submit} autoComplete="off">
        <div className="brand-lg"><img src="/favicon.svg" alt="" /> <div><b>RTL Record Book</b><span>Resilience Technologies Labs</span></div></div>
        {mode === "setup" ? (
          <>
            <h2>Create the owner account</h2>
            {!setupEnabled && <p className="error">Setup is switched off on the server. Set the SETUP_TOKEN variable on Railway, redeploy, then come back.</p>}
            <p className="muted small">Your master password encrypts everything in your browser. It is never sent to the server and <b>cannot be recovered</b> — if you forget it, the records are gone. Write it down somewhere safe offline.</p>
          </>
        ) : <h2>Unlock</h2>}
        <label className="field"><span className="field-label">Username</span>
          <input value={user} onChange={(e) => setUser(e.target.value)} autoComplete="username" required autoFocus /></label>
        <label className="field"><span className="field-label">Master password</span>
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete={mode === "setup" ? "new-password" : "current-password"} required /></label>
        {mode === "setup" && (
          <>
            <div className="meter"><div style={{ width: `${Math.min(100, bits)}%` }} className={bits >= 90 ? "good" : bits >= 70 ? "ok" : "weak"} /></div>
            <span className="hint">{bits >= 90 ? "Strong" : bits >= 70 ? "Acceptable" : "Too weak"} · about {bits} bits</span>
            <label className="field"><span className="field-label">Repeat master password</span>
              <input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" required /></label>
            <label className="field"><span className="field-label">Setup token (the SETUP_TOKEN you set on the server)</span>
              <input type="password" value={token} onChange={(e) => setToken(e.target.value)} required /></label>
          </>
        )}
        {needTotp && (
          <label className="field"><span className="field-label">Authenticator code</span>
            <input inputMode="numeric" pattern="[0-9 ]{6,7}" value={totp} onChange={(e) => setTotp(e.target.value)} autoFocus /></label>
        )}
        {err && <p className="error">{err}</p>}
        <button className="primary" disabled={busy || (mode === "setup" && !setupEnabled)}>
          {busy ? (mode === "setup" ? "Creating and encrypting…" : "Deriving key and unlocking…") : (mode === "setup" ? "Create encrypted record book" : "Unlock")}
        </button>
        <p className="muted tiny">End-to-end encrypted · AES-256-GCM · PBKDF2-SHA256 600,000 rounds</p>
      </form>
    </div>
  );
}
