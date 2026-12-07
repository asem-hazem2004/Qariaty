import { DataSource } from "typeorm";
import { readSettings, Settings } from "../../src/config/settings";
import { createDatabase } from "../../src/database/database";

/** Throws before any test database operation unless DATABASE_URL names a *_test database. */
export function assertTestDatabaseUrl(databaseUrl: string | undefined): void {
  if (!databaseUrl) {
    throw new Error(
      "Test database blocked: DATABASE_URL is missing. Use a database name ending in _test.",
    );
  }

  let pathname: string;
  try {
    pathname = new URL(databaseUrl).pathname;
  } catch {
    throw new Error("Test database blocked: DATABASE_URL is not a valid URL.");
  }
  const databaseName = decodeURIComponent(pathname).replace(/^\/+/, "");
  if (!databaseName.endsWith("_test")) {
    throw new Error(
      `Test database blocked: "${databaseName}" does not end in _test. Refusing to run tests against this database.`,
    );
  }
}

/** Opens the dedicated test database and runs migrations. */
export async function connectTestDatabase(
  env: NodeJS.ProcessEnv = process.env,
): Promise<DataSource> {
  assertTestDatabaseUrl(env.DATABASE_URL);
  const settings: Settings = readSettings(env);
  const database = createDatabase(settings);
  await database.initialize();
  await database.runMigrations();
  return database;
}

/** Removes all application rows while preserving the schema. */
export async function truncateTestDatabase(
  database: DataSource,
): Promise<void> {
  if (!database.isInitialized) return;
  await database.transaction(async (manager) => {
    await manager.query(
      "ALTER TABLE audit_event DISABLE TRIGGER audit_event_append_only",
    );
    await manager.query(
      "ALTER TABLE audit_event DISABLE TRIGGER audit_event_no_truncate",
    );
    await manager.query(
      "TRUNCATE TABLE audit_event, nearby_place, knowledge_entry, population, village_name, village, source, account RESTART IDENTITY CASCADE",
    );
    await manager.query(
      "ALTER TABLE audit_event ENABLE TRIGGER audit_event_append_only",
    );
    await manager.query(
      "ALTER TABLE audit_event ENABLE TRIGGER audit_event_no_truncate",
    );
  });
}

/** Closes a test database connection. */
export async function closeTestDatabase(database: DataSource): Promise<void> {
  if (database.isInitialized) await database.destroy();
}
