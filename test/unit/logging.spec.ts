import { redactSensitiveFields, writeLog } from "../../src/common/logging";

describe("structured log redaction", () => {
  it("redacts nested sensitive keys case-insensitively and preserves useful fields", () => {
    const values = {
      event: "auth.login.failed",
      userId: "account-123",
      Password: "password-value",
      nested: {
        new_password: "new-password-value",
        ACCESS_TOKEN: "access-token-value",
        "refresh-token": "refresh-token-value",
        refreshTokenHash: "refresh-token-hash-value",
        Authorization: "Bearer authorization-value",
        Cookie: "cookie-value",
        SECRET: "secret-value",
        passwordHash: "hash-value",
        Email: "email@example.test",
      },
    };

    expect(redactSensitiveFields(values)).toEqual({
      event: "auth.login.failed",
      userId: "account-123",
      Password: "[REDACTED]",
      nested: {
        new_password: "[REDACTED]",
        ACCESS_TOKEN: "[REDACTED]",
        "refresh-token": "[REDACTED]",
        refreshTokenHash: "[REDACTED]",
        Authorization: "[REDACTED]",
        Cookie: "[REDACTED]",
        SECRET: "[REDACTED]",
        passwordHash: "[REDACTED]",
        Email: "[REDACTED]",
      },
    });
  });

  it("redacts bearer tokens in strings and omits error messages", () => {
    const secret = "bearer-secret-value";
    const error = new Error(secret);

    expect(
      redactSensitiveFields({
        message: `Request used Bearer ${secret}`,
        error,
      }),
    ).toEqual({
      message: "Request used Bearer [REDACTED]",
      error: { errorType: "Error" },
    });
  });

  it("writes sanitized structured log events", () => {
    const output: string[] = [];
    const logSpy = jest
      .spyOn(console, "log")
      .mockImplementation((...args: unknown[]) => {
        output.push(args.map(String).join(" "));
      });

    try {
      writeLog("info", {
        level: "info",
        event: "auth.login.failed",
        requestId: "request-123",
        password: "submitted-password",
      });

      expect(output).toHaveLength(1);
      expect(output[0]).toContain("[REDACTED]");
      expect(output[0]).toContain("request-123");
      expect(output[0]).not.toContain("submitted-password");
    } finally {
      logSpy.mockRestore();
    }
  });
});
