// The desks: one place per area of Shahnawaz's work. Each has a member, saved items (status, date, link, files) and
// ready-made tasks. Used by the app (Desks tab) and by the runner (schedules and the desk_save tool).
const HOW = 'Save every item with desk_save as you find it (so nothing is lost if the PC goes off) and check desk_list first so you never add the same item twice.';
export const DESKS = [
  { id: "funding", icon: "💰", title: "Funding", agent: "funding", hint: "Every application: submitted, pending, replies.",
    statuses: ["Open", "Preparing", "Submitted", "Reply came", "Won", "Rejected"],
    tasks: [
      ["Find all my past applications", `Go through all connected inboxes (mail_search on every account: "application", "grant", "accelerator", "incubator", "fellowship", "funding", "startup program", "thank you for applying") and the Record Book. For every funding / grant / accelerator application RTL made, save one item in section "funding": title (programme), org, status (Submitted / Reply came / Won / Rejected / Preparing), due or decision date, link, note with what is pending and the last email about it. ${HOW} Do not send anything.`],
      ["Find new programmes", `Search the web for funding programmes, grants, accelerators and startup credits that are open NOW and that a Pakistani single-member company working on resilience / apps can apply to. Official pages only. Save the best 5–10 in section "funding" with status Open, the deadline, the link and one line on eligibility. ${HOW}`],
    ], ask: "e.g. Apply to … / What is pending with …" },
  { id: "jobs", icon: "🎯", title: "Jobs", agent: "jobs", hint: "Government and private jobs that match you.",
    statuses: ["Open", "Preparing", "Applied", "Interview", "Closed", "Rejected"],
    tasks: [
      ["Find jobs that match me", `Read my personal documents (doc_find "personal", "cv", "degree") for my education and experience. Then check: FPSC, SPSC, PPSC, KPPSC, BPSC, the National Job Portal, LinkedIn, the job alert emails (mail_search "job") and JobRadar (apps_list / find_project "job radar", its API). Save jobs I am eligible for, still open, in section "jobs": title, org, due (last date), link, note (grade, eligibility, fee, documents needed). ${HOW} Official source link for each. Do not apply yet.`],
      ["Replies to my applications", `Look through all inboxes for replies about jobs I applied to (interviews, tests, shortlists, rejections). Update section "jobs" items and tell me what needs an answer and by when. ${HOW}`],
    ], ask: "e.g. Apply for … (paste the link)" },
  { id: "news", icon: "📰", title: "News", agent: "news", hint: "Daily report from trusted sources.",
    statuses: ["New", "Saved"],
    tasks: [["Today's news report", `Make today's news report. Categories: Pakistan politics, religion, women empowerment, health, AI, IoT and hardware, world. Use only established outlets and official sources (e.g. APP, Dawn, Geo, BBC, Reuters, AP, WHO, UN Women, official AI lab blogs). For each category: the 2 most important items of the last 24 hours, each with 2 short lines in simple words, and the source link. Say so when a category had nothing important. Keep both sides on politics, no opinions. Save ONE item in section "news" titled "News — <date>" with the whole report in its text field. Keep the work short: at most 12 searches.`]],
    ask: "e.g. Only AI and IoT news this week" },
  { id: "css", icon: "📚", title: "CSS prep", agent: "css", hint: "Subjects, lessons and PDF notes.",
    statuses: ["To do", "Learning", "Done"],
    tasks: [["Load subjects from FPSC", `Open the official FPSC website, read the current CSS rules and syllabus, and save each subject in section "css": title, org "Compulsory" or "Optional group …", note (marks, main topics), link to the official syllabus. ${HOW}`]],
    ask: "e.g. Teach me Pakistan Affairs topic 1 and make PDF notes" },
  { id: "learn", icon: "🎓", title: "Learning", agent: "tutor", hint: "Lectures with examples from RTL's own systems.",
    statuses: ["To do", "Learning", "Done"],
    seed: ["Cryptography", "Cyber security", "Vercel", "Railway", "AWS", "Web apps", "Databases", "DNS, domains and email", "Google Cloud", "AI agents"],
    tasks: [], teach: true, ask: "e.g. Teach me AWS S3 and compare it with our Cloudflare storage" },
  { id: "ndma", icon: "🏛", title: "Office work", agent: "office", hint: "Work your sir gives you: posts, slides, letters.",
    note: "Only ordinary work here. Don't put confidential or official restricted documents in it — keep those on office systems.",
    statuses: ["To do", "In progress", "Done"], tasks: [], ask: "e.g. Sir wants a post on winter fire safety by 3 pm" },
  { id: "diary", icon: "🌿", title: "My day", agent: "coach", hint: "What you did, health and the daily report.",
    statuses: ["Note", "Report"], tasks: [], diary: true, ask: "e.g. Walked 30 min, 6 glasses of water, slept 6 hours" },
  { id: "market", icon: "📊", title: "Market", agent: "market", hint: "Apps like ours, and what would bring more users.",
    statuses: ["Idea", "Doing", "Built", "Not now"], tasks: [], perApp: ["Compare with similar apps", (a) => `Compare our app "${a}" with similar apps. 1) Read what ours has: find_project, its Play listing or website, and its README. 2) On Google Play (search page and each app's page, Pakistan store) and the web, find the closest 5–8 similar apps; for each: name, link, downloads as Play shows them (a range like 100K+; Play does not publish active users, so say "downloads", never invent users), rating and number of reviews, last update, main features from its description, and the 2–3 most common complaints in its reviews. 3) A comparison table: feature by feature, ours against theirs. 4) The features we should add, best first: why it would bring users, the evidence, and the work needed. Also say how many similar apps there are in our group and where we are better. Save each feature idea with desk_save in section "market" (title "${a}: <feature>", status Idea, note why, org the app that has it) and the full report as a document in ./outputs. Do not change the app.`], ask: "e.g. Which features do other job apps have that JobRadar doesn't?" },
  { id: "index", icon: "🔎", title: "Google index", agent: "indexing", hint: "Is it on Google? Can it be? Then do it.",
    statuses: ["Indexed", "Submitted", "Not indexed", "Can't be indexed"], tasks: [], perApp: ["Check and index", (a) => `Google indexing of "${a}". FIRST tell what is possible, then do it. 1) Get its website from find_project. 2) Check with the Search Console API (service account at GOOGLE_APPLICATION_CREDENTIALS: sites.list, urlInspection.index.inspect, sitemaps.list); if the property isn't there, say so and what he must do. 3) Check robots.txt, noindex, canonical and the sitemap on the live site. 4) If it can be indexed: submit the sitemap through the API and list the pages to request by hand in Search Console (request them in the browser if signed in). Google's Indexing API is only for pages with job postings or live streams: use it only for real job pages. 5) If something in the code blocks it, say the fix; change the site only after ask_owner. Save the result with desk_save in section "index" (title the address, status Indexed / Submitted / Not indexed / Can't be indexed, note why and next step). Never promise that Google will index a page; it decides.`],
    note: "Facebook, Instagram, YouTube and LinkedIn pages are not our sites, so nobody can submit them in Search Console. The team can check if they show on Google and fix what helps: public profile, search setting, name, bio, links from our own websites.", ask: "e.g. Does our NET360 YouTube channel show on Google? What helps?" },
  { id: "company", icon: "🏢", title: "Company info", agent: "infra", hint: "Ask anything about the company; plan our own servers.",
    statuses: ["Fact", "Plan"], faq: true, tasks: [
      ["Learn the company (in the background)", `Learn Resilience Technologies Labs a part at a time and save what you learn with desk_save in section "company": one item per question, title = the question as Shahnawaz would ask it, text = a short exact answer, note = where it comes from and the date, status Fact. Cover, one group per part: 1) the company itself (registration, services, team, aims: doc_find), 2) each app and website (what it does, users, stack, hosting, repo, admin), 3) servers and usage: for every Railway service, Vercel project, Cloudflare and Google Cloud item: CPU, RAM, storage, traffic now, 4) databases: type and size, 5) AI use: which app calls which AI service, how much, and whether anything uses a GPU, 6) accounts, domains and renewal dates, 7) policies and common customer questions. Real figures from the APIs and code only; write "not known" when you can't measure it. No passwords or keys.`, { slow: true }],
      ["Plan our own infrastructure", `Plan what Resilience Technologies Labs needs to run everything on its own servers. 1) Read section "company" and cost_list, and measure what is missing: CPU, RAM, storage, traffic, database size and AI use of every app now (Railway, Vercel, Cloudflare, Google Cloud APIs). 2) Work out the need for today, for 10 times the users, and for running AI models ourselves: CPU cores, RAM, storage, backup, internet line, UPS or generator, cooling, and GPU (which model needs how much GPU memory; say plainly if no GPU is needed). 3) Compare three ways with current prices in Pakistan and official price pages: stay in the cloud, one rented server, own hardware in Islamabad. Give the buying cost, the monthly cost (electricity, internet, spare parts, a person's time) and when own hardware pays back, if ever. 4) Risks (power cuts, attacks, backups, uptime) and a step-by-step move, least risky apps first. Mark every assumption. Change nothing. Save the plan as a document in ./outputs and one item (status Plan) in section "company".`],
    ], ask: "e.g. Which apps are on Railway and how much RAM do they use?" },
  { id: "costplan", icon: "✂️", title: "Cost savings", agent: "costs", hint: "", hidden: true, statuses: ["Idea", "Done", "Not now"], tasks: [] },
  { id: "docs", icon: "🗂", title: "Documents", agent: "docs", hint: "Important papers, sorted and encrypted.",
    statuses: ["Filed"], docs: true,
    tasks: [
      ["Arrange my Google Drive (in the background)", `Arrange Shahnawaz's Google Drive, a part at a time. Account: the one he named, else the Drive account in the settings. If the Drive API works with the service account (GOOGLE_APPLICATION_CREDENTIALS, only for folders he shared with it) use it; otherwise the browser. Plan first: list the top-level files and folders, then make clear folders (Company / Apps / each app; Personal / CV, Education, Jobs; NDMA; Media; Other) and move loose files into them, about 40 files per part. Zip files: download, unzip, put the contents in the right folder and keep the zip in "Zips (originals)". Give unclear files a clear name only when you have opened them. NEVER delete anything and never change who a file is shared with. For each important document also save an item with desk_save in section "docs" (title, org = company or app, note = where it is and its link). save_progress after each folder.`, { slow: true }],
      ["Sort the files in our own storage (in the background)", `Sort the files kept in the Record Book storage (Cloudflare), a part at a time: look at doc_find("*") and find_project("*"). For every important file (certificates, contracts, CVs, tax papers, app projects) that has no item in section "docs" yet: open it, understand it, and save an item with desk_save in section "docs" with a clear title, org = company, app or "Personal", and a one-line note. For a zip: unzip it and file each paper on its own (files=[...]). About 25 files per part. Never delete. save_progress after every 5 files.`, { slow: true }],
    ], ask: "e.g. Arrange the documents in this zip" },
  { id: "play", icon: "▶️", title: "Play health", agent: "play-health", hint: "One app at a time: warnings, fixes, new AAB.",
    statuses: ["Needs a build", "Needs a form", "OK", "Published"], tasks: [], play: true, ask: "e.g. Fix the target API warning on Spendly" },
];
export const DOC_ARRANGE = `Arrange the attached files. Unzip every zip in ./inputs. Open each paper, understand what it is, and save it with desk_save in section "docs", one item per document: a clear title (e.g. "RTL incorporation certificate"), org = the company, the app, or "Personal", status "Filed", a one-line note (what it is for, its date or expiry), files = [the file]. Keep app project zips whole: put those with save_to_record_book under the app. Same document twice: file the newest, say so in its note. Never put CNIC, passport or bank numbers in titles or notes. Also use remember for what these papers tell about the company (aims, licences, dates). Report how many you filed per group and what important paper is missing.`;
export const DOC_FETCH = (what) => `Find this document for Shahnawaz and give it to him as a file: "${what}". Look in this order and stop when found: 1) doc_find and find_project (Record Book storage on Cloudflare), 2) Google Drive (the account he named, else the Drive account in the settings) and the inboxes' attachments (mail_search "has:attachment …"), 3) the work folders on this PC. If there are several versions, give the newest and say which others exist. Put the file into ./outputs with a clear name, as PDF as well if it is a Word file or he asked for PDF. If it isn't in section "docs" yet, file it there with desk_save so it is found at once next time. If you can't find it, say where you looked.`;
export const deskById = (id) => DESKS.find((d) => d.id === id);

