// Unlock with the phone's fingerprint / face: the secret code is stored in the Android Keystore, bound to
// biometrics (BIOMETRY_ANY), and can only be read back after a successful fingerprint/face check.
import { Capacitor } from "@capacitor/core";
import { NativeBiometric, AccessControl } from "@capgo/capacitor-native-biometric";

const SERVER = "com.rtl.commandcenter.vault";
export const BIO_KEY = "cc.bio";
const native = Capacitor.isNativePlatform();

export async function bioAvailable() {
  if (!native) return false;
  try { return (await NativeBiometric.isAvailable({ useFallback: false })).isAvailable; } catch { return false; }
}
export const bioOn = () => { try { return localStorage.getItem(BIO_KEY) === "1"; } catch { return false; } };
export async function bioSave(username, password) {
  await NativeBiometric.setCredentials({ server: SERVER, username, password, accessControl: AccessControl.BIOMETRY_ANY });
  try { localStorage.setItem(BIO_KEY, "1"); } catch {}
}
export async function bioLoad() {
  return NativeBiometric.getSecureCredentials({ server: SERVER, reason: "Unlock RTL Command Center", title: "RTL Command Center", subtitle: "Use your fingerprint or face", negativeButtonText: "Use secret code" });
}
export async function bioClear() {
  try { await NativeBiometric.deleteCredentials({ server: SERVER }); } catch {}
  try { localStorage.removeItem(BIO_KEY); } catch {}
}
