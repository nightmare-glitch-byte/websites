import { Pool } from "pg";
import { runDatabaseMigrations } from "../lib/database-schema.mjs";

if (!process.env.DATABASE_URL) {
  throw new Error("Set DATABASE_URL before running database migrations.");
}

const database = new Pool({ connectionString: process.env.DATABASE_URL });

try {
  const applied = await runDatabaseMigrations(database);
  if (applied.length) {
    console.log(`Applied database migration(s): ${applied.join(", ")}.`);
  } else {
    console.log("Database schema is up to date.");
  }
} finally {
  await database.end();
}
