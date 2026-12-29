import { useState } from "react";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { deriveKeys, newVaultKey, wrapVaultKey, unwrapVaultKey, encryptJSON, decryptJSON, randomSalt, KDF_ITERATIONS } from "@rb/crypto.js";
import { uploadFile, downloadFile, deleteFile, formatSize } from "@rb/files.js";

// Important documents behind a SECOND code. Each file is encrypted on the phone with its own key; the list of
// files (names + keys) is encrypted again with a key that only this second code can unlock. Files sit in your
// private Cloudflare R2 storage as unreadable data. Lose the code and nobody — including you — can open them.
export default function SecureDocs({ cc, setCC, notify }) {
  const box = cc.secureDocs; // { salt, iterations, wrappedKey, data }
  const [code, setCode] = useState(""), [code2, setCode2] = useState(""), [key, setKey] = useState(null), [list, setList] = useState([]);
  const [busy, setBusy] = useState(""), [err, setErr] = useState("");

  async function create() {
    if (code.length < 8 || code !== code2) return setErr(code !== code2 ? "The two codes don't match." : "Use at least 8 characters.");
    setBusy("Setting up…");
    const salt = randomSalt(), { wrapKey } = await deriveKeys(code, salt, KDF_ITERATIONS), k = await newVaultKey();
    const next = { salt, iterations: KDF_ITERATIONS, wrappedKey: await wrapVaultKey(k, wrapKey), data: await encryptJSON([], k) };
    if (await setCC({ secureDocs: next })) { setKey(k); setList([]); setCode(""); setCode2(""); setErr(""); }
    setBusy("");
  }
  async function open() {
    setBusy("Opening…"); setErr("");
    try {
      const { wrapKey } = await deriveKeys(code, box.salt, box.iterations);
      const k = await unwrapVaultKey(box.wrappedKey, wrapKey);
      setList(await decryptJSON(box.data, k)); setKey(k); setCode("");
    } catch { setErr("Wrong documents code."); }
    setBusy("");
  }
  const saveList = async (l) => { if (await setCC({ secureDocs: { ...box, data: await encryptJSON(l, key) } })) { setList(l); return true; } return false; };

  async function add(files) {
    let l = [...list];
    for (const f of files) {
      try { setBusy(`Encrypting & uploading ${f.name}…`); l = [...l, await uploadFile(f)]; }
      catch (e) { notify(`${f.name}: ${e.message}`); }
    }
    await saveList(l); setBusy("");
  }
  async function save(m) {
    try {
      setBusy(`Downloading ${m.name}…`);
      const blob = await downloadFile(m);
      const b64 = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.readAsDataURL(blob); });
      await Filesystem.writeFile({ path: `RTL Secure/${m.name}`, data: b64, directory: Directory.Documents, recursive: true });
      notify(`Saved to Documents/RTL Secure/${m.name}`);
    } catch (e) { notify(e.message || "Could not save the file."); }
    setBusy("");
  }
  async function remove(m) {
    if (!window.confirm(`Delete ${m.name} permanently?`)) return;
    if (await saveList(list.filter((x) => x.id !== m.id))) deleteFile(m).catch(() => {});
  }

  if (!box) return (
    <>
      <h2 className="title">Important documents</h2>
      <div className="card form"><p className="muted small">Set a separate documents code. It is never stored anywhere — if you forget it, the documents can't be opened by anyone. Write it down somewhere safe.</p>
        <input type="password" value={code} onChange={(e) => setCode(e.target.value)} placeholder="New documents code (8+ characters)" />
        <input type="password" value={code2} onChange={(e) => setCode2(e.target.value)} placeholder="Repeat the code" />
        {err && <p className="error">{err}</p>}
        <button className="primary wide" disabled={!!busy} onClick={create}>{busy || "Create secure documents"}</button></div>
    </>
  );
  if (!key) return (
    <>
      <h2 className="title">Important documents</h2>
      <div className="card form"><p className="muted small">Locked with your documents code.</p>
        <input type="password" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Documents code" onKeyDown={(e) => e.key === "Enter" && open()} />
        {err && <p className="error">{err}</p>}
        <button className="primary wide" disabled={!code || !!busy} onClick={open}>{busy || "Open"}</button></div>
    </>
  );
  return (
    <>
      <h2 className="title">Important documents <span className="count">{list.length}</span></h2>
      <div className="actions"><label className="primary sm">＋ Add documents<input type="file" multiple hidden onChange={(e) => { add([...e.target.files]); e.target.value = ""; }} /></label>
        <button className="ghost sm" onClick={() => { setKey(null); setList([]); }}>Lock documents</button></div>
      {busy && <p className="muted small">{busy}</p>}
      {list.map((m) => (
        <div key={m.id} className="row"><div className="grow"><b>{m.name}</b><small>{formatSize(m.size)} · {new Date(m.uploadedAt).toLocaleDateString()}</small></div>
          <button className="ghost xs" disabled={!!busy} onClick={() => save(m)}>Save</button><button className="ghost xs danger" disabled={!!busy} onClick={() => remove(m)}>✕</button></div>))}
      {!list.length && <p className="muted center-t">No documents yet.</p>}
      <p className="muted small">The team (and the PC runner) can't open these — they need this code, which only you know.</p>
    </>
  );
}
