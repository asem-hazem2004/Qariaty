import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { DataSource } from "typeorm";
import { AuditEvent } from "../../src/database/models";
import {
  SourceInput,
  SourceService,
} from "../../src/modules/sources/source.module";

const validSource = {
  title: "Village archive",
  citation: "Collection 2, document 17",
};

async function errors(value: Record<string, unknown>) {
  return validate(plainToInstance(SourceInput, value));
}

describe("source metadata validation", () => {
  it("accepts a source with optional metadata and persists it", async () => {
    const auditRepository = { insert: jest.fn().mockResolvedValue(undefined) };
    const repository = {
      create: jest.fn((input: object) => input),
      save: jest.fn(async (source: object) => source),
    };
    const manager = {
      getRepository: jest.fn((entity: unknown) =>
        entity === AuditEvent ? auditRepository : repository,
      ),
    };
    const service = new SourceService({
      transaction: jest.fn(
        async (operation: (value: typeof manager) => Promise<unknown>) =>
          operation(manager),
      ),
    } as unknown as DataSource);
    const input = plainToInstance(SourceInput, {
      ...validSource,
      sourceType: "WEBSITE",
      publisher: "Local archive",
      url: "https://www.loc.gov/catalogue",
      language: "ar",
      publicationDate: "2020-01-01",
      accessDate: "2025-01-01",
    });

    expect(await validate(input)).toHaveLength(0);
    await service.create("00000000-0000-4000-8000-000000000001", input);
    expect(repository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceType: "WEBSITE",
        publisher: "Local archive",
        publicationDate: "2020-01-01",
        accessDate: "2025-01-01",
      }),
    );
    expect(auditRepository.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        villageId: null,
        resource: "source",
        action: "CREATE",
        before: null,
        after: expect.objectContaining({
          sourceType: "WEBSITE",
        }),
      }),
    );
  });

  it("accepts a source with only the required citation fields", async () => {
    expect(await errors(validSource)).toHaveLength(0);
  });

  it("requires a URL for website sources", async () => {
    const result = await errors({ ...validSource, sourceType: "WEBSITE" });
    expect(result.some((error) => error.property === "url")).toBe(true);
  });

  it("rejects malformed URLs and dates", async () => {
    const result = await errors({
      ...validSource,
      sourceType: "WEBSITE",
      url: "not a URL",
      publicationDate: "2021-02-29",
    });
    expect(result.map((error) => error.property)).toEqual(
      expect.arrayContaining(["url", "publicationDate"]),
    );
  });

  it("rejects common placeholder titles, references and reserved domains", async () => {
    const invalidText = await errors({
      title: "Test",
      citation: "TODO",
    });
    const invalidUrl = await errors({
      ...validSource,
      sourceType: "WEBSITE",
      url: "https://example.org/catalogue",
    });

    expect(invalidText.map((error) => error.property)).toEqual(
      expect.arrayContaining(["title", "citation"]),
    );
    expect(invalidUrl.some((error) => error.property === "url")).toBe(true);
  });

  it("rejects access dates earlier than publication dates", async () => {
    const result = await errors({
      ...validSource,
      publicationDate: "2021-06-02",
      accessDate: "2021-06-01",
    });
    expect(result.some((error) => error.property === "accessDate")).toBe(true);
  });
});
