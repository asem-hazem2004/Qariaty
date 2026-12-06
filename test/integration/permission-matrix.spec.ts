import { randomBytes, randomUUID } from "node:crypto";
import { JwtService } from "@nestjs/jwt";
import request from "supertest";
import {
  Category,
  NameKind,
  PlaceKind,
  Role,
  Source,
  SourceType,
  Status,
} from "../../src/database/models";
import {
  actorHeaders,
  anonymousActor,
  AuthenticatedActor,
  createRoleAccount,
  TestActor,
} from "../support/auth-test-actors";
import {
  createMatrixActor,
  createPermissionMatrixContext,
  PermissionMatrixContext,
} from "../support/permission-matrix-app";

const allRoles = [Role.ADMIN, Role.EDITOR, Role.VERIFIER, Role.VIEWER];
const writers = [Role.ADMIN, Role.EDITOR];
const reviewers = [Role.ADMIN, Role.VERIFIER];
const adminOnly = [Role.ADMIN];

interface RouteIds {
  villageId: string;
  recordId: string;
  accountId: string;
  sourceId: string;
}

interface PermissionAction {
  name: string;
  method: "get" | "post" | "patch" | "delete";
  path(ids: RouteIds): string;
  allowed: Role[];
  effect?: string;
  query?(ids: RouteIds): Record<string, string | number>;
  body?(ids: RouteIds): object;
}

const childResources = [
  {
    name: "names",
    body: () => ({
      reason: "Adding an alternate name from a cited record",
      kind: NameKind.ALTERNATIVE,
      name: "Matrix Alias",
    }),
  },
  {
    name: "population",
    body: (ids: RouteIds) => ({
      reason: "Adding a documented population figure",
      sourceId: ids.sourceId,
      value: 42,
      referenceYear: 2020,
    }),
  },
  {
    name: "entries",
    body: () => ({
      reason: "Adding a documented historical event",
      category: Category.HISTORY,
      kind: "EVENT",
      title: "Matrix event",
    }),
  },
  {
    name: "nearby-places",
    body: () => ({
      reason: "Adding a documented nearby place",
      kind: PlaceKind.CITY,
      name: "Matrix City",
      relationship: "North of the village",
    }),
  },
];

