import { useState } from "react";
import Icon from "./icons.jsx";

let clipTimer = null;
export async function copyText(text, notify, secret = false) {
  try {
    await navigator.clipboard.writeText(text);
    notify?.(secret ? "Copied. The clipboard will be cleared in 30 seconds." : "Copied.");
    if (secret) {
      clearTimeout(clipTimer);
      clipTimer = setTimeout(() => navigator.clipboard.writeText("").catch(() => {}), 30_000);
    }
  } catch {
    notify?.("Couldn't copy — your browser blocked clipboard access.");
  }
}

export function Badge({ children, tone = "neutral", title }) {
  return <span className={`badge badge-${tone}`} title={title}>{children}</span>;
}

export const sevTone = (s) => ({ Critical: "danger", High: "danger", Medium: "warn", Low: "info", Info: "neutral" }[s] || "neutral");
export const statusTone = (s) => ({ Live: "ok", "In review": "warn", Draft: "info", "Repo only": "neutral", Paused: "neutral", Retired: "neutral" }[s] || "neutral");

export function SecretValue({ value, notify }) {
  const [show, setShow] = useState(false);
  if (!value) return <span className="muted">—</span>;
  return (
    <span className="secret">
      <code className={show ? "" : "masked"}>{show ? value : "•".repeat(Math.min(14, Math.max(8, value.length)))}</code>
      <button type="button" className="ibtn" onClick={() => setShow(!show)} title={show ? "Hide" : "Show"} aria-label={show ? "Hide" : "Show"}><Icon name={show ? "eyeoff" : "eye"} size={15} /></button>
      <button type="button" className="ibtn" onClick={() => copyText(value, notify, true)} title="Copy" aria-label="Copy"><Icon name="copy" size={15} /></button>
    </span>
  );
}

export function LinkValue({ url, notify }) {
  if (!url) return <span className="muted">—</span>;
  const safe = /^https?:\/\//i.test(url);
  return (
    <span className="linkval">
      {safe ? <a href={url} target="_blank" rel="noopener noreferrer" title={url}>{url.replace(/^https?:\/\//i, "").replace(/\/$/, "")}</a> : <code>{url}</code>}
      <button type="button" className="ibtn" onClick={() => copyText(url, notify)} title="Copy link" aria-label="Copy link"><Icon name="copy" size={15} /></button>
    </span>
  );
}

export function Row({ label, children }) {
  return (<div className="row"><div className="row-label">{label}</div><div className="row-value">{children}</div></div>);
}

export function Field({ label, children, hint, wide }) {
  return (
    <label className={`field ${wide ? "wide" : ""}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

export function SecretInput({ value, onChange, placeholder, onGenerate }) {
  const [show, setShow] = useState(false);
  return (
    <span className="secret-input">
      <input type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        autoComplete="new-password" spellCheck={false} />
      <button type="button" className="ghost sm" onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button>
      {onGenerate && <button type="button" className="ghost sm" onClick={onGenerate} title="Generate a strong password">Generate</button>}
    </span>
  );
}

export function Select({ value, onChange, options }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );
}
