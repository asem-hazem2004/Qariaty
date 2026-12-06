import request from "supertest";
import { createHttpPolicyApp } from "../support/http-policy-app";

function expectRateLimited(response: request.Response): void {
  expect(response.status).toBe(429);
  expect(response.body).toEqual({
    statusCode: 429,
    code: "TOO_MANY_REQUESTS",
    message: expect.any(String),
    requestId: expect.any(String),
  });
  expect(response.headers["retry-after"]).toMatch(/^\d+$/);
}

describe("HTTP rate limits", () => {
  it("allows requests within the global limit and returns a standard 429 after it", async () => {
    const context = await createHttpPolicyApp({ RATE_LIMIT: "2" });

    try {
      for (let count = 0; count < 2; count++) {
        const response = await request(context.app.getHttpServer()).get(
          "/api/v1/health",
        );
        expect(response.status).toBe(200);
      }

      expectRateLimited(
        await request(context.app.getHttpServer()).get("/api/v1/health"),
      );
    } finally {
      await context.close();
    }
  });

  it("applies a stricter limit to login than to general routes", async () => {
    const context = await createHttpPolicyApp({
      RATE_LIMIT: "4",
      LOGIN_RATE_LIMIT: "2",
    });

    try {
      for (let count = 0; count < 2; count++) {
        const response = await request(context.app.getHttpServer())
          .post("/api/v1/auth/login")
          .send({ email: "invalid", password: "long-enough-password" });
        expect(response.status).toBe(400);
      }

      expectRateLimited(
        await request(context.app.getHttpServer())
          .post("/api/v1/auth/login")
          .send({ email: "invalid", password: "long-enough-password" }),
      );

      for (let count = 0; count < 4; count++) {
        const response = await request(context.app.getHttpServer()).get(
          "/api/v1/health",
        );
        expect(response.status).toBe(200);
      }
    } finally {
      await context.close();
    }
  });

  it("does not allow spoofed forwarded addresses to bypass limits when proxy trust is off", async () => {
    const context = await createHttpPolicyApp({
      RATE_LIMIT: "1",
      TRUST_PROXY_HOPS: "0",
    });

    try {
      const first = await request(context.app.getHttpServer())
        .get("/api/v1/health")
        .set("X-Forwarded-For", "198.51.100.10");
      expect(first.status).toBe(200);

      const second = await request(context.app.getHttpServer())
        .get("/api/v1/health")
        .set("X-Forwarded-For", "203.0.113.20");
      expectRateLimited(second);
    } finally {
      await context.close();
    }
  });

  it("resets the limit when the window expires", async () => {
    jest.useFakeTimers({
      doNotFake: [
        "clearImmediate",
        "clearInterval",
        "clearTimeout",
        "nextTick",
        "performance",
        "setImmediate",
        "setInterval",
        "setTimeout",
      ],
    });
    jest.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    let context: Awaited<ReturnType<typeof createHttpPolicyApp>> | undefined;

    try {
      context = await createHttpPolicyApp({ RATE_LIMIT: "1" });
      expect(
        (await request(context.app.getHttpServer()).get("/api/v1/health"))
          .status,
      ).toBe(200);
      expectRateLimited(
        await request(context.app.getHttpServer()).get("/api/v1/health"),
      );

      jest.setSystemTime(new Date("2026-01-01T00:01:01.000Z"));
      expect(
        (await request(context.app.getHttpServer()).get("/api/v1/health"))
          .status,
      ).toBe(200);
    } finally {
      if (context) await context.close();
      jest.useRealTimers();
    }
  });
});
