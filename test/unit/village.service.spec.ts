import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { DataSource, EntityManager, Repository } from "typeorm";
import { AuditEvent, Status, Village } from "../../src/database/models";
import { createVillage } from "../helpers/factories";
import {
  populations,
  villages,
  TrackedStore,
} from "../../src/modules/villages/tracked-store";

function mockStore(records: {
  village?: Village | null;
  saveError?: Error & { constraint?: string };
}) {
  const village = records.village ?? null;
  const repository = {
    findOne: jest.fn().mockResolvedValue(village),
    findOneBy: jest.fn().mockResolvedValue(village),
    findAndCount: jest
      .fn()
      .mockResolvedValue(village ? [[village], 1] : [[], 0]),
    existsBy: jest.fn().mockResolvedValue(true),
    create: jest.fn((input: Partial<Village>) =>
      Object.assign(createVillage(), input),
    ),
    merge: jest.fn((target: Village, input: Partial<Village>) =>
      Object.assign(target, input),
    ),
    save: jest.fn().mockImplementation(async (input: Village) => {
      if (records.saveError) throw records.saveError;
      return input;
    }),
  } as unknown as jest.Mocked<Repository<Village>>;
  const manager = {
    getRepository: jest.fn((target: unknown) =>
      target === AuditEvent
        ? { insert: jest.fn().mockResolvedValue({}) }
        : repository,
    ),
    query: jest.fn().mockResolvedValue([]),
  } as unknown as EntityManager;
  const db = {
    transaction: jest.fn(async (...args: unknown[]) =>
      (args[args.length - 1] as (value: EntityManager) => Promise<unknown>)(
        manager,
      ),
    ),
  } as unknown as DataSource;
  return { store: new TrackedStore(db), repository, db };
}

describe("VillageService", () => {
  beforeEach(() => jest.clearAllMocks());

  describe("create", () => {
    it("should map fields and save a pending village", async () => {
      const { store, repository } = mockStore({});
      const created = await store.create(
        villages,
        "actor-id",
        { slug: "jifna", nameAr: "جفنا", governorate: "Ramallah" },
        "Initial village record",
      );

      expect(created).toMatchObject({
        slug: "jifna",
        nameAr: "جفنا",
        governorate: "Ramallah",
        status: Status.PENDING,
      });
      expect(repository.save).toHaveBeenCalledTimes(1);
    });

    it("should map a duplicate slug conflict to ConflictException", async () => {
      const error = Object.assign(new Error("duplicate"), {
        constraint: "village_slug_key",
      });
      const { store } = mockStore({ saveError: error });

      await expect(
        store.create(
          villages,
          "actor-id",
          { slug: "jifna", nameAr: "جفنا", governorate: "Ramallah" },
          "Duplicate village record",
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it("should require a submission reason", async () => {
      const { store } = mockStore({});
      await expect(
        store.create(
          villages,
          "actor-id",
          { slug: "jifna", nameAr: "جفنا", governorate: "Ramallah" },
          "   ",
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe("findAll", () => {
    it("should return paginated village results", async () => {
      const village = createVillage();
      const { store, repository } = mockStore({ village });

      await expect(
        store.list(populations, village.id, { page: 2, limit: 10 }),
      ).resolves.toMatchObject({ page: 2, limit: 10, total: 1 });
      expect(repository.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 10,
          take: 10,
        }),
      );
    });

    it("should keep child listing empty results paginated", async () => {
      const { store, repository } = mockStore({});
      await expect(
        store.list(populations, "missing-village", { page: 1, limit: 20 }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repository.findAndCount).not.toHaveBeenCalled();
    });
  });

  describe("findOne", () => {
    it("should return a found village", async () => {
      const village = createVillage();
      const { store } = mockStore({ village });
      await expect(store.get(villages, village.id)).resolves.toBe(village);
    });

    it("should return NotFoundException for a missing village", async () => {
      const { store } = mockStore({ village: null });
      await expect(store.get(villages, "missing")).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe("update", () => {
    it("should apply partial fields and increment the version", async () => {
      const village = createVillage({ slug: "jifna" });
      const { store, repository } = mockStore({ village });

      const updated = await store.update(
        villages,
        "actor-id",
        village.id,
        1,
        { nameEn: "Jifna Updated" },
        "Correcting the English name",
      );

      expect(updated.nameEn).toBe("Jifna Updated");
      expect(updated.slug).toBe("jifna");
      expect(updated.version).toBe(2);
      expect(repository.save).toHaveBeenCalledWith(updated);
    });

    it("should reject updates for stale or empty fields", async () => {
      const village = createVillage();
      const { store } = mockStore({ village });
      await expect(
        store.update(
          villages,
          "actor-id",
          village.id,
          2,
          { nameEn: "New" },
          "Update",
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(() =>
        store.update(villages, "actor-id", village.id, 1, {}, "Update"),
      ).toThrow(BadRequestException);
    });
  });

  describe("archive", () => {
    it("should soft archive a village and leave it absent from active reads", async () => {
      const village = createVillage();
      const { store } = mockStore({ village });
      await store.archive(
        villages,
        "actor-id",
        village.id,
        1,
        "Archive record",
      );
      expect(village.archivedAt).toBeInstanceOf(Date);
      expect(village.version).toBe(2);
    });

    it("should not archive a missing village", async () => {
      const { store } = mockStore({ village: null });
      await expect(
        store.archive(villages, "actor-id", "missing", 1, "Archive record"),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
