import "reflect-metadata";
import { mkdir, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { createApp, openApi } from "./application";
import { readSettings } from "./config/settings";
import { writeLog } from "./common/logging";

async function main() {
  // This process generates metadata with a disconnected datasource.
  const settings = readSettings({
    NODE_ENV: "test",
    DATABASE_URL: "postgresql://unused@localhost/unused",
    JWT_SECRET: randomBytes(32).toString("hex"),
    BCRYPT_ROUNDS: "10",
    LOG_LEVEL: "silent",
  });
  const app = await createApp(settings, false);
  try {
    await mkdir("docs/api", { recursive: true });
    await writeFile(
      "docs/api/openapi.json",
      JSON.stringify(openApi(app), null, 2) + "\n",
    );
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  writeLog("error", {
    event: "openapi.export.failed",
    errorType: error instanceof Error ? error.constructor.name : "UnknownError",
  });
  process.exitCode = 1;
});
