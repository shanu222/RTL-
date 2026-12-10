# RTL Record Book

A private, end-to-end encrypted record book for **Resilience Technologies Labs**: every app, web app and website, with its repo, frontend, backend, Play Store listing, admin panel, accounts, environment variables and security findings — searchable in one place.

## How the security works

Everything is encrypted **in your browser** before it leaves your device. The server and database only ever hold ciphertext.

| Layer | What protects it |
|---|---|
| Record book contents (names, links, passwords, notes) | AES-256-GCM with a random 256-bit vault key, fresh IV on every save |
| Vault key | Wrapped (AES-256-GCM) with a key derived from your master password — PBKDF2-SHA256, 600,000 rounds, random salt |
| Login | Browser sends an HKDF-derived proof, never the password. Server hashes the proof again with scrypt. |
| Brute force | Per-IP rate limit + account lockout (5 wrong tries → 30 min) + optional TOTP 2FA |
| Sessions | Random token kept only in memory (not cookies/localStorage), 30-min idle and 8-hour max; auto-lock in the UI after 5 idle minutes |
| Browser hardening | Strict CSP (no inline scripts, no third-party code), no-referrer, frame-deny, noindex |
| Files (project zips, keystores, documents) | Encrypted in the browser with a per-file random AES-256-GCM key in 5 MiB chunks (each bound to file ID + position), stored in a private Cloudflare R2 bucket under random names. The key lives only inside the encrypted vault. |
| Accidents | Last 30 encrypted versions kept for restore; encrypted backup download |

If someone steals the database or the server, they get only ciphertext and a scrypt hash — useless without your master password. **The master password cannot be recovered.** Keep it written down offline, and keep an encrypted backup.

## Auto-sync (GitHub, Vercel, Railway, Cloudflare)

The **Sync** page reads your accounts and fills the record book: repos and visibility, live URLs, domains, deploy status, Railway services and databases, R2 buckets, environment variables (names and, if enabled, values) and Dependabot alerts. It only **reads** — nothing is changed on those services.

- Tokens are saved inside the encrypted vault. During a sync the browser sends each request through `/api/sync/proxy`, which forwards it to a fixed host (api.github.com, api.vercel.com, backboard.railway.com, api.cloudflare.com) with an allow-listed path; Railway accepts only GraphQL `query`, never `mutation`. Tokens are never stored or logged on the server.
- Sync runs only while unlocked (on unlock, or "Sync now"). There is deliberately no background job: that would require keeping the tokens readable on the server.
- Values you typed are never overwritten; differences are listed as conflicts. Variables removed on a platform are marked "removed". "Undo last sync" restores the previous version.

## Security checks, monitoring and reports

- **Security → Run full security check** (or *Scan this repo* on a record): the server downloads each repository snapshot with your GitHub token, scans it in memory (committed secrets and key files, fallback/default passwords, missing helmet/rate limits, unsafe CORS, secrets in frontend code, vulnerable npm packages via the npm advisory API, `.gitignore`, visibility) and returns findings **without secret values**. Synced Vercel/Railway variables are checked in the browser (exposed/weak/reused secrets, debug flags, failed deploys). Fixed issues close themselves on the next check.
- **Daily monitoring**: with `MONITOR_GITHUB_TOKEN` (read-only) + `RESEND_API_KEY` + `ALERT_EMAIL`, the server re-scans every repo daily, e-mails new issues, a Monday summary and a one-time "monitoring is set up" message. The stored report is encrypted with an RSA public key whose private key lives only in the vault ("Connect encrypted reports"), and is imported on unlock.
- **Reports**: download a printable HTML report for everything or one record (secrets masked unless you choose otherwise), or e-mail the current findings to yourself.

## Deploy (recommended: one Railway service)

1. Railway → **New Project → Deploy from GitHub repo** → `shanu222/RTL-`.
2. Add a **Postgres** database to the project.
3. On the app service → **Variables**:
   - `NODE_ENV` = `production`
   - `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`
   - `SERVER_SECRET` = 64 random characters (`node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`)
   - `SETUP_TOKEN` = another random string (one-time)
   - `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` = Cloudflare R2 bucket + token (Object Read & Write, that bucket only) for encrypted file uploads
4. Deploy (uses `railway.json`: builds the frontend, serves it and the API from the same domain). Generate a domain under **Settings → Networking**.
5. Open the URL → create the owner account with your username, master password and the `SETUP_TOKEN`.
6. **Delete the `SETUP_TOKEN` variable** and redeploy. Nobody can create another account after that.
7. Settings → turn on **two-factor sign-in**, then **Import records…** to load the starter inventory file, and download an encrypted backup.

Optional: put a Cloudflare-proxied custom domain in front (e.g. `vault.sustainablesolution360.com`); keep "Always use HTTPS" on.

### Alternative: frontend on Vercel, API on Railway

- Railway: same as above, plus `ALLOWED_ORIGINS=https://your-vercel-domain.vercel.app` and `SERVE_CLIENT=false`.
- Vercel: import the repo, **Root Directory = `client`**, env `VITE_API_URL=https://your-api.up.railway.app`. `client/vercel.json` sets the security headers; if your API is not on `*.up.railway.app`, add its origin to `connect-src` there.

## Local development

```bash
cd server && npm install && SETUP_TOKEN=dev npm run dev     # API on :8080, data in server/data/store.json
cd client && npm install && npm run dev                      # UI on :5173 (proxies /api)
cd server && npm test                                         # end-to-end crypto + API tests
```

## Never commit

Plain-text inventory/seed files and backups are git-ignored on purpose. Import them in the app, then delete them from your computer.
