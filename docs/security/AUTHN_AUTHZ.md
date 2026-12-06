# Authentication and Authorization

Labels distinguish **Verified** behavior from deployment **Assumptions** and unresolved **Open decisions**.

## Verified: Authentication flow

1. `POST /api/v1/auth/login` accepts email and password. Passwords are verified with bcrypt; the stored hash is not returned. Unknown-account checks use a dummy bcrypt hash to reduce response-time account enumeration.
2. A successful login returns a short-lived HS256 bearer token. It is signed with the configured issuer and audience and expires according to `JWT_TTL_SECONDS`.
3. Protected requests must send `Authorization: Bearer <token>`. The global `AccessGuard` verifies the signature, algorithm, issuer, audience, and expiry, then resolves the subject to an active account. Deactivated accounts lose access even if a token has not expired.
4. Missing, invalid, expired, or inactive-account tokens return **401 `UNAUTHORIZED`**. A valid user without a route's required role receives **403 `FORBIDDEN`**. Standard error responses include `statusCode`, `code`, `message`, and `requestId`; stack traces are not returned.

`GET /api/v1/health`, `POST /api/v1/auth/login`, and `GET /api/v1/openapi.json` are intentionally public. Other registered routes require authentication.

## Verified: Roles and permissions

| Action                                                                                      | ADMIN | EDITOR | VERIFIER | VIEWER |
| ------------------------------------------------------------------------------------------- | ----- | ------ | -------- | ------ |
| Read own identity and ordinary village/source resources                                     | Allow | Allow  | Allow    | Allow  |
| Create/edit villages and child records; create citations; geocoding lookup                  | Allow | Allow  | Deny     | Deny   |
| Review/reject content and read village audit history                                        | Allow | Deny   | Allow    | Deny   |
| Archive villages/child records; manage accounts and roles; read global account/source audit | Allow | Deny   | Deny     | Deny   |

The role checks are exercised across the route-action matrix in `test/integration/permission-matrix.spec.ts`. Denied operations return 403 without changing the in-memory data or audit snapshot. `test/integration/idor.spec.ts` verifies that child record IDs are scoped to their parent village. The complete route list is in [review/01-inventory.md](./review/01-inventory.md).

Admins cannot change their own role or active state through account management.
Village audit history is readable by Admin and Verifier at `GET /api/v1/villages/:villageId/audit`. Global account/citation history is Admin-only at `GET /api/v1/audit`. No API route updates or deletes audit events; database triggers reject audit-row update, delete, and truncate operations.

## Verified: Runtime configuration

The names and validation rules below are defined in `src/config/settings.ts`. Required means the setting has no schema default or production requires an explicit value.

| Variable                     | Purpose                                          | Required? / validated default                                                                              |
| ---------------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                   | Select development, test, or production behavior | No; `development`                                                                                          |
| `PORT`                       | HTTP listen port                                 | No; `3000`, range 1–65535                                                                                  |
| `DATABASE_URL`               | PostgreSQL connection URL                        | **Yes**; must use `postgres://` or `postgresql://`                                                         |
| `DB_POOL_SIZE`               | Database connection pool size                    | No; `10`, range 1–100                                                                                      |
| `JWT_SECRET`                 | HS256 signing key                                | **Yes**; at least 32 characters                                                                            |
| `JWT_TTL_SECONDS`            | Access-token lifetime                            | No; `900`, range 60–86400                                                                                  |
| `BCRYPT_ROUNDS`              | bcrypt work factor                               | No; `12`, range 10–15                                                                                      |
| `CORS_ORIGINS`               | Comma-separated exact browser origins            | Defaults to blank; required and non-empty in production; development defaults to `http://localhost:<PORT>` |
| `TRUST_PROXY_HOPS`           | Number of trusted reverse-proxy hops             | No; `0`, range 0–10                                                                                        |
| `RATE_LIMIT`                 | General request limit per minute                 | No; `180`, range 1–100000                                                                                  |
| `LOGIN_RATE_LIMIT`           | Login request limit per minute                   | No; `10`, range 1–10000                                                                                    |
| `LOG_LEVEL`                  | Structured application logging level             | No; `info` (`silent`, `error`, or `info`)                                                                  |
| `GEOCODER_URL`               | Geocoding provider endpoint                      | No; `https://nominatim.openstreetmap.org/search`                                                           |
| `GEOCODER_USER_AGENT`        | Identifies the geocoding client and contact      | Optional in schema; if supplied, must include a contact email or HTTPS contact URL                         |
| `GEOCODER_TIMEOUT_MS`        | Provider request timeout                         | No; `1800`, range 100–10000                                                                                |
| `GEOCODER_INTERVAL_MS`       | Minimum provider request interval                | No; `1100`, range 1000–60000                                                                               |
| `GEOCODER_MAX_RETRIES`       | Provider retry count                             | No; `2`, range 0–4                                                                                         |
| `GEOCODER_RETRY_BASE_MS`     | Base retry delay                                 | No; `1200`, range 100–10000                                                                                |
| `GEOCODER_RETRY_MAX_MS`      | Maximum retry delay                              | No; `10000`, range 10000–60000                                                                             |
| `GEOCODER_CACHE_TTL_SECONDS` | Geocoder result cache lifetime                   | No; `86400`, range 1–604800                                                                                |
| `GEOCODER_CACHE_SIZE`        | Maximum cached geocoder results                  | No; `500`, range 1–10000                                                                                   |

