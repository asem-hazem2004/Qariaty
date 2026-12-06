import { randomBytes } from "node:crypto";
import request from "supertest";
import { Role } from "../../src/database/models";
import {
  authenticateActor,
  createRoleAccount,
} from "../support/auth-test-actors";
import { createPermissionMatrixContext } from "../support/permission-matrix-app";

describe("security-sensitive request logging", () => {
  it("logs failed login outcomes and request IDs without submitted credentials", async () => {
    const logs: string[] = [];
    const capture = (...args: unknown[]) => {
      logs.push(args.map(String).join(" "));
    };
    const logSpy = jest.spyOn(console, "log").mockImplementation((...args) => {
      capture(...args);
    });
    const errorSpy = jest
      .spyOn(console, "error")
      .mockImplementation((...args) => {
        capture(...args);
      });
    const warnSpy = jest
      .spyOn(console, "warn")
      .mockImplementation((...args) => {
        capture(...args);
      });
    let context:
      Awaited<ReturnType<typeof createPermissionMatrixContext>> | undefined;

    try {
      context = await createPermissionMatrixContext("info");
      const fixture = await createRoleAccount(context, Role.VIEWER);
      const wrongPassword = randomBytes(24).toString("base64url");
      const failedLogin = await request(context.app.getHttpServer())
        .post("/api/v1/auth/login")
        .send({ email: fixture.account.email, password: wrongPassword });

      expect(failedLogin.status).toBe(401);
      const loginEvent = logs.find(
        (line) =>
          line.includes('"event":"request.completed"') &&
          line.includes('"statusCode":401'),
      );
      expect(loginEvent).toBeDefined();
      expect(loginEvent).toContain(failedLogin.headers["x-request-id"]);
      expect(loginEvent).not.toContain(wrongPassword);
      expect(loginEvent).not.toContain(fixture.account.email);

      const submittedPassword = "not-valid-for-this-request";
      const invalid = await request(context.app.getHttpServer())
        .post("/api/v1/auth/login")
        .send({ email: "invalid-email", password: submittedPassword });
      expect(invalid.status).toBe(400);
      expect(JSON.stringify(invalid.body)).not.toContain(submittedPassword);
      expect(logs.join("\n")).not.toContain(submittedPassword);

      const actor = await authenticateActor(context.app, fixture);
      logs.length = 0;
      const forbidden = await request(context.app.getHttpServer())
        .get("/api/v1/accounts")
        .set("Authorization", `Bearer ${actor.accessToken}`);

      expect(forbidden.status).toBe(403);
      expect(logs.join("\n")).toContain(fixture.account.id);
      expect(logs.join("\n")).not.toContain(actor.accessToken);

      logs.length = 0;
      const authenticated = await request(context.app.getHttpServer())
        .get("/api/v1/auth/me")
        .set("Authorization", `Bearer ${actor.accessToken}`);

      expect(authenticated.status).toBe(200);
      const authenticatedEvent = logs.join("\n");
      expect(authenticatedEvent).toContain(fixture.account.id);
      expect(authenticatedEvent).not.toContain(actor.accessToken);
      expect(authenticatedEvent).not.toContain("Authorization");
      expect(authenticatedEvent).not.toContain("Bearer ");
      expect(authenticatedEvent).not.toContain(fixture.account.email);
    } finally {
      if (context) await context.close();
      logSpy.mockRestore();
      errorSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });
});
