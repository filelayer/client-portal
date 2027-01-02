import { defineConfig } from "drizzle-kit";

// Only the schema "public": Filelayer's tables are in "filelayer" and drizzle-kit must never touch them.
export default defineConfig({
  dialect: "postgresql",
  schema: "./lib/db/schema.ts",
  out: "./drizzle",
  schemaFilter: ["public"],
  dbCredentials: { url: process.env.DATABASE_URL ?? "postgres://localhost:5432/postgres" },
});
