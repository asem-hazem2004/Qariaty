import { randomBytes, randomUUID } from "node:crypto";
import * as bcrypt from "bcrypt";
import request from "supertest";
import { Role } from "../../src/database/models";
import { hashPassword } from "../../src/modules/auth/credentials";
import {
  actorHeaders,
  authenticateActor,
  createRoleAccount,
} from "../support/auth-test-actors";
import { createPermissionMatrixContext } from "../support/permission-matrix-app";

describe("account password handling", () => {
  it("hashes admin-created passwords and excludes them from responses and logs", async () => {
    const logs: string[] = [];
    const logSpy = jest
      .spyOn(console, "log")
      .mockImplementation((...args: unknown[]) => {
        logs.push(args.map(String).join(" "));
      });
    const errorSpy = jest
      .spyOn(console, "error")
      .mockImplementation((...args: unknown[]) => {
        logs.push(args.map(String).join(" "));
      });
    let context:
      Awaited<ReturnType<typeof createPermissionMatrixContext>> | undefined;

    try {
      context = await createPermissionMatrixContext("info");
      const adminFixture = await createRoleAccount(context, Role.ADMIN);
      const admin = await authenticateActor(context.app, adminFixture);
      const invalidCreateResponses: object[] = [];
      for (const [index, password] of [
        "short-pass",
        "x".repeat(73),
        "é".repeat(37),
      ].entries()) {
        const before = context.snapshot();
        const invalid = await request(context.app.getHttpServer())
          .post("/api/v1/accounts")
          .set(actorHeaders(admin))
          .send({
            email: `invalid-password-${index}-${randomUUID()}@example.test`,
            password,
            role: Role.EDITOR,
          });
        expect(invalid.status).toBe(400);
        expect(invalid.body.code).toBe("BAD_REQUEST");
        expect(invalid.body).not.toHaveProperty("password");
        expect(invalid.body).not.toHaveProperty("passwordHash");
        expect(context.snapshot()).toBe(before);
        invalidCreateResponses.push(invalid.body);
      }

      const email = `password-${randomUUID()}@example.test`;
      const password = randomBytes(24).toString("base64url");
      const created = await request(context.app.getHttpServer())
        .post("/api/v1/accounts")
        .set(actorHeaders(admin))
        .send({ email, password, role: Role.EDITOR });

      expect(created.status).toBe(201);
      expect(created.body).not.toHaveProperty("password");
      expect(created.body).not.toHaveProperty("passwordHash");

      const stored = context.accounts.get(email);
      if (!stored) throw new Error("Created test account was not persisted");
      expect(stored.passwordHash).not.toBe(password);
      expect(bcrypt.getRounds(stored.passwordHash)).toBe(
        context.settings.BCRYPT_ROUNDS,
      );
      await expect(bcrypt.compare(password, stored.passwordHash)).resolves.toBe(
        true,
      );
      await expect(
        bcrypt.compare(
          randomBytes(24).toString("base64url"),
          stored.passwordHash,
        ),
      ).resolves.toBe(false);
      await expect(
        hashPassword(password, context.settings.BCRYPT_ROUNDS),
      ).resolves.not.toBe(stored.passwordHash);

      const login = await request(context.app.getHttpServer())
        .post("/api/v1/auth/login")
        .send({ email, password });
      expect(login.status).toBe(200);
      expect(login.body).not.toHaveProperty("password");
      expect(login.body).not.toHaveProperty("passwordHash");

      const wrongPassword = randomBytes(24).toString("base64url");
      const rejectedLogin = await request(context.app.getHttpServer())
        .post("/api/v1/auth/login")
        .send({ email, password: wrongPassword });
      expect(rejectedLogin.status).toBe(401);
      expect(rejectedLogin.body).not.toHaveProperty("stack");

      const listed = await request(context.app.getHttpServer())
        .get("/api/v1/accounts")
        .set(actorHeaders(admin));
      expect(listed.status).toBe(200);
      expect(listed.body.items).toEqual(
        expect.arrayContaining([expect.objectContaining({ email })]),
      );
      for (const account of listed.body.items) {
        expect(account).not.toHaveProperty("password");
        expect(account).not.toHaveProperty("passwordHash");
      }

      const apiOutput = JSON.stringify([
        ...invalidCreateResponses,
        created.body,
        login.body,
        rejectedLogin.body,
        listed.body,
      ]);
      const logOutput = logs.join("\n");
      for (const output of [apiOutput, logOutput]) {
        expect(output).not.toContain(password);
        expect(output).not.toContain(stored.passwordHash);
      }
    } finally {
      if (context) await context.close();
      logSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });
});
