// YouTube through the official YouTube Data API: every channel is allowed once by Shahnawaz (Google's own page) and videos
// then go up without YouTube Studio. No delete here on purpose. The permission of each channel stays in the encrypted book.
import fs from "node:fs";
import path from "node:path";
const API = "https://www.googleapis.com/youtube/v3", UP = "https://www.googleapis.com/upload/youtube/v3", TOKEN = "https://oauth2.googleapis.com/token", live = new Map();
export const SCOPE = "https://www.googleapis.com/auth/youtube", PER_DAY = 10; // Google allows 100 uploads a day; a channel that posts more than a few looks like spam
const why = (j, s) => { const e = j.error?.errors?.[0]?.reason || "", m = j.error?.message || j.error_description || (typeof j.error === "string" ? j.error : "") || `status ${s}`;
  if (/accessNotConfigured|SERVICE_DISABLED/.test(e + m) || /has not been used in project/.test(m)) return "YouTube Data API v3 isn't switched on in the Google project yet.";
  if (j.error === "invalid_grant") return "Google ended the permission for this channel. Connect it again (Connect → YouTube channels).";
  if (/uploadLimitExceeded/.test(e)) return "YouTube's daily limit for this channel is reached. Upload tomorrow."; if (/quotaExceeded|rateLimitExceeded/.test(e)) return "Google's daily limit is used up; it renews at midnight Pacific time.";
  if (/youtubeSignupRequired/.test(e)) return "This Google account has no YouTube channel."; return `YouTube: ${String(m).replace(/<[^>]+>/g, "").slice(0, 200)}`; };
