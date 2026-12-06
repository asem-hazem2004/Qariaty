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
    });

    expect(settings.JWT_TTL_SECONDS).toBe(900);
  });
});
