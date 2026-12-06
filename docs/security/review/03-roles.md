# 03 – Role Model and Test Fixtures

## Supported roles

| Role     | Display name | Observed access                                                                   |
| -------- | ------------ | --------------------------------------------------------------------------------- |
| ADMIN    | Admin        | Account management, content writes, reviews, archives, and audit reads            |
| EDITOR   | Editor       | Content writes and geocoding lookup; no review, archive, or account management    |
| VERIFIER | Verifier     | Content review and audit reads; no content writes, archive, or account management |
| VIEWER   | Viewer       | Authenticated reads; no content writes, review, archive, or account management    |

The role enum is in `src/database/models.ts`. The requested names Admin, Editor, Verifier, and Viewer all exist in code; there are no missing or extra roles.

Route restrictions are defined by the `writers` and `reviewers` role sets in `src/modules/auth/access.ts` and `@Roles` decorators on the controllers. Routes without `@Roles` still require authentication through the global `AccessGuard`, but allow any authenticated role. The role/action matrix in [01-role-action-matrix.md](./01-role-action-matrix.md) records the current route-level behavior and its evidence.

## Existing fixtures

`database/seeds/main.ts` creates synthetic village content, not test accounts. `src/database/cli.ts` provides a one-time administrator bootstrap flow for a configured database; it is not used by role tests. Existing authorization coverage in `test/unit/tracked-store.spec.ts` uses a mocked authentication service and does not provide per-role login fixtures.

## Isolated test actors

`test/support/auth-test-actors.ts` creates a fresh in-memory account store and application per test context. It generates test passwords, emails, and JWT secrets at runtime, hashes passwords with the production helper, and obtains tokens through the real `POST /api/v1/auth/login` path. Role smoke tests use the real `AccessGuard` and protected `GET /api/v1/villages` route. The anonymous actor sends no bearer token. Context cleanup clears the in-memory accounts and closes the application; tests require no database or external service.

## Verification

`test/integration/auth-roles.spec.ts` checks that each supported role authenticates and can read the protected village list, and that an anonymous request is rejected. A role-set test compares the enum values in code with the supported-role table in this document.
