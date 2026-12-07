import { INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { DataSource } from "typeorm";
import { createApp } from "../../src/application";
import { readSettings } from "../../src/config/settings";
import {
  Account,
  Role,
  Source,
  SourceType,
  Village,
} from "../../src/database/models";
import { hashPassword } from "../../src/modules/auth/credentials";
import {
  closeTestDatabase,
  connectTestDatabase,
  truncateTestDatabase,
} from "../helpers/test-db";

describe("controllers with real test database", () => {
  let database: DataSource;
  let app: INestApplication;
  let adminToken: string;

  beforeAll(async () => {
    database = await connectTestDatabase();
    const settings = readSettings();
    app = await createApp(settings, true);
    await app.init();
  });

  beforeEach(async () => {
    await truncateTestDatabase(database);
    const settings = readSettings();
    const password = "Integration-test-password-42";
    const admin = await database.getRepository(Account).save(
      database.getRepository(Account).create({
        id: randomUUID(),
        email: "integration-admin@example.test",
        passwordHash: await hashPassword(password, settings.BCRYPT_ROUNDS),
        role: Role.ADMIN,
        active: true,
      }),
    );
    const login = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: admin.email, password })
      .expect(200);
    adminToken = login.body.accessToken;
  });

  afterAll(async () => {
    await app?.close();
    await closeTestDatabase(database);
  });

  it("creates and lists a source through the real HTTP and database layers", async () => {
    const create = await request(app.getHttpServer())
      .post("/api/v1/sources")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        title: "Integration archive",
        citation: "Archive box 12, record 4",
        sourceType: SourceType.ARCHIVE,
      })
      .expect("Content-Type", /json/)
      .expect(201);

    expect(create.body).not.toHaveProperty("password");
    const saved = await database
      .getRepository(Source)
      .findOneBy({ id: create.body.id });
    expect(saved).toEqual(
      expect.objectContaining({
        title: "Integration archive",
        citation: "Archive box 12, record 4",
      }),
    );

    const list = await request(app.getHttpServer())
      .get("/api/v1/sources")
      .set("Authorization", `Bearer ${adminToken}`)
      .query({ page: 1, limit: 20 })
      .expect(200);
    expect(list.body.items).toEqual([
      expect.objectContaining({ id: create.body.id }),
    ]);
  });

  it("creates and retrieves a village, and verifies pagination/database state", async () => {
    const create = await request(app.getHttpServer())
      .post("/api/v1/villages")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        slug: "integration-village",
        nameAr: "قرية تكامل",
        nameEn: "Integration Village",
        governorate: "Ramallah",
        reason: "Created through integration test",
      })
      .expect("Content-Type", /json/)
      .expect(201);

    const saved = await database
      .getRepository(Village)
      .findOneBy({ id: create.body.id });
    expect(saved).toEqual(
      expect.objectContaining({
        slug: "integration-village",
        status: "PENDING",
      }),
    );

    await request(app.getHttpServer())
      .get(`/api/v1/villages/${create.body.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    const page = await request(app.getHttpServer())
      .get("/api/v1/villages")
      .set("Authorization", `Bearer ${adminToken}`)
      .query({ page: 1, limit: 20, q: "Integration", governorate: "Ramallah" })
      .expect(200);
    expect(page.body.total).toBe(1);
  });
});
