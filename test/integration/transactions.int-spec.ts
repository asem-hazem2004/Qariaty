import { INestApplication } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import request from "supertest";
import { DataSource } from "typeorm";
import { createApp } from "../../src/application";
import { readSettings } from "../../src/config/settings";
import {
  Account,
  AuditEvent,
  Population,
  Role,
  Source,
  SourceType,
  Village,
} from "../../src/database/models";
import { createAuthUser } from "../helpers/auth.helper";
import { createPopulationRecord, createVillage } from "../helpers/factories";
import {
  closeTestDatabase,
  connectTestDatabase,
  truncateTestDatabase,
} from "../helpers/test-db";

describe("transaction commit, rollback, and resource release", () => {
  let database: DataSource;
  let app: INestApplication;
  let token: string;
  let actorId: string;
  let sourceId: string;

  beforeAll(async () => {
    database = await connectTestDatabase();
    app = await createApp(readSettings(), true);
    await app.init();
  });

  beforeEach(async () => {
    await removeAuditFailureTrigger();
    await truncateTestDatabase(database);
    const { account } = await createAuthUser(app, Role.ADMIN);
    actorId = account.id;
    token = await app.get(JwtService).signAsync({ sub: actorId });
    const source = await database.getRepository(Source).save(
      database.getRepository(Source).create({
        title: "Transaction test archive",
        citation: "Archive 13, page 8",
        sourceType: SourceType.ARCHIVE,
      }),
    );
    sourceId = source.id;
  });

  afterEach(async () => {
    await removeAuditFailureTrigger();
  });

  afterAll(async () => {
    await removeAuditFailureTrigger();
    await app?.close();
    await closeTestDatabase(database);
  });

  async function removeAuditFailureTrigger(): Promise<void> {
    if (!database?.isInitialized) return;
    await database.query(
      "DROP TRIGGER IF EXISTS test_fail_audit_insert ON audit_event",
    );
    await database.query("DROP FUNCTION IF EXISTS test_fail_audit_insert()");
  }

  async function installAuditFailureTrigger(): Promise<void> {
    await database.query(`
      CREATE FUNCTION test_fail_audit_insert() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'injected audit failure for transaction test';
      END;
      $$
    `);
    await database.query(`
      CREATE TRIGGER test_fail_audit_insert
      BEFORE INSERT ON audit_event
      FOR EACH ROW EXECUTE FUNCTION test_fail_audit_insert()
    `);
  }

  async function counts() {
    const [accounts, sources, villages, populations, audits] =
      await Promise.all([
        database.getRepository(Account).count(),
        database.getRepository(Source).count(),
        database.getRepository(Village).count(),
        database.getRepository(Population).count(),
        database.getRepository(AuditEvent).count(),
      ]);
    return { accounts, sources, villages, populations, audits };
  }

  function authHeader() {
    return { Authorization: `Bearer ${token}` };
  }

  function expectSafeInternalError(response: request.Response): void {
    expect(response.status).toBe(500);
    expect(response.body).toEqual(
      expect.objectContaining({
        statusCode: 500,
        code: "INTERNAL_SERVER_ERROR",
        message: "Internal server error",
        requestId: expect.any(String),
      }),
    );
    expect(JSON.stringify(response.body)).not.toContain(
      "injected audit failure",
    );
    expect(JSON.stringify(response.body)).not.toContain("QueryFailedError");
    expect(JSON.stringify(response.body)).not.toMatch(/\bat\s+[^\n]*:\d+:\d+/i);
  }

  it("commits an entity and audit row together on successful source creation", async () => {
    const before = await counts();
    const response = await request(app.getHttpServer())
      .post("/api/v1/sources")
      .set(authHeader())
      .send({
        title: "Committed source",
        citation: "Volume 7, record 3",
        sourceType: SourceType.ARCHIVE,
      })
      .expect(201);

    expect(
      await database.getRepository(Source).findOneBy({ id: response.body.id }),
    ).toEqual(expect.objectContaining({ title: "Committed source" }));
    expect(await database.getRepository(AuditEvent).count()).toBe(
      before.audits + 1,
    );
    expect(await counts()).toMatchObject({
      sources: before.sources + 1,
      audits: before.audits + 1,
    });
  });

  it("rolls back source creation when the audit insert fails after the source write", async () => {
    const before = await counts();
    await installAuditFailureTrigger();

    const response = await request(app.getHttpServer())
      .post("/api/v1/sources")
      .set(authHeader())
      .send({
        title: "Rolled back source",
        citation: "Volume 7, record 4",
        sourceType: SourceType.ARCHIVE,
      });

    expectSafeInternalError(response);
    expect(await counts()).toEqual(before);
    expect(
      await database
        .getRepository(Source)
        .findOneBy({ title: "Rolled back source" }),
    ).toBeNull();
  });

  it("rolls back account creation and role changes when auditing fails", async () => {
    const target = await createAuthUser(app, Role.VIEWER);
    const before = await counts();
    const password = "New-account-password-42";
    await installAuditFailureTrigger();

    const createResponse = await request(app.getHttpServer())
      .post("/api/v1/accounts")
      .set(authHeader())
      .send({
        email: "rollback-account@example.test",
        password,
        role: Role.EDITOR,
      });
    expectSafeInternalError(createResponse);
    expect(await counts()).toEqual(before);
    expect(
      await database
        .getRepository(Account)
        .findOneBy({ email: "rollback-account@example.test" }),
    ).toBeNull();

    await removeAuditFailureTrigger();
    await installAuditFailureTrigger();
    const updateResponse = await request(app.getHttpServer())
      .patch(`/api/v1/accounts/${target.account.id}`)
      .set(authHeader())
      .send({ role: Role.EDITOR });
    expectSafeInternalError(updateResponse);
    expect(await counts()).toEqual(before);
    expect(
      await database
        .getRepository(Account)
        .findOneByOrFail({ id: target.account.id }),
    ).toEqual(expect.objectContaining({ role: Role.VIEWER }));
  });

  it("rolls back village and population writes when the audit insert fails", async () => {
    const before = await counts();
    await installAuditFailureTrigger();

    const villageResponse = await request(app.getHttpServer())
      .post("/api/v1/villages")
      .set(authHeader())
      .send({
        slug: "rollback-village",
        nameAr: "قرية ملغاة",
        governorate: "Ramallah",
        reason: "Testing atomic village creation",
      });
    expectSafeInternalError(villageResponse);
    expect(await counts()).toEqual(before);
    expect(
      await database
        .getRepository(Village)
        .findOneBy({ slug: "rollback-village" }),
    ).toBeNull();

    await removeAuditFailureTrigger();
    const village = await database
      .getRepository(Village)
      .save(
        database
          .getRepository(Village)
          .create(createVillage({ slug: "population-rollback-village" })),
      );
    const withVillage = await counts();
    await installAuditFailureTrigger();
    const populationResponse = await request(app.getHttpServer())
      .post(`/api/v1/villages/${village.id}/population`)
      .set(authHeader())
      .send({
        sourceId,
        value: 100,
        referenceYear: 1945,
        reason: "Testing atomic population creation",
      });
    expectSafeInternalError(populationResponse);
    expect(await counts()).toEqual(withVillage);
    expect(
      await database
        .getRepository(Population)
        .findOneBy({ villageId: village.id }),
    ).toBeNull();
  });

  it("rolls back an updated record when its audit write fails", async () => {
    const village = await database
      .getRepository(Village)
      .save(
        database
          .getRepository(Village)
          .create(createVillage({ slug: "rollback-update-village" })),
      );
    const before = await counts();
    await installAuditFailureTrigger();

    const response = await request(app.getHttpServer())
      .patch(`/api/v1/villages/${village.id}`)
      .set(authHeader())
      .send({
        version: 1,
        reason: "Testing atomic update",
        nameEn: "Should not persist",
      });
    expectSafeInternalError(response);
    expect(await counts()).toEqual(before);
    expect(
      await database.getRepository(Village).findOneByOrFail({ id: village.id }),
    ).toEqual(expect.objectContaining({ version: 1, nameEn: village.nameEn }));
  });

  it("releases connections after 20 repeated rollbacks", async () => {
    const before = await counts();
    await installAuditFailureTrigger();

    for (let index = 0; index < 20; index++) {
      const response = await request(app.getHttpServer())
        .post("/api/v1/sources")
        .set(authHeader())
        .send({
          title: `Rollback retry ${index}`,
          citation: `Archive record ${index}`,
          sourceType: SourceType.ARCHIVE,
        });
      expectSafeInternalError(response);
      expect(await database.getRepository(Source).count()).toBe(before.sources);
    }

    expect(await counts()).toEqual(before);
    await removeAuditFailureTrigger();
    await database.query("SELECT 1");
    await expect(database.getRepository(Source).count()).resolves.toBe(
      before.sources,
    );
  });

  it("allows exactly one of two concurrent creates with the same unique slug", async () => {
    const createVillageRequest = () =>
      request(app.getHttpServer())
        .post("/api/v1/villages")
        .set(authHeader())
        .send({
          slug: "concurrent-unique-village",
          nameAr: "قرية التزامن",
          governorate: "Ramallah",
          reason: "Testing concurrent unique inserts",
        });
    const before = await counts();
    const responses = await Promise.all([
      createVillageRequest(),
      createVillageRequest(),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([
      201, 409,
    ]);
    expect(await database.getRepository(Village).count()).toBe(
      before.villages + 1,
    );
    expect(await database.getRepository(AuditEvent).count()).toBe(
      before.audits + 1,
    );
  });

  it("uses a transaction for rejected business validation without persisting rows", async () => {
    const village = await database
      .getRepository(Village)
      .save(
        database
          .getRepository(Village)
          .create(createVillage({ slug: "business-rollback-village" })),
      );
    const before = await counts();

    const response = await request(app.getHttpServer())
      .post(`/api/v1/villages/${village.id}/population`)
      .set(authHeader())
      .send({
        sourceId: randomUuidForMissingSource(),
        value: 20,
        referenceYear: 1940,
        reason: "Unknown source is rejected",
      });

    expect(response.status).toBe(400);
    expect(response.body).toEqual(
      expect.objectContaining({ statusCode: 400, code: "BAD_REQUEST" }),
    );
    expect(await counts()).toEqual(before);
  });

  it("soft archives the parent atomically without deleting dependent rows", async () => {
    const village = await database
      .getRepository(Village)
      .save(
        database
          .getRepository(Village)
          .create(createVillage({ slug: "soft-delete-village" })),
      );
    const population = await database
      .getRepository(Population)
      .save(
        database
          .getRepository(Population)
          .create(
            createPopulationRecord(
              { villageId: village.id, year: 1945, count: 100 },
              { sourceId },
            ),
          ),
      );

    await request(app.getHttpServer())
      .delete(`/api/v1/villages/${village.id}`)
      .set(authHeader())
      .query({ version: 1, reason: "Soft archive parent" })
      .expect(204);

    expect(
      await database.getRepository(Village).findOneByOrFail({ id: village.id }),
    ).toEqual(expect.objectContaining({ archivedAt: expect.any(Date) }));
    expect(
      await database
        .getRepository(Population)
        .findOneByOrFail({ id: population.id }),
    ).toEqual(
      expect.objectContaining({ archivedAt: null, villageId: village.id }),
    );
  });
});

function randomUuidForMissingSource(): string {
  return "ffffffff-ffff-4fff-8fff-ffffffffffff";
}
