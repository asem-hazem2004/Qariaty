# Test Execution Report

**Latest run:** 2026-12-07
**Command:** `npm run test:ci`
**Database:** Fresh disposable PostgreSQL 17 container, no persistent volume
**Duration:** 77.128 seconds

## Result

| Suites | Tests | Passed | Failed | Skipped |
| -----: | ----: | -----: | -----: | ------: |
|     37 |   238 |    238 |      0 |       0 |

| Coverage scope |       Statements |         Branches |        Functions |            Lines |
| -------------- | ---------------: | ---------------: | ---------------: | ---------------: |
| Global         | 96.91% (847/874) | 86.17% (243/282) | 96.83% (153/158) | 97.47% (772/792) |

The configured minimum is 70% for statements, branches, functions, and lines.
The latest run exceeded all four thresholds. The run includes unit and
PostgreSQL integration projects; integration helpers applied the migrations to
the fresh database before executing tests. The container was removed after the
run.

The separate `npm run test:unit` run completed with **19 suites / 105 tests
passed**. `npm run lint`, `npm run typecheck`, and `npm run build` also passed
after dependencies were restored with `npm ci`.

## Test areas covered

The executed suites cover authentication and JWT handling, role and route
authorization, IDOR protection, CORS, rate limits, password handling,
validation, village CRUD and archival, population/history records, transactions
and rollback, audit events, PostgreSQL search, logging, Nominatim behavior,
configuration, and migrations. The integration suites use an actual disposable
PostgreSQL database rather than replacing persistence tests with mocks.

Nominatim behavior is tested with controlled HTTP responses. The suite does
not send requests to the public provider. A test-only User-Agent is configured
for integration setup; it is not contact information for deployment.

## Quality and API checks

| Check                           | Result                                                                                                |
| ------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `npm run lint`                  | Passed                                                                                                |
| `npm run typecheck`             | Passed                                                                                                |
| `npm run build`                 | Passed                                                                                                |
| `npm run format:check`          | Passed after documentation formatting                                                                 |
| `npm run api:export`            | Generated `docs/api/openapi.json`; JSON and operation counts validated                                |
| `docker compose config --quiet` | Passed                                                                                                |
| Disposable Docker Compose       | Passed: migrations, health, bootstrap, duplicate-Admin guard, restart persistence, and runtime checks |

## Prior run and correction

An initial full-suite attempt reached PostgreSQL but failed 45 tests because
the developer-local `.env` contained a geocoder User-Agent that did not satisfy
current configuration validation. The tracked `.env.test` fixture now supplies
a clearly test-only signing key and non-routable User-Agent. The final run
passed all tests with that isolated fixture; no value from the developer-local
`.env` was copied into documentation or committed.

## Remaining verification limits

- Docker Compose was verified with temporary credentials and an isolated
  project/volume: migrations completed before app startup; DB/API health checks
  passed; bootstrap created one Admin and rejected a second active Admin;
  the Admin row survived a normal DB/app restart; the runtime user was `node`;
  inspected app logs did not contain the temporary password or signing secret.
  This does not verify production deployment settings or every failure-log path.
- CLI bootstrap was verified through Compose but is not directly invoked by
  Jest. The synthetic seed command was not run.
- No live Nominatim request was made because deployment contact information
  was not configured or verified.
- No k6 performance measurement is available. See
  [performance/report.md](../performance/report.md).
- Automated tests are not penetration testing or an independent production
  deployment review.

## Reproduction

Use an isolated PostgreSQL database whose name ends in `_test`. Integration
helpers refuse other database names and truncate the application tables.
Never point the suite at a database containing data that must be preserved.

```powershell
npm ci
npm run test:unit
npm run test:integration
npm run test:ci
npm run lint
npm run typecheck
npm run format:check
npm run build
npm run api:export
```
