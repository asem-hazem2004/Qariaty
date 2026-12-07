import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { performance } from "node:perf_hooks";
import { DataSource } from "typeorm";
import { createApp } from "../../../src/application";
import { readSettings } from "../../../src/config/settings";
import { DATABASE } from "../../../src/database/database";
import {
  NameKind,
  Status,
  Village,
  VillageName,
} from "../../../src/database/models";
import { VillageQuery } from "../../../src/modules/villages/village.dto";
import { VillageSearchRepository } from "../../../src/modules/villages/search.repository";
import { createVillage } from "../../helpers/factories";
import {
  closeTestDatabase,
  connectTestDatabase,
  truncateTestDatabase,
} from "../../helpers/test-db";

describe("raw SQL: village search", () => {
  let database: DataSource;
  let app: INestApplication;
  let search: VillageSearchRepository;

  beforeAll(async () => {
    database = await connectTestDatabase();
    search = new VillageSearchRepository(database);
    app = await createApp(readSettings(), true);
    await app.init();
  });

  beforeEach(async () => {
    await truncateTestDatabase(database);
  });

  afterAll(async () => {
    await app?.close();
    await closeTestDatabase(database);
  });

  function query(overrides: Partial<VillageQuery> = {}): VillageQuery {
    return Object.assign(new VillageQuery(), overrides);
  }

  async function saveVillage(overrides: Partial<Village> = {}) {
    return database.getRepository(Village).save(createVillage(overrides));
  }

  async function saveName(
    villageId: string,
    name: string,
    archivedAt: Date | null = null,
  ) {
    return database.getRepository(VillageName).save(
      database.getRepository(VillageName).create({
        villageId,
        sourceId: null,
        kind: NameKind.ALTERNATIVE,
        name,
        language: "en",
        archivedAt,
      }),
    );
  }

  it("finds current and active alternate names with case-insensitive filters and exact totals", async () => {
    const primaryMatch = await saveVillage({
      slug: "alpha-village",
      nameAr: "قرية جفنا",
      nameEn: "Jifna",
      governorate: "Ramallah",
    });
    const alternateMatch = await saveVillage({
      slug: "beta-village",
      nameAr: "قرية أخرى",
      nameEn: null,
      governorate: "Ramallah",
    });
    await saveName(primaryMatch.id, "Jifna local name");
    await saveName(alternateMatch.id, "Jifna al-Balad");

    const otherGovernorate = await saveVillage({
      slug: "gamma-village",
      nameAr: "قرية ثالثة",
      nameEn: "Other",
      governorate: "Jerusalem",
    });
    await saveName(otherGovernorate.id, "Jifna in Jerusalem");

    const archivedNameVillage = await saveVillage({
      slug: "delta-village",
      nameAr: "قرية رابعة",
      nameEn: "Other",
      governorate: "Ramallah",
    });
    await saveName(
      archivedNameVillage.id,
      "Jifna archived name",
      new Date("2020-01-01T00:00:00.000Z"),
    );
    await saveVillage({
      slug: "archived-village",
      nameAr: "قرية مؤرشفة",
      nameEn: "Jifna archived village",
      governorate: "Ramallah",
      archivedAt: new Date("2020-01-01T00:00:00.000Z"),
    });

    const result = await search.list(
      query({ q: "jifna", governorate: "RAMALLAH" }),
    );

    // Two active Ramallah villages match; archived rows and other governorates do not.
    expect(result.items.map((village) => village.slug)).toEqual([
      "alpha-village",
      "beta-village",
    ]);
    expect(result.total).toBe(2);
    expect(typeof result.total).toBe("number");
    expect(result.items[1].nameEn).toBeNull();
    expect(result.items[0].createdAt).toBeInstanceOf(Date);

    const pending = await search.list(
      query({
        q: "jifna",
        governorate: "ramallah",
        status: Status.PENDING,
      }),
    );
    expect(pending.items.map((village) => village.slug)).toEqual([
      "alpha-village",
      "beta-village",
    ]);
    expect(pending.total).toBe(2);
  });

  it("returns an empty result for no matches and preserves totals on an empty page", async () => {
    expect(await search.list(query())).toEqual({
      items: [],
      page: 1,
      limit: 20,
      total: 0,
    });

    await saveVillage({
      slug: "single-village",
      nameAr: "قرية وحيدة",
      nameEn: null,
    });
    const beyondLastPage = await search.list(
      query({ q: "قرية", page: 2, limit: 1 }),
    );

    expect(beyondLastPage).toEqual({
      items: [],
      page: 2,
      limit: 1,
      total: 1,
    });
  });

  it("uses deterministic ordering for tied names across paginated results", async () => {
    const createdAt = new Date("2020-01-01T00:00:00.000Z");
    const ids = [
      "00000000-0000-4000-8000-000000000001",
      "00000000-0000-4000-8000-000000000002",
      "00000000-0000-4000-8000-000000000003",
    ];
    await database.getRepository(Village).insert(
      ids.map((id, index) =>
        createVillage({
          id,
          slug: `tie-village-${index}`,
          nameAr: "قرية مشتركة",
          nameEn: "Shared Name",
          createdAt,
          updatedAt: createdAt,
        }),
      ),
    );

    const firstNamePage = await search.list(
      query({ sort: "name", page: 1, limit: 2 }),
    );
    const secondNamePage = await search.list(
      query({ sort: "name", page: 2, limit: 2 }),
    );
    expect(firstNamePage.items.map((village) => village.id)).toEqual(
      ids.slice(0, 2),
    );
    expect(secondNamePage.items.map((village) => village.id)).toEqual([ids[2]]);
    expect(secondNamePage.total).toBe(3);

    const newest = await search.list(query({ sort: "newest", limit: 3 }));
    expect(newest.items.map((village) => village.id)).toEqual(
      [...ids].reverse(),
    );
  });

  it.each(["'", '"', ";", "--", "%", "_", "' OR 1=1; --"])(
    "treats the search value %j as literal parameter data",
    async (payload) => {
      await saveVillage({
        slug: "safe-village",
        nameAr: "قرية آمنة",
        nameEn: "Safe Village",
      });

      const requestQuery = query({ q: payload });
      const built = search.build(requestQuery);
      const result = await search.list(requestQuery);

      expect(built.sql).toContain("LIKE lower($1)");
      expect(built.values).toContain(`%${payload.replace(/[\\%_]/g, "\\$&")}%`);
      if (payload.includes("OR 1=1")) expect(built.sql).not.toContain("OR 1=1");
      expect(result.items).toEqual([]);
      expect(result.total).toBe(0);
      expect(await database.getRepository(Village).count()).toBe(1);
    },
  );

  it("binds governorate and pagination values instead of concatenating them into SQL", async () => {
    const payload = "Ramallah' OR TRUE; --";
    const built = search.build(
      query({ governorate: payload, page: 3, limit: 5 }),
    );
    expect(built.sql).not.toContain(payload);
    expect(built.values).toEqual([payload, 5, 10]);

    await saveVillage({
      slug: "safe-filter-village",
      nameAr: "قرية آمنة",
      nameEn: "Safe Village",
      governorate: "Ramallah",
    });
    const result = await search.list(query({ governorate: payload }));
    expect(result.items).toEqual([]);
    expect(result.total).toBe(0);
    expect(await database.getRepository(Village).count()).toBe(1);
  });

  it("returns the first page of 1,000 seeded rows within the performance bound", async () => {
    const villages = Array.from({ length: 1000 }, (_, index) =>
      createVillage({
        slug: `performance-village-${String(index).padStart(4, "0")}`,
        nameAr: `قرية أداء ${index}`,
        nameEn: index % 2 === 0 ? "Performance Archive" : "Control Village",
      }),
    );
    await database.getRepository(Village).insert(villages);
    const requestQuery = query({ q: "Performance Archive", limit: 10 });

    await search.list(requestQuery);
    const startedAt = performance.now();
    const result = await search.list(requestQuery);
    const durationMs = performance.now() - startedAt;

    // Exactly every other seeded row has this name; the page contains the first ten of 500.
    expect(result.total).toBe(500);
    expect(result.items).toHaveLength(10);
    expect(durationMs).toBeLessThan(500);
  });

  it("maps a failed database readiness query to a safe 503 response", async () => {
    await request(app.getHttpServer())
      .get("/api/v1/health")
      .expect(200)
      .expect({ status: "ok" });

    await app.get<DataSource>(DATABASE).destroy();
    const response = await request(app.getHttpServer())
      .get("/api/v1/health")
      .expect(503);

    expect(response.body).toEqual(
      expect.objectContaining({
        statusCode: 503,
        code: "SERVICE_UNAVAILABLE",
        message: "Database unavailable",
        requestId: expect.any(String),
      }),
    );
    expect(JSON.stringify(response.body)).not.toMatch(
      /QueryFailedError|Connection is not established| at [^\n]*:\d+:\d+/i,
    );
  });
});