`GEOCODER_USER_AGENT` is not required for application startup; configure a valid identifying value before enabling live Nominatim requests. Empty or invalid production CORS configuration fails startup. Configuration errors identify setting names without printing submitted values.

## Safe local and deployment setup

1. Use a dedicated PostgreSQL database and keep populated environment files out of version control. `.env.example` contains blank placeholders; do not use placeholder values as credentials.
2. Supply a unique random `JWT_SECRET` through a local ignored environment file or deployment secret manager. Never reuse development/test signing keys in production.
3. Build the application, run `npm run db:migrate`, and then start the API. Bootstrap the initial administrator with `npm run db:bootstrap`, supplying `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` only to that command's environment. These are command-only inputs read by `src/database/cli.ts`, not runtime settings in the `Settings` schema. The command refuses to create another administrator when an active Admin already exists; the password is hashed and never logged.
4. Set `CORS_ORIGINS` to the exact production frontend origins (scheme, host, optional port; no wildcard or path). The example `https://app.example.org` is a placeholder, not a configured deployment origin.
5. Keep `TRUST_PROXY_HOPS=0` unless requests pass through a known proxy chain; then set the exact trusted hop count. The throttler uses the client IP and its default in-memory store applies limits per process.
6. If using Nominatim, set an application-identifying `GEOCODER_USER_AGENT` with a reachable contact and follow the provider's usage policy.
7. Restrict database and log access, use TLS for production connections, and keep backup/retention policies independent of the API.

## Verified: CORS, throttling, and logging

- CORS uses the configured exact origin allowlist, allows `GET`, `HEAD`, `POST`, `PATCH`, and `DELETE`, and permits only `Authorization` and `Content-Type` request headers. It exposes `X-Request-Id`, caches preflight decisions for 600 seconds, and does not enable credentialed requests.
- The in-memory throttler applies the general limit per route and client IP; it defaults to 180 requests per minute. Login defaults to 10 per minute per IP, with no account-identifier bucket. Limits are per process, not globally shared between replicas. `TRUST_PROXY_HOPS` defaults to zero.
- Request logs retain request ID, method, route template, status, duration, and actor ID when present. Request/response bodies, authorization headers, passwords, and raw exception messages are not logged.

See [08-cors.md](./review/08-cors.md), [09-rate-limiting.md](./review/09-rate-limiting.md), and [10-logging.md](./review/10-logging.md) for evidence and operational boundaries.

## Verified: Secret rotation

There is no signing-key fallback or key ring. If `JWT_SECRET` may be exposed, replace it in the secret store and restart every API instance. Existing tokens signed with the previous key will stop working and users must sign in again. Zero-downtime rotation with overlapping keys is not implemented.

## Assumptions

- Production operators will provide real CORS origins, database credentials, signing secrets, trusted-proxy topology, and log-retention controls; these values are deployment-specific and were not present for review.
- The observed role matrix is treated as the current implementation contract, not independent product approval.

## Open decisions

- Confirm that the implemented role matrix matches intended product policy.
- Decide whether denied requests need a separate security-event stream and whether account/source mutations require caller-provided business reasons.
- Decide whether a shared throttler store, account-based login threshold, or overlapping JWT rotation keys are required for deployment scale and operational needs.
