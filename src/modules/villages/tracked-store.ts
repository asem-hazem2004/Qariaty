import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  DataSource,
  DeepPartial,
  EntityManager,
  FindOptionsOrder,
  FindOptionsWhere,
  IsNull,
  Repository,
} from "typeorm";
import { offset, Page, PageQuery, pageOf } from "../../common/http";
import { DATABASE } from "../../database/database";
import {
  AuditAction,
  AuditEvent,
  Category,
  KnowledgeEntry,
  NameKind,
  NearbyPlace,
  Population,
  Source,
  Status,
  Village,
  VillageChild,
  VillageName,
} from "../../database/models";
import {
  checkCoordinates,
  checkEntry,
  checkNearby,
  checkPopulation,
  checkReview,
  checkVersion,
} from "./rules";
import { ReviewInput } from "./village.dto";

type RecordEntity = Village | VillageChild;
type EntityClass<T> = new () => T;

export interface TrackedResource<T extends RecordEntity> {
  model: EntityClass<T>;
  name: string;
  order?: FindOptionsOrder<T>;
  filter?: (query: PageQuery) => FindOptionsWhere<T>;
  validate?: (record: T, manager: EntityManager) => void | Promise<void>;
}

export const villages: TrackedResource<Village> = {
  model: Village,
  name: "village",
  validate: checkCoordinates,
};
export const names: TrackedResource<VillageName> = {
  model: VillageName,
  name: "names",
};
export const populations: TrackedResource<Population> = {
  model: Population,
  name: "population",
  validate: checkPopulation,
  order: {
    referenceYear: "DESC",
    referenceDate: { direction: "DESC", nulls: "LAST" },
    id: "ASC",
  },
};
export const entries: TrackedResource<KnowledgeEntry> = {
  model: KnowledgeEntry,
  name: "entries",
  order: {
    eventDate: { direction: "ASC", nulls: "LAST" },
    createdAt: "ASC",
    id: "ASC",
  },
  filter: (
    query: PageQuery & Partial<Pick<KnowledgeEntry, "category" | "status">>,
  ) => ({
    ...(query.category && { category: query.category }),
    ...(query.status && { status: query.status }),
  }),
  validate: checkEntry,
};
export const nearby: TrackedResource<NearbyPlace> = {
  model: NearbyPlace,
  name: "nearby-places",
  validate: async (place, manager) => {
    checkNearby(place.villageId, place);
    if (
      place.targetVillageId &&
      !(await manager
        .getRepository(Village)
        .existsBy({ id: place.targetVillageId, archivedAt: IsNull() }))
    ) {
      throw new BadRequestException("Linked village must exist and be active");
    }
  },
};

const conflicts: Record<string, string> = {
  village_slug_key: "Village slug is reserved",
  village_name_active_unique: "This village name already exists",
  population_active_claim:
    "This source already has an active claim for that village and year",
  population_active_verified:
    "A verified claim exists for that year; reject it before verifying another claim",
};

@Injectable()
export class TrackedStore {
  constructor(@Inject(DATABASE) private readonly db: DataSource) {}

  /** Lists active child records in a repeatable-read page. */
  async list<T extends VillageChild>(
    resource: TrackedResource<T>,
    villageId: string,
    query: PageQuery,
  ): Promise<Page<T>> {
    return this.db.transaction("REPEATABLE READ", async (manager) => {
      await this.requireVillage(manager, villageId);
      const where = {
        villageId,
        archivedAt: IsNull(),
        ...resource.filter?.(query),
      } as FindOptionsWhere<T>;
      const order =
        resource.order ??
        ({ createdAt: "ASC", id: "ASC" } as FindOptionsOrder<T>);
      const [records, total] = await manager
        .getRepository(resource.model)
        .findAndCount({
          where,
          order,
          skip: offset(query),
          take: query.limit,
        });
      return pageOf(records, total, query);
    });
  }

