// Open the app with the phone's own lock — fingerprint, face, or the screen PIN / pattern / password.
// The secret code is kept in the Android Keystore (encrypted, readable only by this app) and is read back
// only after the phone's lock screen check succeeds.
import { Capacitor } from "@capacitor/core";
import { BiometricAuth } from "@aparajita/capacitor-biometric-auth";
import { SecureStorage } from "@aparajita/capacitor-secure-storage";

const KEY = "cc.vault.secret";
export const BIO_KEY = "cc.bio";
const native = Capacitor.isNativePlatform();

export async function bioAvailable() {
  if (!native) return false;
  try { const r = await BiometricAuth.checkBiometry(); return r.isAvailable || r.deviceIsSecure; } catch { return false; }
}
export const bioOn = () => { try { return localStorage.getItem(BIO_KEY) === "1"; } catch { return false; } };
export async function bioSave(username, password) {
  await SecureStorage.setItem(KEY, JSON.stringify({ username, password }));
  try { localStorage.setItem(BIO_KEY, "1"); } catch {}
}
export async function bioLoad() {
  await BiometricAuth.authenticate({ reason: "Open RTL Command Center", cancelTitle: "Use secret code", allowDeviceCredential: true,
    androidTitle: "RTL Command Center", androidSubtitle: "Fingerprint, face or your screen lock" });
  const v = await SecureStorage.getItem(KEY);
  if (!v) throw new Error("No saved code");
  return JSON.parse(v);
}
export async function bioClear() {
  try { await SecureStorage.removeItem(KEY); } catch {}
  try { localStorage.removeItem(BIO_KEY); } catch {}
}
