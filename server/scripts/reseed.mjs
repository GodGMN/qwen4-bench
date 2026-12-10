// Daily demo refresh (Coolify scheduled task). Not part of the generated app.
// seed.js dates everything relative to "now" but only runs on an empty
// database, so the demo ages. This builds a fresh dataset in a staging schema
// with the app's own migrate.js and seed.js, then swaps it into public in one
// transaction: readers wait on the TRUNCATE lock and never see empty tables.
import { execFileSync } from "node:child_process";
import pg from "pg";

const TABLES = ["plans", "customers", "subscriptions", "payments", "activity", "notes"];
const STAGING = "reseed_staging";
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const stagingUrl = new URL(url);
stagingUrl.searchParams.set("options", `-c search_path=${STAGING}`);

const db = new pg.Client({ connectionString: url });
await db.connect();
try {
  await db.query(`DROP SCHEMA IF EXISTS ${STAGING} CASCADE`);
  await db.query(`CREATE SCHEMA ${STAGING}`);

  const env = { ...process.env, DATABASE_URL: stagingUrl.toString() };
  for (const step of ["migrate", "seed"]) {
    execFileSync("node", [`server/dist/db/${step}.js`], { env, stdio: "inherit" });
  }

  await db.query("BEGIN");
  await db.query(`TRUNCATE ${TABLES.map((t) => `public.${t}`).join(", ")} RESTART IDENTITY CASCADE`);
  for (const t of TABLES) {
    await db.query(`INSERT INTO public.${t} SELECT * FROM ${STAGING}.${t}`);
  }
  for (const t of TABLES.filter((t) => t !== "activity")) {
    await db.query(
      `SELECT setval(pg_get_serial_sequence('public.${t}', 'id'), (SELECT COALESCE(MAX(id), 0) + 1 FROM public.${t}), false)`,
    );
  }
  await db.query(`DROP SCHEMA ${STAGING} CASCADE`);
  await db.query("COMMIT");

  const { rows } = await db.query("SELECT COUNT(*)::int AS n FROM public.customers");
  console.log(`Reseeded public schema: ${rows[0].n} customers.`);
} catch (err) {
  await db.query("ROLLBACK").catch(() => {});
  throw err;
} finally {
  await db.end();
}
