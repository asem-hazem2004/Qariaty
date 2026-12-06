import { DynamicModule, INestApplication, Module } from "@nestjs/common";
import { APP_GUARD, NestFactory } from "@nestjs/core";
import { JwtModule } from "@nestjs/jwt";
import { randomBytes, randomUUID } from "node:crypto";
import { DataSource } from "typeorm";
import request from "supertest";
import { configureHttp } from "../../src/common/http";
import { readSettings, SETTINGS, Settings } from "../../src/config/settings";
import { DATABASE } from "../../src/database/database";
import { Account, Role } from "../../src/database/models";
import { AccessGuard } from "../../src/modules/auth/access";
import { LoginController } from "../../src/modules/auth/auth.controller";
import { AuthService } from "../../src/modules/auth/auth.service";
import { hashPassword } from "../../src/modules/auth/credentials";
import { VillageSearchRepository } from "../../src/modules/villages/search.repository";
import { TrackedStore } from "../../src/modules/villages/tracked-store";
import { VillageController } from "../../src/modules/villages/village.controller";

const audience = "qaryati-api";
const issuer = "qaryati";

@Module({})
class AuthRoleTestModule {}

export interface RoleAccountFixture {
  account: Account;
  password: string;
}

export interface AuthenticatedActor {
  role: Role;
  email: string;
  accessToken: string;
}

export type TestActor = AuthenticatedActor | typeof anonymousActor;

export interface AuthTestContext {
  app: INestApplication;
  accounts: Map<string, Account>;
  settings: Settings;
  close(): Promise<void>;
}

export const anonymousActor = { role: null } as const;

export function actorHeaders(actor: TestActor): Record<string, string> {
  return actor.role === null
    ? {}
    : { Authorization: `Bearer ${actor.accessToken}` };
}

export async function createAuthTestContext(): Promise<AuthTestContext> {
  const settings = readSettings({
    NODE_ENV: "test",
    DATABASE_URL: "postgres://localhost/qariaty_test",
    JWT_SECRET: randomBytes(32).toString("hex"),
    BCRYPT_ROUNDS: "10",
    LOG_LEVEL: "silent",
  });
  const accounts = new Map<string, Account>();
  const repository = {
    createQueryBuilder: () => {
      let email = "";
      const query = {
        addSelect: () => query,
        where: (_condition: string, parameters: { email: string }) => {
          email = parameters.email;
          return query;
        },
        getOne: async () => accounts.get(email) ?? null,
      };
      return query;
    },
    findOneBy: async (criteria: { id?: string; active?: boolean }) =>
      [...accounts.values()].find(
        (account) =>
          account.id === criteria.id &&
          (criteria.active === undefined || account.active === criteria.active),
      ) ?? null,
  };
  const database = {
    getRepository: jest.fn(() => repository),
  } as unknown as DataSource;
  const module: DynamicModule = {
    module: AuthRoleTestModule,
    imports: [
      JwtModule.register({
        secret: settings.JWT_SECRET,
        signOptions: {
          algorithm: "HS256",
          expiresIn: settings.JWT_TTL_SECONDS,
          audience,
          issuer,
        },
        verifyOptions: {
          algorithms: ["HS256"],
          audience,
          issuer,
        },
      }),
    ],
    controllers: [LoginController, VillageController],
    providers: [
      { provide: SETTINGS, useValue: settings },
      { provide: DATABASE, useValue: database },
      AuthService,
      {
        provide: VillageSearchRepository,
        useValue: {
          list: jest.fn().mockResolvedValue({
            items: [],
            page: 1,
            limit: 20,
            total: 0,
          }),
        },
      },
      { provide: TrackedStore, useValue: {} },
      { provide: APP_GUARD, useClass: AccessGuard },
    ],
  };
  const app = await NestFactory.create(module, { logger: false });
  configureHttp(app, settings);
  await app.init();

  return {
    app,
    accounts,
    settings,
    close: async () => {
      accounts.clear();
      await app.close();
    },
  };
}

export async function createRoleAccount(
  context: AuthTestContext,
  role: Role,
): Promise<RoleAccountFixture> {
  const email = `role-${role.toLowerCase()}-${randomUUID()}@example.test`;
  const password = randomBytes(24).toString("base64url");
  const account: Account = {
    id: randomUUID(),
    email,
    passwordHash: await hashPassword(password, context.settings.BCRYPT_ROUNDS),
    role,
    active: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  context.accounts.set(email, account);
  return { account, password };
}

export async function authenticateActor(
  app: INestApplication,
  fixture: RoleAccountFixture,
): Promise<AuthenticatedActor> {
  const response = await request(app.getHttpServer())
    .post("/api/v1/auth/login")
    .send({ email: fixture.account.email, password: fixture.password });
  if (
    response.status !== 200 ||
    typeof response.body.accessToken !== "string"
  ) {
    throw new Error(`Test actor login failed with HTTP ${response.status}`);
  }
  return {
    role: fixture.account.role,
    email: fixture.account.email,
    accessToken: response.body.accessToken,
  };
}
