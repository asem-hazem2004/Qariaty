import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { Role, SourceType } from "../../src/database/models";
import {
  createMatrixActor,
  createPermissionMatrixContext,
} from "../support/permission-matrix-app";

const sourceInput = {
  title: "Regional archive catalogue",
  citation: "Collection 3, record 18",
  sourceType: SourceType.ARCHIVE,
};

describe("global audit logging", () => {
  it("audits account and citation creation without storing credentials", async () => {
    const context = await createPermissionMatrixContext();
    try {
      const { actor, fixture } = await createMatrixActor(context, Role.ADMIN);
      const authorization = `Bearer ${actor.accessToken}`;
      const sourceResponse = await request(context.app.getHttpServer())
        .post("/api/v1/sources")
        .set("Authorization", authorization)
        .send(sourceInput)
        .expect(201);
      const password = randomBytes(24).toString("base64url");
      const email = `audited-${randomUUID()}@example.test`;
      const accountResponse = await request(context.app.getHttpServer())
        .post("/api/v1/accounts")
        .set("Authorization", authorization)
        .send({ email, password, role: Role.EDITOR })
        .expect(201);
      await request(context.app.getHttpServer())
        .patch(`/api/v1/accounts/${accountResponse.body.id}`)
        .set("Authorization", authorization)
        .send({ role: Role.VIEWER })
        .expect(200);

      expect(context.auditEvents).toHaveLength(3);
      expect(context.auditEvents[0]).toEqual(
        expect.objectContaining({
          villageId: null,
          actorId: fixture.account.id,
          entityId: sourceResponse.body.id,
          resource: "source",
          action: "CREATE",
          before: null,
          after: { id: sourceResponse.body.id, sourceType: SourceType.ARCHIVE },
        }),
      );
      expect(context.auditEvents[1]).toEqual(
        expect.objectContaining({
          villageId: null,
          actorId: fixture.account.id,
          entityId: accountResponse.body.id,
          resource: "account",
          action: "CREATE",
          before: null,
          after: {
            id: accountResponse.body.id,
            role: Role.EDITOR,
            active: true,
          },
        }),
      );
      expect(context.auditEvents[2]).toEqual(
        expect.objectContaining({
          villageId: null,
          actorId: fixture.account.id,
          entityId: accountResponse.body.id,
          resource: "account",
          action: "UPDATE",
          before: {
            id: accountResponse.body.id,
            role: Role.EDITOR,
            active: true,
          },
          after: {
            id: accountResponse.body.id,
            role: Role.VIEWER,
            active: true,
          },
        }),
      );
      expect(JSON.stringify(context.auditEvents)).not.toContain(password);
      expect(JSON.stringify(context.auditEvents)).not.toContain(email);

      const history = await request(context.app.getHttpServer())
        .get("/api/v1/audit")
        .set("Authorization", authorization)
        .expect(200);
      expect(history.body.items).toHaveLength(3);
      expect(JSON.stringify(history.body)).not.toContain(password);

      await request(context.app.getHttpServer())
        .patch(`/api/v1/audit/${context.auditEvents[0].id}`)
        .set("Authorization", authorization)
        .send({ reason: "tamper" })
        .expect(404);
      await request(context.app.getHttpServer())
        .put(`/api/v1/audit/${context.auditEvents[0].id}`)
        .set("Authorization", authorization)
        .send({ reason: "tamper" })
        .expect(404);
      await request(context.app.getHttpServer())
        .delete(`/api/v1/audit/${context.auditEvents[0].id}`)
        .set("Authorization", authorization)
        .expect(404);
    } finally {
      await context.close();
    }
  });

  it("rolls back account and source creation when audit insertion fails", async () => {
    const context = await createPermissionMatrixContext();
    try {
      const { actor } = await createMatrixActor(context, Role.ADMIN);
      const authorization = `Bearer ${actor.accessToken}`;
      const password = randomBytes(24).toString("base64url");
      const before = context.snapshot();

      context.failNextAuditWrite();
      await request(context.app.getHttpServer())
        .post("/api/v1/sources")
        .set("Authorization", authorization)
        .send(sourceInput)
        .expect(500);
      expect(context.snapshot()).toBe(before);

      context.failNextAuditWrite();
      await request(context.app.getHttpServer())
        .post("/api/v1/accounts")
        .set("Authorization", authorization)
        .send({
          email: `failed-${randomUUID()}@example.test`,
          password,
          role: Role.EDITOR,
        })
        .expect(500);
      expect(context.snapshot()).toBe(before);
      expect(context.auditEvents).toHaveLength(0);
    } finally {
      await context.close();
    }
  });

  it("rolls back account role changes when audit insertion fails", async () => {
    const context = await createPermissionMatrixContext();
    try {
      const { actor } = await createMatrixActor(context, Role.ADMIN);
      const target = await createMatrixActor(context, Role.VIEWER);
      const before = context.snapshot();

      context.failNextAuditWrite();
      await request(context.app.getHttpServer())
        .patch(`/api/v1/accounts/${target.fixture.account.id}`)
        .set("Authorization", `Bearer ${actor.accessToken}`)
        .send({ role: Role.EDITOR })
        .expect(500);

      expect(context.snapshot()).toBe(before);
      expect(
        [...context.accounts.values()].find(
          (account) => account.id === target.fixture.account.id,
        )?.role,
      ).toBe(Role.VIEWER);
      expect(context.auditEvents).toHaveLength(0);
    } finally {
      await context.close();
    }
  });
});
