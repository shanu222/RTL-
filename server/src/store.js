// Storage layer. Everything stored about the vault is ciphertext produced in the browser.
// Postgres when DATABASE_URL is set (Railway), otherwise a local JSON file (development).
import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";

class FileStore {
  constructor(file) {
    this.file = path.resolve(file);
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    this.db = fs.existsSync(this.file)
      ? JSON.parse(fs.readFileSync(this.file, "utf8"))
      : { users: [], sessions: [], vaults: {}, history: {} };
  }
  async init() {}
  save() {
    const tmp = this.file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(this.db), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }
  async countUsers() { return this.db.users.length; }
  async getUser(username) { return this.db.users.find((u) => u.username === username.toLowerCase()) || null; }
  async getUserById(id) { return this.db.users.find((u) => u.id === id) || null; }
  async createUser(u) {
    if (this.db.users.length) throw new Error("exists");
    const user = { ...u, id: 1 };
    this.db.users.push(user); this.save(); return user;
  }
  async updateUser(id, patch) {
    const u = this.db.users.find((x) => x.id === id);
    Object.assign(u, patch); this.save(); return u;
  }
  async createSession(s) { this.db.sessions.push(s); this.save(); }
  async getSession(tokenHash) { return this.db.sessions.find((s) => s.tokenHash === tokenHash) || null; }
  async touchSession(tokenHash, lastSeen) {
    const s = this.db.sessions.find((x) => x.tokenHash === tokenHash);
    if (s) { s.lastSeen = lastSeen; this.save(); }
  }
  async deleteSession(tokenHash) { this.db.sessions = this.db.sessions.filter((s) => s.tokenHash !== tokenHash); this.save(); }
  async deleteUserSessions(userId, exceptHash) {
    this.db.sessions = this.db.sessions.filter((s) => s.userId !== userId || s.tokenHash === exceptHash); this.save();
  }
  async getVault(userId) { return this.db.vaults[userId] || null; }
  async getVersion(userId) { return this.db.vaults[userId]?.version || 0; }
  /** Optimistic concurrency: only writes when expectedVersion matches. Returns new version or null on conflict. */
  async putVault(userId, data, expectedVersion) {
    const cur = this.db.vaults[userId];
    const curVersion = cur ? cur.version : 0;
    if (curVersion !== expectedVersion) return null;
    if (cur) {
      const h = (this.db.history[userId] ||= []);
      h.unshift(cur);
      h.length = Math.min(h.length, config.historyKeep);
    }
    const v = { version: curVersion + 1, data, updatedAt: new Date().toISOString() };
    this.db.vaults[userId] = v; this.save(); return v.version;
  }
  async getMeta(key) { return (this.db.meta || {})[key] ?? null; }
  async setMeta(key, value) { (this.db.meta ||= {})[key] = value; this.save(); }
  async listHistory(userId) { return (this.db.history[userId] || []).map(({ version, updatedAt }) => ({ version, updatedAt })); }
  async getHistory(userId, version) { return (this.db.history[userId] || []).find((h) => h.version === version) || null; }
}

