// Runs before the Record Book modules load: tells api.js which server to talk to.
// Only the server address is stored on the phone — never the secret code, keys or vault contents.
export const SERVER_KEY = "cc.server";
export const getServer = () => { try { return localStorage.getItem(SERVER_KEY) || ""; } catch { return ""; } };
globalThis.RTL_API_BASE = getServer();
