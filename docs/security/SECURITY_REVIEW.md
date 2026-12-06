# Security Review

## Scope and method

This review consolidates the implementation checks documented in [review notes](./review/). It covers JWT authentication, account and role authorization, identifier-based access, password handling, token expiry and secret provisioning, CORS, rate limiting, sensitive-data logging, audit coverage, and migration controls.

Evidence comes from the source paths and tests listed below. The automated tests use isolated in-memory repositories, mocked providers, and migration-query assertions; no production service or live database was probed. This is a code and test review, not a penetration test or an independent deployment assessment.

## Verified behavior

- Protected routes verify bearer tokens and resolve the current active account. Role-restricted routes enforce the role matrix in [AUTHN_AUTHZ.md](./AUTHN_AUTHZ.md).
- The route inventory covers 43 registered routes: 40 protected and three intentionally public routes (`GET /api/v1/health`, `POST /api/v1/auth/login`, and `GET /api/v1/openapi.json`).
- Service-level account administration checks active Admin privileges. Village and child-record access scopes record IDs to the requested village.
- Passwords are bcrypt-hashed, secrets have no source-code fallback, and request logging avoids credentials and request/response bodies.
- CORS uses exact configured origins; request limits and login limits are enforced per IP and process.
- Village/content changes, source creation, account creation/updates, and initial administrator bootstrap write audit events transactionally. Audit rows are append-only for application DML, and their API routes are read-only.

## Findings

| ID      | Severity | Affected paths                                            | Finding and disposition                                                                                                                                     |
| ------- | -------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RBAC-01 | LOW      | `src/modules/auth/auth.service.ts`                        | Account list/create had relied on controller guards without service-level administrator checks. Fixed in `684104f`; direct service authorization is tested. |
| AUD-01  | MEDIUM   | `src/modules/auth/auth.service.ts`, `src/database/cli.ts` | Account create/role/activation changes and bootstrap lacked atomic audit events. Fixed in `17f31c0`; sensitive account fields are excluded.                 |
| AUD-02  | MEDIUM   | `src/modules/sources/source.module.ts`                    | Citation creation bypassed the village-scoped audit writer. Fixed in `17f31c0` with transactional global audit events.                                      |
| AUD-03  | LOW      | Audit schema and API                                      | Global account/source history had no scope or read route. Fixed in `17f31c0`; global history is Admin-only and audit rows remain append-only.               |

No unresolved route authorization, IDOR, password-storage, JWT-expiry, CORS, or log-redaction finding was confirmed by the reviewed tests. See [11-audit.md](./review/11-audit.md) for audit-specific coverage and open decisions.

## Tests and validation

Relevant suites include:

- Authentication and authorization: `auth-jwt.spec.ts`, `auth-access.spec.ts`, `auth-roles.spec.ts`, `auth-role-model.spec.ts`, `auth-service-authorization.spec.ts`, `permission-matrix.spec.ts`, `idor.spec.ts`, and `route-guard-coverage.spec.ts`.
- Passwords, secrets, and errors: `credentials.spec.ts`, `password-handling.spec.ts`, `settings.spec.ts`, `auth-login.spec.ts`, and `auth-error-response.spec.ts`.
- CORS, throttling, logging, and audit: `cors.spec.ts`, `rate-limiting.spec.ts`, `logging.spec.ts`, `logging-security.spec.ts`, `tracked-store.spec.ts`, `audit-logging.spec.ts`, `source-validation.spec.ts`, and `data-quality-migrations.spec.ts`.

The final full test run passed **22 suites / 122 tests**. `npm run lint`, `npm run typecheck`, and `npm run build` passed. The repository-wide Prettier check reports an existing formatting issue in `docs/architecture/design.md`; all files changed for this security work pass the targeted formatting check. The audit migration was not applied to a live database in this environment.

## Fix commits

- `684104f` — enforce active-Admin authorization in account services.
- `d7ba1d8` — use an ephemeral signing key for OpenAPI export.
- `ff2f70a` — enforce CORS, throttling, and log redaction.
- `17f31c0` — atomically record global account and citation mutations.
- `a22dea3` — document audit coverage and access policy.

## Unresolved risks and policy questions

- Direct SQL writes to domain tables bypass application audit calls. Database owners can also disable triggers or alter schema. Restrict write privileges; use database-level enforcement if direct writers are in scope.
- Rejected/unauthorized requests are not stored as audit events. Decide whether a separate security-event stream is required.
- Account/source audit reasons are fixed operation descriptions rather than caller-supplied business rationales.
- In-memory rate limiting is per process, login throttling has no account-identifier bucket, and the JWT design has no overlapping-key rotation window.
- Confirm that the implemented role matrix is the intended product policy. Configure actual production CORS origins, proxy hops, secrets, and database access through the deployment environment; those deployment values were not available for verification.