// Daily work the runner starts by itself (Pakistan time). "code" ones cost little or nothing; the others are one job.
export const SCHEDULES = [
  { id: "news", title: "Morning news report", hour: 8, on: true, desk: "news", task: 0 },
  { id: "day", title: "My day report (evening)", hour: 22, on: true, code: true },
  { id: "jobs", title: "Look for new jobs", hour: 9, on: false, desk: "jobs", task: 0, every: 2 },
  { id: "funding", title: "Look for new funding", hour: 10, on: false, desk: "funding", task: 1, every: 7 },
];
export const scheduleOf = (cc, s) => ({ on: s.on, hour: s.hour, ...((cc.schedules || {})[s.id] || {}) });

export const EXPENSE_CATS = ["Food", "Transport", "Bills", "Shopping", "Software & hosting", "Health", "Family", "Education", "Cash withdrawal", "Transfer", "Other"];
export const MAIL_TAGS = { application: "Reply to application", job: "Job", funding: "Funding", client: "Client", security: "Security", bank: "Bank / payment", play: "Google Play", official: "Official", other: "Other", promo: "Promotion" };

// His money: what really was spent. Each row gets { count, why }: count = the part that is spending.
// Moving money between his own accounts isn't spending, one payment reported by two mails counts once, and cash he says he
// spent comes out of the cash he took from the bank.
const HOUR = 3600000, words = (t) => new Set(String(t || "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3 && !/^(bank|limited|card|payment|receipt|online|international|transfer|account|pakistan)$/.test(w)));
const shares = (a, b) => { const x = words(a.merchant); return [...words(b.merchant)].some((w) => x.has(w)); };
const mine = (e) => e.by === "me" || e.by === "rec", bankOf = (e) => String(e.bank || "").toLowerCase().replace(/[^a-z]/g, "");
export function moneyRows(list = [], off = []) {
  const rows = list.filter((e) => Number(e.amount) > 0).map((e) => ({ ...e, amount: Number(e.amount), currency: e.currency || "PKR", t: Date.parse(e.date) || 0, count: 0, why: "", kind: e.kind || (e.category === "Transfer" ? "own_transfer" : e.dir === "in" ? "income" : e.category === "Cash withdrawal" ? "cash" : "purchase") })).sort((a, b) => a.t - b.t);
  const live = rows.filter((e) => { if (e.force === false) e.why = "You took it out"; else if (e.force !== true && e.mine === false) e.why = `${e.holder || "Someone else"}'s account`; else if (e.force !== true && e.account && off.includes(e.account)) e.why = "This inbox isn't counted"; return !e.why; });
  for (const e of live) if (e.kind === "own_transfer" && e.force !== true) e.why = "Moved between your own accounts";
  // Left one account and came into another one within a day, nearly the same amount: the same money.
  for (const o of live) {
    if (o.why || o.dir === "in" || !["person", "other"].includes(o.kind) || o.force === true) continue;
    const i = live.find((x) => x.dir === "in" && x.kind !== "refund" && !x.pair && x.force !== true && x.currency === o.currency && bankOf(x) && bankOf(o) && bankOf(x) !== bankOf(o) && Math.abs(x.t - o.t) < 24 * HOUR && o.amount - x.amount >= 0 && o.amount - x.amount <= Math.max(30, o.amount * .02));
    if (i) { o.why = i.why = "Moved between your own accounts"; o.pair = i.pair = true; }
  }
  // The same payment twice: bank alert + the shop's receipt (also dollars + rupees), or his own note + the bank's mail.
  const out = live.filter((e) => !e.why && e.dir !== "in");
  for (const a of out) {
    if (a.why || a.force === true) continue;
    const b = out.find((x) => x !== a && !x.why && !a.twin && !x.twin && x.force !== true && (x.src || x.by) !== (a.src || a.by) && (x.currency === a.currency ? Math.abs(x.amount - a.amount) < .01 && Math.abs(x.t - a.t) < 36 * HOUR && (shares(a, x) || (mine(a) !== mine(x) && Math.abs(x.t - a.t) < 18 * HOUR)) : Math.abs(x.t - a.t) < 72 * HOUR && shares(a, x)));
    if (!b) continue;
    const rank = (x) => (x.currency === "PKR" ? 2 : 0) + (mine(x) ? 0 : 1), drop = rank(a) >= rank(b) ? b : a, keep = drop === a ? b : a; drop.why = "Same payment, counted once"; keep.twin = true;
  }
  for (const e of live) if (!e.why) e.count = e.dir === "in" ? (e.kind === "refund" ? -e.amount : 0) : e.amount;
  // Cash: what he says he spent (and no bank mail shows) was paid from the cash he took out before.
  for (const e of live) if (mine(e) && e.count > 0 && !e.twin) { let left = e.amount; for (const c of live) if (c.kind === "cash" && !c.why && c.count > 0 && c.currency === e.currency && c.t <= e.t && e.t - c.t < 31 * 24 * HOUR && left > 0) { const x = Math.min(left, c.count); c.count -= x; left -= x; c.part = true; } }
  for (const e of live) if (e.part) e.why = e.count ? `${Math.round(e.amount - e.count)} of it is listed as what you bought` : "Listed as what you bought";
  return rows.sort((a, b) => b.t - a.t);
}
// Totals for the Money page and the voice assistant; each currency is kept apart.
export function expenseTotals(list = [], now = new Date(), off = []) {
  const day = (d) => new Date(d).toLocaleDateString("en-CA"), today = day(now), month = today.slice(0, 7), rows = moneyRows(list, off);
  const out = { today: {}, month: {}, cats: {}, days: {}, months: {}, income: {}, moved: {}, main: "PKR", rows }, add = (o, k, v) => { o[k] = (o[k] || 0) + v; }, n = {};
  for (const e of rows) if (e.count) add(n, e.currency, 1);
  out.main = Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] || "PKR";
  for (const e of rows) {
    const d = day(e.date), m = d.startsWith(month);
    if (m && !e.why && e.dir === "in" && e.kind !== "refund") add(out.income, e.currency, e.amount);
    if (m && /own accounts/.test(e.why) && e.dir !== "in") add(out.moved, e.currency, e.amount);
    if (!e.count) continue;
    if (d === today) add(out.today, e.currency, e.count);
    if (m) add(out.month, e.currency, e.count);
    if (e.currency === out.main) { add(out.months, d.slice(0, 7), e.count); if (m) { add(out.cats, e.category || "Other", e.count); add(out.days, d, e.count); } }
  }
  return out;
}
export const money = (o) => Object.entries(o).map(([c, v]) => `${c} ${(v < 100 ? Math.round(v * 100) / 100 : Math.round(v)).toLocaleString()}`).join(" + ") || "0";

// Company costs: one line per service and app. Yearly items are spread over 12 months for the monthly figure.
export const COST_CYCLES = ["monthly", "yearly", "once"];
export const COST_JOBS = {
  collect: `Collect ALL company costs, real figures only, and save each with cost_save (service, app, amount, currency, cycle, source, next date). Work platform by platform and save after each one:
1) Hosting and platforms with the tokens you have: Railway (GraphQL API: usage and estimated cost per project), Vercel (plan and invoices), Cloudflare (plan, R2 storage), DigitalOcean, Google Cloud (rtl-runner server), Namecheap (domains: renewal price and date for each), Resend, OpenAI, ElevenLabs, and any other service named in the Record Book or in an app's environment variable names. If an API can't show billing, open the billing page in the browser.
2) Receipts and invoices in the connected inboxes: mail_search on each account for "receipt", "invoice", "renewal", "payment".
3) The Claude plan and the Anthropic API (use the newest receipt).
Put a cost on the app it belongs to (use find_project); a service used by several apps gets one line per app when the bill shows the split, otherwise app "Shared". Never estimate silently: if a figure is an estimate, say so in the note. Do not change or cancel anything. Report the monthly total, the three biggest costs and what you could not read.`,
  cut: `Read the company costs with cost_list and the apps with find_project. For the biggest costs, look at what each app really uses, and check today's official price pages of the alternatives (for example Railway against Render, Fly.io, a small VPS, Cloudflare Workers, or one server shared by small apps). Write a plan: for each change, the cost now, the cost after, the monthly saving, the risk to live apps and the work needed, best saving first. Also name services nobody uses, and things where spending more is worth it. Facts with links, no guesses. Change nothing. Save the plan as a document in ./outputs and as an item in section "costplan".`,
};
export function costTotals(list = []) {
  const month = (c) => c.cycle === "yearly" ? Number(c.amount) / 12 : c.cycle === "monthly" ? Number(c.amount) : 0;
  const out = { month: {}, once: {}, apps: {}, services: {} }, add = (o, k, v) => { if (v) o[k] = (o[k] || 0) + v; };
  for (const c of list) {
    const cur = c.currency || "USD", m = month(c);
    add(out.month, cur, m); if (c.cycle === "once") add(out.once, cur, Number(c.amount));
    add(out.apps[c.app || "Shared"] ||= {}, cur, m); add(out.services[c.service || "Other"] ||= {}, cur, m);
  }
  return out;
}

// Big jobs done ahead of time, a part a day when nobody else is working, so the answers are ready when he asks.
// every = days after which it is refreshed. Each can be switched off in Settings.
const ADMIN_STEPS = `1) Read the backend code (find_project, GitHub repo or the Record Book zip): how the admin signs in and every admin endpoint. 2) apps_update with adminUrl and adminApi {base, auth: "login" | "token" | "none", loginPath, userField, passField, tokenField, tokenHeader, resources: [{name, list, item (with :id), save: "PUT" | "PATCH", del: true if it can delete, add, idField, itemsField, fields (for a new item), upload: {path, field, extra}}]}, so its data can be read and changed from the Command Center. Include uploads of videos, images and files. 3) admin_check: the login is taken by itself from the Record Book. Change no code and no data in these steps. 4) If admin_check fails because no login is saved for this app, note it with desk_save in section "company" (title "Admin login missing: <app>", note what the code needs) and go on.`;
export const ADMIN_CONNECT = (a) => `Connect the admin panel of "${a}" to the Command Center, so its data can be read and changed without opening the admin page. ${ADMIN_STEPS} If the app has no admin panel, set hasAdmin false with apps_update. Report what can now be changed from the Command Center.`;
const PEOPLE = ["Amna", "Haris", "Iqra", "Shahzaib", "Maham", "Daniyal", "Hania", "Zubair", "Eman", "Rayyan", "Kinza", "Waleed"];
// Every inbox gets its own person in the team.
export function inboxPerson(c, a, old) {
  const custom = c.customAgents || [], company = /sustainablesolution360/.test(a.address), taken = new Set(custom.map((x) => x.name));
  const agentId = old?.agentId || (company ? "company-mail" : `mail-${a.id.slice(0, 8)}`), name = PEOPLE.find((n) => !taken.has(n)) || `Inbox ${custom.length + 1}`;
  return { agentId, customAgents: company || custom.some((x) => x.id === agentId) ? custom : [...custom, { id: agentId, dept: "office", mailId: a.id, name, role: `Inbox of ${a.address}`, keywords: a.address, color: "#fdba74", can: `look after ${a.address}: what came, what is urgent, replies and sending, directly without opening Gmail`,
    steps: [`Read new mails in ${a.address} (mail_ tools)`, "Say what came from where and what is urgent", "Draft or send replies when told", "Report"] }] };
}
export const BACKGROUND = [
  { id: "admins", title: "Connect the admin panels, one app at a time", agent: "backend", every: 7, text: `Connect the admin panels of RTL's apps and websites to the Command Center, strictly one app after another, live ones first (apps_list; skip those where admin_check already works; if there is no admin panel set hasAdmin false with apps_update). For each app: ${ADMIN_STEPS} save_progress after EVERY app; about 4 apps per part. At the end list which are connected and which have no saved login.` },
  { id: "costs", title: "Company costs, per app and platform", agent: "costs", every: 14, text: COST_JOBS.collect },
  { id: "usage", title: "What every app uses (CPU, RAM, storage, GPU, AI)", agent: "infra", every: 14, text: `For every app and website of RTL (find_project "*"), measure what it uses now and save one item per app with desk_save in section "company": title "Usage: <app>", status Fact, text = CPU, RAM, storage, traffic, database size, AI calls and whether it uses any GPU (say "no GPU" when it doesn't), its monthly cost from cost_list, and where it runs; note = source and date. Use the Railway metrics API, Vercel, Cloudflare, Google Cloud and the Play figures in the Record Book; "not known" when it can't be measured. At the end save one item "Usage: whole company" with the totals and the app that costs or uses the most.` },
  { id: "company", title: "Company questions and answers", agent: "infra", every: 30, text: DESKS.find((d) => d.id === "company").tasks[0][1] },
  { id: "infra", title: "Our own infrastructure plan", agent: "infra", every: 60, after: ["usage", "costs"], text: DESKS.find((d) => d.id === "company").tasks[1][1] },
  { id: "apps", title: "Get every app ready (project folder, signing key)", agent: "app-lead", every: 30, text: `Get RTL's apps ready one at a time, about 3 per part (apps_list; skip those that already have a project folder and key). For each app: 1) find_project + get_project_file: download and unzip the newest project from the Record Book (PC folders only if it isn't there); keep the one whose versionCode matches the live version; note projectDir, keystore, signingNotes, latestAab, repo. 2) Save it with apps_update. save_progress after EVERY app. Change no code and no data.` },
  { id: "docs", title: "Sort the files in our storage", agent: "docs", every: 30, text: DESKS.find((d) => d.id === "docs").tasks[1][1] },
  { id: "funding", title: "List of all funding applications", agent: "funding", every: 30, needsMail: true, text: DESKS.find((d) => d.id === "funding").tasks[0][1] },
];
export const APP_PREP = (a) => `Get the app "${a}" ready: 1) find_project + get_project_file: newest project from the Record Book (this PC's folders only if it isn't there), unzip into D:\\RTL-Apps\\${a} (or the work folder on the cloud server); keep the one whose versionCode matches the live version; its signing key and notes. 2) Admin: read the backend code and find how the admin signs in and its main endpoints, file uploads included (path, method, file field, other fields). 3) Save it with apps_update (projectDir, keystore, signingNotes, latestAab, repo, adminUrl, adminApi). Change no code and no data. Report what is missing.`;
export const PLAY_CHECK = (a) => `Check ONLY the app "${a}" on Google Play. 1) apps_list / find_project: package, live version, crash and ANR rates from the last sync. 2) In Play Console (browser, his signed-in account): App content / Policy status, Android vitals, the release's warnings, pre-launch report: deprecated APIs or SDKs, target API level and its deadline, 16 KB page size, billing library, data safety. 3) Save ONE item in section "play": title "${a}", status "Needs a build" / "Needs a form" / OK, due = the earliest deadline, note = each warning in simple words and its fix. 4) Say clearly if a new AAB is needed. Change nothing.`;
export const PLAY_FIX = (a, what) => `Fix the Google Play issues of "${a}": ${what || "those saved in section play"}. Work only in the project folder that matches the live AAB (get it ready first if needed). Make the smallest safe change, raise versionCode above the live one, build the signed AAB with the app's own key, test an APK build, put both in ./outputs, then play_upload to the internal track first; production only after a second yes. Afterwards save the new zip with save_to_record_book, update apps_update and the item in section "play" (status Published or OK).`;
