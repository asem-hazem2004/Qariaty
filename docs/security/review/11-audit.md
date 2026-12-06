# 11 – Audit Logging and Unauthorized Mutations

## Result

All application mutation paths for village records, citations, and account administration now append an audit event in the same database transaction. A failed record write or audit insert rolls back the whole operation. Audit events can be read but not modified or deleted through the application API.

## Mutation coverage

| Mutation                                                             | Audit event                                                                                         | Transaction and checks                                                                                                   |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Create, edit, review, reject, or archive a village or child record   | `CREATE`, `UPDATE`, `VERIFY`, `REJECT`, or `ARCHIVE`; actor, target, reason, and before/after state | `TrackedStore` writes the record and event in one transaction; parent/child scope and version are checked before writing |
| Create a citation source                                             | `CREATE`; actor, source ID/type, and operation reason                                               | Source save and event insert share one transaction                                                                       |
| Create an account through the API or initial administrator bootstrap | `CREATE`; actor, account ID, role, and active state                                                 | Account save and event insert share one transaction; administrator creation is serialized with role changes              |
| Change another account's role or active state                        | `UPDATE`; actor and before/after role/active state                                                  | Actor is rechecked under the account-management lock; account update and event insert share one transaction              |

Account audit snapshots deliberately omit email, password, and password hash. Citation snapshots omit the citation text and retain only the source ID and type. For account and source events, `reason` is a fixed description of the operation because those API inputs do not collect a user-supplied rationale.

## Access and immutability

- `GET /api/v1/villages/:villageId/audit` is available to Admin and Verifier and returns that village's history.
- `GET /api/v1/audit` is Admin-only and returns only global account/source events (`villageId: null`).
- No API route supports audit `POST`, `PUT`, `PATCH`, or `DELETE`. Tests verify that attempted update and delete routes are not registered.
- The database trigger rejects `UPDATE`, `DELETE`, and `TRUNCATE` on `audit_event`. The global-event migration keeps that protection and adds a partial index for global history.

These controls protect against ordinary application/API access, not direct SQL writes to domain tables or a database owner/superuser who can bypass application paths, disable triggers, or alter the schema. Restrict database write credentials and retain independent backups; database-level enforcement is needed if direct writers are in scope.

## Verification

`tracked-store.spec.ts` verifies the audit payload and rollback on record-save or audit-insert failure. `audit-logging.spec.ts` verifies source/account creation and account role changes, sensitive-field exclusion, rollback when event insertion fails, Admin-only history reads, and the absence of audit mutation routes. The permission matrix and route-guard test cover role restrictions and anonymous access. Migration tests verify nullable global scope and the guard that prevents rollback from discarding existing global history.

Denied API attempts do not create audit rows; they are rejected before reaching mutation services and leave stored state unchanged. The development/test-only synthetic seed command is an intentional out-of-band fixture loader and is prohibited in production.

## Scope reviewed

- `TrackedStore` and village/child controllers
- Source creation service/controller
- Account administration service/controller and the administrator bootstrap command
- Audit-event entity, migrations, API routes, and related unit/integration tests

## Findings

| ID     | Severity | Affected path               | Description                                                                                       | Status |
| ------ | -------- | --------------------------- | ------------------------------------------------------------------------------------------------- | ------ |
| AUD-01 | MEDIUM   | `AuthService.create/update` | Account management mutations had no audit event and were not atomic with audit storage.           | FIXED  |
| AUD-02 | MEDIUM   | `SourceService.create`      | Citation creation bypassed the village-scoped audit writer.                                       | FIXED  |
| AUD-03 | LOW      | Audit API                   | Global account/source events had no application read route or suitable scope in the audit schema. | FIXED  |

## Fixes made

- Added transactional, append-only global audit events for account creation, account role/activation changes, citation creation, and initial administrator bootstrap.
- Added Admin-only global audit read access while keeping village audit access restricted to Admin/Verifier.
- Added failure rollback, payload-safety, access-control, route-immutability, and migration tests.
- Implementation commit: `17f31c0`.

## Open policy questions / unresolved risks

- Should rejected/unauthorized attempts be retained in a separate security-event stream?
- Account/source events use fixed operation descriptions in `reason`; should administrators be required to provide a business rationale?
- Should direct SQL writers be in scope for audit completeness, requiring database-level enforcement on domain tables?
- Database owners/superusers can change schema or disable triggers. The application cannot guarantee tamper resistance against privileged database operators.
- Deploy the global-audit migration before deploying code that writes global audit events.

Refs: Part3-Task-10
