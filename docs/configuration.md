# Runtime and Deployment Configuration

The application validates its runtime settings in `src/config/settings.ts`.
Docker Compose has additional variables for the PostgreSQL image and host port
bindings. Keep local `.env` and `.env.test` values out of production, and
provide production secrets through the deployment secret manager.

## Application settings

| Variable           | Required        | Default       | Validation / purpose                                                                                                                    |
| ------------------ | --------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`         | No              | `development` | `development`, `test`, or `production`. Production requires explicit CORS origins.                                                      |
| `PORT`             | No              | `3000`        | HTTP listen port, integer 1–65535. The container listens on 3000.                                                                       |
| `DATABASE_URL`     | Yes             | —             | PostgreSQL URL (`postgres://` or `postgresql://`) used by the API and database CLI. URL-encode special characters in credentials.       |
| `DB_POOL_SIZE`     | No              | `10`          | PostgreSQL pool size, integer 1–100.                                                                                                    |
| `JWT_SECRET`       | Yes             | —             | HS256 signing secret, at least 32 characters. Generate a unique random value per environment; there is no production fallback.          |
| `JWT_TTL_SECONDS`  | No              | `900`         | Token lifetime in seconds, integer 60–86400. Replacing the signing secret invalidates existing tokens.                                  |
| `BCRYPT_ROUNDS`    | No              | `12`          | bcrypt work factor, integer 10–15. Choose and verify a production value on deployment hardware.                                         |
| `CORS_ORIGINS`     | Production: yes | Empty         | Comma-separated exact HTTP(S) origins without path or trailing slash. Development/test default to `http://localhost:<PORT>` when empty. |
| `TRUST_PROXY_HOPS` | No              | `0`           | Trusted Express proxy hop count, integer 0–10. Keep at zero unless the deployment has a known proxy chain.                              |
| `RATE_LIMIT`       | No              | `180`         | General in-memory request allowance per route/IP/minute, integer 1–100000.                                                              |
| `LOGIN_RATE_LIMIT` | No              | `10`          | Login request allowance per IP/minute, integer 1–10000. It is not account-based.                                                        |
| `LOG_LEVEL`        | No              | `info`        | `silent`, `error`, or `info`. Request logs omit bodies and credential values.                                                           |

`CORS_ORIGINS` must contain the real frontend origins for the deployment. The
`https://app.example.org` style values in examples are placeholders, not
configured production origins.

## Geocoder settings

| Variable                     | Required                  | Default                                      | Validation / purpose                                                                                        |
| ---------------------------- | ------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `GEOCODER_URL`               | No                        | `https://nominatim.openstreetmap.org/search` | HTTP(S) provider endpoint.                                                                                  |
| `GEOCODER_USER_AGENT`        | To make provider requests | Unset                                        | Identifies the application and includes a reachable contact email or HTTPS URL. Unset disables live lookup. |
| `GEOCODER_TIMEOUT_MS`        | No                        | `1800`                                       | Request timeout in milliseconds, integer 100–10000.                                                         |
| `GEOCODER_INTERVAL_MS`       | No                        | `1100`                                       | Minimum interval between provider requests, integer 1000–60000.                                             |
| `GEOCODER_MAX_RETRIES`       | No                        | `2`                                          | Retry count, integer 0–4.                                                                                   |
| `GEOCODER_RETRY_BASE_MS`     | No                        | `1200`                                       | Exponential-backoff base, integer 100–10000.                                                                |
| `GEOCODER_RETRY_MAX_MS`      | No                        | `10000`                                      | Maximum backoff, integer 10000–60000.                                                                       |
| `GEOCODER_CACHE_TTL_SECONDS` | No                        | `86400`                                      | Cache lifetime, integer 1–604800.                                                                           |
| `GEOCODER_CACHE_SIZE`        | No                        | `500`                                        | Maximum process-local cache entries, integer 1–10000.                                                       |

The cache and provider rate coordination are process-local. Multiple replicas
need shared caching and coordinated rate limiting if they share a provider
quota. Follow the provider's usage policy; avoid load testing the public
Nominatim service.

## Docker Compose settings

These are consumed by `docker-compose.yml`, not by the application's Zod
settings schema unless otherwise noted.

