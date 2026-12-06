import { randomBytes } from "node:crypto";
import { INestApplication } from "@nestjs/common";
import { SwaggerModule } from "@nestjs/swagger";
import request, { Response } from "supertest";
import { DataSource } from "typeorm";
import { createApp, openApi } from "../../src/application";
import { readSettings } from "../../src/config/settings";
import { DATABASE } from "../../src/database/database";

interface ExpressLayer {
  route?: {
    path?: string | string[];
    methods?: Record<string, boolean>;
  };
  handle?: { stack?: ExpressLayer[] };
}

interface RegisteredRoute {
  method: string;
  path: string;
}

const publicRouteAllowlist = new Map([
  [
    "GET /api/v1/health",
    {
      expectedStatus: 503,
      reason: "Readiness checks are intentionally public and disclose no data.",
    },
  ],
  [
    "POST /api/v1/auth/login",
    {
      expectedStatus: 400,
      reason:
        "Credential submission must be public; malformed credentials still receive validation errors.",
    },
  ],
  [
    "GET /api/v1/openapi.json",
    {
      expectedStatus: 200,
      reason:
        "The API schema is intentionally published for client integration and contains no credentials.",
    },
  ],
]);

function registeredRoutes(app: INestApplication): RegisteredRoute[] {
  const instance = app.getHttpAdapter().getInstance() as unknown as {
    router?: { stack?: ExpressLayer[] };
  };
  const stack = instance.router?.stack;
  if (!stack) throw new Error("Express route stack is unavailable");

  const routes: RegisteredRoute[] = [];
  const visit = (layers: ExpressLayer[]) => {
    for (const layer of layers) {
      if (layer.route) {
        const paths = Array.isArray(layer.route.path)
          ? layer.route.path
          : [layer.route.path];
        for (const path of paths) {
          if (typeof path !== "string")
            throw new Error("Registered route has an unsupported path");
          for (const [method, enabled] of Object.entries(
            layer.route.methods ?? {},
          )) {
            if (enabled)
              routes.push({
                method: method.toUpperCase(),
                path: path.startsWith("/") ? path : `/${path}`,
              });
          }
        }
      } else if (layer.handle?.stack) {
        visit(layer.handle.stack);
      }
    }
  };
  visit(stack);
  return routes;
}

async function requestWithoutToken(
  app: INestApplication,
  route: RegisteredRoute,
): Promise<Response> {
  const agent = request(app.getHttpServer());
  switch (route.method) {
    case "GET":
      return agent.get(route.path);
    case "POST":
      return agent.post(route.path).send({});
    case "PATCH":
      return agent.patch(route.path).send({});
    case "PUT":
      return agent.put(route.path).send({});
    case "DELETE":
      return agent.delete(route.path);
    default:
      throw new Error(`Unsupported registered HTTP method ${route.method}`);
  }
}

function expectUnauthorized(response: Response) {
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
  expect(JSON.stringify(response.body)).not.toMatch(/\bat\s+[^\n]*:\d+:\d+/i);
}

describe("registered route guard coverage", () => {
  let app: INestApplication;

  beforeAll(async () => {
    const settings = readSettings({
      NODE_ENV: "test",
      DATABASE_URL: "postgres://localhost/qariaty_test",
      JWT_SECRET: randomBytes(32).toString("hex"),
      LOG_LEVEL: "silent",
    });
    app = await createApp(settings, false);
    SwaggerModule.setup("api/v1/docs", app, () => openApi(app), {
      ui: false,
      raw: ["json"],
      jsonDocumentUrl: "api/v1/openapi.json",
    });
    jest
      .spyOn(app.get<DataSource>(DATABASE), "query")
      .mockRejectedValue(new Error("test database unavailable"));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("requires every registered route to reject anonymous access or be allowlisted", async () => {
    const routes = registeredRoutes(app);
    const routeKeys = routes.map(({ method, path }) => `${method} ${path}`);
    expect(routes).toHaveLength(43);

    for (const [publicRoute, details] of publicRouteAllowlist) {
      expect(routeKeys).toContain(publicRoute);
      expect(details.reason.trim()).not.toBe("");
    }

    for (const route of routes) {
      const key = `${route.method} ${route.path}`;
      const response = await requestWithoutToken(app, route);
      const publicRoute = publicRouteAllowlist.get(key);

      if (publicRoute) {
        expect(response.status).toBe(publicRoute.expectedStatus);
        expect(response.status).not.toBe(401);
        if (key === "GET /api/v1/openapi.json")
          expect(response.body).toHaveProperty("openapi");
        continue;
      }

      expectUnauthorized(response);
    }
  });
});
