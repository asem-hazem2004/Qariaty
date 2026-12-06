# 01 – Authentication, Authorization, and Project Inventory

## Scope reviewed

The inventory reflects the application source in this checkout, including the route controllers, authentication guard, role model, configuration, and tests.

| Path                                         | Purpose                                                                                       |
| -------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `src/app.module.ts`                          | Registers the public health controller, modules, and global throttling/authentication guards. |
| `src/main.ts`                                | Publishes the raw OpenAPI JSON document.                                                      |
| `src/modules/auth/access.ts`                 | Defines `@Public`, `@Roles`, the `AccessGuard`, and role groups.                              |
| `src/modules/auth/auth.controller.ts`        | Login, current-account, and account-management endpoints.                                     |
| `src/modules/villages/audit.controller.ts`   | Admin-only global account/citation audit-history endpoint.                                    |
| `src/modules/villages/village.controller.ts` | Village read, write, review, archive, and audit endpoints.                                    |
| `src/modules/villages/child.controller.ts`   | Shared lifecycle endpoints for names, population, entries, and nearby places.                 |
| `src/modules/sources/source.module.ts`       | Citation read and create endpoints.                                                           |
| `src/modules/geocoding/geocoding.module.ts`  | Writer-only geocoding lookup endpoint.                                                        |
| `src/database/models.ts`                     | Account model and supported role values.                                                      |

## Authentication and authorization

`AccessGuard` is registered globally. Unless marked `@Public`, a route requires a bearer JWT that verifies with the configured algorithm, issuer, and audience and resolves to an active account. `@Roles` adds the route's role restriction. The `ThrottlerGuard` is also registered globally; login has a separate rate limit.

The raw OpenAPI JSON route is registered directly by `SwaggerModule.setup` in `src/main.ts`, outside controller guards; it is included in the explicit public-route allowlist.

## Route inventory

The table lists the public and protected routes. The child-resource rows each expand to four resource paths: `names`, `population`, `entries`, and `nearby-places`. Here, `:resource` is shorthand for one of those literal path segments, not a caller-controlled parameter.

| Method | Path                                                | Access    | Allowed roles           | Check location                                                            |
| ------ | --------------------------------------------------- | --------- | ----------------------- | ------------------------------------------------------------------------- |
| GET    | `/api/v1/health`                                    | Public    | —                       | `@Public` on `HealthController.health`                                    |
| POST   | `/api/v1/auth/login`                                | Public    | —                       | `@Public` on `LoginController.login`; login throttling                    |
| GET    | `/api/v1/openapi.json`                              | Public    | —                       | Raw JSON document registration in `src/main.ts`; contains the API schema  |
| GET    | `/api/v1/auth/me`                                   | Protected | All authenticated roles | Global `AccessGuard`                                                      |
| GET    | `/api/v1/accounts`                                  | Protected | ADMIN                   | `@Roles(Role.ADMIN)` on `AccountController`                               |
| POST   | `/api/v1/accounts`                                  | Protected | ADMIN                   | `@Roles(Role.ADMIN)` on `AccountController`                               |
| PATCH  | `/api/v1/accounts/:id`                              | Protected | ADMIN                   | `@Roles(Role.ADMIN)` on `AccountController`; service prevents self-change |
| GET    | `/api/v1/audit`                                     | Protected | ADMIN                   | `@Roles(Role.ADMIN)` on `AuditController`; global events only             |
| GET    | `/api/v1/villages`                                  | Protected | All authenticated roles | Global `AccessGuard`                                                      |
| GET    | `/api/v1/villages/:villageId`                       | Protected | All authenticated roles | Global `AccessGuard`                                                      |
| POST   | `/api/v1/villages`                                  | Protected | ADMIN, EDITOR           | `@Roles(...writers)`                                                      |
| PATCH  | `/api/v1/villages/:villageId`                       | Protected | ADMIN, EDITOR           | `@Roles(...writers)`                                                      |
| POST   | `/api/v1/villages/:villageId/reviews`               | Protected | ADMIN, VERIFIER         | `@Roles(...reviewers)`                                                    |
| DELETE | `/api/v1/villages/:villageId`                       | Protected | ADMIN                   | `@Roles(Role.ADMIN)`                                                      |
| GET    | `/api/v1/villages/:villageId/audit`                 | Protected | ADMIN, VERIFIER         | `@Roles(...reviewers)`                                                    |
| GET    | `/api/v1/villages/:villageId/:resource`             | Protected | All authenticated roles | Global `AccessGuard`; child controller                                    |
| GET    | `/api/v1/villages/:villageId/:resource/:id`         | Protected | All authenticated roles | Global `AccessGuard`; child controller scopes ID to village               |
| POST   | `/api/v1/villages/:villageId/:resource`             | Protected | ADMIN, EDITOR           | `@Roles(...writers)`                                                      |
| PATCH  | `/api/v1/villages/:villageId/:resource/:id`         | Protected | ADMIN, EDITOR           | `@Roles(...writers)`; child ID scoped to village                          |
| POST   | `/api/v1/villages/:villageId/:resource/:id/reviews` | Protected | ADMIN, VERIFIER         | `@Roles(...reviewers)`; child ID scoped to village                        |
| DELETE | `/api/v1/villages/:villageId/:resource/:id`         | Protected | ADMIN                   | `@Roles(Role.ADMIN)`; child ID scoped to village                          |
| GET    | `/api/v1/sources`                                   | Protected | All authenticated roles | Global `AccessGuard`                                                      |
| GET    | `/api/v1/sources/:id`                               | Protected | All authenticated roles | Global `AccessGuard`                                                      |
| POST   | `/api/v1/sources`                                   | Protected | ADMIN, EDITOR           | `@Roles(...writers)`                                                      |
| GET    | `/api/v1/geocoding/candidates`                      | Protected | ADMIN, EDITOR           | `@Roles(...writers)` on controller                                        |

This represents 43 registered routes: 40 protected and three explicitly public. The child-resource patterns account for 24 routes.

## Configuration and verification

`src/config/settings.ts` validates database, JWT, geocoding, CORS, and rate-limit configuration. Protected route behavior and role expectations are tested without a live database or geocoding service.

| Command             | Purpose                            |
| ------------------- | ---------------------------------- |
| `npm test`          | Run all unit and integration tests |
| `npm run typecheck` | TypeScript validation              |
| `npm run lint`      | ESLint                             |

See [01-role-action-matrix.md](./01-role-action-matrix.md) for role policy and its remaining product-policy confirmation question.
