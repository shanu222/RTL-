# Security notes

## Threat model

| Attacker has… | What they get |
|---|---|
| The database / a backup file | Ciphertext + scrypt hash of a PBKDF2-derived proof. Nothing readable. Offline guessing costs 600k PBKDF2 rounds per guess. |
| The server process / Railway account | Same as above, plus the ability to serve modified JavaScript next time you log in. Protect your Railway and GitHub accounts with 2FA. |
| Your username only | Rate limit + lockout + 2FA. Unknown usernames get a decoy salt, so usernames can't be probed. |
| Your unlocked, unattended browser | Auto-lock after the idle time you set. Lock manually (🔒) when you step away. |

## Operational checklist

- [ ] Master password ≥ 4 random words / 16+ characters, used nowhere else, written down offline.
- [ ] 2FA turned on in Settings.
- [ ] `SETUP_TOKEN` removed after creating the account.
- [ ] `SERVER_SECRET` is long and random; never reuse it elsewhere.
- [ ] 2FA on GitHub, Railway, Vercel, Cloudflare and Google accounts.
- [ ] Encrypted backup downloaded monthly and stored offline.
- [ ] This repository can be public (it has no data), but private is better.

## Reporting

Email shahnawaz@sustainablesolution360.com.
