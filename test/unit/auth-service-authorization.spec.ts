import { randomBytes, randomUUID } from "node:crypto";
import { ForbiddenException } from "@nestjs/common";
import { PageQuery } from "../../src/common/http";
import { Role } from "../../src/database/models";
import { AuthService } from "../../src/modules/auth/auth.service";
import { createPermissionMatrixContext } from "../support/permission-matrix-app";
import { createRoleAccount } from "../support/auth-test-actors";

describe.each([Role.EDITOR, Role.VERIFIER, Role.VIEWER])(
  "AuthService admin methods for %s",
  (role) => {
    it("denies direct account listing and creation without changing data", async () => {
      const context = await createPermissionMatrixContext();
      try {
        const { account } = await createRoleAccount(context, role);
        const auth = context.app.get(AuthService);
        const before = context.snapshot();

        await expect(
          auth.list(account.id, new PageQuery()),
        ).rejects.toBeInstanceOf(ForbiddenException);
        await expect(
          auth.create(account.id, {
            email: `direct-${randomUUID()}@example.test`,
            password: randomBytes(24).toString("base64url"),
            role: Role.VIEWER,
          }),
        ).rejects.toBeInstanceOf(ForbiddenException);

        expect(context.snapshot()).toBe(before);
      } finally {
        await context.close();
      }
    });
  },
);

it("requires an active administrator for direct account operations", async () => {
  const context = await createPermissionMatrixContext();
  try {
    const { account } = await createRoleAccount(context, Role.ADMIN);
    account.active = false;
    const auth = context.app.get(AuthService);
    const before = context.snapshot();

    await expect(auth.list(account.id, new PageQuery())).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(
      auth.create(account.id, {
        email: `inactive-${randomUUID()}@example.test`,
        password: randomBytes(24).toString("base64url"),
        role: Role.VIEWER,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(context.snapshot()).toBe(before);
  } finally {
    await context.close();
  }
});
