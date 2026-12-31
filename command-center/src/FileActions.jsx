import { useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { downloadFile } from "@rb/files.js";

const toast = (m) => window.dispatchEvent(new CustomEvent("cc-toast", { detail: m }));
const b64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(blob); });

// Share a file straight into WhatsApp, Gmail, Instagram, Drive… from the phone.
export async function shareOutput(m) {
  try {
    toast(`Preparing ${m.name}…`);
    const w = await Filesystem.writeFile({ path: `share/${m.name}`, data: await b64(await downloadFile(m)), directory: Directory.Cache, recursive: true });
    await Share.share({ title: m.name, files: [w.uri], dialogTitle: "Send or post with…" });
  } catch (e) { if (!/cancel/i.test(e.message || "")) toast(e.message || "Couldn't share the file."); }
}
// Download: decrypted on this device, saved to Documents/RTL Command Center (phone) or the browser's downloads.
export async function saveOutput(m) {
  try {
    toast(`Downloading ${m.name}…`);
    const blob = await downloadFile(m);
    if (Capacitor.isNativePlatform()) {
      await Filesystem.writeFile({ path: `RTL Command Center/${m.name}`, data: await b64(blob), directory: Directory.Documents, recursive: true });
      toast(`Saved to Documents/RTL Command Center/${m.name}`);
    } else { const a = document.createElement("a"), u = URL.createObjectURL(blob); a.href = u; a.download = m.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
  } catch (e) { toast(e.message || "Couldn't download the file."); }
}
export function FileActions({ file }) {
  const [busy, setBusy] = useState(false), run = (f) => async (e) => { e.stopPropagation(); setBusy(true); await f(file); setBusy(false); };
  return <span className="file-acts"><button type="button" className="ghost xs" disabled={busy} onClick={run(saveOutput)}>⬇ Download</button>
    {Capacitor.isNativePlatform() && <button type="button" className="ghost xs" disabled={busy} onClick={run(shareOutput)}>↗ Share</button>}</span>;
}
