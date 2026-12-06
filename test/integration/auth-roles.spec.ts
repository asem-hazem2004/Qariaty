import request from "supertest";
import { Role } from "../../src/database/models";
import {
  actorHeaders,
  anonymousActor,
  authenticateActor,
  AuthTestContext,
  createAuthTestContext,
  createRoleAccount,
} from "../support/auth-test-actors";

describe.each(Object.values(Role))("%s role authentication", (role) => {
  let context: AuthTestContext;
  let actor: Awaited<ReturnType<typeof authenticateActor>>;

  beforeEach(async () => {
    context = await createAuthTestContext();
    const fixture = await createRoleAccount(context, role);
    actor = await authenticateActor(context.app, fixture);
  });

  afterEach(async () => {
    await context.close();
  });

  it("authenticates through login and reads the protected village list", async () => {
    const response = await request(context.app.getHttpServer())
      .get("/api/v1/villages")
      .set(actorHeaders(actor));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      items: [],
      page: 1,
      limit: 20,
      total: 0,
    });
  });
});

describe("anonymous actor", () => {
  let context: AuthTestContext;

  beforeEach(async () => {
    context = await createAuthTestContext();
  });

  afterEach(async () => {
    await context.close();
  });

  it("cannot read the protected village list without a token", async () => {
    const response = await request(context.app.getHttpServer())
      .get("/api/v1/villages")
      .set(actorHeaders(anonymousActor));

    expect(response.status).toBe(401);
  });
});
