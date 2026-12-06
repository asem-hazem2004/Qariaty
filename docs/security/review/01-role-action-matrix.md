# 01 – Role/Action Matrix

## Scope and evidence

The security task guide requests a comparison against Admin, Editor, Verifier, and Viewer. The available architecture and database documents do not define those roles or assign permissions to them. The database model includes an account `role` field but does not define its allowed values.

The matrix below records the current evidence gap; `UNCLEAR` is not an implemented or inferred policy decision.

## Matrix

| Action | Admin | Editor | Verifier | Viewer | Evidence |
|---|---|---|---|---|---|
| Read protected content | UNCLEAR | UNCLEAR | UNCLEAR | UNCLEAR | No route or authorization implementation is available. |
| Create or edit content | UNCLEAR | UNCLEAR | UNCLEAR | UNCLEAR | No role-to-action policy is present in the available docs. |
| Review or verify content | UNCLEAR | UNCLEAR | UNCLEAR | UNCLEAR | No role definitions or review authorization checks are available. |
| Administer accounts or roles | UNCLEAR | UNCLEAR | UNCLEAR | UNCLEAR | No account-management routes or policy are available. |

## Open policy questions

1. What are the authoritative role values implemented by the application?
2. Which roles may read protected content, create or edit content, review or verify content, and administer accounts or roles?
3. Which routes and services enforce each permission?
4. Which application source branch is the intended baseline for this review?

No roles or permissions have been added or inferred. A verified matrix cannot be completed until the applicable implementation and authoritative policy are available in the review baseline.
