# 01 – Role/Action Matrix

## Scope and evidence

The application defines its roles in `src/database/models.ts`. `AccessGuard` in `src/modules/auth/access.ts` requires authentication globally; routes without `@Roles` allow any authenticated role. The matrix records observed route-level behavior, not an unverified product policy.

## Matrix

| Action                                                                   | Admin | Editor | Verifier | Viewer | Evidence                                                                                                       |
| ------------------------------------------------------------------------ | ----- | ------ | -------- | ------ | -------------------------------------------------------------------------------------------------------------- |
| Read own account and ordinary village/source resources                   | ALLOW | ALLOW  | ALLOW    | ALLOW  | `auth.controller.ts`, `village.controller.ts`, `child.controller.ts`, `source.module.ts`; global `AccessGuard` |
| Create or edit villages, child records, or sources; use geocoding lookup | ALLOW | ALLOW  | DENY     | DENY   | `writers` in `auth/access.ts`; route decorators in village, child, source, and geocoding controllers           |
| Review/reject content or read village audit history                      | ALLOW | DENY   | ALLOW    | DENY   | `reviewers` in `auth/access.ts`; route decorators in village and child controllers                             |
| Read global account and citation audit history                           | ALLOW | DENY   | DENY     | DENY   | `@Roles(Role.ADMIN)` on `AuditController`                                                                      |
| Archive villages or child records; manage accounts and roles             | ALLOW | DENY   | DENY     | DENY   | `@Roles(Role.ADMIN)` in village, child, and auth controllers                                                   |

The requested roles Admin, Editor, Verifier, and Viewer match the implemented `Role` enum values (`ADMIN`, `EDITOR`, `VERIFIER`, `VIEWER`). No role discrepancies were found.

## Open policy question

No separate product-policy document is present in this checkout. Confirm that these observed route restrictions are the intended policy; the matrix does not infer rules beyond the current guards.
