import { INestApplication } from "@nestjs/common";
import { randomBytes } from "node:crypto";
import { createApp } from "../../src/application";
import { readSettings, Settings } from "../../src/config/settings";

/** Builds a Nest application for Supertest without opening a database connection. */
export async function createTestApp(
  overrides: NodeJS.ProcessEnv = {},
): Promise<{ app: INestApplication; settings: Settings }> {
  const settings = readSettings({
    NODE_ENV: "test",
    DATABASE_URL: "postgres://localhost/qaryati_test",
    JWT_SECRET: randomBytes(32).toString("hex"),
    LOG_LEVEL: "silent",
    BCRYPT_ROUNDS: "10",
    ...overrides,
  });
  const app = await createApp(settings, false);
  await app.init();
  return { app, settings };
}
