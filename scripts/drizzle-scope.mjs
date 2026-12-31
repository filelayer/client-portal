// drizzle-kit must never touch Filelayer's tables, which live in the same database, schema "filelayer".
// drizzle.config.ts limits it to "public" (schemaFilter). This reads the database the way drizzle-kit
// does (drizzle-kit pull, read-only, into a temporary folder) with that config, and checks that it sees
// the app's tables and none of Filelayer's. Needs DATABASE_URL, after npm run migrate.
//   DATABASE_URL=... node scripts/drizzle-scope.mjs
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { ok } from "node:assert";
import pg from "pg";

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const { rows } = await db.query(`select table_name from information_schema.tables where table_schema = 'filelayer'`);
await db.end();
ok(rows.length > 0, "the database has Filelayer's tables (run npm run migrate first), or this check proves nothing");

const out = mkdtempSync(join(tmpdir(), "drizzle-scope-"));
try {
  // The app's own config, unchanged but for where pull writes (drizzle-kit takes no --out with --config).
  const config = join(out, "drizzle.config.ts");
  writeFileSync(config, `import base from ${JSON.stringify(resolve("drizzle.config.ts"))};\nexport default { ...base, out: ${JSON.stringify(join(out, "pulled"))} };\n`);
  execFileSync("npx", ["drizzle-kit", "pull", "--config", config], { stdio: "pipe" });
  const dir = join(out, "pulled");
  const text = readdirSync(dir).filter((f) => f.endsWith(".ts")).map((f) => readFileSync(join(dir, f), "utf8")).join("\n");
  ok(/pgTable\("member"/.test(text), "drizzle-kit sees the app's tables");
  ok(!/pgSchema\("filelayer"\)/.test(text), "drizzle-kit sees the schema filelayer");
  for (const { table_name } of rows) ok(!new RegExp(`\\.table\\("${table_name}"`).test(text), `drizzle-kit sees filelayer.${table_name}`);
  console.log(`drizzle-scope: drizzle-kit sees public and none of the ${rows.length} tables in filelayer`);
} finally {
  rmSync(out, { recursive: true, force: true });
}
