RTL Command Center — PC Runner
==============================
This program does the jobs you give the team in the phone app, on this PC, with Claude.

ONE-TIME SETUP
1. Install Node.js (LTS) from https://nodejs.org if it is not installed.
2. Double-click "Install RTL Runner.bat" (installs the runner and a browser for websites).
3. In the phone app → Settings, paste your Claude API key (console.anthropic.com → API keys) and Save.
4. Optional, for website jobs (Play Console, SECP, social pages): the runner opens its own browser.
   The first time a job needs a site, sign in there yourself once; it remembers.
5. Optional, for code jobs: install and sign in to GitHub CLI (gh auth login), Vercel CLI (npm i -g vercel; vercel login)
   and Railway CLI (npm i -g @railway/cli; railway login).

EVERY DAY
- Double-click "Start RTL Runner.bat", type your Record Book username (first time only) and your secret code.
- Keep the window open. Close it to stop. Jobs run one at a time.
- Anything paid, public, submitted, sent, deleted or force-pushed waits for "Yes, do it" in the phone app.
- Files the team makes are in  %USERPROFILE%\RTL-Work\<job>\outputs  and attached to the job in the app.
- Each job is capped at $5 of Claude API use (change "jobBudgetUsd" later if needed).
