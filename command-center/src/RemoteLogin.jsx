import { useEffect, useRef, useState } from "react";
import { api } from "@rb/api.js";
import * as vault from "@rb/vault.js";

// Sign in to a website from the phone: the page opens in the team's browser on your PC, and you see it here.
// Tap the picture to click; type in the box below. Everything is sealed with your vault key and never stored.
export const SIGNIN_SITES = {
  google: ["Google accounts", "https://accounts.google.com/AddSession"], gmail: ["Gmail", "https://mail.google.com/"],
  youtube: ["YouTube Studio", "https://studio.youtube.com/"], linkedin: ["LinkedIn", "https://www.linkedin.com/login"], drive: ["Google Drive", "https://drive.google.com/"],
  play: ["Play Console", "https://play.google.com/console/"], meta: ["Meta Business Suite", "https://business.facebook.com/"],
  canva: ["Canva", "https://www.canva.com/login"], secp: ["SECP eServices", "https://eservices.secp.gov.pk/"],
  flow: ["Google Flow", "https://labs.google/fx/tools/flow"],
  firebase: ["Firebase console", "https://console.firebase.google.com/"], admob: ["AdMob", "https://admob.google.com/"],
};

export default function RemoteLogin({ site, onClose }) {
  const [img, setImg] = useState(""), [dims, setDims] = useState({ w: 412, h: 820 }), [at, setAt] = useState(""), [err, setErr] = useState("");
  const [text, setText] = useState(""), [secret, setSecret] = useState(true), [status, setStatus] = useState("Opening on your PC…");
  const sid = useRef(globalThis.crypto.randomUUID()), alive = useRef(true), imgRef = useRef(null);
  const send = async (o) => api("/api/relay", { method: "POST", body: { box: "runner", data: await vault.seal({ ...o, sid: sid.current, at: Date.now() }) } });

  useEffect(() => {
    (async () => {
      try {
        let { cursor } = await api("/api/relay?box=phone");
        await send({ type: "login-start", url: site[1], profile: site[2] });
        while (alive.current) {
          const r = await api(`/api/relay?box=phone&after=${cursor}&wait=20`);
          for (const m of r.messages) {
            cursor = Math.max(cursor, m.id);
            const o = await vault.openSealed(m.data).catch(() => null);
            if (!o || o.sid !== sid.current) continue;
            if (o.type === "login-frame") { setImg(`data:image/jpeg;base64,${o.img}`); setDims({ w: o.w, h: o.h }); setAt(o.url); setStatus(""); }
            if (o.type === "login-status" && !imgRef.current?.src) setStatus(o.text);
            if (o.type === "login-error") { setErr(o.error); setStatus(""); }
            if (o.type === "login-closed") { setStatus("Closed."); alive.current = false; }
          }
        }
      } catch (e) { setErr(e.message || "Couldn't reach your PC."); }
    })();
    const t = setTimeout(() => { if (!imgRef.current?.src) setStatus("Waiting for your PC… (the runner window must be open)"); }, 12000);
    return () => { clearTimeout(t); if (alive.current) { alive.current = false; send({ type: "login-end" }).catch(() => {}); } };
  }, []);

  const tap = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    send({ type: "login-input", kind: "tap", x: ((e.clientX - r.left) / r.width) * dims.w, y: ((e.clientY - r.top) / r.height) * dims.h });
  };
  const key = (k) => send({ type: "login-input", kind: "key", key: k });
  const typeIt = () => { if (!text) return; send({ type: "login-input", kind: "text", text }); setText(""); };
  const done = () => { alive.current = false; send({ type: "login-end" }).catch(() => {}); onClose(true); };

  return (
    <div className="rl">
      <div className="rl-top"><b>{site[0]}</b><small>{at ? new URL(at).host : "on your PC's team browser"}</small><button className="primary sm" onClick={done}>Done</button></div>
      <div className="rl-screen">
        {img ? <img ref={imgRef} src={img} alt={`${site[0]} on your PC`} onClick={tap} /> : !err && <div className="rl-wait"><span className="spin" />{status}<small>If "Sign in to websites" is open on the PC, close it first — both use the same browser.</small></div>}
        {err && <p className="error">{err}</p>}
      </div>
      <div className="rl-keys">
        <div className="rl-type">
          <input type={secret ? "password" : "text"} value={text} onChange={(e) => setText(e.target.value)} placeholder="Tap a box on the page, then type here" autoCapitalize="off" autoCorrect="off" onKeyDown={(e) => e.key === "Enter" && typeIt()} />
          <button className="ghost xs" onClick={() => setSecret(!secret)}>{secret ? "Show" : "Hide"}</button>
          <button className="primary sm" onClick={typeIt}>Type</button>
        </div>
        <div className="rl-row">
          <button className="ghost xs" onClick={() => key("Enter")}>Enter ⏎</button>
          <button className="ghost xs" onClick={() => key("Backspace")}>⌫</button>
          <button className="ghost xs" onClick={() => key("Tab")}>Next field</button>
          <button className="ghost xs" onClick={() => send({ type: "login-input", kind: "scroll", dy: 400 })}>Scroll ↓</button>
          <button className="ghost xs" onClick={() => send({ type: "login-input", kind: "scroll", dy: -400 })}>Scroll ↑</button>
          <button className="ghost xs" onClick={() => send({ type: "login-input", kind: "back" })}>‹ Back</button>
        </div>
        <p className="muted small">What you type goes straight to your PC's browser, sealed with your vault key. It isn't saved anywhere.</p>
      </div>
    </div>
  );
}