async function json(r) { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(why(j, r.status)); return j; }
const form = (b, f) => f(TOKEN, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(b) }).then(json);
const chan = (c) => ({ id: c.id, title: c.snippet?.title || "", handle: c.snippet?.customUrl || "", subs: Number(c.statistics?.subscriberCount || 0), videos: Number(c.statistics?.videoCount || 0), views: Number(c.statistics?.viewCount || 0), uploads: c.contentDetails?.relatedPlaylists?.uploads });
const mine = async (t, f) => (await json(await f(`${API}/channels?part=snippet,statistics,contentDetails&mine=true`, { headers: { authorization: `Bearer ${t}` } }))).items?.map(chan) || [];
export async function connect({ client, code, verifier, redirect }, f = fetch) {
  if (!client?.id || !client?.secret) throw new Error("Google's connection file isn't added yet.");
  const j = await form({ grant_type: "authorization_code", client_id: client.id, client_secret: client.secret, code, code_verifier: verifier, redirect_uri: redirect }, f);
  if (!j.refresh_token) throw new Error("Google gave no lasting permission. Try again."); if (!String(j.scope).split(" ").includes(SCOPE)) throw new Error("The YouTube box wasn't ticked on Google's page. Try again and tick it.");
  const c = (await mine(j.access_token, f))[0]; if (!c) throw new Error("No YouTube channel was chosen. Try again and pick the channel."); delete c.uploads; return { ...c, refresh: j.refresh_token };
}
async function token(ch, client, f) {
  let t = live.get(ch.id); if (!t || t.key !== ch.refresh || t.until < Date.now()) { const j = await form({ grant_type: "refresh_token", client_id: client?.id, client_secret: client?.secret, refresh_token: ch.refresh }, f); t = { key: ch.refresh, token: j.access_token, until: Date.now() + (j.expires_in - 120) * 1000 }; live.set(ch.id, t); } return t.token;
}
// Exactly one channel, or none: never guess between two.
export function findChannel(list = [], name) { const n = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""), k = n(name); if (!k) return null; const e = list.filter((c) => c.id === name || n(c.title) === k || n(c.handle) === k); if (e.length === 1) return e[0]; const p = list.filter((c) => n(c.title).includes(k) || n(c.handle).includes(k)); return p.length === 1 ? p[0] : null; }
export async function stats(ch, client, f = fetch) {
  const t = await token(ch, client, f), H = { headers: { authorization: `Bearer ${t}` } }, c = (await mine(t, f))[0]; if (!c) throw new Error("Channel not found.");
  const ids = c.uploads && c.videos ? ((await json(await f(`${API}/playlistItems?part=contentDetails&maxResults=20&playlistId=${c.uploads}`, H))).items || []).map((x) => x.contentDetails.videoId) : [];
  const v = ids.length ? (await json(await f(`${API}/videos?part=snippet,status,statistics&id=${ids.join(",")}`, H))).items || [] : []; delete c.uploads;
  return { ...c, latest: v.map((x) => ({ id: x.id, title: x.snippet.title, at: x.snippet.publishedAt, privacy: x.status.privacyStatus, state: x.status.uploadStatus, views: Number(x.statistics?.viewCount || 0), likes: Number(x.statistics?.likeCount || 0), link: `https://youtu.be/${x.id}` })) };
}
const PRIV = ["public", "unlisted", "private"], TYPE = { ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".mkv": "video/x-matroska", ".avi": "video/x-msvideo", ".m4v": "video/mp4" };
export function checkMeta({ title, description = "", tags = [], privacy, kids, ai, publishAt }) {
  title = String(title || "").trim(); if (!title) throw new Error("A title is needed."); if (title.length > 100) throw new Error(`The title is ${title.length} characters; YouTube allows 100.`); if (/[<>]/.test(title + description)) throw new Error("YouTube doesn't allow < or > in the title or description.");
  if (Buffer.byteLength(description) > 5000) throw new Error("The description is longer than YouTube's 5000 bytes."); if (!PRIV.includes(privacy)) throw new Error("privacy: public, unlisted or private."); if (typeof kids !== "boolean") throw new Error("Say if the video is made for children (kids true or false): YouTube requires it."); if (typeof ai !== "boolean") throw new Error("Say if it shows realistic AI-made people, places or events (ai true or false): YouTube requires it.");
  if (publishAt && !(Date.parse(publishAt) > Date.now())) throw new Error("publishAt must be a time in the future."); let n = 0; tags = tags.map((t) => String(t).trim()).filter((t) => t && (n += t.length + 3) <= 480);
  return { title, description, tags, privacy: publishAt ? "private" : privacy, kids, ai, publishAt: publishAt ? new Date(publishAt).toISOString() : undefined };
}
// One resumable upload in 8 MB pieces: after a broken line it asks YouTube how much arrived and carries on from there, so a video never goes up twice.
export async function upload(ch, client, { file, thumbnail, categoryId = "28", ...meta }, { f = fetch, onProgress = () => {}, wait = 3000 } = {}) {
  const m = checkMeta(meta), type = TYPE[path.extname(file).toLowerCase()]; if (!type) throw new Error("Not a video file (mp4, mov, webm, mkv, avi)."); const size = fs.statSync(file).size; if (!size) throw new Error("The video file is empty.");
  const H = async () => ({ authorization: `Bearer ${await token(ch, client, f)}` });
  const s = await f(`${UP}/videos?uploadType=resumable&part=snippet,status&notifySubscribers=true`, { method: "POST", headers: { ...(await H()), "content-type": "application/json; charset=UTF-8", "x-upload-content-length": String(size), "x-upload-content-type": type },
    body: JSON.stringify({ snippet: { title: m.title, description: m.description, tags: m.tags, categoryId }, status: { privacyStatus: m.privacy, selfDeclaredMadeForKids: m.kids, containsSyntheticMedia: m.ai, ...(m.publishAt ? { publishAt: m.publishAt } : {}) } }) });
  if (!s.ok) await json(s); const url = s.headers.get("location"); if (!url?.startsWith("https://www.googleapis.com/")) throw new Error("YouTube gave no upload address.");
  const fd = fs.openSync(file, "r"); let at = 0, bad = 0, v; const next = (r) => { const x = r.headers.get("range")?.match(/-(\d+)$/); return x ? Number(x[1]) + 1 : 0; };
  try { while (!v) {
    let r; try { if (bad) { await new Promise((z) => setTimeout(z, wait * bad)); r = await f(url, { method: "PUT", headers: { ...(await H()), "content-range": `bytes */${size}` } }); }
      else { const buf = Buffer.alloc(Math.min(8 * 1048576, size - at)); fs.readSync(fd, buf, 0, buf.length, at); r = await f(url, { method: "PUT", headers: { ...(await H()), "content-type": type, "content-range": `bytes ${at}-${at + buf.length - 1}/${size}` }, body: buf }); } } catch { r = null; }
    if (r?.status === 308) { at = next(r); bad = 0; onProgress(Math.round((at / size) * 100)); } else if (r?.ok) v = await r.json(); else if (!r || r.status >= 500) { if (++bad > 8) throw new Error("The internet kept breaking, so the upload stopped. Look in YouTube Studio before trying again."); } else await json(r);
  } } finally { fs.closeSync(fd); }
  const out = { id: v.id, link: `https://youtu.be/${v.id}`, privacy: v.status?.privacyStatus || m.privacy, publishAt: m.publishAt, channel: ch.title };
  if (v.snippet?.channelId && v.snippet.channelId !== ch.id) out.note = "It went to another channel than expected: check it.";
  if (thumbnail) try { if (fs.statSync(thumbnail).size > 2 * 1048576) throw new Error("The thumbnail is over 2 MB."); await json(await f(`${UP}/thumbnails/set?videoId=${v.id}&uploadType=media`, { method: "POST", headers: { ...(await H()), "content-type": /\.png$/i.test(thumbnail) ? "image/png" : "image/jpeg" }, body: fs.readFileSync(thumbnail) })); out.thumbnail = true; } catch (e) { out.note = `Video is up, but not the thumbnail: ${e.message}`; }
  return out;
}
