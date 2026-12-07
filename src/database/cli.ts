import "reflect-metadata";
import { isEmail } from "class-validator";
import { readSettings } from "../config/settings";
import { writeLog } from "../common/logging";
import { hashPassword } from "../modules/auth/credentials";
import { createDatabase } from "./database";
import { ACCOUNT_MANAGEMENT_LOCK_ID } from "./locks";
import { Account, AuditEvent, Role } from "./models";

async function main() {
  const command = process.argv[2];
  if (!["migrate", "baseline", "revert", "bootstrap"].includes(command))
    throw new Error("Unknown database command");
  const settings = readSettings();
  if (command === "baseline" && settings.NODE_ENV === "production")
    throw new Error("Baseline requires a disposable database");
  const db = createDatabase(settings, command === "baseline");
  await db.initialize();
  try {
    if (command === "migrate" || command === "baseline") {
      const applied = await db.runMigrations();
      writeLog("info", {
        event: "database.migrations.applied",
        migrations: applied.map((migration) => migration.name),
      });
      return;
    }
    if (command === "revert") {
      await db.undoLastMigration();
      return;
    }
    const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
    const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
    if (!email || !isEmail(email) || !password) {
      throw new Error("Set BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD");
    }
    const passwordHash = await hashPassword(password, settings.BCRYPT_ROUNDS);
    await db.transaction(async (manager) => {
      await manager.query("SELECT pg_advisory_xact_lock($1)", [
        ACCOUNT_MANAGEMENT_LOCK_ID,
      ]);
      const accounts = manager.getRepository(Account);
      if (await accounts.existsBy({ role: Role.ADMIN, active: true }))
        throw new Error("An active administrator already exists");
      const account = await accounts.save(
        accounts.create({
          email,
          passwordHash,
          role: Role.ADMIN,
          active: true,
        }),
      );
      await manager.getRepository(AuditEvent).insert({
        villageId: null,
        actorId: account.id,
        entityId: account.id,
        resource: "account",
        action: "CREATE",
        reason: "Initial administrator bootstrap",
        before: null,
        after: { id: account.id, role: account.role, active: account.active },
      });
    });
    writeLog("info", { event: "database.bootstrap_admin.created" });
  } finally {
    await db.destroy();
  }
}

main().catch((error) => {
  const publicMessages = [
    "Unknown database command",
    "Baseline requires a disposable database",
    "Set BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD",
    "An active administrator already exists",
  ];
  writeLog("error", {
    event: "database.command.failed",
    reason:
      error instanceof Error &&
      (publicMessages.includes(error.message) ||
        error.message.startsWith("Invalid configuration:"))
        ? error.message
        : "Database command failed; check connection, migrations, or bootstrap credentials",
  });
  process.exitCode = 1;
});