const permissionActions: PermissionAction[] = [
  {
    name: "read the authenticated account",
    method: "get",
    path: () => "/api/v1/auth/me",
    allowed: allRoles,
  },
  {
    name: "list villages",
    method: "get",
    path: () => "/api/v1/villages",
    allowed: allRoles,
    effect: "village:read",
  },
  {
    name: "read a village",
    method: "get",
    path: (ids) => `/api/v1/villages/${ids.villageId}`,
    allowed: allRoles,
    effect: "village:read",
  },
  {
    name: "read village audit history",
    method: "get",
    path: (ids) => `/api/v1/villages/${ids.villageId}/audit`,
    allowed: reviewers,
    effect: "village:audit",
  },
  {
    name: "read global audit history",
    method: "get",
    path: () => "/api/v1/audit",
    allowed: adminOnly,
    effect: "audit:global",
  },
  ...childResources.flatMap(({ name }) => [
    {
      name: `list ${name}`,
      method: "get" as const,
      path: (ids: RouteIds) => `/api/v1/villages/${ids.villageId}/${name}`,
      allowed: allRoles,
      effect: `${name}:read`,
    },
    {
      name: `read a ${name} record`,
      method: "get" as const,
      path: (ids: RouteIds) =>
        `/api/v1/villages/${ids.villageId}/${name}/${ids.recordId}`,
      allowed: allRoles,
      effect: `${name}:read`,
    },
  ]),
  {
    name: "list citations",
    method: "get",
    path: () => "/api/v1/sources",
    allowed: allRoles,
    effect: "source:read",
  },
  {
    name: "read a citation",
    method: "get",
    path: (ids) => `/api/v1/sources/${ids.sourceId}`,
    allowed: allRoles,
    effect: "source:read",
  },
  {
    name: "create a village",
    method: "post",
    path: () => "/api/v1/villages",
    allowed: writers,
    effect: "village:create",
    body: () => ({
      reason: "Adding a cited village record",
      slug: `matrix-${randomUUID()}`,
      nameAr: "قرية الاختبار",
      nameEn: "Matrix Village",
      governorate: "Ramallah and al-Bireh",
    }),
  },
  {
    name: "edit a village",
    method: "patch",
    path: (ids) => `/api/v1/villages/${ids.villageId}`,
    allowed: writers,
    effect: "village:update",
    body: () => ({
      version: 1,
      reason: "Correcting a cited village detail",
      nameEn: "Updated Matrix Village",
    }),
  },
  {
    name: "review a village",
    method: "post",
    path: (ids) => `/api/v1/villages/${ids.villageId}/reviews`,
    allowed: reviewers,
    effect: "village:review",
    body: () => ({
      version: 1,
      reason: "Verifying the cited village information",
      status: Status.VERIFIED,
    }),
  },
  {
    name: "archive a village",
    method: "delete",
    path: (ids) => `/api/v1/villages/${ids.villageId}`,
    allowed: adminOnly,
    effect: "village:archive",
    query: () => ({ version: 1, reason: "Archiving a duplicate record" }),
  },
  ...childResources.flatMap(({ name, body }) => [
    {
      name: `create ${name}`,
      method: "post" as const,
      path: (ids: RouteIds) => `/api/v1/villages/${ids.villageId}/${name}`,
      allowed: writers,
      effect: `${name}:create`,
      body,
    },
    {
      name: `edit ${name}`,
      method: "patch" as const,
      path: (ids: RouteIds) =>
        `/api/v1/villages/${ids.villageId}/${name}/${ids.recordId}`,
      allowed: writers,
      effect: `${name}:update`,
      body: () => ({
        version: 1,
        reason: "Correcting a cited resource detail",
      }),
    },
    {
      name: `review ${name}`,
      method: "post" as const,
      path: (ids: RouteIds) =>
        `/api/v1/villages/${ids.villageId}/${name}/${ids.recordId}/reviews`,
      allowed: reviewers,
      effect: `${name}:review`,
      body: () => ({
        version: 1,
        reason: "Verifying the cited resource",
        status: Status.VERIFIED,
      }),
    },
    {
      name: `archive ${name}`,
      method: "delete" as const,
      path: (ids: RouteIds) =>
        `/api/v1/villages/${ids.villageId}/${name}/${ids.recordId}`,
      allowed: adminOnly,
      effect: `${name}:archive`,
      query: () => ({ version: 1, reason: "Archiving a duplicate resource" }),
    },
  ]),
  {
    name: "create a citation",
    method: "post",
    path: () => "/api/v1/sources",
    allowed: writers,
    effect: "source:create",
    body: () => ({
      title: "Matrix archive catalogue",
      citation: "Collection 2, record 42, page 3",
      sourceType: SourceType.ARCHIVE,
    }),
  },
  {
    name: "lookup geocoding candidates",
    method: "get",
    path: () => "/api/v1/geocoding/candidates",
    allowed: writers,
    effect: "geocoding:lookup",
    query: () => ({ q: "Matrix village" }),
  },
  {
    name: "list accounts",
    method: "get",
    path: () => "/api/v1/accounts",
    allowed: adminOnly,
    effect: "account:list",
  },
  {
    name: "create an account",
    method: "post",
    path: () => "/api/v1/accounts",
    allowed: adminOnly,
    effect: "account:create",
    body: () => ({
      email: `matrix-${randomUUID()}@example.test`,
      password: randomBytes(24).toString("base64url"),
      role: Role.VIEWER,
    }),
  },
  {
    name: "update an account",
    method: "patch",
    path: (ids) => `/api/v1/accounts/${ids.accountId}`,
    allowed: adminOnly,
    effect: "account:update",
    body: () => ({ role: Role.EDITOR }),
  },
];

async function callAction(
  context: PermissionMatrixContext,
  actor: TestActor,
  action: PermissionAction,
  ids: RouteIds,
) {
  const agent = request(context.app.getHttpServer());
  const path = action.path(ids);
  const headers = actorHeaders(actor);
  switch (action.method) {
    case "get": {
      let call = agent.get(path).set(headers);
      if (action.query) call = call.query(action.query(ids));
      return call;
    }
    case "post": {
      let call = agent.post(path).set(headers);
      if (action.query) call = call.query(action.query(ids));
      if (action.body) call = call.send(action.body(ids));
      return call;
    }
    case "patch": {
      let call = agent.patch(path).set(headers);
      if (action.query) call = call.query(action.query(ids));
      if (action.body) call = call.send(action.body(ids));
      return call;
    }
    case "delete": {
      let call = agent.delete(path).set(headers);
      if (action.query) call = call.query(action.query(ids));
      if (action.body) call = call.send(action.body(ids));
      return call;
    }
  }
}

async function addExistingSource(
  context: PermissionMatrixContext,
  sourceId: string,
) {
  context.sources.set(
    sourceId,
    Object.assign(new Source(), {
      id: sourceId,
      title: "Protected matrix source",
      citation: "Archive 42",
      sourceType: SourceType.ARCHIVE,
      publisher: null,
      url: null,
      language: null,
      publicationDate: null,
      accessDate: null,
      createdAt: new Date(),
    }),
  );
}