class PgStore {
  constructor(url) { this.url = url; }
  async init() {
    const { default: pg } = await import("pg");
    this.pool = new pg.Pool({
      connectionString: this.url,
      ssl: config.databaseSsl && !/localhost|127\.0\.0\.1|\.railway\.internal/.test(this.url) ? { rejectUnauthorized: false } : false,
      max: 5,
    });
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS rb_users (id SERIAL PRIMARY KEY, username TEXT UNIQUE NOT NULL, doc JSONB NOT NULL);
      CREATE TABLE IF NOT EXISTS rb_sessions (token_hash TEXT PRIMARY KEY, user_id INT NOT NULL, created_at TIMESTAMPTZ NOT NULL, last_seen TIMESTAMPTZ NOT NULL);
      CREATE TABLE IF NOT EXISTS rb_vault (user_id INT PRIMARY KEY, version INT NOT NULL, data TEXT NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
      CREATE TABLE IF NOT EXISTS rb_meta (key TEXT PRIMARY KEY, value JSONB);
      CREATE TABLE IF NOT EXISTS rb_vault_history (id SERIAL PRIMARY KEY, user_id INT NOT NULL, version INT NOT NULL, data TEXT NOT NULL, updated_at TIMESTAMPTZ NOT NULL);
    `);
  }
  row(r) { return r ? { ...r.doc, id: r.id, username: r.username } : null; }
  async countUsers() { return Number((await this.pool.query("SELECT count(*) FROM rb_users")).rows[0].count); }
  async getUser(username) { return this.row((await this.pool.query("SELECT * FROM rb_users WHERE username=$1", [username.toLowerCase()])).rows[0]); }
  async getUserById(id) { return this.row((await this.pool.query("SELECT * FROM rb_users WHERE id=$1", [id])).rows[0]); }
  async createUser(u) {
    const { username, ...doc } = u;
    // Single-owner app: refuse a second account at the database level too.
    const r = await this.pool.query(
      "INSERT INTO rb_users (username, doc) SELECT $1, $2 WHERE NOT EXISTS (SELECT 1 FROM rb_users) RETURNING *", [username, doc]);
    if (!r.rows[0]) throw new Error("exists");
    return this.row(r.rows[0]);
  }
  async updateUser(id, patch) {
    const r = await this.pool.query("UPDATE rb_users SET doc = doc || $2::jsonb WHERE id=$1 RETURNING *", [id, JSON.stringify(patch)]);
    return this.row(r.rows[0]);
  }
  async createSession(s) {
    await this.pool.query("INSERT INTO rb_sessions VALUES ($1,$2,$3,$4)", [s.tokenHash, s.userId, s.createdAt, s.lastSeen]);
  }
  async getSession(h) {
    const r = (await this.pool.query("SELECT * FROM rb_sessions WHERE token_hash=$1", [h])).rows[0];
    return r ? { tokenHash: r.token_hash, userId: r.user_id, createdAt: r.created_at.toISOString(), lastSeen: r.last_seen.toISOString() } : null;
  }
  async touchSession(h, lastSeen) { await this.pool.query("UPDATE rb_sessions SET last_seen=$2 WHERE token_hash=$1", [h, lastSeen]); }
  async deleteSession(h) { await this.pool.query("DELETE FROM rb_sessions WHERE token_hash=$1", [h]); }
  async deleteUserSessions(userId, exceptHash) {
    await this.pool.query("DELETE FROM rb_sessions WHERE user_id=$1 AND token_hash <> $2", [userId, exceptHash || ""]);
  }
  async getVersion(userId) { return (await this.pool.query("SELECT version FROM rb_vault WHERE user_id=$1", [userId])).rows[0]?.version || 0; }
  async getVault(userId) {
    const r = (await this.pool.query("SELECT * FROM rb_vault WHERE user_id=$1", [userId])).rows[0];
    return r ? { version: r.version, data: r.data, updatedAt: r.updated_at.toISOString() } : null;
  }
  async putVault(userId, data, expectedVersion) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const cur = (await client.query("SELECT * FROM rb_vault WHERE user_id=$1 FOR UPDATE", [userId])).rows[0];
      const curVersion = cur ? cur.version : 0;
      if (curVersion !== expectedVersion) { await client.query("ROLLBACK"); return null; }
      if (cur) {
        await client.query("INSERT INTO rb_vault_history (user_id, version, data, updated_at) VALUES ($1,$2,$3,$4)", [userId, cur.version, cur.data, cur.updated_at]);
        await client.query(
          "DELETE FROM rb_vault_history WHERE user_id=$1 AND id NOT IN (SELECT id FROM rb_vault_history WHERE user_id=$1 ORDER BY version DESC LIMIT $2)",
          [userId, config.historyKeep]);
      }
      await client.query(
        "INSERT INTO rb_vault (user_id, version, data, updated_at) VALUES ($1,$2,$3,now()) ON CONFLICT (user_id) DO UPDATE SET version=$2, data=$3, updated_at=now()",
        [userId, curVersion + 1, data]);
      await client.query("COMMIT");
      return curVersion + 1;
    } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
  }
  async getMeta(key) { const r = (await this.pool.query("SELECT value FROM rb_meta WHERE key=$1", [key])).rows[0]; return r ? r.value : null; }
  async setMeta(key, value) {
    await this.pool.query("INSERT INTO rb_meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value=$2", [key, JSON.stringify(value)]);
  }
  async listHistory(userId) {
    const r = await this.pool.query("SELECT version, updated_at FROM rb_vault_history WHERE user_id=$1 ORDER BY version DESC", [userId]);
    return r.rows.map((x) => ({ version: x.version, updatedAt: x.updated_at.toISOString() }));
  }
  async getHistory(userId, version) {
    const r = (await this.pool.query("SELECT * FROM rb_vault_history WHERE user_id=$1 AND version=$2", [userId, version])).rows[0];
    return r ? { version: r.version, data: r.data, updatedAt: r.updated_at.toISOString() } : null;
  }
}

export const store = config.databaseUrl ? new PgStore(config.databaseUrl) : new FileStore(config.dataFile);
