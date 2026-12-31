// The same 6-digit codes as Google Authenticator (RFC 6238), made on this device from the key a website gives once.
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function b32(s) {
  const t = String(s).toUpperCase().replace(/[\s=-]/g, ""); if (t.length < 16 || /[^A-Z2-7]/.test(t)) throw new Error("This key isn't right. It has only letters A–Z and digits 2–7.");
  let bits = 0, v = 0; const out = []; for (const c of t) { v = ((v << 5) | B32.indexOf(c)) & 0xffff; bits += 5; if (bits >= 8) { bits -= 8; out.push((v >> bits) & 255); } } return new Uint8Array(out);
}
export async function code({ secret, digits = 6, period = 30, algo = "SHA1" }, now = Date.now()) {
  const n = Math.floor(now / 1000 / period), m = new DataView(new ArrayBuffer(8)); m.setUint32(0, Math.floor(n / 2 ** 32)); m.setUint32(4, n >>> 0);
  const k = await crypto.subtle.importKey("raw", b32(secret), { name: "HMAC", hash: algo.replace("SHA", "SHA-") }, false, ["sign"]);
  const h = new DataView(await crypto.subtle.sign("HMAC", k, m.buffer)), o = h.getUint8(h.byteLength - 1) & 15;
  return String((h.getUint32(o) & 0x7fffffff) % 10 ** digits).padStart(digits, "0");
}
export function parse(uri) {
  if (/^otpauth-migration:/i.test(uri)) throw new Error("This is Google Authenticator's export code. Use the code the website itself shows.");
  let u; try { u = new URL(uri); } catch {} if (!u || !/^otpauth:$/i.test(u.protocol) || !/totp/i.test(uri.slice(0, 16))) throw new Error("This isn't a 2-step code.");
  const label = decodeURIComponent(u.pathname.split("/").pop() || ""), [a, b] = label.includes(":") ? label.split(/:(.*)/s) : ["", label], q = u.searchParams;
  const r = { name: q.get("issuer") || a || "Account", account: b.trim(), secret: (q.get("secret") || "").replace(/\s/g, ""), digits: Number(q.get("digits")) || 6, period: Number(q.get("period")) || 30, algo: (q.get("algorithm") || "SHA1").toUpperCase() };
  if (!/^SHA(1|256|512)$/.test(r.algo) || ![6, 7, 8].includes(r.digits) || r.period < 10 || r.period > 300) throw new Error("This kind of code isn't supported."); b32(r.secret); return r;
}
