// Gives an app's server the hash of an admin key (ADMIN_API_KEY_SHA256). The key itself stays in the encrypted book.
// Touches only that one variable of that one app. Railway restarts the service by itself; on Vercel the live version is built again.
import crypto from "node:crypto";
const NAME = "ADMIN_API_KEY_SHA256";
export const newKey = () => crypto.randomBytes(32).toString("hex");
export const hashOf = (key) => crypto.createHash("sha256").update(key).digest("hex");

async function gql(token, query, variables, f) {
  const r = await f("https://backboard.railway.com/graphql/v2", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ query, variables }) }), j = await r.json().catch(() => ({}));
  if (!r.ok || j.errors?.length) throw new Error(`Railway: ${j.errors?.[0]?.message || r.status}`); return j.data;
}
async function onRailway(token, host, value, f) {
  const P = "projects(first: 200) { edges { node { id name environments { edges { node { id name } } } } } }"; let projects;
  try { projects = (await gql(token, `query { me { workspaces { ${P} } } }`, {}, f)).me.workspaces.flatMap((w) => w.projects.edges); } catch { projects = (await gql(token, `query { ${P} }`, {}, f)).projects.edges; }
  for (const { node: p } of projects) for (const { node: e } of p.environments.edges) {
    let d; try { d = await gql(token, "query($id: String!, $projectId: String!) { environment(id: $id, projectId: $projectId) { serviceInstances(first: 100) { edges { node { serviceId domains { serviceDomains { domain } customDomains { domain } } } } } } }", { id: e.id, projectId: p.id }, f); } catch { continue; }
    for (const { node: s } of d.environment?.serviceInstances?.edges || []) if ([...(s.domains?.serviceDomains || []), ...(s.domains?.customDomains || [])].some((x) => x.domain === host)) {
      await gql(token, "mutation($input: VariableUpsertInput!) { variableUpsert(input: $input) }", { input: { projectId: p.id, environmentId: e.id, serviceId: s.serviceId, name: NAME, value } }, f); return;
    }
  }
  throw new Error(`Railway: no service with the address ${host}`);
}
async function onVercel(token, name, value, f) {
  const call = async (p, body) => { const r = await f(`https://api.vercel.com${p}`, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`Vercel: ${j.error?.message || r.status}`); return j; };
  let q = "", p; try { p = await call(`/v9/projects/${name}`); } catch { for (const t of (await call("/v2/teams?limit=50")).teams || []) { try { p = await call(`/v9/projects/${name}?teamId=${t.id}`); q = `teamId=${t.id}`; break; } catch {} } }
  if (!p) throw new Error(`Vercel: project ${name} not found`);
  const live = p.targets?.production?.id; if (!live) throw new Error(`Vercel: ${name} has no live version`);
  await call(`/v10/projects/${p.id}/env?upsert=true${q && `&${q}`}`, { key: NAME, value, type: "encrypted", target: ["production"] });
  await call(`/v13/deployments?forceNew=1${q && `&${q}`}`, { name: p.name, deploymentId: live, target: "production" });
}
export async function giveKey(at, key, { railway, vercel }, f = fetch) {
  if (at.railway) { if (!railway) throw new Error("No Railway token in the Record Book."); return onRailway(railway, at.railway, hashOf(key), f); }
  if (!vercel) throw new Error("No Vercel token in the Record Book."); return onVercel(vercel, at.vercel, hashOf(key), f);
}
