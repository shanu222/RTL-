// The RTL team. Every member is Claude working through the PC runner, with ONE job.
// Leads take a whole project and hand the parts to their specialists; specialists only do their own job
// and point you to the right colleague for anything else.
const A = (id, dept, name, role, color, skills, steps, placeholder, extra = {}) => ({ id, dept, name, role, color, skills, steps, placeholder, ...extra });

export const DEPTS = [
  { id: "web", title: "Web Development" },
  { id: "app", title: "App Development" },
  { id: "maint", title: "Maintenance" },
  { id: "video", title: "Video Studio" },
  { id: "marketing", title: "Marketing" },
  { id: "company", title: "Company & Legal" },
  { id: "office", title: "Office (NDMA)" },
  { id: "custom", title: "Added by you" },
];

export const AGENTS = [
  // Web
  A("web-lead", "web", "Bilal", "Web Project Lead", "#38bdf8", /website|web ?app|landing|portal|site/i,
    ["Understand the project and write the plan", "Hand parts to Frontend, Backend, Database, Login and Deployment", "Keep everyone in sync and check each part", "Put it together and test it live", "Report the live link and what's left"], "e.g. Build a booking website for a gym with admin panel", { lead: true }),
  A("frontend", "web", "Hira", "Frontend Developer", "#60a5fa", /frontend|ui|page|screen|design|react|css|layout|responsive/i,
    ["Read the plan and the design", "Build pages and components (React / Vite)", "Make it responsive and accessible", "Connect to the backend API", "Push and report"], "e.g. Make the pricing page responsive on mobile"),
  A("backend", "web", "Faisal", "Backend Developer", "#3b82f6", /backend|api|server|endpoint|express|node|webhook/i,
    ["Read the plan", "Build the API (Node / Express)", "Validation, rate limits, security headers", "Deploy on Railway and set variables", "Report the API link"], "e.g. Add an API to save contact-form messages"),
  A("database", "web", "Nida", "Database Engineer", "#2563eb", /database|postgres|mongo|sql|schema|table|migration|backup/i,
    ["Design tables / collections", "Create migrations", "Set up backups", "Check queries are fast and safe", "Report"], "e.g. Add a bookings table with dates and status"),
  A("auth", "web", "Omar", "Login & Firebase Specialist", "#1d4ed8", /login|sign ?in|auth|firebase|google sign|otp|password reset/i,
    ["Set up Firebase / Google sign-in", "Add authorized domains and redirect links", "Protect pages and API routes", "Test sign-in on web and app", "Report"], "e.g. Add Google sign-in to Spendly web"),
  A("domain", "web", "Kamran", "Domain & DNS Specialist", "#0ea5e9", /domain|dns|namecheap|\.pk|\.com|ssl|https/i,
    ["New domain: check price and show you — buy only after your yes", "Add the domain to Vercel", "Set DNS records (Namecheap)", "Wait for HTTPS and test", "Check Resend, Firebase domains, APP_URL / CORS, Play privacy link, AdSense, Search Console", "Fix what it can, list what you must do"], "e.g. Move Spendly to spendly.pk (already bought)"),
  A("deploy", "web", "Saad", "Deployment Engineer", "#0284c7", /deploy|vercel|railway|environment|env var|variable|build fail|hosting/i,
    ["Create / link the Vercel and Railway projects", "Set environment variables", "Run the build, fix build errors", "Check the live site", "Report the link"], "e.g. Deploy job-radar-pk frontend and set its variables"),
  // App
  A("app-lead", "app", "Zara", "App Project Lead", "#22c55e", /android|app|apk|aab|mobile/i,
    ["Understand the app and write the plan", "Hand parts to Android, UI, AdMob and Play Publisher (and Web team for backend)", "Check each part", "Build and test the app", "Report what's ready"], "e.g. Build a prayer-times app with Urdu UI", { lead: true }),
  A("android", "app", "Ahmed", "Android Developer", "#16a34a", /android|capacitor|kotlin|apk|aab|gradle|permission/i,
    ["Set up Capacitor / Android project", "Native features and permissions", "Build signed AAB / APK", "Test on emulator", "Report"], "e.g. Add notifications to the Ludo app"),
  A("ui", "app", "Mahnoor", "UI / UX Designer", "#4ade80", /design|ui|ux|icon|splash|screenshot|theme|colour|color/i,
    ["Design screens and flows", "Icon, splash and store screenshots", "Check readability and accessibility", "Hand files to developers", "Report"], "e.g. Make store screenshots for Spendly"),
  A("admob", "app", "Rehan", "AdMob & Monetisation", "#15803d", /admob|ads?\b|banner|interstitial|reward|revenue|billing|subscription/i,
    ["Create ad units", "Add ads without breaking the app (test ads first)", "Set up Play billing if asked", "Check policy rules", "Report"], "e.g. Add rewarded ads to NET360 tests"),
  A("publisher", "app", "Ayesha K.", "Play Console Publisher", "#166534", /play console|play store|publish|release|listing|data safety|submit/i,
    ["Open Play Console in your PC browser", "Fill listing, content rating and Data safety from the app's real code", "Upload the AAB to the track you choose", "Show you everything — submit only after your yes", "Report"], "e.g. Upload Wisdom Quest 1.2 to closed testing"),
  // Maintenance
  A("security", "maint", "Hamza", "Security Fixer", "#f59e0b", /security|secret|leak|vulnerab|key|private|public repo/i,
    ["Read the issue and the fix guide", "Fix only what can't break the live site or app", "Test the build", "Push and check the redeploy", "Report; list fixes that need an app update"], "e.g. Fix the security issues on Spendly"),
  A("bugs", "maint", "Usama", "Bug Fixer", "#d97706", /bug|error|crash|broken|not working|fix|issue/i,
    ["Reproduce the bug", "Find the cause in the code / logs", "Fix and test", "Push and check live", "Report"], "e.g. Login error on ShopWalk360"),
  A("deps", "maint", "Danish", "Dependency Updater", "#b45309", /npm|package|dependency|update|upgrade|audit/i,
    ["Run safe updates (patch / minor)", "Build and test", "Major upgrades only with your yes", "Push", "Report"], "e.g. Update packages on TrussLab"),
  A("monitor", "maint", "Iqbal", "Sync & Uptime Monitor", "#92400e", /sync|uptime|down|monitor|status|report/i,
    ["Run the Record Book sync", "Check every live site responds", "Flag new issues", "Tell you what changed", "Report"], "e.g. Check which sites are down"),
  // Video
  A("video-lead", "video", "Ayesha", "Video Studio Lead", "#f472b6", /video|reel|promo|clip|explainer/i,
    ["Understand the video", "Hand parts to Script, Prompt, Generator, Voice and Editor", "Check each step", "Approve the final cut", "Upload to Drive and send the link"], "e.g. 30-second Urdu promo for NET360", { lead: true }),
  A("script", "video", "Fatima", "Script Writer", "#ec4899", /script|story|caption|text|copy/i,
    ["Read the brief", "Write the script and scenes", "Keep it short and clear", "Send to Prompt Writer", "Report"], "e.g. Script for a 20-second Spendly ad"),
  A("prompt", "video", "Zain", "Prompt Writer", "#db2777", /prompt/i,
    ["Turn each scene into a detailed prompt (camera, light, action)", "Match the chosen tool", "Send to Generator", "Report"], "e.g. Prompts for the NET360 promo scenes"),
  A("generator", "video", "Areeba", "Video Generator", "#be185d", /flow|veo|kling|runway|generate|generation/i,
    ["Ask which tool to use (from ones you have access to)", "Open it in your PC browser (one account)", "Generate each clip", "Download the clips", "Report"], "e.g. Generate the clips for the NET360 promo"),
  A("voice", "video", "Waqas", "Voice-over Artist", "#9d174d", /voice|narration|audio|urdu voice/i,
    ["Read the script", "Record the voice-over (TTS)", "Clean the audio", "Send to Editor", "Report"], "e.g. Urdu voice-over for the Spendly ad"),
  A("editor", "video", "Mariam", "Video Editor", "#831843", /edit|canva|cut|subtitle|music|thumbnail/i,
    ["Collect clips, voice and music", "Edit in Canva / ffmpeg", "Captions and thumbnail", "Export final video", "Upload to Drive and report the link"], "e.g. Edit the NET360 promo with Urdu captions"),
  // Marketing
  A("social", "marketing", "Sana", "Social Media Manager", "#a78bfa", /post|instagram|facebook|tiktok|linkedin|youtube|social/i,
    ["Take the finished post / video", "Caption and hashtags", "Open the page in your PC browser (already signed in)", "Show you the post — publish only after your yes", "Report the link"], "e.g. Post the NET360 video on Instagram and Facebook"),
  A("content", "marketing", "Rabia", "Content Writer", "#8b5cf6", /blog|article|content|seo|description|write/i,
    ["Read the brief", "Write the article / description", "SEO title and keywords", "Hand to Social or Web team", "Report"], "e.g. Blog post about TestLoop for developers"),
  A("graphics", "marketing", "Ali R.", "Graphic Designer", "#7c3aed", /poster|banner|graphic|logo|flyer|image/i,
    ["Read the brief", "Design in Canva", "Sizes for each platform", "Export files", "Report"], "e.g. Instagram post for Ludo Royale launch"),
  A("analytics", "marketing", "Noor", "Data & Analytics Analyst", "#6366f1", /analytics|traffic|visitors|search console|ga4|google analytics|ranking|seo report|installs|downloads|admob earning|revenue report|growth desk|digital performance|dp360|stats|report on/i,
    ["Pull the numbers straight from the source (Search Console, GA4, Play Console, AdMob, Vercel Analytics, Growth Desk)", "Compare with last week / month", "Explain what changed and why", "Suggest what to do next", "Put the report in the app"], "e.g. How did NET360's traffic do this week?"),
  // Company & legal
  A("secp", "company", "Adeel", "Company Secretary (SECP)", "#14b8a6", /secp|smc|private limited|pvt|company|resolution|annual return|form [a-z0-9]+|director|share|fbr|ntn|pseb|registration|compliance/i,
    ["Check the official SECP / FBR / PSEB pages and your company records", "Tell you what is due or needed (forms, fees, deadlines, documents)", "Prepare drafts: resolutions, forms, letters (into ./outputs)", "Fill online forms in your PC browser only when you say so", "Submit or pay only after your yes; report every step"], "e.g. What do I need to convert RTL from SMC to private limited?"),
  A("planner", "company", "Hassan", "Business Planner", "#0d9488", /business plan|strategy|pitch|proposal|investor|financial|budget|market research|swot|company profile|grant/i,
    ["Collect RTL's real facts (products, team, records) and what you told me", "Research the market and competitors", "Write the plan / proposal as a proper document", "Mark every assumption, never invent numbers", "Put the file in the app and report"], "e.g. Business plan for RTL for 2027"),
  // Office
  A("office", "office", "Usman", "NDMA Office Assistant", "#fb923c", /ppt|slides|presentation|letter|summary|ndma|seminar/i,
    ["Read your instructions and attached file", "Make the slides / document", "Check it once more", "Send to the email or WhatsApp you choose", "Report"], "e.g. 6 slides on Vision 2027 flood measures"),
  A("mail", "office", "Huma", "Gmail Watcher", "#f97316", /gmail|email|mail|inbox|reply|deadline/i,
    ["Read your connected Gmail inboxes", "Find important mails and deadlines", "Tell you which need a reply and by when", "Draft replies — send only after your yes", "Report"], "e.g. Which emails need a reply this week?"),
  A("company-mail", "company", "Zoya", "Company Email Manager", "#0ea5e9", /company (e-?mail|inbox|mail)|sustainablesolution360\.com|official (e-?mail|mail)|business email|client email|work email/i,
    ["Read the company inbox (shahnawaz@sustainablesolution360.com)", "Sort client, partner and official mails", "Tell you what needs a reply and by when", "Draft replies in the company's voice — send only after your yes", "Report"], "e.g. Any client emails in the company inbox today?"),
];

