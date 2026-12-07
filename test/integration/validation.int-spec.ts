import { INestApplication } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { DataSource } from "typeorm";
import { createApp } from "../../src/application";
import { readSettings } from "../../src/config/settings";
import {
  createHistoricalRecord,
  createPopulationRecord,
  createVillage,
} from "../helpers/factories";
import { createAuthUser } from "../helpers/auth.helper";
import {
  Account,
  AuditEvent,
  Category,
  KnowledgeEntry,
  NameKind,
  NearbyPlace,
  PlaceKind,
  Population,
  Role,
  Source,
  SourceType,
  Village,
  VillageName,
} from "../../src/database/models";
import {
  closeTestDatabase,
  connectTestDatabase,
  truncateTestDatabase,
} from "../helpers/test-db";

type WriteMethod = "post" | "patch";
interface InvalidWriteCase {
  name: string;
  method: WriteMethod;
  path(): string;
  body: object;
  expectedField?: string;
}

describe("validation and invalid requests", () => {
  let database: DataSource;
  let app: INestApplication;
  let token: string;
  let villageId: string;
  let populationId: string;
  let entryId: string;
  let nameId: string;
  let nearbyId: string;
  let accountId: string;
  let sourceId: string;

  beforeAll(async () => {
    database = await connectTestDatabase();
    app = await createApp(readSettings(), true);
    await app.init();
  });

  beforeEach(async () => {
    await truncateTestDatabase(database);
    const { account: adminAccount } = await createAuthUser(app, Role.ADMIN);
    token = await app.get(JwtService).signAsync({ sub: adminAccount.id });
    const village = await database
      .getRepository(Village)
      .save(database.getRepository(Village).create(createVillage()));
    villageId = village.id;
    const source = await database.getRepository(Source).save(
      database.getRepository(Source).create({
        title: "Validation test archive",
        citation: "Collection 8, record 11",
        sourceType: SourceType.ARCHIVE,
      }),
    );
    sourceId = source.id;
    const population = await database
      .getRepository(Population)
      .save(
        database
          .getRepository(Population)
          .create(
            createPopulationRecord(
              { villageId, year: 1945, count: 500 },
              { sourceId },
            ),
          ),
      );
    populationId = population.id;
    const entry = await database
      .getRepository(KnowledgeEntry)
      .save(
        database
          .getRepository(KnowledgeEntry)
          .create(createHistoricalRecord(villageId, { sourceId })),
      );
    entryId = entry.id;
    const name = await database.getRepository(VillageName).save(
      database.getRepository(VillageName).create({
        villageId,
        kind: NameKind.ALTERNATIVE,
        name: "Existing alternate name",
      }),
    );
    nameId = name.id;
    const nearby = await database.getRepository(NearbyPlace).save(
      database.getRepository(NearbyPlace).create({
        villageId,
        kind: PlaceKind.CITY,
        name: "Nearby town",
        relationship: "North of the village",
      }),
    );
    nearbyId = nearby.id;
    const account = await database.getRepository(Account).findOneByOrFail({
      role: Role.ADMIN,
    });
    accountId = account.id;
  });

  afterAll(async () => {
    await app?.close();
    await closeTestDatabase(database);
  });

  const invalidWrites: InvalidWriteCase[] = [
    {
      name: "village create: missing and whitespace required fields",
      method: "post",
      path: () => "/api/v1/villages",
      body: { slug: " ", nameAr: "جفنا", governorate: "Ramallah", reason: " " },
      expectedField: "slug",
    },
    {
      name: "village create: wrong field types and extra fields",
      method: "post",
      path: () => "/api/v1/villages",
      body: {
        slug: "bad-village",
        nameAr: ["not", "text"],
        governorate: "Ramallah",
        reason: "Validation case",
        unexpected: true,
      },
    },
    {
      name: "village update: wrong type and overlong text",
      method: "patch",
      path: () => `/api/v1/villages/${villageId}`,
      body: {
        version: 1,
        reason: "Validation case",
        nameEn: { value: "object" },
        municipality: "x".repeat(201),
      },
    },
    {
      name: "village review: unsupported status and invalid version",
      method: "post",
      path: () => `/api/v1/villages/${villageId}/reviews`,
      body: {
        version: "not-an-integer",
        reason: "Validation case",
        status: "APPROVED",
      },
    },
    {
      name: "name create: unsupported kind",
      method: "post",
      path: () => `/api/v1/villages/${villageId}/names`,
      body: {
        kind: "UNKNOWN",
        name: "Another name",
        reason: "Validation case",
      },
    },
    {
      name: "name update: empty name",
      method: "patch",
      path: () => `/api/v1/villages/${villageId}/names/${nameId}`,
      body: { version: 1, reason: "Validation case", name: "   " },
    },
    {
      name: "population create: wrong numeric type and invalid source",
      method: "post",
      path: () => `/api/v1/villages/${villageId}/population`,
      body: {
        sourceId: "not-a-uuid",
        value: "five",
        referenceYear: 1945,
        reason: "Validation case",
      },
    },
    {
      name: "population update: out-of-range year",
      method: "patch",
      path: () => `/api/v1/villages/${villageId}/population/${populationId}`,
      body: { version: 1, reason: "Validation case", referenceYear: 10000 },
    },
    {
      name: "population create: well-formed but unknown source ID",
      method: "post",
      path: () => `/api/v1/villages/${villageId}/population`,
      body: {
        sourceId: randomUUID(),
        value: 100,
        referenceYear: 1945,
        reason: "Unknown source validation",
      },
    },
    {
      name: "entry create: unsupported category and invalid date",
      method: "post",
      path: () => `/api/v1/villages/${villageId}/entries`,
      body: {
        category: "UNKNOWN",
        kind: "EVENT",
        title: "Invalid entry",
        eventDate: "not-a-date",
        sourceId: randomUUID(),
        reason: "Validation case",
      },
    },
    {
      name: "entry update: wrong description type",
      method: "patch",
      path: () => `/api/v1/villages/${villageId}/entries/${entryId}`,
      body: {
        version: 1,
        reason: "Validation case",
        description: ["not text"],
      },
    },
    {
      name: "nearby create: invalid kind and scalar type",
      method: "post",
      path: () => `/api/v1/villages/${villageId}/nearby-places`,
      body: {
        kind: "COUNTRY",
        name: "Place",
        relationship: "North",
        distanceKm: "near",
        reason: "Validation case",
      },
    },
    {
      name: "nearby update: non-string relationship",
      method: "patch",
      path: () => `/api/v1/villages/${villageId}/nearby-places/${nearbyId}`,
      body: {
        version: 1,
        reason: "Validation case",
        relationship: { direction: "north" },
      },
    },
    {
      name: "name review: invalid version and status",
      method: "post",
      path: () => `/api/v1/villages/${villageId}/names/${nameId}/reviews`,
      body: { version: 0, reason: "", status: "APPROVED" },
    },
    {
      name: "population review: invalid version and status",
      method: "post",
      path: () =>
        `/api/v1/villages/${villageId}/population/${populationId}/reviews`,
      body: { version: 0, reason: "", status: "APPROVED" },
    },
    {
      name: "entry review: invalid version and status",
      method: "post",
      path: () => `/api/v1/villages/${villageId}/entries/${entryId}/reviews`,
      body: { version: 0, reason: "", status: "APPROVED" },
    },
    {
      name: "nearby place review: invalid version and status",
      method: "post",
      path: () =>
        `/api/v1/villages/${villageId}/nearby-places/${nearbyId}/reviews`,
      body: { version: 0, reason: "", status: "APPROVED" },
    },
    {
      name: "source create: placeholder title and reversed date range",
      method: "post",
      path: () => "/api/v1/sources",
      body: {
        title: "placeholder",
        citation: "Archive catalogue, box 4",
        publicationDate: "2000-01-01",
        accessDate: "1999-12-31",
      },
    },
    {
      name: "account create: invalid email, password length, and role",
      method: "post",
      path: () => "/api/v1/accounts",
      body: { email: "not-an-email", password: "short", role: "OWNER" },
    },
    {
      name: "account update: non-boolean active state",
      method: "patch",
      path: () => `/api/v1/accounts/${accountId}`,
      body: { active: "false" },
    },
  ];

  async function rowCounts() {
    const [
      accounts,
      sources,
      villages,
      populations,
      entries,
      names,
      nearby,
      auditEvents,
    ] = await Promise.all([
      database.getRepository(Account).count(),
      database.getRepository(Source).count(),
      database.getRepository(Village).count(),
      database.getRepository(Population).count(),
      database.getRepository(KnowledgeEntry).count(),
      database.getRepository(VillageName).count(),
      database.getRepository(NearbyPlace).count(),
      database.getRepository(AuditEvent).count(),
    ]);
    return {
      accounts,
      sources,
      villages,
      populations,
      entries,
      names,
      nearby,
      auditEvents,
    };
  }

  function expectSafeBadRequest(response: request.Response) {
    expect(response.status).toBe(400);
    expect(response.body).toEqual(
      expect.objectContaining({
        statusCode: 400,
        code: "BAD_REQUEST",
        message: expect.any(String),
        requestId: expect.any(String),
      }),
    );
    expect(Object.keys(response.body).sort()).toEqual(
      expect.arrayContaining(["code", "message", "requestId", "statusCode"]),
    );
    const output = JSON.stringify(response.body);
    expect(output).not.toContain("SELECT ");
    expect(output).not.toContain("QueryFailedError");
    expect(output).not.toMatch(/\bat\s+[^\n]*:\d+:\d+/i);
    expect(response.body).not.toHaveProperty("stack");
  }

  describe.each(invalidWrites)("invalid $name", (testCase) => {
    it("returns a safe validation error and leaves all rows unchanged", async () => {
      const before = await rowCounts();
      const agent = request(app.getHttpServer());
      const call =
        testCase.method === "post"
          ? agent.post(testCase.path())
          : agent.patch(testCase.path());
      const response = await call
        .set("Authorization", `Bearer ${token}`)
        .send(testCase.body);

      expectSafeBadRequest(response);
      if (testCase.expectedField) {
        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining(testCase.expectedField),
          ]),
        );
      }
      expect(await rowCounts()).toEqual(before);
    });
  });

  it.each([
    ["zero page", { page: 0 }],
    ["negative page", { page: -1 }],
    ["page above maximum", { page: 10001 }],
    ["limit over maximum", { limit: 101 }],
    ["zero limit", { limit: 0 }],
    ["very large limit", { limit: 1000000 }],
    ["invalid sort", { sort: "random-column" }],
  ])("rejects invalid village query parameters: %s", async (_label, query) => {
    const before = await rowCounts();
    const response = await request(app.getHttpServer())
      .get("/api/v1/villages")
      .set("Authorization", `Bearer ${token}`)
      .query(query);
    expectSafeBadRequest(response);
    expect(await rowCounts()).toEqual(before);
  });

  it("rejects malformed JSON and unsupported content types without internal errors", async () => {
    const before = await rowCounts();
    const malformed = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .set("Content-Type", "application/json")
      .send('{"email":');
    expectSafeBadRequest(malformed);

    const wrongType = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .set("Content-Type", "text/plain")
      .send("not-json");
    expect([400, 415]).toContain(wrongType.status);
    expect(wrongType.body).toHaveProperty("statusCode", wrongType.status);
    expect(wrongType.body).not.toHaveProperty("stack");
    expect(await rowCounts()).toEqual(before);
  });

  it("returns 400 for malformed UUIDs and 404 for unknown routes and methods", async () => {
    await request(app.getHttpServer())
      .get("/api/v1/villages/not-a-uuid")
      .set("Authorization", `Bearer ${token}`)
      .expect(400);
    await request(app.getHttpServer())
      .get("/api/v1/not-a-real-resource")
      .set("Authorization", `Bearer ${token}`)
      .expect(404);
    await request(app.getHttpServer())
      .put(`/api/v1/villages/${villageId}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ nameEn: "Unsupported method" })
      .expect(404);
  });

  it("stores injection-like text as data without SQL execution or schema changes", async () => {
    const title = "'; DROP TABLE village;-- <script>alert(1)</script>";
    const before = await rowCounts();
    const response = await request(app.getHttpServer())
      .post("/api/v1/sources")
      .set("Authorization", `Bearer ${token}`)
      .send({
        title,
        citation: "Historical record <script>text</script>",
        sourceType: SourceType.ARCHIVE,
      })
      .expect(201);

    const stored = await database
      .getRepository(Source)
      .findOneByOrFail({ id: response.body.id });
    expect(stored.title).toBe(title);
    expect(await database.getRepository(Village).count()).toBe(before.villages);
    const search = await request(app.getHttpServer())
      .get("/api/v1/villages")
      .set("Authorization", `Bearer ${token}`)
      .query({ q: "'; DROP TABLE village;--" })
      .expect(200);
    expect(search.body).toHaveProperty("items");
    expect(await database.getRepository(Village).count()).toBe(before.villages);
  });
});
