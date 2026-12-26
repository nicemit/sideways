import { config as loadEnv } from "dotenv";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";

for (const file of [".env.local", ".env"]) {
  loadEnv({ path: path.resolve(process.cwd(), file), quiet: true, override: false });
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is required. Copy .env.example to .env.local and start the database.");
    process.exitCode = 1;
    return;
  }
  const client = new Client({
    connectionString: url,
    ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined,
    application_name: "sideways-migrate",
  });
  await client.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [728104]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename text PRIMARY KEY,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const directory = path.resolve(process.cwd(), "db/migrations");
    const files = (await readdir(directory)).filter((file) => file.endsWith(".sql")).sort();
    if (files.length === 0) {
      console.log("No migrations found.");
      return;
    }

    const appliedResult = await client.query<{ filename: string; checksum: string }>(
      "SELECT filename, checksum FROM schema_migrations",
    );
    const applied = new Map(appliedResult.rows.map((row) => [row.filename, row.checksum]));

    for (const file of files) {
      const sql = await readFile(path.join(directory, file), "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");
      const previous = applied.get(file);
      if (previous) {
        if (previous !== checksum) {
          throw new Error(
            `Migration ${file} changed after it was applied. Create a new migration instead of editing an applied one.`,
          );
        }
        console.log(`✓ ${file} already applied`);
        continue;
      }
      console.log(`→ applying ${file}`);
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (filename, checksum) VALUES ($1, $2)", [file, checksum]);
        await client.query("COMMIT");
        console.log(`✓ ${file}`);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }
    console.log("Migrations complete.");
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [728104]).catch(() => undefined);
    await client.end();
  }
}

main().catch((error) => {
  console.error("Migration failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