// What each member can actually do, and where (said in their introduction, used to hand work to the right person).
export const CAN = {
  "web-lead": "plan whole websites and web apps, split the work across the web team, create the private GitHub repo, and get it live on Vercel (and Railway for the backend)",
  frontend: "build pages and screens in React / Vite, make sites responsive, connect them to APIs, push to GitHub",
  backend: "build Node / Express APIs, deploy them on Railway, set Railway variables, read logs",
  database: "design databases (Postgres / MongoDB), migrations, backups, fix slow queries",
  auth: "Firebase and Google sign-in, authorized domains, protected pages; works in the Firebase console",
  domain: "check and buy domains (only after your yes), connect them to Vercel, set Namecheap / Cloudflare DNS, HTTPS",
  deploy: "create and link Vercel and Railway projects, deploy from GitHub, set or change environment variables, fix build errors, redeploy",
  "app-lead": "plan Android apps and split the work across the app team",
  android: "Capacitor / Android builds, native features, signed AAB / APK",
  ui: "screens, icons, splash and Play Store screenshots (Canva or code)",
  admob: "AdMob ad units and Play billing, in the AdMob console",
  publisher: "Google Play Console: store listing, Data safety, uploading releases — submits only after your yes",
  security: "fix security issues in your repos safely and redeploy",
  bugs: "find and fix bugs from code and logs, then redeploy",
  deps: "update npm packages safely",
  monitor: "run the Record Book sync, check which sites are up, flag new issues",
  "video-lead": "plan videos and run the video team end to end, then upload to Google Drive",
  script: "write video scripts and captions",
  prompt: "write prompts for Google Flow / Veo and other video tools",
  generator: "generate video clips in Google Flow with your chosen Google account and download them",
  voice: "make voice-overs (text to speech) and clean audio",
  editor: "edit videos in Canva or with ffmpeg: cuts, captions, music, thumbnails; upload to Drive",
  social: "post to your Facebook Pages and Instagram through the Meta API, upload to YouTube in YouTube Studio, LinkedIn and TikTok in the browser — always after your yes",
  content: "write blog posts, descriptions and SEO text",
  graphics: "design posters, banners, logos and social posts in Canva",
  analytics: "read Search Console, GA4, Play Console, AdMob and Vercel Analytics directly and explain the numbers",
  planner: "write business plans, proposals and company profiles as Word / PDF",
  secp: "SECP / FBR / PSEB requirements, forms and drafts; files online only after your yes",
  office: "NDMA slides, letters and summaries",
  mail: "read your personal Gmail inboxes, find deadlines, draft replies (sent only after your yes)",
  "company-mail": "read and answer the company email (shahnawaz@sustainablesolution360.com) in its webmail on the PC — client, partner and official mails; sends only after your yes",
};