  /** Retrieves an active village or one of its active child records. */
  async get<T extends RecordEntity>(
    resource: TrackedResource<T>,
    villageId: string,
    id?: string,
  ): Promise<T> {
    return this.db.transaction("REPEATABLE READ", async (manager) => {
      const parent = await this.requireVillage(manager, villageId);
      return id
        ? this.requireChild(
            manager.getRepository(resource.model),
            parent.id,
            id,
          )
        : (parent as T);
    });
  }

  /** Lists a village's audit history in newest-first order. */
  async audit(villageId: string, query: PageQuery): Promise<Page<AuditEvent>> {
    return this.db.transaction("REPEATABLE READ", async (manager) => {
      if (!(await manager.getRepository(Village).existsBy({ id: villageId }))) {
        throw new NotFoundException("Village not found");
      }
      const [records, total] = await manager
        .getRepository(AuditEvent)
        .findAndCount({
          where: { villageId },
          order: { createdAt: "DESC", id: "DESC" },
          skip: offset(query),
          take: query.limit,
        });
      return pageOf(records, total, query);
    });
  }

  /** Lists global audit events in newest-first order. */
  async adminAudit(query: PageQuery): Promise<Page<AuditEvent>> {
    return this.db.transaction("REPEATABLE READ", async (manager) => {
      const [records, total] = await manager
        .getRepository(AuditEvent)
        .findAndCount({
          where: { villageId: IsNull() },
          order: { createdAt: "DESC", id: "DESC" },
          skip: offset(query),
          take: query.limit,
        });
      return pageOf(records, total, query);
    });
  }

  /** Creates a tracked record and its audit event atomically. */
  create<T extends RecordEntity>(
    resource: TrackedResource<T>,
    actorId: string,
    input: DeepPartial<NoInfer<T>>,
    reason: string,
    villageId?: string,
  ): Promise<T> {
    return this.write(async (manager) => {
      const parent = villageId
        ? await this.requireVillage(manager, villageId, true)
        : undefined;
      const repository = manager.getRepository(resource.model);
      if (!reason.trim())
        throw new BadRequestException("A submission reason is required");
      const fields = parent ? { ...input, villageId: parent.id } : input;
      const created = repository.create(fields);
      await this.validate(resource, created, manager);
      const saved = await repository.save(created);
      await this.log(
        manager,
        parent?.id ?? saved.id,
        actorId,
        resource.name,
        "CREATE",
        null,
        saved,
        reason,
      );
      return saved;
    });
  }

  /** Updates a tracked record and resets its review state. */
  update<T extends RecordEntity>(
    resource: TrackedResource<T>,
    actorId: string,
    villageId: string,
    version: number,
    fields: DeepPartial<NoInfer<T>>,
    reason: string,
    id?: string,
  ): Promise<T> {
    if (!Object.keys(fields).length)
      throw new BadRequestException("Provide at least one field to update");
    if (!reason.trim())
      throw new BadRequestException("A change reason is required");
    return this.change(
      resource,
      actorId,
      villageId,
      id,
      version,
      "UPDATE",
      reason,
      async (record, repository, manager) => {
        repository.merge(record, fields);
        record.status = Status.PENDING;
        record.reviewedBy = null;
        record.reviewedAt = null;
        record.rejectionReason = null;
        await this.validate(resource, record, manager);
      },
    );
  }

  /** Reviews a tracked record and persists its review metadata atomically. */
  review<T extends RecordEntity>(
    resource: TrackedResource<T>,
    actorId: string,
    villageId: string,
    review: ReviewInput,
    id?: string,
  ): Promise<T> {
    return this.change(
      resource,
      actorId,
      villageId,
      id,
      review.version,
      review.status === Status.VERIFIED ? "VERIFY" : "REJECT",
      review.reason,
      async (record, _repository, manager) => {
        checkReview(record, review.status);
        if (!review.reason.trim()) {
          throw new BadRequestException("A review reason is required");
        }
        if (review.status === Status.VERIFIED) {
          await this.validate(resource, record, manager);
        }
        record.status = review.status;
        record.reviewedBy = actorId;
        record.reviewedAt = new Date();
        record.rejectionReason =
          review.status === Status.REJECTED ? review.reason : null;
      },
    );
  }

