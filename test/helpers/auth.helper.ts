import { INestApplication } from "@nestjs/common";
import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { DataSource } from "typeorm";
import { SETTINGS, Settings } from "../../src/config/settings";
import { DATABASE } from "../../src/database/database";
import { Account, Role } from "../../src/database/models";
import { hashPassword } from "../../src/modules/auth/credentials";

/** Creates an account with a securely hashed password in the app's test database. */
export async function createAuthUser(
  app: INestApplication,
  role: Role,
): Promise<{ account: Account; password: string }> {
  const database = app.get<DataSource>(DATABASE);
  const settings = app.get<Settings>(SETTINGS);
  const password = randomBytes(24).toString("base64url");
  const repository = database.getRepository(Account);
  const account = await repository.save(
    repository.create({
      id: randomUUID(),
      email: `${role.toLowerCase()}-${randomUUID()}@example.test`,
      passwordHash: await hashPassword(password, settings.BCRYPT_ROUNDS),
      role,
      active: true,
    }),
  );
  return { account, password };
}

/** Seeds a real account and returns its authenticated access token. */
export async function getAuthToken(
  app: INestApplication,
  role: Role,
): Promise<string> {
  const { account, password } = await createAuthUser(app, role);
  const response = await request(app.getHttpServer())
    .post("/api/v1/auth/login")
    .send({ email: account.email, password });
  if (
    response.status !== 200 ||
    typeof response.body.accessToken !== "string"
  ) {
    throw new Error(
      `Test authentication failed for ${role}: HTTP ${response.status}`,
    );
  }
  return response.body.accessToken;
}
