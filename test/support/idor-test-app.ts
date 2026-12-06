import {
  DynamicModule,
  Global,
  INestApplication,
  Module,
} from "@nestjs/common";
import { APP_GUARD, NestFactory } from "@nestjs/core";
import { JwtModule, JwtService } from "@nestjs/jwt";
import { randomBytes, randomUUID } from "node:crypto";
import { DataSource, EntityManager } from "typeorm";
import { configureHttp } from "../../src/common/http";
import { readSettings, SETTINGS } from "../../src/config/settings";
import { DATABASE } from "../../src/database/database";
import {
  Account,
  AuditEvent,
  Category,
  KnowledgeEntry,
  NearbyPlace,
  Population,
  Role,
  Status,
  Village,
  VillageName,
} from "../../src/database/models";
import { AccessGuard } from "../../src/modules/auth/access";
import { AccountController } from "../../src/modules/auth/auth.controller";
import { AuthService } from "../../src/modules/auth/auth.service";
import { childControllers } from "../../src/modules/villages/child.controller";
import { TrackedStore } from "../../src/modules/villages/tracked-store";

const audience = "qaryati-api";
const issuer = "qaryati";

@Global()
@Module({})
class IdorRuntimeModule {}

@Module({})
class IdorTestModule {}

export interface IdorTestContext {
  app: INestApplication;
  parentVillageId: string;
  foreignVillageId: string;
  childIds: Record<string, string>;
  accountIds: Map<Role, string>;
  tokens: Map<Role, string>;
  snapshot(): string;
  close(): Promise<void>;
}

