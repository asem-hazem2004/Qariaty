import { ExecutionContext, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { randomUUID } from "node:crypto";
import { Role } from "../../src/database/models";
import { AccessGuard } from "../../src/modules/auth/access";
import { AccountView } from "../../src/modules/auth/auth.dto";
import { AuthService } from "../../src/modules/auth/auth.service";

function context(authorization: string | undefined) {
  const request = {
    get: jest.fn(() => authorization),
    body: { role: Role.ADMIN, userId: randomUUID() },
    query: { role: Role.ADMIN, userId: randomUUID() },
    headers: { role: Role.ADMIN, userId: randomUUID() },
  };
  const executionContext = {
    getHandler: jest.fn(() => function handler() {}),
    getClass: jest.fn(() => class Controller {}),
    switchToHttp: jest.fn(() => ({
      getRequest: jest.fn(() => request),
    })),
  } as unknown as ExecutionContext;
  const reflector = {
    getAllAndOverride: jest.fn().mockReturnValue(undefined),
  } as unknown as Reflector;
  const auth = {
    authenticate: jest.fn(),
  } as unknown as AuthService;

  return { executionContext, request, reflector, auth };
}

describe("AccessGuard bearer token handling", () => {
  it.each([undefined, "Basic token", "Bearer", "Bearer token with spaces"])(
    "rejects an invalid authorization header: %s",
    async (header) => {
      const { executionContext, auth, reflector } = context(header);
      const guard = new AccessGuard(auth, reflector);

      await expect(guard.canActivate(executionContext)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(auth.authenticate).not.toHaveBeenCalled();
    },
  );

  it("sets the request actor only from the authenticated account", async () => {
    const actor: AccountView = {
      id: randomUUID(),
      email: "viewer@example.test",
      role: Role.VIEWER,
      active: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const { executionContext, request, auth, reflector } = context(
      "Bearer generated-test-token",
    );
    jest.mocked(auth.authenticate).mockResolvedValue(actor);
    const guard = new AccessGuard(auth, reflector);

    await expect(guard.canActivate(executionContext)).resolves.toBe(true);

    expect(auth.authenticate).toHaveBeenCalledWith("generated-test-token");
    expect(request).toHaveProperty("actor", actor);
  });
});
