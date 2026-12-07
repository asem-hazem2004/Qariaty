import { INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { DataSource } from "typeorm";
import { createApp } from "../../src/application";
import { readSettings } from "../../src/config/settings";
import {
  Account,
  Population,
  Role,
  Source,
  Status,
  Village,
} from "../../src/database/models";
import { hashPassword } from "../../src/modules/auth/credentials";
import {
  closeTestDatabase,
  connectTestDatabase,
  truncateTestDatabase,
} from "../helpers/test-db";

describe("Village CRUD integration", () => {
  let database: DataSource;
  let app: INestApplication;
  let token: string;

  beforeAll(async () => {
    database = await connectTestDatabase();
    app = await createApp(readSettings(), true);
    await app.init();
  });

  beforeEach(async () => {
    await truncateTestDatabase(database);
    const settings = readSettings();
    const password = "Village-crud-password-42";
    const admin = await database.getRepository(Account).save(
      database.getRepository(Account).create({
        id: randomUUID(),
        email: "village-admin@example.test",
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
  });

  afterAll(async () => {
    await app?.close();
    await closeTestDatabase(database);
  });

  function createVillage(slug = "jifna-village") {
    return request(app.getHttpServer())
      .post("/api/v1/villages")
      .set("Authorization", `Bearer ${token}`)
      .send({
        slug,
        nameAr: "جفنا",
        nameEn: "Jifna",
        governorate: "Ramallah",
        reason: "Seed village for CRUD test",
      })
      .expect("Content-Type", /json/);
  }

  it("creates a Unicode village and persists timestamps and values", async () => {
    const response = await createVillage().expect(201);

    expect(response.body).toEqual(
      expect.objectContaining({
        slug: "jifna-village",
        nameAr: "جفنا",
        nameEn: "Jifna",
        governorate: "Ramallah",
        version: 1,
      }),
    );
    expect(response.body).not.toHaveProperty("password");

    const row = await database
      .getRepository(Village)
      .findOneBy({ id: response.body.id });
    expect(row).toEqual(
      expect.objectContaining({
        nameAr: "جفنا",
        nameEn: "Jifna",
        governorate: "Ramallah",
      }),
    );
    expect(row?.createdAt).toBeInstanceOf(Date);
    expect(row?.updatedAt).toBeInstanceOf(Date);
  });

  it("rejects duplicate slugs without increasing DB count", async () => {
    await createVillage("unique-jifna").expect(201);
    const before = await database.getRepository(Village).count();

    await createVillage("unique-jifna").expect(409);
    expect(await database.getRepository(Village).count()).toBe(before);
  });

  it("rejects invalid and malformed create/get requests", async () => {
    await request(app.getHttpServer())
      .post("/api/v1/villages")
      .set("Authorization", `Bearer ${token}`)
      .send({
        slug: "INVALID SLUG",
        nameAr: "جفنا",
        governorate: "Ramallah",
        reason: "Invalid",
      })
      .expect(400);
    await request(app.getHttpServer())
      .get("/api/v1/villages/not-a-uuid")
      .set("Authorization", `Bearer ${token}`)
      .expect(400);
  });

  it("lists villages with pagination, filtering, sorting, and empty results", async () => {
    await createVillage("z-village").expect(201);
    await createVillage("a-village").expect(201);

    const page = await request(app.getHttpServer())
      .get("/api/v1/villages")
      .set("Authorization", `Bearer ${token}`)
      .query({ page: 1, limit: 1, governorate: "Ramallah", sort: "slug" })
      .expect(200);
    expect(page.body).toEqual(
      expect.objectContaining({ page: 1, limit: 1, total: 2 }),
    );
    expect(page.body.items).toHaveLength(1);

    const empty = await request(app.getHttpServer())
      .get("/api/v1/villages")
      .set("Authorization", `Bearer ${token}`)
      .query({ q: "No such village", page: 1, limit: 20 })
      .expect(200);
    expect(empty.body).toEqual(
      expect.objectContaining({ items: [], total: 0 }),
    );
  });

  it("gets found and missing villages", async () => {
    const created = await createVillage("read-village").expect(201);
    await request(app.getHttpServer())
      .get(`/api/v1/villages/${created.body.id}`)
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/api/v1/villages/${randomUUID()}`)
      .set("Authorization", `Bearer ${token}`)
      .expect(404);
  });

  it("partially updates a village while preserving immutable slug and unchanged fields", async () => {
    const created = await createVillage("patch-village").expect(201);
    const before = await database
      .getRepository(Village)
      .findOneByOrFail({ id: created.body.id });

    const updated = await request(app.getHttpServer())
      .patch(`/api/v1/villages/${created.body.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        version: before.version,
        reason: "Update village name",
        nameEn: "Jifna Updated",
      })
      .expect(200);

    const row = await database
      .getRepository(Village)
      .findOneByOrFail({ id: created.body.id });
    expect(updated.body).toEqual(
      expect.objectContaining({
        nameEn: "Jifna Updated",
        slug: "patch-village",
        nameAr: "جفنا",
        version: 2,
      }),
    );
    expect(row.slug).toBe("patch-village");
    expect(row.nameAr).toBe("جفنا");
    expect(row.updatedAt.getTime()).toBeGreaterThanOrEqual(
      before.updatedAt.getTime(),
    );
  });

  it("returns 404 when updating or archiving a missing village", async () => {
    const id = randomUUID();
    await request(app.getHttpServer())
      .patch(`/api/v1/villages/${id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ version: 1, reason: "Missing update", nameEn: "Missing" })
      .expect(404);
    await request(app.getHttpServer())
      .delete(`/api/v1/villages/${id}`)
      .set("Authorization", `Bearer ${token}`)
      .query({ version: 1, reason: "Missing archive" })
      .expect(404);
  });

  it("soft archives a village with related population records and hides subsequent GET", async () => {
    const created = await createVillage("archive-village").expect(201);
    const source = await database.getRepository(Source).save(
      database.getRepository(Source).create({
        title: "Village archive source",
        citation: "Regional census document",
        url: null,
      }),
    );
    await database.getRepository(Population).save(
      database.getRepository(Population).create({
        villageId: created.body.id,
        sourceId: source.id,
        value: 500,
        referenceYear: 1945,
        status: Status.PENDING,
        version: 1,
      }),
    );

    await request(app.getHttpServer())
      .delete(`/api/v1/villages/${created.body.id}`)
      .set("Authorization", `Bearer ${token}`)
      .query({ version: 1, reason: "Archive village with records" })
      .expect(204);

    await request(app.getHttpServer())
      .get(`/api/v1/villages/${created.body.id}`)
      .set("Authorization", `Bearer ${token}`)
      .expect(404);

    const row = await database
      .getRepository(Village)
      .findOneByOrFail({ id: created.body.id });
    expect(row.archivedAt).toBeInstanceOf(Date);
  });
});