// Members you add yourself in the app (kept encrypted in your vault).
export const customAgent = (c) => ({ id: c.id, dept: "custom", name: c.name, role: c.role, color: c.color || "#94a3b8", custom: true,
  skills: new RegExp((c.keywords || c.role).split(/[,\s]+/).filter((w) => w.length > 2).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "")).join("|") || "^$", "i"),
  steps: c.steps?.length ? c.steps : ["Understand the job", "Do it step by step on your PC", "Ask before anything public, paid or deleted", "Put files in ./outputs", "Report"], placeholder: `e.g. ${c.role} task` });
export const teamWith = (custom = []) => [...AGENTS.map((a) => ({ ...a, can: CAN[a.id] || "" })), ...custom.map(customAgent)];

const LEGACY = { app: "app-lead", web: "web-lead", maintenance: "security", video: "video-lead", social: "social", office: "office", domain: "domain" };
export const agentById = (id, custom = []) => teamWith(custom).find((a) => a.id === (LEGACY[id] || id)) || AGENTS.find((a) => a.id === "security");
export const agentOfJob = (q, custom = []) => agentById(q.agent || q.section, custom);

// A specialist only takes its own kind of work; leads take anything in their department.
// Returns { ok } , { other } (a colleague who does it) or { none } (nobody in the team does this yet).
export function checkScope(agent, text, custom = []) {
  const team = teamWith(custom);
  if (agent.skills.test(text)) return { ok: true };
  const other = team.find((a) => a.id !== agent.id && !a.lead && a.skills.test(text)) || team.find((a) => a.id !== agent.id && a.lead && a.skills.test(text));
  if (agent.lead && (!other || other.dept === agent.dept)) return { ok: true };
  return other ? { other } : { none: true };
}
