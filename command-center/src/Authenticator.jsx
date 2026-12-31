import { useEffect, useState } from "react";
import { code, parse, b32 } from "./totp.js";

async function readQr(file) {
  const { default: jsQR } = await import("jsqr"), img = await createImageBitmap(file);
  for (const max of [1200, 600, 2400]) {
    const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    const r = jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height); if (r?.data) return r.data;
  }
  throw new Error("No QR code found in this picture. Take it closer, or type the key.");
}

// An authenticator inside the encrypted book: works without internet, same codes on the phone and the web.
export default function Authenticator({ cc, setCC, notify, back }) {
  const l = cc.totp || [], [now, setNow] = useState(Date.now()), [codes, setCodes] = useState({}), [f, setF] = useState(null), [err, setErr] = useState("");
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const step = Math.floor(now / 10000);
  useEffect(() => { let on = true; Promise.all(l.map(async (x) => [x.id, await code(x).catch(() => "error")])).then((r) => on && setCodes(Object.fromEntries(r))); return () => { on = false; }; }, [step, cc.totp]);
  const pic = async (file) => { if (!file) return; setErr(""); try { setF(parse(await readQr(file))); } catch (e) { setErr(e.message); } };
  const save = async (e) => {
    e.preventDefault(); setErr(""); try { b32(f.secret); } catch (x) { return setErr(x.message); }
    const x = { digits: 6, period: 30, algo: "SHA1", ...f, id: crypto.randomUUID(), secret: f.secret.replace(/[\s-]/g, "").toUpperCase() };
    if (await setCC((c) => ({ totp: [...(c.totp || []), x] }))) { setF(null); notify("Added. Type the code shown here on the website to finish."); }
  };
  return <><button className="link back" onClick={back}>‹ Desks</button><h2 className="title">🔢 Authenticator</h2>
    <p className="muted small">2-step codes for your accounts, like Google Authenticator. Also keep each website's backup codes somewhere outside this app: if you can't open RTL, you still need a way in. Don't put the 2-step code of the RTL Record Book itself here.</p>
    {l.map((x) => { const left = x.period - (Math.floor(now / 1000) % x.period), c = codes[x.id] || "······"; return <div key={x.id} className="card"><div className="item-head"><div className="grow"><b>{x.name}</b><small dir="auto">{x.account}</small></div>
      <button className="totp" aria-label={`Copy the code of ${x.name}`} onClick={async () => { const v = await code(x); navigator.clipboard?.writeText(v).then(() => notify("Code copied."), () => notify(v)); }}>{c.slice(0, 3)} {c.slice(3)}</button><small className="totp-left">{left}s</small></div>
      <button className="link small danger" onClick={() => window.confirm(`Remove the codes of ${x.name} (${x.account})? First turn 2-step off or change it on that website, or you may be locked out.`) && setCC((k) => ({ totp: k.totp.filter((y) => y.id !== x.id) }))}>Remove</button></div>; })}
    {!l.length && !f && <p className="muted center-t">No accounts yet.</p>}
    {err && <p className="error">{err}</p>}
    {!f ? <div className="actions wrap"><label className="primary sm attach-btn">Add from a QR picture<input type="file" accept="image/*" hidden onChange={(e) => { pic(e.target.files[0]); e.target.value = ""; }} /></label><button className="ghost sm" onClick={() => { setErr(""); setF({ name: "", account: "", secret: "" }); }}>Type the key</button></div>
      : <form className="card form" onSubmit={save}><label>Website or app<input value={f.name} required onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Google" /></label><label>Account<input value={f.account} onChange={(e) => setF({ ...f, account: e.target.value })} autoCapitalize="off" /></label><label>Key<input type="password" autoComplete="off" value={f.secret} required onChange={(e) => setF({ ...f, secret: e.target.value })} /></label>
        <div className="actions"><button className="primary sm">Add</button><button type="button" className="ghost sm" onClick={() => setF(null)}>Cancel</button></div></form>}
    <details className="card"><summary>How to add a Google account</summary><ol className="small how"><li>Open <a href="https://myaccount.google.com/two-step-verification/authenticator" target="_blank" rel="noreferrer">Google's authenticator page</a> in that account and tap Set up authenticator.</li><li>Take a screenshot of the QR code and add it here, or tap "Can't scan it?" and type the key.</li><li>Type the 6 digits from here into Google, then turn 2-Step Verification on.</li></ol></details></>;
}
