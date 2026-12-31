import { useState } from "react";
import { rpc } from "./voice.js";
import { uploadFile } from "@rb/files.js";
import { inboxPerson } from "./desks.js";
import { connectGoogle, readClient, REDIRECT } from "./google.js";

const uid = () => globalThis.crypto.randomUUID();

// Each inbox once: address + app password (Gmail) or mailbox password (company). Read and sent over the mail server.
export function InboxesCard({ cc, setCC, notify }) {
  const l = cc.mailAccounts || [], [f, setF] = useState(null), [busy, setBusy] = useState(""), [err, setErr] = useState("");
  const gmail = f && /@(gmail|googlemail)\.com$/i.test(f.address.trim());
  const save = async () => {
    setErr(""); const a = { ...f, id: f.id || uid(), address: f.address.trim().toLowerCase(), kind: gmail ? "gmail" : "imap", imapHost: f.imapHost?.trim() || undefined, smtpHost: f.smtpHost?.trim() || undefined };
    if (!f.id && l.some((x) => x.address === a.address)) return setErr("This inbox is already in the list.");
    setBusy("Testing the sign-in…");
    try { const r = await rpc("mail-test", { account: a }, 60000); if (!r.ok) { setBusy(""); return setErr(r.error); } }
    catch (e) { if (!/didn't answer|older than/.test(e.message)) { setBusy(""); return setErr(e.message); } notify("Saved without a test: the runner isn't answering now."); }
    const company = /sustainablesolution360/.test(a.address);
    const ok = await setCC((c) => {
      const old = (c.mailAccounts || []).find((x) => x.id === a.id), p = inboxPerson(c, a, old);
      return { mailAccounts: [...(c.mailAccounts || []).filter((x) => x.id !== a.id), { ...a, agentId: p.agentId }], mailRequest: new Date().toISOString(), customAgents: p.customAgents };
    });
    setBusy(""); if (ok) { setF(null); notify("Inbox connected. The first mails show on Desks → Mail in a few minutes."); }
  };
  return (
    <section className="card"><h3>Inboxes ({l.length})</h3>
      <p className="muted small">Every Gmail and the company email, read and sent directly. Each one gets its own person in the team.</p>
      {l.map((a) => <div key={a.id} className="bg-row"><div className="grow"><b>{a.address}</b><small>{cc.mail?.[a.id]?.error ? `✗ ${cc.mail[a.id].error}` : cc.mail?.[a.id]?.at ? `✓ Read ${new Date(cc.mail[a.id].at).toLocaleTimeString()}` : "Waiting for the runner"}</small></div>
        {!a.refresh && <button className="ghost xs" onClick={() => setF({ ...a, password: "" })}>Change</button>}
        <button className="ghost xs danger" onClick={() => window.confirm(`Disconnect ${a.address}? Nothing is deleted in the mailbox.`) && setCC((c) => { const m = { ...(c.mail || {}) }; delete m[a.id]; return { mailAccounts: c.mailAccounts.filter((x) => x.id !== a.id), mail: m, customAgents: (c.customAgents || []).filter((x) => x.mailId !== a.id) }; })}>Remove</button></div>)}
      <GoogleConnect cc={cc} setCC={setCC} notify={notify} />
      {!f ? <button className="ghost sm" onClick={() => setF({ address: l.some((a) => /sustainablesolution360/.test(a.address)) ? "" : "shahnawaz@sustainablesolution360.com", password: "" })}>Add with a password instead</button> :
        <form className="form" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <label>Email address<input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} inputMode="email" autoCapitalize="off" autoCorrect="off" required /></label>
          <label>{gmail ? "App password (16 letters from Google)" : "Mailbox password (or application password)"}<input type="password" autoComplete="off" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></label>
          {gmail ? <ol className="small how"><li>Open <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">myaccount.google.com/apppasswords</a> in this Gmail account. 2-Step Verification must be on.</li><li>Name it "RTL", tap Create and copy the 16 letters.</li><li>Paste them here. Your normal password is not needed. You can cancel this app password in Google at any time.</li></ol>
            : f.address.includes("@") && <p className="small muted">Namecheap Private Email: use the mailbox password. In privateemail.com → Settings → Connect third-party apps, IMAP and SMTP must be on. Other providers: open "Mail server".</p>}
          {!gmail && <details><summary className="small">Mail server</summary><label>IMAP server<input value={f.imapHost || ""} onChange={(e) => setF({ ...f, imapHost: e.target.value })} placeholder="mail.privateemail.com" autoCapitalize="off" /></label><label>SMTP server<input value={f.smtpHost || ""} onChange={(e) => setF({ ...f, smtpHost: e.target.value })} placeholder="mail.privateemail.com" autoCapitalize="off" /></label></details>}
          {err && <p className="error">{err}</p>}
          <div className="actions"><button className="primary sm" disabled={!!busy || !f.address.includes("@") || !f.password}>{busy || "Test and save"}</button><button type="button" className="ghost sm" onClick={() => setF(null)}>Cancel</button></div>
        </form>}
    </section>);
}

// Gmail by one Allow per account. The client file is added once, for the whole company.
function GoogleConnect({ cc, setCC, notify }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), l = cc.mailAccounts || [], left = (cc.googleAccounts || []).filter((e) => /@/.test(e) && !l.some((a) => a.address === e.toLowerCase()));
  const go = async (hint) => { setErr(""); setBusy(true); try { const r = await connectGoogle(cc.googleApp.id, hint); notify(`${r.address} is connected.`); } catch (e) { setErr(e.message); } setBusy(false); };
  return <div className="gconnect">{cc.googleApp ? <><p className="small">Choose the Gmail account in Google and tap Allow. No password and no app password. Google may say the app isn't verified, because it is your own private app: tap Advanced, then continue.</p>
    <div className="actions wrap"><button className="primary sm" disabled={busy} onClick={() => go("")}>{busy ? "Waiting for Google…" : "Connect with Google"}</button>{!busy && left.map((e) => <button key={e} className="ghost xs" onClick={() => go(e.toLowerCase())}>{e}</button>)}</div></>
    : <><p className="small">Once for all Gmail accounts: add the Google client file (JSON). After that each Gmail needs only one Allow.</p><label className="primary sm attach-btn">Add the Google file<input type="file" accept="application/json,.json" hidden onChange={async (e) => { const x = e.target.files[0]; e.target.value = ""; if (!x) return; setErr(""); try { const g = readClient(await x.text()); if (await setCC(() => ({ googleApp: g }))) notify("Added. Now connect each Gmail."); } catch (y) { setErr(y.message); } }} /></label>
      <details className="small"><summary>Where the file comes from</summary><p>Google Cloud Console, Clients, a "Web application" client with this redirect address:</p><p className="cut-all">{REDIRECT}</p></details></>}
    {err && <p className="error">{err}</p>}</div>;
}

