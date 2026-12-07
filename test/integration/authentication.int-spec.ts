import { INestApplication } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import request from "supertest";
import { DataSource } from "typeorm";
import { createApp } from "../../src/application";
import { readSettings } from "../../src/config/settings";
import { DATABASE } from "../../src/database/database";
import { Account, AuditEvent, Role } from "../../src/database/models";
import { createAuthUser, getAuthToken } from "../helpers/auth.helper";
import {
  closeTestDatabase,
  connectTestDatabase,
  truncateTestDatabase,
} from "../helpers/test-db";

describe("authentication and authorization with a real test database", () => {
  let database: DataSource;
  let app: INestApplication;

  beforeAll(async () => {
    database = await connectTestDatabase();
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

  it("authenticates valid credentials and exposes only the intended token fields", async () => {
    const { account, password } = await createAuthUser(app, Role.EDITOR);
    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: account.email, password })
      .expect("Cache-Control", "no-store")
      .expect(200);

    expect(response.body).toEqual({
      accessToken: expect.any(String),
      tokenType: "Bearer",
      expiresIn: expect.any(Number),
    });
    expect(response.body).not.toHaveProperty("password");
    expect(response.body).not.toHaveProperty("passwordHash");
    expect(JSON.stringify(response.body)).not.toContain(password);
    expect(
      JSON.parse(
        Buffer.from(
          response.body.accessToken.split(".")[1],
          "base64url",
        ).toString("utf8"),
      ),
    ).toEqual(
      expect.objectContaining({
        sub: account.id,
        exp: expect.any(Number),
        aud: "qaryati-api",
        iss: "qaryati",
      }),
    );

    const me = await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${response.body.accessToken}`)
      .expect(200);
    expect(me.body).toEqual(
      expect.objectContaining({
        id: account.id,
        email: account.email,
        role: Role.EDITOR,
      }),
    );
    expect(me.body).not.toHaveProperty("password");
    expect(me.body).not.toHaveProperty("passwordHash");
    expect(me.body).not.toHaveProperty("accessToken");
  });

  it("uses the same generic unauthorized response for unknown users and wrong passwords", async () => {
    const { account } = await createAuthUser(app, Role.VIEWER);
    const wrongPassword = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: account.email, password: "Wrong-password-for-test-23" })
      .expect(401);
    const unknownAccount = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({
        email: "unknown-account@example.test",
        password: "Wrong-password-for-test-23",
      })
      .expect(401);

    expect(wrongPassword.body.message).toBe(unknownAccount.body.message);
    expect(wrongPassword.body).not.toHaveProperty("stack");
    expect(JSON.stringify(unknownAccount.body)).not.toContain(account.email);
  });

  it("rejects malformed, expired, and revoked tokens on protected routes", async () => {
    const token = await getAuthToken(app, Role.VIEWER);
    const viewer = JSON.parse(
      Buffer.from(token.split(".")[1], "base64url").toString("utf8"),
    ) as { sub: string };
    const expiredToken = await app
      .get(JwtService)
      .signAsync({ sub: viewer.sub }, { expiresIn: -1 });
    for (const invalid of ["not-a-token", expiredToken]) {
      await request(app.getHttpServer())
        .get("/api/v1/auth/me")
        .set("Authorization", `Bearer ${invalid}`)
        .expect(401);
    }

    const database = app.get<DataSource>(DATABASE);
    await database
      .getRepository(Account)
      .update({ id: viewer.sub }, { active: false });
    await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${token}`)
      .expect(401);
  });

  it("allows public login and health checks without a bearer token", async () => {
    await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({})
      .expect(400);
    const health = await request(app.getHttpServer()).get("/api/v1/health");
    expect(health.status).not.toBe(401);
    expect([200, 503]).toContain(health.status);
  });

  it("persists admin-created credentials as a hash and denies account management to viewers", async () => {
    const adminToken = await getAuthToken(app, Role.ADMIN);
    const email = "created-by-admin@example.test";
    const password = "Admin-created-password-42";
    const created = await request(app.getHttpServer())
      .post("/api/v1/accounts")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ email, password, role: Role.VIEWER })
      .expect(201);
    expect(created.body).not.toHaveProperty("password");
    expect(created.body).not.toHaveProperty("passwordHash");

    const saved = await database
      .getRepository(Account)
      .createQueryBuilder("account")
      .addSelect("account.passwordHash")
      .where("account.email = :email", { email })
      .getOne();
    if (!saved) throw new Error("Admin-created account was not persisted");
    expect(saved.passwordHash).not.toBe(password);
    expect(saved.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(
      await database.getRepository(AuditEvent).countBy({ entityId: saved.id }),
    ).toBe(1);

    const viewerToken = await getAuthToken(app, Role.VIEWER);
    await request(app.getHttpServer())
      .get("/api/v1/accounts")
      .set("Authorization", `Bearer ${viewerToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .post("/api/v1/accounts")
      .set("Authorization", `Bearer ${viewerToken}`)
      .send({ email: "forbidden@example.test", password, role: Role.VIEWER })
      .expect(403);
  });
});
