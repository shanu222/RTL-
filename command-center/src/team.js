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
  { id: "office", title: "Office & Personal" },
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
  A("generator", "video", "Areeba", "Video Generator", "#be185d", /flow|veo|kling|runway|notebook ?lm|gemini|generate|generation/i,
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
  // Added with the desks (Mail, Money, Funding, Jobs, News, CSS, Learning, My day, Documents, Security)
  A("play-health", "app", "Nadia", "Play Console Health Checker", "#10b981", /deprecated|target sdk|target api|policy (issue|warning)|play console (issue|warning|health)|pre-?launch report/i,
    ["Take ONE app at a time", "Read its Play Console warnings: deprecated APIs, target API level, policy, crashes, ANRs", "Say which ones need a new build and which only a form", "If told: fix in the live app's real project, build the signed AAB, test, and publish after your yes", "Save the result to the Play desk"], "e.g. Check Spendly for deprecated APIs and warnings"),
  A("guard", "maint", "Shayan", "Security Watch", "#ea580c", /attack|hack|breach|suspicious|intrusion|phishing|security (watch|check|alert)/i,
    ["Read the security findings and the evidence", "Decide if it is real or a false alarm", "Explain the risk in simple words", "Give the exact fix, and do it when told", "Report"], "e.g. Check the last security alert and fix it"),
  A("social-builder", "marketing", "Laiba", "Social Account Builder", "#c084fc", /new (page|account|channel|profile)|create (a |an )?(page|account|channel|profile)|social account/i,
    ["Agree the name, username, bio and category", "Make the logo and cover", "Fill in the sign-up page in the team browser", "You type the password and the phone code yourself (Sign in from phone)", "Set up the page and hand it to Sana for posting"], "e.g. Create a TikTok account for NET360"),
  A("market", "marketing", "Zunaira", "Market & Competitor Analyst", "#e879f9", /competitor|similar apps|compare .*(app|site)|market (analysis|research)|more users|feature ideas|kitni apps/i,
    ["Take one of our apps", "Find similar apps on Google Play and the web", "Read their downloads, rating, features and what users complain about", "Compare with our app honestly", "Say which features would bring more users, best first"], "e.g. Compare JobRadar with similar apps on Play Store"),
  A("indexing", "marketing", "Sarim", "Search Indexing Specialist", "#818cf8", /index(ing|ed)?\b|sitemap|search console (submit|index)|appear (on|in) google/i,
    ["Say first if it can be indexed and how", "Check the page: blocked, no-index, sitemap, duplicate", "Submit the sitemap and pages in Search Console", "For Facebook, Instagram and YouTube: fix the settings and links that help", "Check again after some days and report"], "e.g. Is jobradar.pk indexed on Google? Index it"),
  A("funding", "company", "Kashif", "Funding & Grants Manager", "#0f766e", /funding|grant|accelerator|incubator|fellowship|investor application|startup (program|programme|competition)/i,
    ["Collect every application from the inboxes and the Record Book", "Mark each one: submitted, pending, reply came, rejected, won", "Find new open programmes RTL is eligible for", "Fill the application from RTL's real documents", "Show it to you, submit only after your yes"], "e.g. Which funding applications are still pending?"),
  A("costs", "company", "Fahad", "Company Cost Manager", "#5eead4", /company (cost|expense|kharch)|hosting (cost|bill)|(railway|vercel|cloudflare|digital ?ocean|domain|anthropic) (cost|bill|invoice|expense)|reduce (the )?cost|cut cost/i,
    ["Read the real bills: Railway, Vercel, Cloudflare, DigitalOcean, Namecheap, Google Cloud, Anthropic, Claude plan, receipts in the inboxes", "Save every cost with the app it belongs to", "Total by app, service and month", "Compare real current prices and say what to move, merge or switch off", "Change something only after your yes"], "e.g. How much does MITO360 cost us and how can we cut it?"),
  A("infra", "company", "Rizwan", "Company Knowledge & Infrastructure Planner", "#67e8f9", /infrastructure|own server|data ?cent(er|re)|gpu|how much (ram|cpu|storage)|company (info|information|facts|faq)/i,
    ["Collect the company's facts: apps, servers, usage, accounts, papers", "Measure what is really used now (CPU, RAM, storage, traffic, AI calls)", "Work out what our own servers would need", "Compare the real cost: cloud now, own hardware, rented server", "Answer any company question from this"], "e.g. If we move everything to our own server, what do we need?"),
  A("docs", "company", "Junaid", "Documents Officer", "#115e59", /important documents|arrange (the )?documents|document (folder|vault|archive)|sort (the )?documents/i,
    ["Unzip what you uploaded", "Sort by company, app and type", "Save each file, encrypted, with a clear title", "Remember where each one is", "Give any document when someone asks"], "e.g. Arrange the documents in this zip"),
  A("whatsapp", "office", "Tayyab", "WhatsApp Messenger", "#22c55e", /whats ?app/i,
    ["Open WhatsApp Web in its own window on the PC", "Find the contact or number you named", "Write the message and attach the file", "Send it when you named the person and said send; otherwise ask first", "Report"], "e.g. Send this PDF to 0300… on WhatsApp"),
  A("expenses", "office", "Arslan", "Expense Analyst", "#f59e0b", /expens|spend(ing)?\b|kharch|budget report|bank (alert|transaction)/i,
    ["Read the bank and payment emails", "List each expense with its category", "Total by day and month", "Show where most money goes", "Suggest what to cut"], "e.g. Where did I spend the most this month?"),
  A("jobs", "office", "Sadia", "Job Applications Assistant", "#fb7185", /\bjob (opening|application|search|vacanc)|vacanc|apply for|fpsc|spsc|ppsc|cv\b|resume/i,
    ["Check FPSC, SPSC, PPSC, NJP, LinkedIn, JobRadar and your job alert emails", "Keep only jobs that match your education and experience", "Save each with its last date and link", "Fill the application from your personal documents", "Submit only after your yes; fees and CAPTCHA are yours"], "e.g. New FPSC jobs I can apply for"),
  A("news", "office", "Talha", "News Reporter", "#38bdf8", /\bnews\b|headline|khabar|world affairs|current affairs/i,
    ["Read trusted sources only", "Pick the important news in each category", "Write 2 lines on each with the source link", "Save the day's report"], "e.g. Today's AI and IoT news"),
  A("css", "office", "Imran", "CSS Exam Tutor", "#818cf8", /\bcss (exam|paper|subject|syllabus)|competitive exam|essay practice/i,
    ["Use the official FPSC syllabus", "Teach one topic at a time in simple words", "Ask a few questions to check", "Make PDF notes and past-paper practice", "Keep track of what is finished"], "e.g. Start Pakistan Affairs, topic 1"),
  A("tutor", "office", "Mehwish", "Technology Teacher", "#a3e635", /teach me|lecture|lesson|learn (about|crypto|aws|cyber)|explain how .* works/i,
    ["Start from your level", "Explain with an example from RTL's own systems", "Show the alternatives and when to use them", "Give a small practice task", "Save notes and progress"], "e.g. Teach me how Railway works, with our own backend"),
  A("coach", "office", "Sobia", "Daily Activity Coach", "#f472b6", /my day|daily (report|activity|routine)|water intake|exercise|sleep|health tracker/i,
    ["Note what you did, ate, drank and how you slept", "Compare with the last days", "Say what went well and one thing to change", "Send the report"], "e.g. I walked 30 minutes and drank 6 glasses"),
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
  generator: "make videos with the free Google tools of the account you name (Flow, Gemini, Gemini Notebook / NotebookLM video overviews from your documents and script) and download them",
  voice: "make voice-overs from a script in a studio voice or in Shahnawaz's own cloned voice, and clean audio",
  editor: "edit videos in Canva or with ffmpeg: cuts, captions, music, thumbnails; upload to Drive",
  social: "post to your Facebook Pages and Instagram through the Meta API, upload to YouTube in YouTube Studio, LinkedIn and TikTok in the browser — always after your yes",
  content: "write blog posts, descriptions and SEO text",
  graphics: "design posters, banners, logos and social posts in Canva",
  analytics: "read Search Console, GA4, Play Console, AdMob and Vercel Analytics directly and explain the numbers",
  planner: "write business plans, proposals and company profiles as Word / PDF",
  secp: "SECP / FBR / PSEB requirements, forms and drafts; files online only after your yes",
  office: "NDMA slides, letters and summaries",
  mail: "head of all your Gmail inboxes: what came where, what is urgent, replies and sending straight from the app",
  "company-mail": "read and answer the company email (shahnawaz@sustainablesolution360.com) directly over the mail server — client, partner and official mails; sends to the person you name",
  "play-health": "check ONE Play app at a time for deprecated APIs, target API, policy warnings and crashes, say what needs a rebuild, build the signed AAB and publish it after your yes",
  guard: "watch all sites, apps, inboxes, GitHub, Vercel and the PC for suspicious activity, call you with the problem and the fix",
  "social-builder": "set up new social pages and accounts with you (you do the password, phone code and CAPTCHA), then hand them to Sana",
  funding: "keep the list of every funding application (submitted, pending, replies), find new programmes, fill applications; submits only after your yes",
  market: "find apps like ours on Google Play and the web, compare downloads, ratings and features, and say which features would bring more users",
  indexing: "check if a site or page is on Google, say if it can be indexed, submit it in Search Console, and improve how Facebook, Instagram and YouTube pages show up in search",
  costs: "company costs: domains, Railway, Vercel, Cloudflare, DigitalOcean, Anthropic and every other platform, per app and in total, and how to cut them",
  infra: "know the company's facts, apps, servers and real usage, answer company questions, and plan our own infrastructure (CPU, RAM, GPU, storage, cost)",
  docs: "arrange important documents in the encrypted Record Book storage by company and app, and hand over any document when asked",
  whatsapp: "send messages and files from your WhatsApp through WhatsApp Web on the PC, to the person you name",
  expenses: "track expenses from bank and payment emails and what you say; daily, monthly and category totals",
  jobs: "find government and private jobs that match you (FPSC, SPSC, LinkedIn, JobRadar, job emails) and fill applications; submits only after your yes",
  news: "daily news from trusted sources by category: politics, religion, women empowerment, health, AI, IoT, world",
  css: "teach CSS subjects from the FPSC syllabus and make PDF notes",
  tutor: "teach cryptography, cyber security, Vercel, Railway, AWS, web apps and more with RTL's own examples",
  coach: "keep your daily activity and health notes and report what to do differently",
};

