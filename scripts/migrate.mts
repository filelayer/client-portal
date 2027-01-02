// Run in the deploy step, before the app starts: npm run migrate.
// First the app's own tables (Better Auth's, in "public", from ./drizzle), then Filelayer's (in "filelayer").
// .mts: Node runs it as a module, with no warning, whatever package.json's "type" is.
import { migrate as filelayerMigrate } from "filelayer";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate as drizzleMigrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

// A Vercel preview build shares the production database unless you give previews
// their own: it migrates only in production, or with MIGRATE_PREVIEW=1
// once DATABASE_URL points at a database of the previews' own.
const env = process.env.VERCEL_ENV;
if (env && env !== "production" && process.env.MIGRATE_PREVIEW !== "1") {
  console.log(`migrate: not migrating a ${env} build`);
} else {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  await drizzleMigrate(drizzle(pool), { migrationsFolder: "./drizzle" });
  await filelayerMigrate(pool);
  await pool.end();
  console.log("migrate: done");
}