// WhatsApp of the owner through WhatsApp Web on the runner PC.
export function WhatsAppCard({ cc, setCC, signIn }) {
  return <section className="card"><h3>WhatsApp {cc.accessDone?.whatsapp && <span className="pill run">✓ linked</span>}</h3>
    <p className="small">Tayyab sends messages and files from your own WhatsApp, through WhatsApp Web on the runner PC. It isn't an official WhatsApp service: a few personal messages are fine; many messages in a row can get a number blocked.</p>
    <ol className="small how"><li>Open this page on another screen (a computer), because the phone has to scan the code.</li><li>Tap "Show the code".</li><li>On your phone: WhatsApp → Linked devices → Link a device, and scan it.</li><li>Only the phone with you? On the opened page tap "Log in with phone number", type your number, then enter the 8-letter code in WhatsApp → Linked devices → Link with phone number.</li><li>When your chats appear, tap Done.</li></ol>
    <div className="actions"><button className="primary sm" onClick={() => signIn(["WhatsApp", "https://web.whatsapp.com/", "whatsapp"])}>Show the code</button>
      <button className="ghost sm" onClick={() => setCC((c) => ({ accessDone: { ...(c.accessDone || {}), whatsapp: !c.accessDone?.whatsapp } }))}>{cc.accessDone?.whatsapp ? "Undo" : "Done, it is linked"}</button></div></section>;
}

// His own voice for voice-overs. Only his: he records it himself and confirms it.
export function VoiceCard({ cc, setCC, notify }) {
  const [key, setKey] = useState(""), [files, setFiles] = useState([]), [mine, setMine] = useState(false), [busy, setBusy] = useState(""), e = cc.eleven || {}, r = cc.cloneRequest;
  return <section className="card"><h3>My voice {e.voiceId && <span className="pill run">✓ ready</span>}</h3>
    <p className="small">Waqas makes voice-overs in a studio voice with your OpenAI key. For your own cloned voice you need an ElevenLabs key and 1–3 minutes of your clear speech (no music, no other person).</p>
    <div className="form"><label>ElevenLabs API key {e.apiKey && "(saved)"}<input type="password" autoComplete="off" value={key} onChange={(x) => setKey(x.target.value)} placeholder={e.apiKey ? "Paste a new key to replace it" : "elevenlabs.io → Developers → API keys"} /></label>
      {key.trim().length > 15 && <button className="primary sm" onClick={async () => { if (await setCC((c) => ({ eleven: { ...(c.eleven || {}), apiKey: key.trim() } }))) { setKey(""); notify("Key saved."); } }}>Save key</button>}
      {e.apiKey && <><label className="ghost sm attach-btn">{files.length ? files.map((f) => f.name).join(", ") : "Choose recordings of your voice"}<input type="file" accept="audio/*" multiple hidden onChange={(x) => setFiles([...x.target.files].slice(0, 5))} /></label>
        <label className="chk"><input type="checkbox" checked={mine} onChange={(x) => setMine(x.target.checked)} /> This is my own voice</label>
        <button className="primary sm" disabled={!files.length || !mine || !!busy || (r && !r.done)} onClick={async () => { try { const m = []; for (const f of files) { setBusy(`Uploading ${f.name}…`); m.push(await uploadFile(f)); } await setCC({ cloneRequest: { at: new Date().toISOString(), files: m } }); setFiles([]); notify("The runner is making your voice. It takes about a minute."); } catch (x) { notify(x.message); } setBusy(""); }}>{busy || (r && !r.done ? "Making your voice…" : e.voiceId ? "Make it again" : "Make my voice")}</button></>}
      {r?.error && <p className="error">{r.error}</p>}</div></section>;
}

// What Meta needs before posts made by the app are public.
export function MetaLiveCard() {
  const base = "https://rtl-production.up.railway.app";
  return <details className="card"><summary><b>Publish the Meta app (so its posts are public)</b></summary><ol className="small how">
    <li>developers.facebook.com → your app → App settings → Basic. Privacy policy URL: <code>{base}/legal/privacy</code>. Data deletion URL: <code>{base}/legal/data-deletion</code>. Add the RTL logo and the category "Business and pages". Save.</li>
    <li>Left menu → Publish. It lists what is still missing. If all is green, tap Publish: for your own Pages this is often enough.</li>
    <li>If it asks for Business verification: Meta Business settings → Security centre → Start verification. Have ready: the SECP incorporation certificate, a bill or bank statement with the company's name and address, and the company phone or the domain email.</li>
    <li>If it asks for App review: one short screen recording per permission, showing how the app posts to your Page.</li></ol></details>;
}
