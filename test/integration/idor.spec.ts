import request from "supertest";
import { Category, Role } from "../../src/database/models";
import { createIdorTestContext } from "../support/idor-test-app";

const childResources = [
  {
    name: "names",
    update: { version: 1, reason: "Attempt cross-village edit", name: "Taken" },
  },
  {
    name: "population",
    update: { version: 1, reason: "Attempt cross-village edit", value: 999 },
  },
  {
    name: "entries",
    update: {
      version: 1,
      reason: "Attempt cross-village edit",
      category: Category.HISTORY,
      kind: "EVENT",
      title: "Taken",
    },
  },
  {
    name: "nearby-places",
    update: {
      version: 1,
      reason: "Attempt cross-village edit",
      name: "Taken",
    },
  },
] as const;

function expectNotFound(response: request.Response) {
  expect(response.status).toBe(404);
  expect(response.body).toEqual(
    expect.objectContaining({
      statusCode: 404,
      code: "NOT_FOUND",
      message: expect.any(String),
      requestId: expect.any(String),
    }),
  );
  expect(Object.keys(response.body).sort()).toEqual([
    "code",
    "message",
    "requestId",
    "statusCode",
  ]);
  expect(response.body).not.toHaveProperty("stack");
  expect(JSON.stringify(response.body)).not.toMatch(/\bat\s+[^\n]*:\d+:\d+/i);
  expect(JSON.stringify(response.body)).not.toContain("Protected foreign");
}

describe("cross-village identifier access", () => {
  it("hides foreign child records from read, edit, and archive routes", async () => {
    const context = await createIdorTestContext();
    try {
      for (const resource of childResources) {
        const path = `/api/v1/villages/${context.parentVillageId}/${resource.name}/${context.childIds[resource.name]}`;

        const beforeRead = context.snapshot();
        const read = await request(context.app.getHttpServer())
          .get(path)
          .set({
            Authorization: `Bearer ${context.tokens.get(Role.VIEWER)}`,
          });
        expectNotFound(read);
        expect(context.snapshot()).toBe(beforeRead);

        const beforeUpdate = context.snapshot();
        const update = await request(context.app.getHttpServer())
          .patch(path)
          .set({
            Authorization: `Bearer ${context.tokens.get(Role.EDITOR)}`,
          })
          .send(resource.update);
        expectNotFound(update);
        expect(context.snapshot()).toBe(beforeUpdate);

        const beforeArchive = context.snapshot();
        const archive = await request(context.app.getHttpServer())
          .delete(path)
          .set({
            Authorization: `Bearer ${context.tokens.get(Role.ADMIN)}`,
          })
          .query({
            version: 1,
            reason: "Attempt cross-village archive",
          });
        expectNotFound(archive);
        expect(context.snapshot()).toBe(beforeArchive);
      }
    } finally {
      await context.close();
    }
  });

  it("does not allow an administrator to change their own account by ID", async () => {
    const context = await createIdorTestContext();
    try {
      const adminId = context.accountIds.get(Role.ADMIN);
      const token = context.tokens.get(Role.ADMIN);
      if (!adminId || !token) throw new Error("Missing Admin fixture");
      const before = context.snapshot();

      const response = await request(context.app.getHttpServer())
        .patch(`/api/v1/accounts/${adminId}`)
        .set({ Authorization: `Bearer ${token}` })
        .send({ active: false });

      expect(response.status).toBe(403);
      expect(response.body).toEqual(
        expect.objectContaining({
          statusCode: 403,
          code: "FORBIDDEN",
          message: expect.any(String),
          requestId: expect.any(String),
        }),
      );
      expect(Object.keys(response.body).sort()).toEqual([
        "code",
        "message",
        "requestId",
        "statusCode",
      ]);
      expect(response.body).not.toHaveProperty("stack");
      expect(JSON.stringify(response.body)).not.toMatch(
        /\bat\s+[^\n]*:\d+:\d+/i,
      );
      expect(context.snapshot()).toBe(before);
    } finally {
      await context.close();
    }
  });
});
