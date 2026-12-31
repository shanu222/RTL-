// Privacy policy and data-deletion page for RTL's own publishing app (needed in the Meta app settings).
const MAIL = "shahnawaz@sustainablesolution360.com";
const PAGES = {
  privacy: ["Privacy policy — RTL Command Center", `
<p>RTL Command Center is an internal tool of Resilience Technologies Labs (SMC-Private) Limited, Islamabad, Pakistan. The company uses it to publish and manage content on its own Facebook Pages, Instagram accounts and other channels. It is not offered to the public.</p>
<h2>What we access</h2><p>With the page owner's permission: the list of Pages and Instagram accounts he manages, posts, comments, messages sent to those Pages, and insights (numbers such as reach and followers).</p>
<h2>Google accounts</h2><p>When the owner connects his own Gmail account, the app reads its mails to sort them and show what is urgent, and sends replies when he says so. Gmail data is used only for this, is never sold, shared for advertising or used to train general AI models, and the app's use of it follows the Google API Services User Data Policy, including the Limited Use requirements. Access can be ended at any time in the Google Account under third-party connections.</p>
<h2>Why</h2><p>To publish posts, answer comments and messages, and see how our posts perform. Nothing else.</p>
<h2>Storage</h2><p>Access keys and data are kept encrypted. They can be opened only by the account owner. Data is not sold and is not used for advertising profiles. When the team drafts replies or reports, the text needed for that task is processed by our AI service provider (Anthropic).</p>
<h2>How long</h2><p>Data is kept while it is needed for the work and is removed on request.</p>
<h2>Your choices</h2><p>You can ask what we hold about you or ask us to delete it: see <a href="/legal/data-deletion">data deletion</a> or write to <a href="mailto:${MAIL}">${MAIL}</a>.</p>`],
  deletion: ["Data deletion — RTL Command Center", `
<p>To have your data deleted (for example a comment or a message you sent to one of our Pages):</p>
<ol><li>Email <a href="mailto:${MAIL}">${MAIL}</a> with the subject "Delete my data".</li><li>Tell us the Page or Instagram account and your profile name, so we can find it.</li><li>We delete it from our records and confirm by email within 30 days.</li></ol>
<p>If you connected the app to your Facebook account, you can also remove it in Facebook: Settings, then Apps and websites, then RTL Command Center, then Remove.</p>
<p><a href="/legal/privacy">Privacy policy</a></p>`],
};
export function legalPage(id) {
  const [title, body] = PAGES[id];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>body{font:17px/1.6 system-ui,sans-serif;max-width:680px;margin:0 auto;padding:32px 20px;color:#16202b;background:#fff}h1{font-size:26px;line-height:1.25}h2{font-size:18px;margin-top:28px}a{color:#0f766e}</style></head>
<body><h1>${title}</h1>${body}<p style="color:#5b6b7a;margin-top:36px">Resilience Technologies Labs (SMC-Private) Limited. Updated 31 December 2026.</p></body></html>`;
}
