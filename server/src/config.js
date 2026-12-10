import crypto from "node:crypto";

const env = process.env;
const isProd = env.NODE_ENV === "production";

function required(name, fallbackForDev) {
  const v = (env[name] || "").trim();
  if (v) return v;
  if (isProd) {
    console.error(`[config] ${name} must be set in production. Refusing to start.`);
    process.exit(1);
  }
  return fallbackForDev;
}

export const config = {
  isProd,
  port: Number(env.PORT || 8080),
  databaseUrl: (env.DATABASE_URL || "").trim(),
  databaseSsl: env.DATABASE_SSL !== "false",
  dataFile: env.DATA_FILE || "./data/store.json",
  // Used to encrypt the 2FA secret at rest and to derive decoy KDF salts. Long random string.
  serverSecret: required("SERVER_SECRET", "dev-only-server-secret-change-me-0123456789"),
  // One-time token needed to create the single owner account. Remove it after setup.
  setupToken: (env.SETUP_TOKEN || "").trim(),
  allowedOrigins: (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean),
  sessionIdleMinutes: Number(env.SESSION_IDLE_MINUTES || 30),
  sessionMaxHours: Number(env.SESSION_MAX_HOURS || 8),
  authRateLimit: Number(env.AUTH_RATE_LIMIT || 15),
  maxFailedLogins: Number(env.MAX_FAILED_LOGINS || 5),
  lockoutMinutes: Number(env.LOCKOUT_MINUTES || 30),
  historyKeep: Number(env.HISTORY_KEEP || 30),
  // Cloudflare R2 for encrypted file storage (private bucket, Object Read & Write token scoped to it)
  r2AccountId: (env.R2_ACCOUNT_ID || "").trim(),
  r2AccessKeyId: (env.R2_ACCESS_KEY_ID || "").trim(),
  r2SecretAccessKey: (env.R2_SECRET_ACCESS_KEY || "").trim(),
  r2Bucket: (env.R2_BUCKET || "").trim(),
  filesDir: (env.FILES_DIR || "").trim(),
  // Security monitoring (optional): read-only GitHub token kept ONLY in Railway variables, Resend for e-mail
  monitorGithubToken: (env.MONITOR_GITHUB_TOKEN || "").trim(),
  monitorOwner: (env.MONITOR_GITHUB_OWNER || "shanu222").trim(),
  monitorHourUtc: Number(env.MONITOR_HOUR_UTC ?? 22),
  resendApiKey: (env.RESEND_API_KEY || "").trim(),
  alertEmail: (env.ALERT_EMAIL || "").trim(),
  alertFrom: (env.ALERT_FROM || "RTL Security <security@sustainablesolution360.com>").trim(),
  appUrl: (env.APP_URL || "").trim(),
  serveClient: env.SERVE_CLIENT !== "false",
  trustProxy: Number(env.TRUST_PROXY || 1),
};

if (isProd && config.serverSecret.length < 32) {
  console.error("[config] SERVER_SECRET must be at least 32 characters.");
  process.exit(1);
}

export const serverKey = crypto.createHash("sha256").update("rtl-server-key:" + config.serverSecret).digest();