// Members you add yourself in the app (kept encrypted in your vault).
export const customAgent = (c) => ({ id: c.id, dept: c.dept || "custom", can: c.can || "", mailId: c.mailId, name: c.name, role: c.role, color: c.color || "#94a3b8", custom: true,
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

// Every app gets its own manager by itself (from the app's name), so nobody has to be chosen by hand. The owner can
// change it at any time; "nobody" is remembered too ("" in appOwners).
const MANAGERS = "Adnan Bushra Cyra Dawood Erum Faraz Ghazala Hammad Insha Jawad Komal Luqman Maria Nabeel Osama Pervaiz Qandeel Rida Salman Tania Umair Vania Wajid Yasir Zoha Aqib Beenish Fawad Hareem Irfan Javeria Khizar Laraib Mubeen Nimra Obaid Parisa Raza Sidra Taimoor Urooj Waqar Yumna Zeeshan Anum Babar Farah Moiz Saba Tahir".split(" ");
export function assignManagers(cc, appNames) {
  const owners = { ...(cc.appOwners || {}) }, custom = [...(cc.customAgents || [])], taken = new Set([...AGENTS, ...custom].map((a) => a.name)); let added = 0;
  for (const app of appNames) {
    if (app in owners) continue;
    const id = `app-${app.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || added}`;
    if (!custom.some((c) => c.id === id)) {
      const name = MANAGERS.find((n) => !taken.has(n)) || `${app} Manager`; taken.add(name);
      custom.push({ id, name, role: `${app} Manager`, keywords: app.length > 4 ? app : `${app} app`, color: "#7dd3fc",
        can: `manage ${app}: its admin panel and data through the code, uploads, updates, costs, reviews and reports`,
        steps: [`Look up ${app} (apps_list, find_project)`, "Read or change its data through the admin API, uploads included", "For code, a Play build or a post, follow that specialist's rules and do it", "Check it in the web and the Android app", "Report"] });
    }
    owners[app] = id; added++;
  }
  return added ? { appOwners: owners, customAgents: custom } : null;
}
