import { randomBytes } from "node:crypto";
import { readSettings } from "../../src/config/settings";

function configurationError(env: NodeJS.ProcessEnv): Error {
  try {
    readSettings(env);
  } catch (error) {
    if (error instanceof Error) return error;
    throw error;
  }
  throw new Error("Expected invalid configuration");
}

describe("JWT secret configuration", () => {
  it.each([
    { name: "missing", secret: undefined },
    { name: "empty", secret: "" },
    { name: "too short", secret: "weak-secret" },
  ])(
    "rejects a $name secret in production without exposing it",
    ({ secret }) => {
      const env: NodeJS.ProcessEnv = {
        NODE_ENV: "production",
        DATABASE_URL: "postgres://localhost/qariaty",
        CORS_ORIGINS: "https://app.example.test",
      };
      if (secret === undefined) {
        delete env.JWT_SECRET;
      } else {
        env.JWT_SECRET = secret;
      }

      const error = configurationError(env);

      expect(error.message).toBe("Invalid configuration: JWT_SECRET");
      if (secret) expect(error.message).not.toContain(secret);
    },
  );

  it("accepts a generated strong secret and uses the configured token lifetime", () => {
    const settings = readSettings({
      NODE_ENV: "production",
      DATABASE_URL: "postgres://localhost/qariaty",
      JWT_SECRET: randomBytes(32).toString("base64url"),
      CORS_ORIGINS: "https://app.example.test",
    });

    expect(settings.JWT_TTL_SECONDS).toBe(900);
  });
});

describe("CORS origin configuration", () => {
  it("defaults non-production settings to the configured local port", () => {
    const settings = readSettings({
      NODE_ENV: "development",
      PORT: "3100",
      DATABASE_URL: "postgres://localhost/qariaty",
      JWT_SECRET: randomBytes(32).toString("hex"),
    });

    expect(settings.CORS_ORIGINS).toEqual(["http://localhost:3100"]);
  });

  it.each(["", "*"])(
    "rejects %s as the production CORS origin list",
    (origins) => {
      expect(() =>
        readSettings({
          NODE_ENV: "production",
          DATABASE_URL: "postgres://localhost/qariaty",
          JWT_SECRET: randomBytes(32).toString("hex"),
          CORS_ORIGINS: origins,
        }),
      ).toThrow(/CORS_ORIGINS/);
    },
  );

  it.each([
    "https://app.example.test/",
    "https://app.example.test/path",
    "https://app.example.test?query=value",
    "https://user:password@app.example.test",
  ])("rejects non-origin URL %s", (origin) => {
    expect(() =>
      readSettings({
        NODE_ENV: "production",
        DATABASE_URL: "postgres://localhost/qariaty",
        JWT_SECRET: randomBytes(32).toString("hex"),
        CORS_ORIGINS: origin,
      }),
    ).toThrow(/CORS_ORIGINS/);
  });
});
