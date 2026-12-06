import { ArgumentsHost, UnauthorizedException } from "@nestjs/common";
import { randomBytes } from "node:crypto";
import { readSettings } from "../../src/config/settings";
import { HttpErrorFilter } from "../../src/common/http";

describe("authentication error response", () => {
  it("uses the standard unauthorized response body without token details", () => {
    const settings = readSettings({
      NODE_ENV: "test",
      DATABASE_URL: "postgres://localhost/qariaty_test",
      JWT_SECRET: randomBytes(32).toString("hex"),
    });
    const response = {
      getHeader: jest.fn().mockReturnValue("request-id"),
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({ method: "POST", route: { path: "/auth/login" } }),
        getResponse: () => response,
      }),
    } as unknown as ArgumentsHost;
    const filter = new HttpErrorFilter(settings);

    filter.catch(
      new UnauthorizedException("Invalid or expired access token"),
      host,
    );

    expect(response.status).toHaveBeenCalledWith(401);
    expect(response.json).toHaveBeenCalledWith({
      statusCode: 401,
      code: "UNAUTHORIZED",
      message: "Invalid or expired access token",
      requestId: "request-id",
    });
  });
});
