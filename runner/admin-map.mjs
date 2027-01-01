// How each RTL app's own admin API is reached, read from the apps' code (1 Jan 2027). No logins and no keys here:
// those stay in the encrypted Record Book. "none" apps have no server admin. Raise V when an entry changes.
export const V = 1;
const r = (name, list, x = {}) => ({ name, list, ...x });
const crud = (name, base, x = {}) => ({ name, list: base, item: `${base}/:id`, save: "PUT", del: true, add: base, ...x });
const login = (base, loginPath, x = {}) => ({ base, auth: "login", loginPath, userField: "email", passField: "password", tokenField: "token", ...x });
const keyed = (base, x = {}) => ({ base, auth: "token", tokenHeader: "x-rtl-admin-key", ...x });

export const ADMIN_MAP = [
  { repo: "net360-preparation", names: ["net360", "net360preparation"], v: 3, keyAt: { railway: "net360-preparation-production-3682.up.railway.app" }, adminApi: keyed("https://net360-preparation-production-3682.up.railway.app", { headers: { "x-net360-client-platform": "admin-web" }, resources: [
    r("Overview", "/api/admin/overview"), r("Students", "/api/admin/users/all", { item: "/api/admin/users/:id", del: true }), r("Subscriptions", "/api/admin/subscriptions/users"), r("Paid services", "/api/admin/paid-services/users"),
    r("Videos", "/api/admin/videos", { item: "/api/admin/videos/:id", save: "PATCH", del: true }), r("Questions sent in", "/api/admin/question-submissions"), r("MCQs", "/api/admin/mcqs"),
    r("Support chats", "/api/admin/support-chat/conversations"), r("Community reports", "/api/admin/community/reports"), r("Plans", "/api/admin/subscription-plans"), r("Promo images", "/api/admin/site-promo-images"), r("Free access", "/api/admin/global-free-access"), r("System status", "/api/admin/system-status")] }) },
  { repo: "ai-platform-for-women-empowerment", names: ["she360"], adminApi: login("https://she360-api.up.railway.app", "/api/auth/login", { resources: [
    r("Overview", "/api/admin/dashboard/overview"), r("Inquiries", "/api/admin/inquiries", { item: "/api/admin/inquiries/:id", save: "PATCH", del: true }), r("Users", "/api/admin/users", { item: "/api/admin/users/:id", save: "PATCH", del: true }),
    crud("Articles", "/api/admin/content"), crud("Videos", "/api/admin/videos"), crud("Categories", "/api/admin/categories"), r("Reports", "/api/admin/reports", { item: "/api/admin/reports/:id", save: "PATCH" }), r("Media", "/api/admin/media", { item: "/api/admin/media/:id", del: true }),
    crud("Pages", "/api/admin/site/pages"), crud("Banners", "/api/admin/site/banners"), crud("FAQs", "/api/admin/site/faqs"), r("Newsletter", "/api/admin/newsletter", { item: "/api/admin/newsletter/:id", del: true }),
    r("Notifications", "/api/admin/notifications", { item: "/api/admin/notifications/:id", del: true }), r("Site settings", "/api/admin/site/settings"), r("AI usage", "/api/admin/ai/usage"), r("Impact", "/api/admin/dashboard/impact")] }) },
  { repo: "shopwalk360", names: ["shopwalk360"], adminApi: login("https://shopwalk360-production.up.railway.app", "/api/auth/login", { resources: [
    r("Overview", "/api/admin/overview"), crud("Products", "/api/admin/products"), r("Orders", "/api/admin/orders", { item: "/api/admin/orders/:id/status", save: "PUT" }), r("Customers", "/api/admin/customers"), r("Inquiries", "/api/admin/inquiries"),
    r("Sell offers", "/api/admin/sell-offers", { item: "/api/admin/sell-offers/:id", save: "PATCH", del: true }), r("Inventory", "/api/admin/inventory"), crud("Suppliers", "/api/admin/suppliers", { del: false }), crud("Coupons", "/api/admin/coupons"),
    r("Financials", "/api/admin/financials"), crud("Store promos", "/api/admin/store3d/promos"), crud("Music", "/api/admin/music"), r("Settings", "/api/admin/settings")] }) },
  { repo: "gameforge360", names: ["freearcadehub", "gameforge360"], adminApi: login("https://www.freearcadehub.com", "/api/admin/login", { resources: [
    r("Dashboard", "/api/admin/dashboard"), crud("Games", "/api/admin/games", { upload: { path: "/api/admin/upload", field: "file" } }), r("Messages", "/api/admin/messages", { item: "/api/admin/messages/:id", del: true }), r("Settings", "/api/admin/settings"), r("Health", "/api/admin/health")] }) },
  { repo: "match360", names: ["match360"], adminApi: login("https://match360-production.up.railway.app", "/api/admin/login", { resources: [
    r("Stats", "/api/admin/stats"), r("Users", "/api/admin/users", { item: "/api/admin/users/:id", save: "PATCH", del: true }), r("Reports", "/api/admin/reports", { item: "/api/admin/reports/:id", save: "PATCH" }), r("Verifications", "/api/admin/verifications"), r("Payments", "/api/admin/payments"), r("Settings", "/api/admin/settings"), r("Audit", "/api/admin/audit")] }) },
  { repo: "find-help", names: ["nearby", "findhelp", "qareeb"], adminApi: login("https://find-help-production.up.railway.app", "/api/auth/login", { resources: [
    r("Stats", "/api/admin/stats"), r("Businesses", "/api/admin/businesses", { item: "/api/admin/businesses/:id", save: "PATCH", del: true }), r("Users", "/api/admin/users", { item: "/api/admin/users/:id", save: "PATCH", del: true }), r("Requests", "/api/admin/requests", { item: "/api/admin/requests/:id", save: "PATCH", del: true }), r("Reports", "/api/admin/reports"), r("Settings", "/api/admin/settings")] }) },
  { repo: "spendly", names: ["spendly"], adminApi: login("https://spendly-production-7edbe69a.up.railway.app", "/admin/login", { resources: [
    r("Stats", "/admin/stats"), r("Users", "/admin/users", { item: "/admin/users/:id", save: "PATCH", del: true }), r("App settings", "/admin/app"), r("Mail", "/admin/mail"), r("AI keys", "/admin/ai", { item: "/admin/ai/keys/:id", save: "PATCH", del: true })] }) },
  { repo: "job-radar-pk", names: ["jobradarpk", "jobradar"], adminApi: login("https://job-radar-pk-production.up.railway.app", "/api/auth/login", { resources: [
    r("Overview", "/api/admin/overview"), r("Users", "/api/admin/users", { item: "/api/admin/users/:id", save: "PATCH", del: true }), r("Payments", "/api/admin/payments"), r("Job sources", "/api/admin/sources"), r("Searches", "/api/admin/searches"), r("AI status", "/api/admin/ai/status"), r("Settings", "/api/admin/settings"), r("Audit", "/api/admin/audit")] }) },
  { repo: "deen360", names: ["deen360"], adminApi: login("https://deen360-production.up.railway.app", "/api/auth/admin", { resources: [
    r("Stats", "/api/admin/stats"), r("Users", "/api/admin/users", { item: "/api/admin/users/:id", save: "PATCH", del: true }), r("Mosques", "/api/admin/mosques", { item: "/api/admin/mosques/:id", save: "PATCH", del: true }), r("Mosque claims", "/api/admin/claims"), r("Time suggestions", "/api/admin/time-suggestions"),
    r("Announcements", "/api/admin/announcements", { item: "/api/admin/announcements/:id", del: true }), crud("Duas", "/api/admin/duas"), r("Reports", "/api/admin/reports", { item: "/api/admin/reports/:id", save: "PATCH" }), r("Khatams", "/api/admin/khatams", { item: "/api/admin/khatams/:code", idField: "code", del: true }), r("Settings", "/api/admin/settings"), r("Audit", "/api/admin/audit")] }) },
  { repo: "solution360", names: ["solution360", "sustainablesolution360", "rtlwebsite", "companywebsite"], adminApi: login("https://solution360-production.up.railway.app", "/api/admin/login", { resources: [
    r("Website sections", "/api/admin/content", { itemsField: "items", item: "/api/admin/content/:key", idField: "key", save: "PUT" }), r("Media", "/api/admin/media", { item: "/api/admin/media/:id", del: true, upload: { path: "/api/admin/media", field: "file" } }), r("Changes made", "/api/admin/audit")] }) },
  { repo: "rwh-planner", names: ["rwhplanner", "rainwaterharvestingplanner"], adminApi: login("https://rwh-planner-production.up.railway.app", "/api/admin/login", { resources: [
    r("Videos", "/api/admin/videos", { itemsField: "videos", item: "/api/admin/videos/:id", del: true }), r("Rates", "/api/admin/rates"), r("App settings", "/api/admin/app-config")] }) },
  { repo: "social-media-tracker-and-business-growth", names: ["growthdesk", "socialmediatracker", "socialmediatrackerandbusinessgrowth"], v: 2, keyAt: { railway: "social-media-tracker-and-business-growth-production.up.railway.app" }, adminApi: keyed("https://social-media-tracker-and-business-growth-production.up.railway.app", { resources: [
    r("Team", "/api/users", { item: "/api/users/:id", save: "PATCH" }), crud("Products", "/api/products"), r("Tasks", "/api/tasks/all"), r("Social accounts", "/api/accounts", { item: "/api/accounts/:id", save: "PUT", del: true }), crud("Announcements", "/api/team/announcements")] }) },
  { repo: "digital-performance-360", names: ["digitalperformance360", "dp360"], adminApi: login("https://digital-performance-360-production.up.railway.app", "/api/auth/login", { tokenField: "none", csrfField: "data.csrfToken", resources: [
    r("Overview", "/api/overview"), r("Websites", "/api/websites"), r("Android apps", "/api/android-apps", { item: "/api/android-apps/:id", save: "PATCH" }), r("Play Console apps", "/api/play-console/apps"), r("AdMob apps", "/api/admob/apps"), r("Daily reports", "/api/reports/daily")] }) },
  { repo: "lost-and-found", names: ["foundback", "lostandfound", "wapsi"], v: 2, keyAt: { railway: "lost-and-found-production-01a31278.up.railway.app" }, adminApi: keyed("https://lost-and-found-production-01a31278.up.railway.app", { resources: [
    r("Dashboard", "/api/admin/dashboard"), r("Users", "/api/admin/users"), r("Claims", "/api/admin/claims"), r("Reports", "/api/admin/reports"), r("Photos to check", "/api/admin/photos"), r("Identity checks", "/api/admin/identity"), r("Countries", "/api/admin/countries"), r("Moderators", "/api/admin/moderators"), r("Settings", "/api/admin/settings"), r("Audit", "/api/admin/audit")] }) },
  // These sign in only with an emailed code or Google, so a saved password can't open them. Their servers accept an admin
  // key instead (only its SHA-256 is on the server, ADMIN_API_KEY_SHA256). The runner makes the key, keeps it in the
  // encrypted book and sets the hash at the host. One app at a time: "after" waits until the other one works.
  { repo: "vaultline", names: ["vaultline"], keyAt: { railway: "vaultlineserver-production.up.railway.app" }, adminApi: { base: "https://vaultlineserver-production.up.railway.app", auth: "token", tokenHeader: "x-rtl-admin-key", resources: [
    r("Overview", "/admin/overview"), r("Users", "/admin/users", { itemsField: "users", item: "/admin/users/:id", save: "PATCH", del: true }), r("Reports", "/admin/reports", { item: "/admin/reports/:id", save: "PATCH" }), r("Groups", "/admin/groups", { item: "/admin/groups/:id", del: true }), r("Settings", "/admin/settings"), r("AI", "/admin/ai"), r("AI usage", "/admin/ai/usage")] } },
  { repo: "app-tester", names: ["testloop", "apptester"], after: "vaultline", keyAt: { vercel: "app-tester" }, adminApi: { base: "https://www.testloop.org", auth: "token", tokenHeader: "x-rtl-admin-key",
    actions: { "/api/tl/admin/users": ["user-update", "userId"], "/api/tl/admin/posts": ["post-update", "postId", "post-delete"] }, actionPath: "/api/tl/admin", resources: [
    r("Overview", "/api/tl/admin?section=overview"), r("Test posts", "/api/tl/admin?section=posts", { item: "/api/tl/admin/posts/:id", save: "PATCH", del: true }), r("Users", "/api/tl/admin?section=users", { item: "/api/tl/admin/users/:id", save: "PATCH" }),
    r("Withdrawals", "/api/tl/admin?section=withdrawals"), r("Proofs", "/api/tl/admin?section=proofs"), r("Settings", "/api/tl/admin?section=settings"), r("Managed testing", "/api/admin/managed-testing")] } },
  ...[["wisdom-quest", "wisdomquest"], ["neon-rush", "neonrush"], ["neon-drift", "neondrift"], ["ludo-royale", "ludoroyale"], ["truss-lab", "trusslab"]].map(([repo, n]) => ({ repo, names: [n], none: true })),
];
const key = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
export function mapFor(a) {
  const repo = String(a.repo || "").replace(/\.git$|\/$/g, "").split("/").pop().toLowerCase();
  return ADMIN_MAP.find((m) => repo && m.repo === repo) || ADMIN_MAP.find((m) => m.names.includes(key(a.name))) || ADMIN_MAP.find((m) => m.names.some((n) => n.length > 6 && key(a.name).startsWith(n)));
}
