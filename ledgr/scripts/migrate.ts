import { readFileSync } from "node:fs";
import path from "node:path";
import { neon } from "@neondatabase/serverless";

/**
 * Idempotent database migration script.
 * Applies db/schema.sql statement-by-statement over Neon HTTP.
 * Run with: npm run db:migrate
 */
async function migrate() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("Error: DATABASE_URL is not set.");
    process.exit(1);
  }

  const sql = neon(databaseUrl);
  const schemaPath = path.resolve(process.cwd(), "db/schema.sql");
  const rawSql = readFileSync(schemaPath, "utf8");

  // Strip full-line comments and split into individual statements
  const cleaned = rawSql
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");

  const statements = cleaned
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  console.log(`Applying ${statements.length} schema statements from db/schema.sql...`);

  for (const stmt of statements) {
    await sql.query(stmt);
  }

  console.log("Migration complete.");
}

migrate().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
