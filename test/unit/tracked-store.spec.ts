import {
  BadRequestException,
  ConflictException,
  ExecutionContext,
  ForbiddenException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import {
  DataSource,
  EntityManager,
  EntityTarget,
  ObjectLiteral,
  Repository,
} from "typeorm";
import {
  AuditEvent,
  Category,
  KnowledgeEntry,
  Population,
  Role,
  Source,
  Status,
  Tracked,
  Village,
} from "../../src/database/models";
import { AuthService } from "../../src/modules/auth/auth.service";
import { AccessGuard } from "../../src/modules/auth/access";
import { VillageController } from "../../src/modules/villages/village.controller";
import {
  EntryInput,
  PopulationInput,
  ReviewInput,
} from "../../src/modules/villages/village.dto";
import {
  entries,
  populations,
  TrackedStore,
  villages,
} from "../../src/modules/villages/tracked-store";

const villageId = "00000000-0000-4000-8000-000000000001";
const sourceId = "00000000-0000-4000-8000-000000000002";
const secondSourceId = "00000000-0000-4000-8000-000000000003";
const actorId = "00000000-0000-4000-8000-000000000004";
const firstPopulationId = "00000000-0000-4000-8000-000000000005";
const secondPopulationId = "00000000-0000-4000-8000-000000000006";

class MemoryDatabase {
  private readonly rows = new Map<object, object[]>();
  private nextId = 0;
  private nextSaveFailure: Error | undefined;
  private nextAuditFailure: Error | undefined;
  private transactionTail: Promise<void> = Promise.resolve();
  readonly manager: EntityManager;
  readonly dataSource: DataSource;

  constructor() {
    this.manager = {
      getRepository: <T extends ObjectLiteral>(target: EntityTarget<T>) =>
        this.repository(target),
    } as unknown as EntityManager;
    this.dataSource = {
      transaction: async (...args: unknown[]) => {
        const operation = args[args.length - 1] as (
          manager: EntityManager,
        ) => Promise<unknown>;
        return this.transact(operation);
      },
    } as unknown as DataSource;
  }

  seed<T extends object>(model: new () => T, ...records: T[]) {
    this.rows.set(model, records);
  }

  list<T extends object>(model: new () => T): T[] {
    return (this.rows.get(model) ?? []) as T[];
  }

  failNextSave() {
    this.nextSaveFailure = new Error("Injected entity save failure");
  }

  failNextAuditInsert() {
    this.nextAuditFailure = new Error("Injected audit write failure");
  }

  private repository<T extends ObjectLiteral>(
    target: EntityTarget<T>,
  ): Repository<T> {
    const model = target as unknown as new () => T;
    const records = (this.rows.get(model) ?? []) as T[];
    this.rows.set(model, records);
    const find = (where: object) =>
      records.find((record) => this.matches(record, where)) ?? null;
    const repository = {
      findOne: async (options: { where: object }) => find(options.where),
      findOneBy: async (where: object) => find(where),
      existsBy: async (where: object) => find(where) !== null,
      findAndCount: async ({
        where,
        skip = 0,
        take = 20,
      }: { where?: object; skip?: number; take?: number } = {}) => {
        const selected = where
          ? records.filter((record) => this.matches(record, where))
          : records;
        return [selected.slice(skip, skip + take), selected.length] as const;
      },
      create: (input: object) => Object.assign(new model(), input),
      merge: (entity: T, ...parts: object[]) => Object.assign(entity, ...parts),
      save: async (entity: T) => this.save(records, entity),
      insert: async (input: object | object[]) => {
        if (target === AuditEvent && this.nextAuditFailure) {
          const error = this.nextAuditFailure;
          this.nextAuditFailure = undefined;
          throw error;
        }
        const values = Array.isArray(input) ? input : [input];
        for (const value of values) {
          const serialized = JSON.parse(JSON.stringify(value)) as object;
          const record = Object.assign(new model(), serialized);
          this.assignId(record);
          records.push(record);
        }
        return { identifiers: [] };
      },
    };
    return repository as unknown as Repository<T>;
  }

  private matches(record: object, where: object): boolean {
    return Object.entries(where as Record<string, unknown>).every(
      ([key, expected]) => {
        const actual = (record as Record<string, unknown>)[key];
        if (expected !== null && typeof expected === "object") {
          return actual == null;
        }
        return actual === expected;
      },
    );
  }

  private async save<T extends ObjectLiteral>(
    records: T[],
    entity: T,
  ): Promise<T> {
    if (this.nextSaveFailure) {
      const error = this.nextSaveFailure;
      this.nextSaveFailure = undefined;
      throw error;
    }
    if (entity instanceof Tracked) {
      entity.status ??= Status.PENDING;
      entity.version ??= 1;
      entity.archivedAt ??= null;
    }
    this.assignId(entity);
    if (entity instanceof Population) {
      const active = records.filter(
        (record) =>
          record !== entity &&
          record instanceof Population &&
          !record.archivedAt &&
          record.villageId === entity.villageId &&
          record.referenceYear === entity.referenceYear,
      );
      if (
        active.some(
          (record) =>
            record.sourceId === entity.sourceId && record.id !== entity.id,
        )
      ) {
        throw { constraint: "population_active_claim" };
      }
      if (
        entity.status === Status.VERIFIED &&
        active.some((record) => record.status === Status.VERIFIED)
      ) {
        throw { constraint: "population_active_verified" };
      }
    }
    const existing = records.findIndex(
      (record) =>
        (record as { id?: string }).id === (entity as { id?: string }).id,
    );
    if (existing < 0) records.push(entity);
    else records[existing] = entity;
    return entity;
  }

  private assignId(entity: object) {
    const identified = entity as { id?: string };
    if (!identified.id) identified.id = `memory-${++this.nextId}`;
  }

  private async transact(
    operation: (manager: EntityManager) => Promise<unknown>,
  ) {
    let release!: () => void;
    const previous = this.transactionTail;
    this.transactionTail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    const snapshot = new Map(
      [...this.rows].map(([model, records]) => [
        model,
        records.map((record) => ({
          original: record,
          copy: Object.assign(
            Object.create(Object.getPrototypeOf(record)) as object,
            record,
          ),
        })),
      ]),
    );
    try {
      return await operation(this.manager);
    } catch (error) {
      this.rows.clear();
      for (const [model, records] of snapshot) {
        this.rows.set(
          model,
          records.map(({ original, copy }) => Object.assign(original, copy)),
        );
      }
      throw error;
    } finally {
      release();
    }
  }
}

function tracked(model: Population): Population;
function tracked(model: KnowledgeEntry): KnowledgeEntry;
function tracked(model: Village): Village;
function tracked<T extends object>(record: T): T {
  return record;
}

function makeVillage() {
  return tracked(
    Object.assign(new Village(), {
      id: villageId,
      slug: "test-village",
      status: Status.PENDING,
      version: 1,
      archivedAt: null,
      historicalOverview: null,
      nameOrigin: null,
      sourceId,
    }),
  );
}

function makePopulation(
  id: string,
  input: Partial<Population> = {},
): Population {
  return tracked(
    Object.assign(new Population(), {
      id,
      villageId,
      sourceId,
      value: 100,
      referenceYear: 2020,
      referenceDate: null,
      status: Status.PENDING,
      version: 1,
      archivedAt: null,
      ...input,
    }),
  );
}

function setup(
  records: {
    populations?: Population[];
    entries?: KnowledgeEntry[];
    sources?: Source[];
    auditEvents?: AuditEvent[];
  } = {},
) {
  const memory = new MemoryDatabase();
  memory.seed(Village, makeVillage());
  memory.seed(
    Source,
    ...(records.sources ?? [
      Object.assign(new Source(), { id: sourceId }),
      Object.assign(new Source(), { id: secondSourceId }),
    ]),
  );
  memory.seed(Population, ...(records.populations ?? []));
  memory.seed(KnowledgeEntry, ...(records.entries ?? []));
  memory.seed(AuditEvent, ...(records.auditEvents ?? []));
  return { memory, store: new TrackedStore(memory.dataSource) };
}

describe("population DTO validation", () => {
  it("requires a reason for review actions", async () => {
    const result = await validate(
      plainToInstance(ReviewInput, {
        version: 1,
        status: Status.REJECTED,
      }),
    );
    expect(result.some((error) => error.property === "reason")).toBe(true);
  });

  it("requires a UUID source and a non-negative integer value", async () => {
    const missingSource = await validate(
      plainToInstance(PopulationInput, {
        value: 5,
        referenceYear: 2020,
        reason: "Testing required source validation",
      }),
    );
    const invalidSource = await validate(
      plainToInstance(PopulationInput, {
        sourceId: "not-a-uuid",
        value: -1,
        referenceYear: 2020.5,
        reason: "Testing field validation",
      }),
    );
    expect(missingSource.some((error) => error.property === "sourceId")).toBe(
      true,
    );
    expect(invalidSource.map((error) => error.property)).toEqual(
      expect.arrayContaining(["sourceId", "value", "referenceYear"]),
    );
  });

  it("requires sources for historical, heritage and landmark entries", async () => {
    const result = await validate(
      plainToInstance(EntryInput, {
        category: Category.HISTORY,
        kind: "EVENT",
        title: "Founding",
        reason: "Adding an event from an archival record",
      }),
    );
    expect(result.some((error) => error.property === "sourceId")).toBe(false);
    const { store } = setup();
    for (const [category, kind] of [
      [Category.HISTORY, "EVENT"],
      [Category.HERITAGE, "CRAFT"],
      [Category.LANDMARK, "SPRING"],
    ] as const) {
      await expect(
        store.create(
          entries,
          actorId,
          { category, kind, title: "Documented claim" },
          "Adding an entry from a cited record",
          villageId,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it("requires a source when village historical text is supplied", async () => {
    const { store } = setup();
    await expect(
      store.create(
        villages,
        actorId,
        {
          slug: "new-village",
          nameAr: "قرية",
          governorate: "Ramallah",
          historicalOverview: "Historical overview",
        },
        "Adding a documented village overview",
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe("tracked review and conflict workflow", () => {
  it("limits the global audit listing to events without a village scope", async () => {
    const globalEvent = Object.assign(new AuditEvent(), {
      id: "global-event",
      villageId: null,
    });
    const villageEvent = Object.assign(new AuditEvent(), {
      id: "village-event",
      villageId,
    });
    const { store } = setup({ auditEvents: [globalEvent, villageEvent] });

    await expect(store.adminAudit({ page: 1, limit: 20 })).resolves.toEqual({
      items: [globalEvent],
      page: 1,
      limit: 20,
      total: 1,
    });
  });

  it("starts new population records pending, audits reviews, and requires resubmission after rejection", async () => {
    const { memory, store } = setup();
    const created = await store.create(
      populations,
      actorId,
      {
        sourceId,
        value: 20,
        referenceYear: 2020,
      },
      "Adding the initial cited population claim",
      villageId,
    );
    expect(created.status).toBe(Status.PENDING);

    const verified = await store.review(
      populations,
      actorId,
      villageId,
      {
        version: 1,
        status: Status.VERIFIED,
        reason: "Citation is authoritative and supports the claim",
      } as ReviewInput,
      created.id,
    );
    expect(verified.status).toBe(Status.VERIFIED);

    const rejected = await store.review(
      populations,
      actorId,
      villageId,
      {
        version: 2,
        status: Status.REJECTED,
        reason: "A conflicting claim needs clarification",
      } as ReviewInput,
      created.id,
    );
    expect(rejected.status).toBe(Status.REJECTED);
    expect(rejected.reviewedBy).toBe(actorId);
    expect(rejected.rejectionReason).toBe(
      "A conflicting claim needs clarification",
    );
    expect(rejected.reviewedAt).toBeInstanceOf(Date);
    await expect(
      store.review(
        populations,
        actorId,
        villageId,
        {
          version: 3,
          status: Status.VERIFIED,
          reason: "Re-review after correction",
        } as ReviewInput,
        created.id,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    const resubmitted = await store.update(
      populations,
      actorId,
      villageId,
      3,
      { value: 21 },
      "Correcting the value using the cited record",
      created.id,
    );
    expect(resubmitted.status).toBe(Status.PENDING);
    const events = memory.list(AuditEvent);
    expect(events.map((event) => event.action)).toEqual([
      "CREATE",
      "VERIFY",
      "REJECT",
      "UPDATE",
    ]);
    expect(events[0].reason).toBe("Adding the initial cited population claim");
    expect(events[3].before).toEqual(
      expect.objectContaining({ status: Status.REJECTED, value: 20 }),
    );
    expect(events[1]).toEqual(
      expect.objectContaining({
        actorId,
        reason: "Citation is authoritative and supports the claim",
      }),
    );
    expect(resubmitted.reviewedBy).toBeNull();
    expect(events[3].reason).toBe(
      "Correcting the value using the cited record",
    );
    expect(events[0]).toEqual(
      expect.objectContaining({
        villageId,
        actorId,
        entityId: created.id,
        resource: "population",
        action: "CREATE",
        before: null,
        after: expect.objectContaining({ id: created.id, value: 20 }),
      }),
    );
    const rejectedWhilePending = await store.review(
      populations,
      actorId,
      villageId,
      {
        version: 4,
        status: Status.REJECTED,
        reason: "The correction remains unsupported",
      } as ReviewInput,
      created.id,
    );
    expect(rejectedWhilePending.status).toBe(Status.REJECTED);
  });

  it("rejects stale updates without changing the saved record or audit", async () => {
    const original = makePopulation(firstPopulationId);
    const { memory, store } = setup({ populations: [original] });
    await expect(
      store.update(
        populations,
        actorId,
        villageId,
        0,
        { value: 999 },
        "Stale correction",
        firstPopulationId,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(original.value).toBe(100);
    expect(memory.list(AuditEvent)).toHaveLength(0);
  });

  it("rolls back a tracked change when saving the record fails", async () => {
    const original = makePopulation(firstPopulationId);
    const { memory, store } = setup({ populations: [original] });
    memory.failNextSave();

    await expect(
      store.update(
        populations,
        actorId,
        villageId,
        1,
        { value: 101 },
        "Correcting a cited population figure",
        firstPopulationId,
      ),
    ).rejects.toThrow("Injected entity save failure");

    expect(original.value).toBe(100);
    expect(original.version).toBe(1);
    expect(memory.list(AuditEvent)).toHaveLength(0);
  });

  it("rolls back a tracked change when its audit event cannot be written", async () => {
    const original = makePopulation(firstPopulationId);
    const { memory, store } = setup({ populations: [original] });
    memory.failNextAuditInsert();

    await expect(
      store.update(
        populations,
        actorId,
        villageId,
        1,
        { value: 101 },
        "Correcting a cited population figure",
        firstPopulationId,
      ),
    ).rejects.toThrow("Injected audit write failure");

    expect(original.value).toBe(100);
    expect(original.version).toBe(1);
    expect(memory.list(AuditEvent)).toHaveLength(0);
  });

  it("allows only one concurrent update using the same record version", async () => {
    const original = makePopulation(firstPopulationId);
    const { memory, store } = setup({ populations: [original] });
    const outcomes = await Promise.allSettled([
      store.update(
        populations,
        actorId,
        villageId,
        1,
        { value: 101 },
        "First concurrent correction",
        firstPopulationId,
      ),
      store.update(
        populations,
        actorId,
        villageId,
        1,
        { value: 102 },
        "Second concurrent correction",
        firstPopulationId,
      ),
    ]);

    expect(
      outcomes.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(1);
    expect(
      outcomes.filter((result) => result.status === "rejected"),
    ).toHaveLength(1);
    expect(original.version).toBe(2);
    expect([101, 102]).toContain(original.value);
    expect(memory.list(AuditEvent)).toHaveLength(1);
  });

  it("rejects invalid source IDs and duplicate active claims", async () => {
    const existing = makePopulation(firstPopulationId);
    const { store } = setup({ populations: [existing] });
    await expect(
      store.create(
        populations,
        actorId,
        {
          sourceId: "00000000-0000-4000-8000-000000000099",
          value: 1,
          referenceYear: 2021,
        },
        "Testing an invalid source reference",
        villageId,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      store.create(
        populations,
        actorId,
        {
          sourceId,
          value: 200,
          referenceYear: 2020,
        },
        "Testing duplicate source claim",
        villageId,
      ),
    ).rejects.toThrow(
      "This source already has an active claim for that village and year",
    );
  });

  it("prevents a second verified claim for a village and year", async () => {
    const verified = makePopulation(firstPopulationId, {
      status: Status.VERIFIED,
    });
    const pending = makePopulation(secondPopulationId, {
      sourceId: secondSourceId,
    });
    const { store } = setup({ populations: [verified, pending] });
    await expect(
      store.review(
        populations,
        actorId,
        villageId,
        {
          version: 1,
          status: Status.VERIFIED,
          reason: "Second claim review",
        } as ReviewInput,
        secondPopulationId,
      ),
    ).rejects.toThrow(
      "A verified claim exists for that year; reject it before verifying another claim",
    );
    expect(verified.status).toBe(Status.VERIFIED);
    expect(pending.status).toBe(Status.PENDING);
  });

  it("requires sources again when verifying historical information", async () => {
    const entry = Object.assign(new KnowledgeEntry(), {
      id: "00000000-0000-4000-8000-000000000007",
      villageId,
      sourceId: null,
      category: "HISTORY",
      kind: "EVENT",
      title: "Historic event",
      status: Status.PENDING,
      version: 1,
      archivedAt: null,
    });
    const { store } = setup({ entries: [entry] });
    await expect(
      store.review(
        entries,
        actorId,
        villageId,
        {
          version: 1,
          status: Status.VERIFIED,
          reason: "Reviewing historical claim",
        } as ReviewInput,
        entry.id,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(entry.status).toBe(Status.PENDING);
  });
});

describe("review authorization", () => {
  it("does not allow editors to verify or reject records", async () => {
    const auth = {
      authenticate: jest.fn().mockResolvedValue({ role: Role.EDITOR }),
    };
    const guard = new AccessGuard(
      auth as unknown as AuthService,
      new Reflector(),
    );
    const context = {
      getHandler: () => VillageController.prototype.review,
      getClass: () => VillageController,
      switchToHttp: () => ({
        getRequest: () => ({
          get: () => "Bearer test-token",
        }),
      }),
    } as unknown as ExecutionContext;

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
