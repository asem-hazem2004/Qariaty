# 05 – Unauthorized Access Verification

## Result

No unprotected protected-route access or unauthorized mutation was found. The runtime route-coverage test enumerates 43 registered routes: 40 protected routes and three explicitly public routes. All tests are local and use in-memory repositories or a mocked database query; no live service is called.

## Route coverage

| Route family                    | Registered routes                                                                                 |  Count | Anonymous result                                 | Authorized result                                                         |
| ------------------------------- | ------------------------------------------------------------------------------------------------- | -----: | ------------------------------------------------ | ------------------------------------------------------------------------- |
| Health                          | `GET /api/v1/health`                                                                              |      1 | Allowlisted; 503 in the disconnected test app    | Public readiness response                                                 |
| Login                           | `POST /api/v1/auth/login`                                                                         |      1 | Allowlisted; malformed input returns 400         | Valid credential flow covered by authentication tests                     |
| API schema                      | `GET /api/v1/openapi.json`                                                                        |      1 | Allowlisted; returns 200                         | Public API contract; no credentials                                       |
| Account identity and management | `GET /api/v1/auth/me`; `GET/POST /api/v1/accounts`; `PATCH /api/v1/accounts/:id`                  |      4 | Protected routes return 401                      | All roles may read own identity; account management is Admin-only         |
| Global audit                    | `GET /api/v1/audit`                                                                               |      1 | Returns 401                                      | Admin-only global account/citation history                                |
| Villages                        | List, detail, create, edit, review, archive, and audit routes                                     |      7 | All return 401                                   | Role results match [01-role-action-matrix.md](./01-role-action-matrix.md) |
| Child resources                 | List, detail, create, edit, review, and archive for names, population, entries, and nearby places |     24 | All return 401                                   | Role results match the documented matrix                                  |
| Citations                       | List, detail, and create routes                                                                   |      3 | All return 401                                   | Reads allow all authenticated roles; creation is Admin/Editor             |
| Geocoding                       | `GET /api/v1/geocoding/candidates`                                                                |      1 | Returns 401                                      | Admin/Editor reach the mocked provider                                    |
| **Total**                       | **40 protected; 3 public**                                                                        | **43** | **All protected routes reject anonymous access** |                                                                           |

[01-inventory.md](./01-inventory.md) contains the detailed route and role table.

## Authentication and authorization cases

[permission-matrix.spec.ts](../../../test/integration/permission-matrix.spec.ts) exercises all 40 protected route actions with:

- No bearer token, malformed token, and a correctly signed but expired token: **401 `UNAUTHORIZED`**.
- A valid token with the required permission: **2xx** and the expected response or operation effect.
- A valid token with insufficient permission on each role-restricted action: **403 `FORBIDDEN`**. Routes that allow every authenticated role have no insufficient role by design.

Every denial checks the exact standard error keys (`statusCode`, `code`, `message`, `requestId`), absence of stack traces and protected content, and an unchanged account/source/effect snapshot. The route-action matrix additionally checks each role's allowed and denied cells.

## Identifier-based access (IDOR)

[idor.spec.ts](../../../test/integration/idor.spec.ts) uses the real `TrackedStore`, controllers, and `AccessGuard` with records whose IDs belong to a different village.

| Identifier path                                                                           | Attempts                                         | Result                                                                                             |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Child record `:id` under another `:villageId` (names, population, entries, nearby places) | Read as Viewer, edit as Editor, archive as Admin | All 12 requests return 404 `NOT_FOUND`; no protected content, record change, or audit/write effect |
| `PATCH /api/v1/accounts/:id` targeting the authenticated Admin's own ID                   | Deactivate the caller                            | 403 `FORBIDDEN`; account snapshot unchanged                                                        |

Child access is scoped by both record ID and parent village ID in `TrackedStore`. Villages and citations are shared platform records rather than user- or tenant-owned resources; their role restrictions are covered by the route matrix.

## Public-route allowlist

| Method and path            | Justification                                                                                                            |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/v1/health`       | Readiness checks must be reachable by deployment/load-balancer probes; the response exposes only service health.         |
| `POST /api/v1/auth/login`  | Users need to submit credentials before receiving a bearer token; login is rate-limited.                                 |
| `GET /api/v1/openapi.json` | The application intentionally publishes its OpenAPI schema for client integration; the document contains no credentials. |

[route-guard-coverage.spec.ts](../../../test/integration/route-guard-coverage.spec.ts) reads the registered Express route stack at runtime, including the production OpenAPI JSON handler, requires each allowlist entry to exist, and sends an anonymous request to every registered route. Any route outside the allowlist must return 401. The test asserts the 43-route inventory count so additions or removals require a deliberate inventory review.

## Findings

No confirmed route-protection or IDOR gap was found. No production-code fix was required.

Refs: Part3-Task-4
