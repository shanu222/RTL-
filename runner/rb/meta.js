// Publish to your own Facebook Pages and Instagram business accounts through Meta's official Graph API.
// Works the same in the phone app (on the phone's network) and in the PC runner (Node 18+): only fetch,
// FormData and Blob are used. Instagram needs a public file link, so the file is first uploaded to the
// linked Facebook Page (unpublished if you only chose Instagram) and Meta's own copy is used.
const V = "v21.0";
const G = `https://graph.facebook.com/${V}`;
const GV = `https://graph-video.facebook.com/${V}`;

async function call(url, opts = {}) {
  const r = await fetch(url, opts);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error?.error_user_msg || j.error?.message || `Meta said ${r.status}`);
  return j;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isVideo = (name = "", type = "") => /^video\//.test(type) || /\.(mp4|mov|m4v|webm)$/i.test(name);

// Pages (with their never-expiring page tokens) and linked Instagram accounts the token can manage.
export async function metaAccounts(token) {
  const j = await call(`${G}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=100&access_token=${encodeURIComponent(token)}`);
  return (j.data || []).map((p) => ({ id: p.id, name: p.name, token: p.access_token, ig: p.instagram_business_account ? { id: p.instagram_business_account.id, username: p.instagram_business_account.username } : null }));
}

async function uploadToPage(page, blob, name, caption, publish) {
  const fd = new FormData();
  fd.append("access_token", page.token);
  fd.append("source", blob, name);
  if (isVideo(name, blob.type)) {
    fd.append("description", caption || ""); fd.append("published", publish ? "true" : "false");
    const v = await call(`${GV}/${page.id}/videos`, { method: "POST", body: fd });
    return { kind: "video", id: v.id };
  }
  fd.append("caption", caption || ""); fd.append("published", publish ? "true" : "false");
  const p = await call(`${G}/${page.id}/photos`, { method: "POST", body: fd });
  return { kind: "photo", id: p.id, postId: p.post_id };
}

// Meta's public copy of the uploaded file (needed by Instagram). Videos take a little while to process.
async function sourceUrl(page, up, onStep) {
  for (let i = 0; i < 40; i++) {
    const f = up.kind === "video" ? "source,status" : "images";
    const j = await call(`${G}/${up.id}?fields=${f}&access_token=${encodeURIComponent(page.token)}`);
    if (up.kind === "photo") return j.images?.sort((a, b) => b.width - a.width)[0]?.source;
    if (j.source) return j.source;
    onStep?.("Meta is processing the video…");
    await sleep(6000);
  }
  throw new Error("Meta took too long to process the video.");
}

async function publishIg(page, url, kind, caption, onStep) {
  const q = new URLSearchParams({ access_token: page.token, caption: caption || "" });
  if (kind === "video") { q.set("media_type", "REELS"); q.set("video_url", url); } else q.set("image_url", url);
  const c = await call(`${G}/${page.ig.id}/media`, { method: "POST", body: q });
  if (kind === "video") {
    for (let i = 0; i < 60; i++) {
      const s = await call(`${G}/${c.id}?fields=status_code,status&access_token=${encodeURIComponent(page.token)}`);
      if (s.status_code === "FINISHED") break;
      if (s.status_code === "ERROR") throw new Error(`Instagram couldn't process the video: ${s.status || ""}`);
      onStep?.("Instagram is processing the video…"); await sleep(5000);
    }
  }
  const p = await call(`${G}/${page.ig.id}/media_publish`, { method: "POST", body: new URLSearchParams({ access_token: page.token, creation_id: c.id }) });
  return p.id;
}

// targets: [{ page, facebook: bool, instagram: bool }]. Returns one line per target.
export async function metaPublish({ blob, name, caption, targets, onStep }) {
  const out = [];
  for (const t of targets) {
    const label = t.page.name;
    try {
      onStep?.(`Uploading to ${label}…`);
      const up = await uploadToPage(t.page, blob, name, caption, !!t.facebook);
      if (t.facebook) out.push({ ok: true, text: `Facebook · ${label}: posted`, link: `https://facebook.com/${up.postId || up.id}` });
      if (t.instagram && t.page.ig) {
        const url = await sourceUrl(t.page, up, onStep);
        onStep?.(`Publishing to Instagram @${t.page.ig.username}…`);
        const id = await publishIg(t.page, url, up.kind, caption, onStep);
        out.push({ ok: true, text: `Instagram · @${t.page.ig.username}: posted`, id });
      }
    } catch (e) { out.push({ ok: false, text: `${label}: ${e.message}` }); }
  }
  return out;
}

export const metaReachable = async () => { try { await fetch(`${G}/me`, { method: "GET" }); return true; } catch { return false; } };
