import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { config } from "../config.js";

const migrationsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../migrations",
);

/**
 * Applies every migration in `server/migrations` exactly once, in filename
 * order, tracked in a `schema_migrations` table.
 */
export async function migrate(databaseUrl?: string): Promise<string[]> {
  const dedicated = databaseUrl ? new pg.Pool({ connectionString: databaseUrl }) : null;
  const run = <T extends pg.QueryResultRow = pg.QueryResultRow>(sql: string, params?: unknown[]) =>
    dedicated ? dedicated.query<T>(sql, params) : pgQuery<T>(sql, params);

  await run(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name       TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  const files = (await readdir(migrationsDir))
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const { rows } = await run<{ name: string }>(
    "SELECT name FROM schema_migrations",
  );
  const applied = new Set(rows.map((r) => r.name));
  const newlyApplied: string[] = [];

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await readFile(path.join(migrationsDir, file), "utf8");
    // Migrations are wrapped in a transaction; DDL is transactional in Postgres.
    const client = dedicated ? await dedicated.connect() : (await pool.connect());
    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query(
        "INSERT INTO schema_migrations (name) VALUES ($1)",
        [file],
      );
      await client.query("COMMIT");
      newlyApplied.push(file);
      console.log(`Applied migration ${file}`);
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  if (newlyApplied.length === 0) console.log("No pending migrations.");
  if (dedicated) await dedicated.end();
  return newlyApplied;
}

// Local import to avoid a cycle when this file is imported by tests.
import { pool, query as pgQuery } from "./pool.js";

const isMain =
  process.argv[1] !== undefined && /migrate\.(ts|js)$/.test(process.argv[1]);

if (isMain) {
  migrate(process.env.DATABASE_URL ?? config.databaseUrl)
    .then(() => pool.end())
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}