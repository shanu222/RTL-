// For every finding: how it gets fixed and what that does to the live web app and the Android app.
//   type   — "repo"     : change in the GitHub repo only; the live web app and the Play app are not affected
//            "web"      : code/config change; Vercel/Railway redeploy the web app by themselves after the push
//            "app"      : needs a new Android build uploaded to Google Play (a web redeploy does not fix the app)
//            "settings" : a setting or variable on GitHub / Vercel / Railway; no code change
//            "check"    : look first (logs, dashboard) — the cause decides the fix
//   safe   — true when the fix can't break the live web app or the app (Claude may apply it without asking)
import { hasApp } from "./schema.js";

const where = (f) => (/Where: (.*)/.exec(f.detail || "") || [])[1] || "";
const inAppCode = (path) => /(^|\/)(android|ios|mobile|app\/src\/main|capacitor|expo)(\/|$)/i.test(path);

export const FIX_TYPES = {
  repo: { label: "Repo only", tone: "ok", effect: "No effect on the live web app or the Play app." },
  settings: { label: "Settings / variable", tone: "info", effect: "Changed on GitHub / Vercel / Railway; the service restarts or redeploys by itself." },
  web: { label: "Code → web redeploy", tone: "warn", effect: "After the push, Vercel/Railway redeploy the web app automatically. Test the build first." },
  app: { label: "Android app update", tone: "danger", effect: "Fixed only when a new version is built and uploaded to Google Play." },
  check: { label: "Check first", tone: "neutral", effect: "Open the logs or dashboard; the cause decides the fix." },
};

export function fixGuide(f, r) {
  const t = `${f.title} ${f.autoId || ""}`, path = where(f), app = hasApp(r);
  const appToo = app && (inAppCode(path) || /capacitor|android/i.test(path));
  const g = (type, steps, extra = {}) => ({ type, steps, safe: false, ...FIX_TYPES[type], ...extra });

  if (/\.env files are not in \.gitignore|gitignore-env/.test(t))
    return g("repo", "Add .env and .env.* (keep .env.example) to .gitignore and push. Nothing that runs changes.", { safe: true });
  if (/Repository is public|repo-public|in a public repo/.test(t)) {
    if (r.sync?.github?.hasPages) return g("check", "This repo publishes a site with GitHub Pages. On the free GitHub plan, Pages stops when the repo is private — move that site to Vercel first, then make the repo private.", { privacy: "not-safe" });
    return g("settings", "GitHub → repo → Settings → Danger Zone → Change visibility → Private. Vercel/Railway keep deploying through the GitHub app; the Play app is not affected.", { safe: true, privacy: "safe" });
  }
  if (/Google API key committed in code|google-services\.json committed/.test(t))
    return g("check", "Firebase / Google config keys are meant to ship inside web pages and apps, so this is normal. What matters: in Google Cloud Console → Credentials, restrict the key to your app package / website domain. No code change; nothing breaks.", { safe: true });
  if (/keystore|Keystore passwords/i.test(t))
    return g("check", "The app signing key is in the repo. First keep a safe backup of the .jks and its passwords outside GitHub (losing it means you can never update the app). Keep the repo private. Removing it from the repo later deletes it from every clone on the next pull — only do that after the backup.", { note: "Not changed automatically: a lost keystore can't be recovered." });
  if (/Environment file committed/.test(t))
    return g("web", "Copy every value in the file into the host's variables (Vercel/Railway) first, then remove the file from Git (git rm --cached) and rotate any secret in it. Removing it before the variables are set can break the next build.");
  if (/Database file committed/.test(t))
    return g("repo", "The database file may hold user data. Check the live app doesn't read this file from the repo, then remove it from Git and add it to .gitignore.");
  if (/committed in code/.test(t))
    return g(appToo ? "app" : "web",
      `1) Put the value in a variable on ${appToo ? "the build (and backend)" : "Vercel/Railway"} first. 2) Replace it in ${path || "the code"} with that variable and push${appToo ? "; build and upload a new app version" : ""}. 3) Rotate the key at its provider — it stays in Git history, so removing it from code is not enough.`,
      { note: "Safe to do from the repo only when the code already reads the variable and the variable is set on the host." });
  if (/Hard-coded fallback for a secret|fallback-secret/.test(t))
    return g("web", `Check the variable is set on Vercel/Railway, then remove the fallback text in ${path || "the code"} (fail if missing). Push → redeploys. If the variable is not set the site would stop, so set it first.`);
  if (/Default \/ guessable password/.test(t))
    return g(appToo ? "app" : "web", `Remove the literal in ${path || "the code"}, read it from a variable, set a strong value on the host, push.`);
  if (/without security headers|helmet|without rate limiting|CORS allows any website/.test(t))
    return g("web", `Backend code change in ${path || "the server"} (helmet / express-rate-limit / CORS list). Push → Railway redeploys. The Play app keeps working because it calls the same API.`);
  if (/Secret read in frontend code|Secret exposed to the browser|public-secret/.test(t))
    return g(app ? "app" : "web", `Move the call that needs this key to the backend, remove the VITE_/NEXT_PUBLIC_ variable, rotate the key.${app ? " The app has the old key inside — a new app version is needed." : " Push → web redeploys."}`);
  if (/Vulnerable npm|npm audit|Dependabot/i.test(t)) {
    const appDir = inAppCode(path);
    return g(appDir ? "app" : "web",
      `Run npm audit fix in ${path.replace(/\/?package-lock\.json$/, "") || "the project"} (no --force), build and test, then push → ${appDir ? "build a new app version for Play" : "Vercel/Railway redeploy"}.${app && !appDir ? " The web app is fixed by the redeploy; the Play app ships the old packages until its next update." : ""}`,
      { note: "Major-version upgrades can break the build — only patch/minor updates are applied without asking." });
  }
  if (/^Weak |weak-secret|weak-admin/.test(t))
    return g("settings", `Generate a long random value and replace the variable on Vercel/Railway; the service restarts.${/JWT|SESSION|SECRET/i.test(t) ? " Everyone is signed out once." : ""}`);
  if (/allows every website|cors:/.test(t)) return g("settings", "Set the variable to your own domains instead of *. Test login from the site afterwards.");
  if (/switched on in production|debug:|NODE_ENV/.test(t)) return g("settings", "Change the variable on Railway/Vercel (NODE_ENV=production / debug off); the service restarts.", { safe: true });
  if (/Same secret reused/.test(t)) return g("settings", "Give each product its own new value on its host. Users of the changed product may need to sign in again.");
  if (/last deploy|deploy failed/.test(t)) return g("check", "Open the deployment log on Vercel/Railway; fix the error in code or variables and redeploy.");
  if (/Crash rate|ANR rate|play:/.test(t)) return g("app", "Play Console → Android vitals: find the top crash / ANR, fix it in the app code, release a new version.");
  return g("check", "Read the details below and decide; ask Claude if unsure.");
}
