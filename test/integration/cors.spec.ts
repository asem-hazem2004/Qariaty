import request from "supertest";
import { createHttpPolicyApp } from "../support/http-policy-app";

describe("CORS origin policy", () => {
  const allowedOrigin = "https://web.example.test";

  it("allows only configured origins and omits credential access", async () => {
    const context = await createHttpPolicyApp({
      CORS_ORIGINS: allowedOrigin,
    });

    try {
      const allowed = await request(context.app.getHttpServer())
        .get("/api/v1/health")
        .set("Origin", allowedOrigin);
      expect(allowed.status).toBe(200);
      expect(allowed.headers["access-control-allow-origin"]).toBe(
        allowedOrigin,
      );
      expect(allowed.headers.vary?.toLowerCase()).toContain("origin");
      expect(
        allowed.headers["access-control-allow-credentials"],
      ).toBeUndefined();

      const disallowed = await request(context.app.getHttpServer())
        .get("/api/v1/health")
        .set("Origin", "https://attacker.example.test");
      expect(disallowed.status).toBe(200);
      expect(disallowed.headers["access-control-allow-origin"]).toBeUndefined();
    } finally {
      await context.close();
    }
  });

  it("limits successful preflight to configured methods and headers", async () => {
    const context = await createHttpPolicyApp({
      CORS_ORIGINS: allowedOrigin,
    });

    try {
      const allowed = await request(context.app.getHttpServer())
        .options("/api/v1/auth/login")
        .set("Origin", allowedOrigin)
        .set("Access-Control-Request-Method", "POST")
        .set(
          "Access-Control-Request-Headers",
          "authorization,content-type,x-untrusted",
        );

      expect(allowed.status).toBe(204);
      expect(allowed.headers["access-control-allow-origin"]).toBe(
        allowedOrigin,
      );
      expect(allowed.headers["access-control-allow-methods"]).toContain("POST");
      expect(allowed.headers["access-control-allow-methods"]).not.toContain(
        "PUT",
      );
      expect(
        allowed.headers["access-control-allow-headers"].toLowerCase(),
      ).toContain("authorization");
      expect(
        allowed.headers["access-control-allow-headers"].toLowerCase(),
      ).toContain("content-type");
      expect(
        allowed.headers["access-control-allow-headers"].toLowerCase(),
      ).not.toContain("x-untrusted");
      expect(allowed.headers["access-control-max-age"]).toBe("600");
      expect(allowed.headers.vary?.toLowerCase()).toContain("origin");

      const disallowed = await request(context.app.getHttpServer())
        .options("/api/v1/auth/login")
        .set("Origin", "https://attacker.example.test")
        .set("Access-Control-Request-Method", "POST")
        .set("Access-Control-Request-Headers", "authorization");

      expect(disallowed.headers["access-control-allow-origin"]).toBeUndefined();
    } finally {
      await context.close();
    }
  });
});
