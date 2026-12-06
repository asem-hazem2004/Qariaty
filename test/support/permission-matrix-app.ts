import {
  DynamicModule,
  Global,
  INestApplication,
  Module,
} from "@nestjs/common";
import { APP_GUARD, NestFactory } from "@nestjs/core";
import { JwtModule } from "@nestjs/jwt";
import { randomBytes, randomUUID } from "node:crypto";
import { DataSource, EntityManager } from "typeorm";
import { configureHttp } from "../../src/common/http";
import { readSettings, SETTINGS, Settings } from "../../src/config/settings";
import { DATABASE } from "../../src/database/database";
import { Account, AuditEvent, Role, Source } from "../../src/database/models";
import { AccessGuard } from "../../src/modules/auth/access";
import {
  AccountController,
  LoginController,
} from "../../src/modules/auth/auth.controller";
import { AuthService } from "../../src/modules/auth/auth.service";
import { SourceModule } from "../../src/modules/sources/source.module";
import {
  GEOCODER,
  Geocoder,
} from "../../src/infrastructure/geocoding/nominatim";
import { GeocodingModule } from "../../src/modules/geocoding/geocoding.module";
import { childControllers } from "../../src/modules/villages/child.controller";
import { AuditController } from "../../src/modules/villages/audit.controller";
import { VillageSearchRepository } from "../../src/modules/villages/search.repository";
import { TrackedStore } from "../../src/modules/villages/tracked-store";
import { VillageController } from "../../src/modules/villages/village.controller";
import {
  AuthenticatedActor,
  authenticateActor,
  createRoleAccount,
  RoleAccountFixture,
} from "./auth-test-actors";

const audience = "qaryati-api";
const issuer = "qaryati";

@Global()
@Module({})
class PermissionRuntimeModule {}

@Module({})
class PermissionMatrixModule {}

export interface PermissionMatrixContext {
  app: INestApplication;
  accounts: Map<string, Account>;
  sources: Map<string, Source>;
  auditEvents: AuditEvent[];
  settings: Settings;
  effects: Record<string, number>;
  close(): Promise<void>;
  snapshot(): string;
  failNextAuditWrite(): void;
}