export async function createIdorTestContext(): Promise<IdorTestContext> {
  const settings = readSettings({
    NODE_ENV: "test",
    DATABASE_URL: "postgres://localhost/qariaty_test",
    JWT_SECRET: randomBytes(32).toString("hex"),
    BCRYPT_ROUNDS: "10",
    LOG_LEVEL: "silent",
  });
  const parentVillageId = randomUUID();
  const foreignVillageId = randomUUID();
  const childIds = {
    names: randomUUID(),
    population: randomUUID(),
    entries: randomUUID(),
    "nearby-places": randomUUID(),
  };
  const parentVillage = Object.assign(new Village(), {
    id: parentVillageId,
    archivedAt: null,
  });
  const foreignVillage = Object.assign(new Village(), {
    id: foreignVillageId,
    archivedAt: null,
  });
  const villages = [parentVillage, foreignVillage];
  const children = [
    Object.assign(new VillageName(), {
      id: childIds.names,
      villageId: foreignVillageId,
      name: "Protected foreign name",
      kind: "ALTERNATIVE",
      status: Status.PENDING,
      version: 1,
      archivedAt: null,
    }),
    Object.assign(new Population(), {
      id: childIds.population,
      villageId: foreignVillageId,
      sourceId: randomUUID(),
      value: 42,
      referenceYear: 2020,
      status: Status.PENDING,
      version: 1,
      archivedAt: null,
    }),
    Object.assign(new KnowledgeEntry(), {
      id: childIds.entries,
      villageId: foreignVillageId,
      sourceId: randomUUID(),
      category: Category.HISTORY,
      kind: "EVENT",
      title: "Protected foreign event",
      status: Status.PENDING,
      version: 1,
      archivedAt: null,
    }),
    Object.assign(new NearbyPlace(), {
      id: childIds["nearby-places"],
      villageId: foreignVillageId,
      kind: "CITY",
      name: "Protected foreign place",
      relationship: "North",
      status: Status.PENDING,
      version: 1,
      archivedAt: null,
    }),
  ];
  const accounts = new Map<string, Account>();
  const accountIds = new Map<Role, string>();
  const roles = Object.values(Role);
  for (const role of roles) {
    const account: Account = {
      id: randomUUID(),
      email: `idor-${role.toLowerCase()}-${randomUUID()}@example.test`,
      passwordHash: "unused-in-this-test",
      role,
      active: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    accounts.set(account.id, account);
    accountIds.set(role, account.id);
  }
  let writeCount = 0;
  let auditCount = 0;

  const accountRepository = {
    findOneBy: async (criteria: Partial<Account>) =>
      [...accounts.values()].find(
        (account) =>
          (criteria.id === undefined || account.id === criteria.id) &&
          (criteria.active === undefined ||
            account.active === criteria.active) &&
          (criteria.role === undefined || account.role === criteria.role),
      ) ?? null,
  };
  const villageRepository = {
    findOne: async ({ where }: { where: Record<string, unknown> }) => {
      const village = villages.find((candidate) => candidate.id === where.id);
      if (!village) return null;
      if (where.archivedAt && village.archivedAt !== null) return null;
      return village;
    },
  };
  const childRepositories = new Map<
    object,
    {
      findOneBy(where: Record<string, unknown>): Promise<object | null>;
      merge(entity: object, ...parts: object[]): object;
      save(entity: object): Promise<object>;
    }
  >();
  for (const child of children) {
    const repository = {
      findOneBy: async (where: Record<string, unknown>) => {
        const row = children.find((candidate) => {
          if (candidate.constructor !== child.constructor) return false;
          const values = candidate as unknown as Record<string, unknown>;
          return Object.entries(where).every(([key, expected]) => {
            if (key === "archivedAt") return values.archivedAt === null;
            return values[key] === expected;
          });
        });
        return row ?? null;
      },
      merge: (entity: object, ...parts: object[]) =>
        Object.assign(entity, ...parts),
      save: async (entity: object) => {
        writeCount++;
        return entity;
      },
    };
    childRepositories.set(child.constructor, repository);
  }
  const auditRepository = {
    insert: async () => {
      auditCount++;
      return { identifiers: [] };
    },
  };
  const repositoryFor = (entity: unknown) => {
    if (entity === Account) return accountRepository;
    if (entity === Village) return villageRepository;
    if (entity === AuditEvent) return auditRepository;
    const repository = childRepositories.get(entity as object);
    if (!repository)
      throw new Error(`Unexpected repository requested: ${String(entity)}`);
    return repository;
  };
  const manager = {
    getRepository: repositoryFor,
    query: jest.fn().mockResolvedValue(undefined),
  } as unknown as EntityManager;
  const database = {
    getRepository: repositoryFor,
    transaction: async (...args: unknown[]) => {
      const callback = args[args.length - 1] as (
        transactionManager: EntityManager,
      ) => Promise<unknown>;
      return callback(manager);
    },
  } as unknown as DataSource;
  const runtime: DynamicModule = {
    module: IdorRuntimeModule,
    global: true,
    providers: [
      { provide: SETTINGS, useValue: settings },
      { provide: DATABASE, useValue: database },
    ],
    exports: [SETTINGS, DATABASE],
  };
  const module: DynamicModule = {
    module: IdorTestModule,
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
    ],
    controllers: [AccountController, ...childControllers],
    providers: [
      AuthService,
      TrackedStore,
      { provide: APP_GUARD, useClass: AccessGuard },
    ],
  };
  const app = await NestFactory.create(module, { logger: false });
  configureHttp(app, settings);
  await app.init();
  const jwt = app.get(JwtService);
  const tokens = new Map<Role, string>();
  for (const role of roles) {
    const account = [...accounts.values()].find(
      (candidate) => candidate.role === role,
    );
    if (!account) throw new Error(`Missing ${role} fixture`);
    tokens.set(role, await jwt.signAsync({ sub: account.id }));
  }

  const snapshot = () =>
    JSON.stringify({
      villages: villages.map(({ id, archivedAt }) => ({ id, archivedAt })),
      children: children.map((child) => ({
        id: child.id,
        villageId: child.villageId,
        status: child.status,
        version: child.version,
        archivedAt: child.archivedAt,
        name: "name" in child ? child.name : undefined,
        value: "value" in child ? child.value : undefined,
        title: "title" in child ? child.title : undefined,
      })),
      accounts: [...accounts.values()]
        .map(({ id, role, active }) => ({ id, role, active }))
        .sort((a, b) => a.id.localeCompare(b.id)),
      writeCount,
      auditCount,
    });

  return {
    app,
    parentVillageId,
    foreignVillageId,
    childIds,
    accountIds,
    tokens,
    snapshot,
    close: () => app.close(),
  };
}
