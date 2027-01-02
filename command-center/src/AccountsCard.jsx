// His Claude accounts: add several, and tap one to use it. Every computer follows within seconds. Nothing changes by itself.
import { useState } from "react";
import { claudeAccounts, useAccount as pick, addAccount, removeAccount, machines } from "./machines.js";
const when = (at) => new Date(at).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function AccountsCard({ cc, setCC, notify }) {
  const [busy, setBusy] = useState(false), [name, setName] = useState(""), [token, setToken] = useState(""), [del, setDel] = useState("");
  const list = claudeAccounts(cc), now = list.find((a) => a.active), signedIn = machines(cc).some((m) => m.login ?? m.claude === "plan"), api = cc.claudeMode === "api";
  const save = async (patch, msg) => { setBusy(true); try { if (await setCC(patch)) { notify(msg); return true; } } finally { setBusy(false); } };
  const use = (a) => a.active ? null : save((c) => pick(c, a.id), `Now using ${a.name}.${a.out ? ` Its limit is reached until ${when(a.out.until)}.` : ""}${api ? " Work runs on the API key until you choose Automatic or My Claude plan above." : a.out ? "" : " Running and waiting tasks carry on with it."}`);
  const add = async () => {
    const t = token.replace(/\s/g, ""), n = name.trim();
    if (!/^sk-ant-oat/.test(t)) return notify("This isn't an account token. It starts with sk-ant-oat.");
    if (!n) return notify("Give the account a name, so you know it in the list.");
    if (await save((c) => addAccount(c, n, t), `${n} is added. Tap it to use it.`)) { setName(""); setToken(""); }
  };
  return <div className="card form run-card"><strong>Claude accounts</strong>
    {now?.out && <p className="small why" role="status">The limit of {now.name} is reached until {when(now.out.until)}. {list.some((a) => !a.active && !a.out && (!a.pc || signedIn)) ? "Tap another account to go on now." : "Add another account to go on now."}</p>}
    <div className="opts" role="radiogroup" aria-label="Claude account">
      {list.map((a) => <button key={a.id} role="radio" aria-checked={a.active} className={a.active ? "on" : ""} disabled={busy || (a.pc && !a.active && !signedIn)} onClick={() => use(a)}><b>{a.name}</b>
        <small>{a.active ? "In use" : a.pc && !signedIn ? "No PC is signed in" : a.out ? "" : "Ready"}{a.out ? `${a.active ? " · " : ""}Limit until ${when(a.out.until)}` : ""}{a.pc ? " · not on the cloud server" : ` · ••••${a.token.slice(-4)}`}</small></button>)}
    </div>
    <details><summary>Add an account</summary>
      <ol className="steps small">
        <li>On a PC, sign out of claude.ai in the browser, then sign in with the account you want to add.</li>
        <li>In the PC Runner folder, double-click <b>Claude plan for the cloud.bat</b> and allow it in the browser.</li>
        <li>Copy the token that starts with sk-ant-oat and paste it here.</li>
      </ol>
      <label>Name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Resilience Technologies" autoComplete="off" /></label>
      <label>Account token<input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="sk-ant-oat…" autoComplete="off" /></label>
      <button className="primary sm" disabled={busy || !token.trim()} onClick={add}>Add account</button>
    </details>
    {list.length > 1 && <details><summary>Remove an account</summary><div className="row">{list.filter((a) => !a.pc).map((a) => <button key={a.id} className="ghost xs danger" disabled={busy} onClick={() => { if (del !== a.id) return setDel(a.id); setDel(""); save((c) => removeAccount(c, a.id), `${a.name} is removed.`); }}>{del === a.id ? `Tap again to remove ${a.name}` : a.name}</button>)}</div></details>}
    <p className="muted small">You get an alert when the account in use reaches its limit. Saved only in your encrypted vault.</p>
  </div>;
}
