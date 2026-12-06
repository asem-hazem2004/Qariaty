# 04 – Permission Matrix Verification

## Result

The role expectations below follow [01-role-action-matrix.md](./01-role-action-matrix.md), as required by this task. All tested route outcomes matched that matrix. The open product-policy question in that document remains open; this report does not treat observed behavior as independent product approval.

| Action                                               | Admin | Editor | Verifier | Viewer | Observed result                                                   |
| ---------------------------------------------------- | ----- | ------ | -------- | ------ | ----------------------------------------------------------------- |
| Read village and child-resource lists/details        | ALLOW | ALLOW  | ALLOW    | ALLOW  | All returned 2xx and reached the read effect                      |
| Read citation lists/details                          | ALLOW | ALLOW  | ALLOW    | ALLOW  | All returned 2xx and reached the read effect                      |
| Read village audit history                           | ALLOW | DENY   | ALLOW    | DENY   | Denied roles received 403 with no service effect                  |
| Read global account/citation audit history           | ALLOW | DENY   | DENY     | DENY   | Only Admin reads global audit records                             |
| Create/edit villages, child resources, and citations | ALLOW | ALLOW  | DENY     | DENY   | Writers returned 2xx; other roles received 403 without changes    |
| Look up geocoding candidates                         | ALLOW | ALLOW  | DENY     | DENY   | Writers reached the mocked provider; other roles received 403     |
| Review/reject villages and child resources           | ALLOW | DENY   | ALLOW    | DENY   | Reviewers returned 2xx; other roles received 403 without changes  |
| Archive villages and child resources                 | ALLOW | DENY   | DENY     | DENY   | Only Admin returned 2xx; other roles received 403 without changes |
| List, create, or update accounts                     | ALLOW | DENY   | DENY     | DENY   | Only Admin returned 2xx; other roles received 403 without changes |

## Test evidence

[permission-matrix.spec.ts](../../../test/integration/permission-matrix.spec.ts) runs a table of 40 route actions against all four roles: 97 allowed cells and 63 denied cells. It includes the authenticated-account endpoint and uses real login tokens and the real global `AccessGuard`, with isolated in-memory account/source repositories and a mocked geocoding provider. It does not contact a database or external geocoding service.

Every allowed cell asserts a 2xx response and the expected operation effect. Every denied cell asserts the standard 403 response (`statusCode`, `code`, `message`, and `requestId`), an unchanged in-memory row/effect snapshot, and no protected source content in the response. Coverage includes each child-resource controller's list, detail, create, edit, review, and archive routes.

[auth-service-authorization.spec.ts](../../../test/unit/auth-service-authorization.spec.ts) directly calls account service operations with Editor, Verifier, Viewer, and an inactive Admin, and confirms that denied calls leave state unchanged.

## Finding

### RBAC-01 — LOW — Fixed

`AuthService` is exported by the application auth module. Before this change, `AuthService.list` and `AuthService.create` relied solely on the Admin-only `AccountController` decorator and did not verify the caller. A future or internal service consumer could therefore bypass the route-level restriction. No non-admin HTTP route bypass was observed.

The service methods now require the authenticated actor ID and verify that it belongs to an active Admin account before listing or creating accounts. `AccountController` passes the actor identity to both methods. The existing update method already performed an active-Admin check in its transaction.

No route-level permission mismatches were found.

## Remaining policy question

Confirm that the observed role restrictions in [01-role-action-matrix.md](./01-role-action-matrix.md) are the intended product policy. This report verifies implementation against that matrix, not against a separate product-policy specification.

Refs: Part3-Task-3