| Variable               | Required | Compose default | Purpose                                                                                                                    |
| ---------------------- | -------- | --------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `POSTGRES_USER`        | No       | `qaryati`       | PostgreSQL image bootstrap user.                                                                                           |
| `POSTGRES_DB`          | No       | `qaryati`       | PostgreSQL image bootstrap database.                                                                                       |
| `POSTGRES_PASSWORD`    | Yes      | —               | PostgreSQL image bootstrap password. Keep private and unique per environment.                                              |
| `COMPOSE_DATABASE_URL` | Yes      | —               | API database URL from inside Compose. The hostname must be `db`, for example `postgresql://user:password@db:5432/qaryati`. |
| `DB_HOST_PORT`         | No       | `55433`         | Host-side PostgreSQL port; the service is bound to `127.0.0.1`.                                                            |
| `APP_HOST_PORT`        | No       | `3000`          | Host-side API port; the service is bound to `127.0.0.1`.                                                                   |

Local tools running on the host use `DATABASE_URL` with `localhost` and
`DB_HOST_PORT`. Containers use `COMPOSE_DATABASE_URL` with the Compose service
name `db` and internal port 5432. The database is not published on a public
interface by the supplied Compose file.

## Test, benchmark, and bootstrap variables

| Variable                                   | Required                | Default     | Purpose                                                                                                                                                                        |
| ------------------------------------------ | ----------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `BOOTSTRAP_ADMIN_EMAIL`                    | For `db:bootstrap` only | Unset       | Email for the first active Admin. Supplied to the one-shot command, not the API runtime.                                                                                       |
| `BOOTSTRAP_ADMIN_PASSWORD`                 | For `db:bootstrap` only | Unset       | Password for the first active Admin. Hashing occurs before storage; never log or commit this value.                                                                            |
| `DATABASE_URL` in `.env.test`              | Integration tests       | Unset       | Tests use this setting and refuse to connect unless the database name ends in `_test`. The integration suite truncates application tables, so the database must be disposable. |
| `TEST_DATABASE_URL`                        | No                      | Unset       | Reserved comment in `.env.example`; current test helpers do not consume it.                                                                                                    |
| `BENCH_API_URL`                            | For k6                  | Unset       | Private API base ending in `/api/v1`; the benchmark config rejects public hosts and URLs containing credentials.                                                               |
| `BENCH_DATABASE_URL`                       | For k6                  | Unset       | PostgreSQL URL whose database name ends in `_bench`; used as a safety confirmation and not connected to by k6.                                                                 |
| `BENCH_CONFIRM_DISPOSABLE`                 | For k6                  | Unset       | Must be `YES` to run a scenario.                                                                                                                                               |
| `BENCH_USER_EMAIL` / `BENCH_USER_PASSWORD` | For k6                  | Unset       | Dedicated benchmark account; use an Admin because the write scenario archives its own records.                                                                                 |
| `BENCH_VILLAGE_ID`                         | Read-heavy scenario     | Unset       | UUID of an active village to measure detail reads.                                                                                                                             |
| `BENCH_SEARCH_TERM`                        | No                      | `village`   | Search text for the read-heavy scenario.                                                                                                                                       |
| `BENCH_GOVERNORATE`                        | No                      | `benchmark` | Governorate filter and test-data value.                                                                                                                                        |
| `BENCH_PEAK_VUS`                           | No                      | `10`        | Peak virtual users, integer 1–100.                                                                                                                                             |
| `BENCH_HOLD_SECONDS`                       | No                      | `60`        | Plateau duration, integer 10–600 seconds.                                                                                                                                      |

## Setup by environment

### Development

Copy `.env.example` to `.env`; configure a local PostgreSQL URL, a unique
development JWT secret, and local CORS origins. If using Compose, set
`COMPOSE_DATABASE_URL` to use hostname `db`. Run `npm run build`, then
`npm run db:migrate`, and start the API with `npm start`.

### Tests

Use `.env.test` or environment variables to point to a dedicated disposable
database named with the `_test` suffix. The integration test setup checks this
suffix before opening the connection. Integration tests apply migrations and
truncate data; do not point them at a database containing data that must be
preserved. Unit tests do not require PostgreSQL.

### Production

Supply `DATABASE_URL`, `JWT_SECRET`, non-empty `CORS_ORIGINS`, and
`POSTGRES_PASSWORD`/`COMPOSE_DATABASE_URL` where Compose is used. Use unique
random secrets and credentials, a production-ready TLS/networking setup,
restricted database access, backups, and an explicit log-retention policy.
Set a valid Nominatim contact User-Agent only when enabling live geocoding.
Configure `TRUST_PROXY_HOPS` only after confirming the actual proxy topology.
The supplied Compose port mappings bind to loopback; configure external access
through the deployment's reverse proxy or other approved network layer.

## Secret handling and rotation

Never commit `.env` credentials or real production secrets. Do not reuse
development/test passwords or JWT secrets in production. JWT signing uses one
configured secret and does not have an overlapping key ring; replacement
invalidates tokens signed with the old value and requires users to sign in
again. Plan secret changes accordingly.