describe.each(Object.values(Role))("permission matrix for %s", (role) => {
  it("matches the documented role policy for every route action", async () => {
    const context = await createPermissionMatrixContext();
    try {
      const target = await createRoleAccount(context, Role.VIEWER);
      const { actor } = await createMatrixActor(context, role);
      const ids: RouteIds = {
        villageId: randomUUID(),
        recordId: randomUUID(),
        accountId: target.account.id,
        sourceId: randomUUID(),
      };
      await addExistingSource(context, ids.sourceId);

      for (const action of permissionActions) {
        const before = context.snapshot();
        const effectBefore = action.effect
          ? (context.effects[action.effect] ?? 0)
          : 0;
        const response = await callAction(context, actor, action, ids);
        const permitted = action.allowed.includes(role);

        if (permitted) {
          expect(response.status).toBeGreaterThanOrEqual(200);
          expect(response.status).toBeLessThan(300);
          if (action.effect) {
            expect(context.effects[action.effect]).toBe(effectBefore + 1);
          } else {
            expect(response.body).toEqual(
              expect.objectContaining({ email: actor.email, role: actor.role }),
            );
          }
        } else {
          expect(response.status).toBe(403);
          expect(response.body).toEqual(
            expect.objectContaining({
              statusCode: 403,
              code: "FORBIDDEN",
              message: expect.any(String),
              requestId: expect.any(String),
            }),
          );
          expect(context.snapshot()).toBe(before);
          expect(JSON.stringify(response.body)).not.toContain(
            "Protected matrix source",
          );
        }
      }
    } finally {
      await context.close();
    }
  });
});

describe("protected route authentication", () => {
  it("rejects missing, invalid, expired, and insufficient callers without effects", async () => {
    const context = await createPermissionMatrixContext();
    try {
      const target = await createRoleAccount(context, Role.VIEWER);
      const actors = new Map<Role, AuthenticatedActor>();
      const fixtures = new Map<
        Role,
        Awaited<ReturnType<typeof createMatrixActor>>
      >();
      for (const role of allRoles) {
        const fixture = await createMatrixActor(context, role);
        fixtures.set(role, fixture);
        actors.set(role, fixture.actor);
      }

      const adminFixture = fixtures.get(Role.ADMIN);
      if (!adminFixture) throw new Error("Admin test actor was not created");
      const expiredToken = await context.app
        .get(JwtService)
        .signAsync({ sub: adminFixture.fixture.account.id }, { expiresIn: -1 });
      const invalidActor: AuthenticatedActor = {
        role: Role.ADMIN,
        email: "invalid-token@example.test",
        accessToken: "invalid.token.value",
      };
      const expiredActor: AuthenticatedActor = {
        role: Role.ADMIN,
        email: "expired-token@example.test",
        accessToken: expiredToken,
      };
      const ids: RouteIds = {
        villageId: randomUUID(),
        recordId: randomUUID(),
        accountId: target.account.id,
        sourceId: randomUUID(),
      };
      await addExistingSource(context, ids.sourceId);

      for (const action of permissionActions) {
        for (const actor of [anonymousActor, invalidActor, expiredActor]) {
          const before = context.snapshot();
          const response = await callAction(context, actor, action, ids);
          expect(response.status).toBe(401);
          expect(response.body).toEqual(
            expect.objectContaining({
              statusCode: 401,
              code: "UNAUTHORIZED",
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
          expect(JSON.stringify(response.body)).not.toContain(
            target.account.email,
          );
          expect(context.snapshot()).toBe(before);
        }

        const insufficientRole = allRoles.find(
          (role) => !action.allowed.includes(role),
        );
        if (insufficientRole) {
          const actor = actors.get(insufficientRole);
          if (!actor) throw new Error(`Missing ${insufficientRole} test actor`);
          const before = context.snapshot();
          const response = await callAction(context, actor, action, ids);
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
          expect(JSON.stringify(response.body)).not.toContain(
            target.account.email,
          );
          expect(context.snapshot()).toBe(before);
        }

        const requiredRole = action.allowed[0];
        const actor = actors.get(requiredRole);
        if (!actor) throw new Error(`Missing ${requiredRole} test actor`);
        const effectBefore = action.effect
          ? (context.effects[action.effect] ?? 0)
          : 0;
        const response = await callAction(context, actor, action, ids);
        expect(response.status).toBeGreaterThanOrEqual(200);
        expect(response.status).toBeLessThan(300);
        if (action.effect) {
          expect(context.effects[action.effect]).toBe(effectBefore + 1);
        } else {
          expect(response.body).toEqual(
            expect.objectContaining({ email: actor.email, role: actor.role }),
          );
        }
      }
    } finally {
      await context.close();
    }
  });
});
