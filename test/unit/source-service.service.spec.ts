import { NotFoundException } from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { Source, SourceType } from "../../src/database/models";
import {
  SourceInput,
  SourceService,
} from "../../src/modules/sources/source.module";
import { createMockRepository } from "../helpers/mock-repository";

function sourceInput(): SourceInput {
  return Object.assign(new SourceInput(), {
    title: "Village archive",
    citation: "Archive collection 2",
    sourceType: SourceType.BOOK,
  });
}

describe("SourceService", () => {
  beforeEach(() => jest.clearAllMocks());

  it("should list sources with descending deterministic pagination", async () => {
    const source = Object.assign(new Source(), { id: "source-1" });
    const repository = createMockRepository<Source>({
      findAndCount: jest.fn().mockResolvedValue([[source], 1]),
    });
    const db = {
      getRepository: jest.fn().mockReturnValue(repository),
    } as unknown as DataSource;
    const service = new SourceService(db);
    const query = { page: 1, limit: 20 } as Parameters<typeof service.list>[0];

    await expect(service.list(query)).resolves.toMatchObject({
      items: [source],
      total: 1,
    });
    expect(repository.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({
        order: { createdAt: "DESC", id: "DESC" },
        skip: 0,
        take: 20,
      }),
    );
  });

  it("should return a source found by id", async () => {
    const source = Object.assign(new Source(), { id: "source-1" });
    const repository = createMockRepository<Source>({
      findOneBy: jest.fn().mockResolvedValue(source),
    });
    const db = {
      getRepository: jest.fn().mockReturnValue(repository),
    } as unknown as DataSource;
    const service = new SourceService(db);

    await expect(service.get("source-1")).resolves.toBe(source);
    expect(repository.findOneBy).toHaveBeenCalledWith({ id: "source-1" });
  });

  it("should throw NotFoundException when source is missing", async () => {
    const repository = createMockRepository<Source>({
      findOneBy: jest.fn().mockResolvedValue(null),
    });
    const db = {
      getRepository: jest.fn().mockReturnValue(repository),
    } as unknown as DataSource;
    const service = new SourceService(db);

    await expect(service.get("missing")).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it("should create and audit a source", async () => {
    const source = Object.assign(new Source(), {
      id: "source-1",
      sourceType: SourceType.BOOK,
    });
    const repository = createMockRepository<Source>({
      create: jest.fn().mockReturnValue(source),
      save: jest.fn().mockResolvedValue(source),
    });
    const manager = {
      getRepository: jest
        .fn()
        .mockReturnValueOnce(repository)
        .mockReturnValueOnce({ insert: jest.fn().mockResolvedValue({}) }),
    } as unknown as EntityManager;
    const db = {
      transaction: jest.fn(
        async (operation: (value: EntityManager) => Promise<unknown>) =>
          operation(manager),
      ),
    } as unknown as DataSource;
    const service = new SourceService(db);

    await expect(service.create("actor-1", sourceInput())).resolves.toBe(
      source,
    );
    expect(repository.save).toHaveBeenCalledWith(source);
  });

  it("should propagate repository save errors", async () => {
    const error = new Error("source save failed");
    const repository = createMockRepository<Source>({
      create: jest.fn().mockReturnValue(new Source()),
      save: jest.fn().mockRejectedValue(error),
    });
    const manager = {
      getRepository: jest.fn().mockReturnValue(repository),
    } as unknown as EntityManager;
    const db = {
      transaction: jest.fn(
        async (operation: (value: EntityManager) => Promise<unknown>) =>
          operation(manager),
      ),
    } as unknown as DataSource;
    const service = new SourceService(db);

    await expect(service.create("actor-1", sourceInput())).rejects.toBe(error);
  });
});