export async function createPermissionMatrixContext(
  logLevel: Settings["LOG_LEVEL"] = "silent",
): Promise<PermissionMatrixContext> {
  const settings = readSettings({
    NODE_ENV: "test",
    DATABASE_URL: "postgres://localhost/qariaty_test",
    JWT_SECRET: randomBytes(32).toString("hex"),
    BCRYPT_ROUNDS: "10",
    LOG_LEVEL: logLevel,
    GEOCODER_USER_AGENT: "Qariaty-tests (security@example.test)",
  });
  const accounts = new Map<string, Account>();
  const sources = new Map<string, Source>();
  const auditEvents: AuditEvent[] = [];
  let auditWriteFailure: Error | undefined;
  const effects: Record<string, number> = {};
  const mark = (key: string) => {
    effects[key] = (effects[key] ?? 0) + 1;
  };

  const accountRepository = {
    create: (values: Partial<Account>) => Object.assign(new Account(), values),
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
    findOneBy: async (criteria: Partial<Account>) =>
      [...accounts.values()].find(
        (account) =>
          (criteria.id === undefined || account.id === criteria.id) &&
          (criteria.email === undefined || account.email === criteria.email) &&
          (criteria.active === undefined ||
            account.active === criteria.active) &&
          (criteria.role === undefined || account.role === criteria.role),
      ) ?? null,
    findAndCount: async ({ skip = 0, take = 20 } = {}) => {
      mark("account:list");
      const values = [...accounts.values()].sort((a, b) =>
        a.email.localeCompare(b.email),
      );
      return [values.slice(skip, skip + take), values.length] as const;
    },
    merge: (target: Account, values: Partial<Account>) =>
      Object.assign(target, values),
    save: async (account: Account) => {
      if (!account.id) account.id = randomUUID();
      if (!account.createdAt) account.createdAt = new Date();
      account.updatedAt = new Date();
      const isUpdate = [...accounts.values()].some(
        (existing) => existing.id === account.id,
      );
      mark(isUpdate ? "account:update" : "account:create");
      accounts.set(account.email, account);
      return account;
    },
  };
  const sourceRepository = {
    create: (values: Partial<Source>) => Object.assign(new Source(), values),
    findAndCount: async ({ skip = 0, take = 20 } = {}) => {
      mark("source:read");
      const values = [...sources.values()];
      return [values.slice(skip, skip + take), values.length] as const;
    },
    findOneBy: async (criteria: Partial<Source>) => {
      mark("source:read");
      return (
        [...sources.values()].find(
          (source) => criteria.id === undefined || source.id === criteria.id,
        ) ?? null
      );
    },
    save: async (source: Source) => {
      if (!source.id) source.id = randomUUID();
      if (!source.createdAt) source.createdAt = new Date();
      mark("source:create");
      sources.set(source.id, source);
      return source;
    },
  };
  const auditRepository = {
    insert: async (input: Partial<AuditEvent> | Partial<AuditEvent>[]) => {
      if (auditWriteFailure) {
        const error = auditWriteFailure;
        auditWriteFailure = undefined;
        throw error;
      }
      const values = Array.isArray(input) ? input : [input];
      for (const value of values) {
        auditEvents.push(
          Object.assign(new AuditEvent(), value, {
            id: randomUUID(),
            createdAt: new Date(),
          }),
        );
      }
      mark("audit:write");
      return { identifiers: [] };
    },
    findAndCount: async ({ skip = 0, take = 20 } = {}) => {
      mark("audit:global");
      const values = auditEvents.filter((event) => event.villageId === null);
      return [values.slice(skip, skip + take), values.length] as const;
    },
  };
  const repositoryFor = (entity: unknown) => {
    if (entity === Source) return sourceRepository;
    if (entity === AuditEvent) return auditRepository;
    return accountRepository;
  };
  const manager = {
    getRepository: repositoryFor,
    query: jest.fn().mockResolvedValue(undefined),
  } as unknown as EntityManager;
  const database = {
    getRepository: repositoryFor,
    transaction: async <T>(
      callback: (transactionManager: EntityManager) => Promise<T>,
    ) => {
      const accountSnapshot = [...accounts].map(
        ([key, account]) => [key, account, { ...account }] as const,
      );
      const sourceSnapshot = [...sources].map(
        ([key, source]) => [key, source, { ...source }] as const,
      );
      const auditSnapshot = auditEvents.map((event) => ({ ...event }));
      const effectsSnapshot = { ...effects };
      try {
        return await callback(manager);
      } catch (error) {
        accounts.clear();
        for (const [key, account, copy] of accountSnapshot)
          accounts.set(key, Object.assign(account, copy));
        sources.clear();
        for (const [key, source, copy] of sourceSnapshot)
          sources.set(key, Object.assign(source, copy));
        auditEvents.splice(
          0,
          auditEvents.length,
          ...auditSnapshot.map((event) =>
            Object.assign(new AuditEvent(), event),
          ),
        );
        for (const key of Object.keys(effects)) delete effects[key];
        Object.assign(effects, effectsSnapshot);
        throw error;
      }
    },
  } as unknown as DataSource;

  const store = {
    list: async (resource: { name: string }) => {
      mark(`${resource.name}:read`);
      return { items: [], page: 1, limit: 20, total: 0 };
    },
    get: async (resource: { name: string }) => {
      mark(`${resource.name}:read`);
      return { id: randomUUID() };
    },
    audit: async () => {
      mark("village:audit");
      return { items: [], page: 1, limit: 20, total: 0 };
    },
    adminAudit: async ({ page = 1, limit = 20 } = {}) => {
      mark("audit:global");
      const items = auditEvents.filter((event) => event.villageId === null);
      return {
        items: items.slice((page - 1) * limit, page * limit),
        page,
        limit,
        total: items.length,
      };
    },
    create: async (resource: { name: string }, actorId: string) => {
      mark(`${resource.name}:create`);
      return { id: randomUUID(), actorId };
    },
    update: async (resource: { name: string }, actorId: string) => {
      mark(`${resource.name}:update`);
      return { id: randomUUID(), actorId };
    },
    review: async (resource: { name: string }, actorId: string) => {
      mark(`${resource.name}:review`);
      return { id: randomUUID(), actorId };
    },
    archive: async (resource: { name: string }) => {
      mark(`${resource.name}:archive`);
    },
  };
  const search = {
    list: jest.fn(async () => {
      mark("village:read");
      return { items: [], page: 1, limit: 20, total: 0 };
    }),
  };
  const runtime: DynamicModule = {
    module: PermissionRuntimeModule,
    global: true,
    providers: [
      { provide: SETTINGS, useValue: settings },
      { provide: DATABASE, useValue: database },
    ],
    exports: [SETTINGS, DATABASE],
  };
  const module: DynamicModule = {
    module: PermissionMatrixModule,
    imports: [
      runtime,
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
      SourceModule,
      GeocodingModule,
    ],
    controllers: [
      LoginController,
      AccountController,
      VillageController,
      AuditController,
      ...childControllers,
    ],
    providers: [
      AuthService,
      { provide: APP_GUARD, useClass: AccessGuard },
      { provide: VillageSearchRepository, useValue: search },
      { provide: TrackedStore, useValue: store },
    ],
  };
  const app = await NestFactory.create(module, { logger: false });
  configureHttp(app, settings);
  const geocoder = app.select(GeocodingModule).get<Geocoder>(GEOCODER);
  jest.spyOn(geocoder, "lookup").mockImplementation(async () => {
    mark("geocoding:lookup");
    return { available: true, attribution: "test", candidates: [] };
  });
  await app.init();

  const snapshot = () =>
    JSON.stringify({
      effects: { ...effects },
      accounts: [...accounts.values()]
        .map(({ id, email, role, active }) => ({ id, email, role, active }))
        .sort((a, b) => a.email.localeCompare(b.email)),
      sources: [...sources.values()]
        .map(({ id, title, citation }) => ({ id, title, citation }))
        .sort((a, b) => a.id.localeCompare(b.id)),
      auditEvents: auditEvents.map(
        ({
          villageId,
          actorId,
          entityId,
          resource,
          action,
          before,
          after,
        }) => ({
          villageId,
          actorId,
          entityId,
          resource,
          action,
          before,
          after,
        }),
      ),
    });

  return {
    app,
    accounts,
    sources,
    auditEvents,
    settings,
    effects,
    close: async () => {
      accounts.clear();
      sources.clear();
      await app.close();
    },
    snapshot,
    failNextAuditWrite: () => {
      auditWriteFailure = new Error("Injected audit write failure");
    },
  };
}

export async function createMatrixActor(
  context: PermissionMatrixContext,
  role: Role,
): Promise<{ fixture: RoleAccountFixture; actor: AuthenticatedActor }> {
  const fixture = await createRoleAccount(context, role);
  const actor = await authenticateActor(context.app, fixture);
  return { fixture, actor };
}
