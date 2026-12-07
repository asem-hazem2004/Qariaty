import { INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { DataSource } from "typeorm";
import { createApp } from "../../src/application";
import { readSettings } from "../../src/config/settings";
import {
  Account,
  Category,
  KnowledgeEntry,
  Population,
  Role,
  Source,
  SourceType,
  Status,
  Village,
} from "../../src/database/models";
import { hashPassword } from "../../src/modules/auth/credentials";
import {
  closeTestDatabase,
  connectTestDatabase,
  truncateTestDatabase,
} from "../helpers/test-db";
import {
  createHistoricalRecord,
  createPopulationRecord,
} from "../helpers/factories";

describe("population and historical records with real database", () => {
  let database: DataSource;
  let app: INestApplication;
  let token: string;
  let village: Village;
  let source: Source;

  beforeAll(async () => {
    database = await connectTestDatabase();
    app = await createApp(readSettings(), true);
    await app.init();
  });

  beforeEach(async () => {
    await truncateTestDatabase(database);
    const settings = readSettings();
    const password = "Records-integration-password-42";
    const admin = await database.getRepository(Account).save(
      database.getRepository(Account).create({
        id: randomUUID(),
        email: "records-admin@example.test",
        passwordHash: await hashPassword(password, settings.BCRYPT_ROUNDS),
        role: Role.ADMIN,
        active: true,
      }),
    );
    const login = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: admin.email, password })
      .expect(200);
    token = login.body.accessToken;
    village = await database.getRepository(Village).save(
      database.getRepository(Village).create({
        slug: "records-village",
        nameAr: "قرية السجلات",
        governorate: "Ramallah",
      }),
    );
    source = await database.getRepository(Source).save(
      database.getRepository(Source).create({
        title: "Regional census archive",
        citation: "Census volume 4, page 17",
        sourceType: SourceType.ARCHIVE,
      }),
    );
  });

  afterAll(async () => {
    await app?.close();
    await closeTestDatabase(database);
  });

  const authorized = () => ({ Authorization: `Bearer ${token}` });

  it("creates and reads a population record linked to the requested village", async () => {
    const response = await request(app.getHttpServer())
      .post(`/api/v1/villages/${village.id}/population`)
      .set(authorized())
      .send({
        sourceId: source.id,
        value: 1240,
        referenceYear: 1945,
        referenceDate: "1945-06-01",
        reason: "Recording a cited historical population",
      })
      .expect("Content-Type", /json/)
      .expect(201);

    expect(response.body).toEqual(
      expect.objectContaining({
        villageId: village.id,
        sourceId: source.id,
        value: 1240,
        referenceYear: 1945,
        status: Status.PENDING,
      }),
    );
    const saved = await database
      .getRepository(Population)
      .findOneBy({ id: response.body.id });
    expect(saved).toEqual(
      expect.objectContaining({
        villageId: village.id,
        value: 1240,
        referenceYear: 1945,
      }),
    );
    await request(app.getHttpServer())
      .get(`/api/v1/villages/${village.id}/population/${response.body.id}`)
      .set(authorized())
      .expect(200);
    await request(app.getHttpServer())
      .get(`/api/v1/villages/${village.id}/population/${randomUUID()}`)
      .set(authorized())
      .expect(404);
  });

  it("rejects invalid population values, future years, and duplicate active claims", async () => {
    const path = `/api/v1/villages/${village.id}/population`;
    await request(app.getHttpServer())
      .post(path)
      .set(authorized())
      .send({
        sourceId: source.id,
        value: -1,
        referenceYear: 1945,
        reason: "Invalid negative value",
      })
      .expect(400);

    await request(app.getHttpServer())
      .post(path)
      .set(authorized())
      .send({
        sourceId: source.id,
        value: 10,
        referenceYear: new Date().getUTCFullYear() + 1,
        reason: "Future year is not allowed",
      })
      .expect(400);

    const payload = {
      sourceId: source.id,
      value: 100,
      referenceYear: 1945,
      reason: "Duplicate claim test",
    };
    await request(app.getHttpServer())
      .post(path)
      .set(authorized())
      .send(payload)
      .expect(201);
    const before = await database.getRepository(Population).count();
    await request(app.getHttpServer())
      .post(path)
      .set(authorized())
      .send(payload)
      .expect(409);
    expect(await database.getRepository(Population).count()).toBe(before);
  });

  it("updates and archives population records while preserving the database row", async () => {
    const record = await database
      .getRepository(Population)
      .save(
        database
          .getRepository(Population)
          .create(
            createPopulationRecord(
              { villageId: village.id, year: 1945, count: 1000 },
              { sourceId: source.id },
            ),
          ),
      );
    const updated = await request(app.getHttpServer())
      .patch(`/api/v1/villages/${village.id}/population/${record.id}`)
      .set(authorized())
      .send({ version: 1, reason: "Correcting the count", value: 1100 })
      .expect(200);
    expect(updated.body).toEqual(
      expect.objectContaining({ value: 1100, version: 2 }),
    );
    expect(
      (
        await database
          .getRepository(Population)
          .findOneByOrFail({ id: record.id })
      ).value,
    ).toBe(1100);

    await request(app.getHttpServer())
      .delete(`/api/v1/villages/${village.id}/population/${record.id}`)
      .set(authorized())
      .query({ version: 2, reason: "Archive outdated record" })
      .expect(204);
    const archived = await database
      .getRepository(Population)
      .findOneByOrFail({ id: record.id });
    expect(archived.archivedAt).toBeInstanceOf(Date);
    const list = await request(app.getHttpServer())
      .get(`/api/v1/villages/${village.id}/population`)
      .set(authorized())
      .expect(200);
    expect(list.body.total).toBe(0);
  });

  it("orders population records by reference year and supports pagination", async () => {
    const fixtures = [1990, 2000, 1980].map((year) =>
      createPopulationRecord(
        { villageId: village.id, year, count: year },
        { sourceId: source.id },
      ),
    );
    await database.getRepository(Population).save(fixtures);

    const response = await request(app.getHttpServer())
      .get(`/api/v1/villages/${village.id}/population`)
      .set(authorized())
      .query({ page: 1, limit: 2 })
      .expect(200);
    expect(response.body.total).toBe(3);
    expect(
      response.body.items.map(
        (row: { referenceYear: number }) => row.referenceYear,
      ),
    ).toEqual([2000, 1990]);
    const secondPage = await request(app.getHttpServer())
      .get(`/api/v1/villages/${village.id}/population`)
      .set(authorized())
      .query({ page: 2, limit: 2 })
      .expect(200);
    expect(
      secondPage.body.items.map(
        (row: { referenceYear: number }) => row.referenceYear,
      ),
    ).toEqual([1980]);
  });

  it("creates, filters, orders, updates, and archives historical event entries", async () => {
    const path = `/api/v1/villages/${village.id}/entries`;
    const created = await request(app.getHttpServer())
      .post(path)
      .set(authorized())
      .send({
        sourceId: source.id,
        category: Category.HISTORY,
        kind: "EVENT",
        title: "Village founded",
        description: "An archival event entry",
        eventDate: "1870-01-01",
        reason: "Adding a documented event",
      })
      .expect(201);
    expect(created.body).toEqual(
      expect.objectContaining({
        villageId: village.id,
        eventDate: "1870-01-01",
        status: Status.PENDING,
      }),
    );
    expect(
      await database
        .getRepository(KnowledgeEntry)
        .findOneBy({ id: created.body.id }),
    ).toEqual(
      expect.objectContaining({
        title: "Village founded",
        sourceId: source.id,
      }),
    );

    const later = await database.getRepository(KnowledgeEntry).save(
      database.getRepository(KnowledgeEntry).create(
        createHistoricalRecord(village.id, {
          sourceId: source.id,
          eventDate: "1900-01-01",
        }),
      ),
    );
    const list = await request(app.getHttpServer())
      .get(path)
      .set(authorized())
      .query({ category: Category.HISTORY, page: 1, limit: 20 })
      .expect(200);
    expect(
      list.body.items.map((item: { eventDate: string }) => item.eventDate),
    ).toEqual(["1870-01-01", "1900-01-01"]);
    await request(app.getHttpServer())
      .get(`${path}/${created.body.id}`)
      .set(authorized())
      .expect(200);

    const updated = await request(app.getHttpServer())
      .patch(`${path}/${created.body.id}`)
      .set(authorized())
      .send({
        version: 1,
        reason: "Correcting event title",
        title: "Village established",
      })
      .expect(200);
    expect(updated.body.title).toBe("Village established");
    expect(
      (
        await database
          .getRepository(KnowledgeEntry)
          .findOneByOrFail({ id: created.body.id })
      ).title,
    ).toBe("Village established");

    await request(app.getHttpServer())
      .delete(`${path}/${later.id}`)
      .set(authorized())
      .query({ version: 1, reason: "Archive duplicate event" })
      .expect(204);
    expect(
      (
        await database
          .getRepository(KnowledgeEntry)
          .findOneByOrFail({ id: later.id })
      ).archivedAt,
    ).toBeInstanceOf(Date);
  });

  it("rejects records for a missing village and invalid historical event fields", async () => {
    const missingVillageId = randomUUID();
    await request(app.getHttpServer())
      .post(`/api/v1/villages/${missingVillageId}/population`)
      .set(authorized())
      .send({
        sourceId: source.id,
        value: 5,
        referenceYear: 1945,
        reason: "Missing village",
      })
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/villages/${village.id}/entries`)
      .set(authorized())
      .send({
        sourceId: source.id,
        category: Category.HERITAGE,
        kind: "FOOD",
        title: "Invalid dated event",
        eventDate: "1940-01-01",
        reason: "Date is only valid for historical events",
      })
      .expect(400);
  });

  it("paginates a 105-row population dataset inserted directly with factories", async () => {
    const rows = Array.from({ length: 105 }, (_, index) =>
      createPopulationRecord(
        { villageId: village.id, year: 1800 + index, count: index * 10 },
        { sourceId: source.id },
      ),
    );
    await database.getRepository(Population).save(rows);

    const response = await request(app.getHttpServer())
      .get(`/api/v1/villages/${village.id}/population`)
      .set(authorized())
      .query({ page: 1, limit: 100 })
      .expect(200);
    expect(response.body.total).toBe(105);
    expect(response.body.items).toHaveLength(100);
    expect(response.body.items[0].referenceYear).toBe(1904);
    expect(response.body.items[99].referenceYear).toBe(1805);
  });

  it("soft-archives a village while retaining its linked record rows", async () => {
    const population = await database
      .getRepository(Population)
      .save(
        database
          .getRepository(Population)
          .create(
            createPopulationRecord(
              { villageId: village.id, year: 1930, count: 750 },
              { sourceId: source.id },
            ),
          ),
      );
    const historical = await database
      .getRepository(KnowledgeEntry)
      .save(
        database
          .getRepository(KnowledgeEntry)
          .create(createHistoricalRecord(village.id, { sourceId: source.id })),
      );

    await request(app.getHttpServer())
      .delete(`/api/v1/villages/${village.id}`)
      .set(authorized())
      .query({
        version: 1,
        reason: "Archive village with population and history",
      })
      .expect(204);

    expect(
      await database.getRepository(Population).findOneBy({ id: population.id }),
    ).toEqual(
      expect.objectContaining({ archivedAt: null, villageId: village.id }),
    );
    expect(
      await database
        .getRepository(KnowledgeEntry)
        .findOneBy({ id: historical.id }),
    ).toEqual(
      expect.objectContaining({ archivedAt: null, villageId: village.id }),
    );
    await request(app.getHttpServer())
      .get(`/api/v1/villages/${village.id}/population`)
      .set(authorized())
      .expect(404);
  });
});
