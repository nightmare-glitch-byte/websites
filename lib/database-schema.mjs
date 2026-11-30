import initialSchema from "./database-migrations/001_initial_schema.mjs";

const migrations = [initialSchema];
const migrationLockId = 741002;

export async function runDatabaseMigrations(pool) {
  const client = await pool.connect();
  let lockAcquired = false;

  try {
    await client.query("SELECT pg_advisory_lock($1)", [migrationLockId]);
    lockAcquired = true;

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const result = await client.query("SELECT version, name FROM schema_migrations");
    const appliedMigrations = new Map(
      result.rows.map(({ version, name }) => [Number(version), name]),
    );

    for (const [version, name] of appliedMigrations) {
      if (!migrations.some((migration) => migration.version === version)) {
        throw new Error(`Database migration ${version} (${name}) is newer than this application supports.`);
      }
    }

    const newlyApplied = [];
    for (const migration of migrations) {
      const appliedName = appliedMigrations.get(migration.version);
      if (appliedName) {
        if (appliedName !== migration.name) {
          throw new Error(`Database migration ${migration.version} has an unexpected name.`);
        }
        continue;
      }

      await client.query("BEGIN");
      try {
        await migration.up(client);
        await client.query(
          "INSERT INTO schema_migrations (version, name) VALUES ($1, $2)",
          [migration.version, migration.name],
        );
        await client.query("COMMIT");
        newlyApplied.push(migration.version);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }

    return newlyApplied;
  } finally {
    try {
      if (lockAcquired) await client.query("SELECT pg_advisory_unlock($1)", [migrationLockId]);
    } finally {
      client.release();
    }
  }
}
