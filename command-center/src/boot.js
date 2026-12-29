// Runs before the Record Book modules load: tells api.js which server to talk to.
// Only the server address is stored on the phone — never the secret code, keys or vault contents.
export const SERVER_KEY = "cc.server";
// Your Record Book server is built in, so the app only asks for the secret code. (It can still be changed in Settings.)
export const DEFAULT_SERVER = "https://rtl-production.up.railway.app";
export const getServer = () => { try { return localStorage.getItem(SERVER_KEY) || DEFAULT_SERVER; } catch { return DEFAULT_SERVER; } };
export const USER_KEY = "cc.user";
export const getUser = () => { try { return localStorage.getItem(USER_KEY) || ""; } catch { return ""; } };
globalThis.RTL_API_BASE = getServer();
