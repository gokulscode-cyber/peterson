const { Pool } = require("pg");
const { readFile, readdir } = require("node:fs/promises");
const path = require("node:path");

let pool;
function getPool() {
  if (!pool) {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required for PostgreSQL.");
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      connectionTimeoutMillis: 10000,
      // Render's internal database URL works without SSL. External URLs can opt in.
      ...(process.env.PGSSL === "true" ? { ssl: { rejectUnauthorized: true } } : {})
    });
    pool.on("error", error => console.error("PostgreSQL pool error:", error.message));
  }
  return pool;
}

async function migrate() {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(73921461)");
    await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
    const folder = path.join(__dirname, "../../migrations");
    for (const file of (await readdir(folder)).filter(name => name.endsWith(".sql")).sort()) {
      const version = file.slice(0, -4);
      const applied = await client.query("SELECT version FROM schema_migrations WHERE version = $1", [version]);
      if (applied.rowCount) continue;
      await client.query(await readFile(path.join(folder, file), "utf8"));
      await client.query("INSERT INTO schema_migrations(version) VALUES ($1)", [version]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

async function close() {
  if (pool) { await pool.end(); pool = undefined; }
}

module.exports = { getPool, migrate, close };