  /** Soft-archives a tracked record and records the change. */
  async archive<T extends RecordEntity>(
    resource: TrackedResource<T>,
    actorId: string,
    villageId: string,
    version: number,
    reason: string,
    id?: string,
  ): Promise<void> {
    if (!reason.trim())
      throw new BadRequestException("A change reason is required");
    await this.change(
      resource,
      actorId,
      villageId,
      id,
      version,
      "ARCHIVE",
      reason,
      (record) => {
        record.archivedAt = new Date();
      },
    );
  }

  private change<T extends RecordEntity>(
    resource: TrackedResource<T>,
    actorId: string,
    villageId: string,
    id: string | undefined,
    version: number,
    action: AuditAction,
    reason: string,
    modify: (
      record: T,
      repository: Repository<T>,
      manager: EntityManager,
    ) => void | Promise<void>,
  ): Promise<T> {
    return this.write(async (manager) => {
      const parent = await this.requireVillage(manager, villageId, true);
      const repository = manager.getRepository(resource.model);
      const record = id
        ? await this.requireChild(repository, parent.id, id)
        : (parent as T);
      checkVersion(record, version);
      const before = { ...record };
      await modify(record, repository, manager);
      record.version++;
      const saved = await repository.save(record);
      await this.log(
        manager,
        parent.id,
        actorId,
        resource.name,
        action,
        before,
        saved,
        reason,
      );
      return saved;
    });
  }

  private async validate<T extends RecordEntity>(
    resource: TrackedResource<T>,
    record: T,
    manager: EntityManager,
  ): Promise<void> {
    const requiresSource =
      record instanceof Population ||
      (record instanceof Village &&
        (record.nameOrigin != null || record.historicalOverview != null)) ||
      (record instanceof VillageName && record.kind === NameKind.HISTORICAL) ||
      (record instanceof KnowledgeEntry &&
        [Category.HISTORY, Category.HERITAGE, Category.LANDMARK].includes(
          record.category,
        ));
    if (requiresSource && !record.sourceId) {
      throw new BadRequestException(
        "A source is required for this historical or population record",
      );
    }
    if (
      record.sourceId &&
      !(await manager.getRepository(Source).existsBy({ id: record.sourceId }))
    ) {
      throw new BadRequestException("Source does not exist");
    }
    await resource.validate?.(record, manager);
  }

  private async requireVillage(
    manager: EntityManager,
    id: string,
    lock = false,
  ): Promise<Village> {
    const parent = await manager.getRepository(Village).findOne({
      where: { id, archivedAt: IsNull() },
      ...(lock && { lock: { mode: "pessimistic_write" as const } }),
    });
    if (!parent) throw new NotFoundException("Village not found");
    return parent;
  }

  private async requireChild<T extends RecordEntity>(
    repository: Repository<T>,
    villageId: string,
    id: string,
  ): Promise<T> {
    const record = await repository.findOneBy({
      id,
      villageId,
      archivedAt: IsNull(),
    } as unknown as FindOptionsWhere<T>);
    if (!record) throw new NotFoundException("Village record not found");
    return record;
  }

  private async log(
    manager: EntityManager,
    villageId: string,
    actorId: string,
    resource: string,
    action: AuditAction,
    before: object | null,
    after: RecordEntity,
    reason: string,
  ): Promise<void> {
    await manager.getRepository(AuditEvent).insert({
      villageId,
      actorId,
      resource,
      entityId: after.id,
      action,
      reason,
      before,
      after,
    });
  }

  private async write<T>(
    operation: (manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.db.transaction(operation);
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "constraint" in error &&
        typeof error.constraint === "string"
      ) {
        const message = Object.hasOwn(conflicts, error.constraint)
          ? conflicts[error.constraint]
          : undefined;
        if (message) throw new ConflictException(message);
      }
      throw error;
    }
  }
}
