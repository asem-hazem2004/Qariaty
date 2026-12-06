import { INestApplication } from "@nestjs/common";
import { randomBytes } from "node:crypto";
import { DataSource } from "typeorm";
import { createApp } from "../../src/application";
import { readSettings, Settings } from "../../src/config/settings";
import { DATABASE } from "../../src/database/database";

export async function createHttpPolicyApp(
  overrides: NodeJS.ProcessEnv = {},
): Promise<{
  app: INestApplication;
  settings: Settings;
  close(): Promise<void>;
}> {
  const settings = readSettings({
    NODE_ENV: "test",
    DATABASE_URL: "postgres://localhost/qariaty_test",
    JWT_SECRET: randomBytes(32).toString("hex"),
    RATE_LIMIT: "1000",
    LOGIN_RATE_LIMIT: "1000",
    LOG_LEVEL: "silent",
    ...overrides,
  });
  const app = await createApp(settings, false);
  jest
    .spyOn(app.get<DataSource>(DATABASE), "query")
    .mockResolvedValue([{ ready: 1 }]);
  await app.init();

  return {
    app,
    settings,
    close: () => app.close(),
  };
}
