// His Claude accounts: add several, and tap one to use it. Every computer follows within seconds. Nothing changes by itself.
import { useState } from "react";
import { claudeAccounts, useAccount as pick, addAccount, removeAccount, renameAccount, machines, signInPcs, askSignIn, signInBusy } from "./machines.js";
const when = (at) => new Date(at).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function AccountsCard({ cc, setCC, notify }) {
  const [busy, setBusy] = useState(false), [name, setName] = useState(""), [token, setToken] = useState(""), [del, setDel] = useState(""), [names, setNames] = useState({}), [where, setWhere] = useState("");
  const list = claudeAccounts(cc), now = list.find((a) => a.active), signedIn = machines(cc).some((m) => m.login ?? m.claude === "plan"), api = cc.claudeMode === "api";
  const save = async (patch, msg) => { setBusy(true); try { if (await setCC(patch)) { notify(msg); return true; } } finally { setBusy(false); } };
  const use = (a) => a.active ? null : save((c) => pick(c, a.id), `Now using ${a.name}.${a.out ? ` Its limit is reached until ${when(a.out.until)}.` : ""}${api ? " Work runs on the API key until you choose Automatic or My Claude plan above." : a.out ? "" : " Running and waiting tasks carry on with it."}`);
  const pcs = signInPcs(cc), pc = pcs.find((m) => m.id === where) || pcs[0], s = cc.claudeSignIn, waiting = signInBusy(cc), onPc = machines(cc).some((m) => !m.cloud && m.on);
  const signIn = (kind) => save(askSignIn(kind, pc.id), `A window opens on ${pc.name}. Finish the sign-in there.`);
  const add = async () => {
    const t = token.replace(/\s/g, ""), n = name.trim();
    if (!/^sk-ant-oat/.test(t)) return notify("This isn't an account token. It starts with sk-ant-oat.");
    if (await save((c) => addAccount(c, n, t), `${n || "The account"} is added. Tap it to use it.`)) { setName(""); setToken(""); }
  };
  return <div className="card form run-card"><strong>Claude accounts</strong>
    {now?.out && <p className="small why" role="status">The limit of {now.name} is reached until {when(now.out.until)}. {list.some((a) => !a.active && !a.out && (!a.pc || signedIn)) ? "Tap another account to go on now." : "Add another account to go on now."}</p>}
    <div className="opts" role="radiogroup" aria-label="Claude account">
      {list.map((a) => <button key={a.id} role="radio" aria-checked={a.active} className={a.active ? "on" : ""} disabled={busy || (a.pc && !a.active && !signedIn)} onClick={() => use(a)}><b>{a.name}</b>
        {(a.own && a.own !== a.name || a.email && a.email !== a.name || a.plan) && <small>{[a.own !== a.name && a.own, a.email !== a.name && a.email !== a.own && a.email, a.plan].filter(Boolean).join(" · ")}</small>}
        <small>{a.active ? "In use" : a.pc && !signedIn ? "No PC is signed in" : a.out ? "" : "Ready"}{a.out ? `${a.active ? " · " : ""}Limit until ${when(a.out.until)}` : ""}{a.pc ? " · signed in on the PC, not on the cloud server" : ` · ••••${a.token.slice(-4)}`}</small></button>)}
    </div>
    <div className="opts">
      <button disabled={busy || waiting || !pc} onClick={() => signIn("pc")}><b>Log in to Claude on the PC</b><small>Changes the sign-in on the PC. Works only while it is on</small></button>
      <button disabled={busy || waiting || !pc} onClick={() => signIn("token")}><b>Claude plan for the cloud</b><small>Adds an account that works on the PC and the cloud server</small></button>
    </div>
    {pcs.length > 1 && <label>Open the sign-in on<select value={pc.id} onChange={(e) => setWhere(e.target.value)}>{pcs.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
    {!pc ? <p className="small muted">{onPc ? "These buttons need the newest PC runner: tap Update the PC runner now, below." : "These buttons work when a PC with the runner is on."}</p>
      : waiting ? <p className="small why" role="status">{s.state === "asked" ? "Opening the window on the PC…" : "The window is open on the PC. Sign in and allow it in the browser there."}</p>
      : s && Date.now() - Date.parse(s.at) < 3600000 ? <p className={`small ${s.state === "done" ? "ok-t" : "why"}`} role="status">{s.state === "done" ? (s.kind === "pc" ? "Signed in on the PC." : "The account is added. Tap it above to use it.") : s.note || "The PC didn't answer. Try again."}</p>
      : <p className="small muted">The browser on the PC offers the account that is signed in to claude.ai there. For another account, sign out of claude.ai first.</p>}
    <details><summary>Add an account by hand</summary>
      <ol className="steps small">
        <li>On a PC, sign out of claude.ai in the browser, then sign in with the account you want to add.</li>
        <li>In the PC Runner folder, double-click <b>Claude plan for the cloud.bat</b> and allow it in the browser.</li>
        <li>Copy the token that starts with sk-ant-oat and paste it here.</li>
      </ol>
      <label>Name (you can leave it empty)<input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Resilience Technologies" autoComplete="off" /></label>
      <label>Account token<input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="sk-ant-oat…" autoComplete="off" /></label>
      <button className="primary sm" disabled={busy || !token.trim()} onClick={add}>Add account</button>
    </details>
    <details><summary>Change a name</summary>
      {list.map((a) => { const v = (names[a.id] ?? a.typed).trim(); return <label key={a.id}>{a.own || (a.pc ? "Sign-in on the PC" : `Account ••••${a.token.slice(-4)}`)}<span className="row"><input value={names[a.id] ?? a.typed} placeholder={a.own || "Type a name"} onChange={(e) => setNames({ ...names, [a.id]: e.target.value })} autoComplete="off" /><button className="ghost xs" disabled={busy || v === a.typed} onClick={() => save((c) => renameAccount(c, a.id, v), "Name saved.")}>Save</button></span></label>; })}
      <p className="muted small">Empty shows the account's own name, when Claude gives it. If none appears for a token account, type it here.</p>
    </details>
    {list.length > 1 && <details><summary>Remove an account</summary><div className="row">{list.filter((a) => !a.pc).map((a) => <button key={a.id} className="ghost xs danger" disabled={busy} onClick={() => { if (del !== a.id) return setDel(a.id); setDel(""); save((c) => removeAccount(c, a.id), `${a.name} is removed.`); }}>{del === a.id ? `Tap again to remove ${a.name}` : a.name}</button>)}</div></details>}
    <p className="muted small">You get an alert when the account in use reaches its limit. Saved only in your encrypted vault.</p>
  </div>;
}
