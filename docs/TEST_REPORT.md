# Test Execution Report

**Run date:** 2026-12-07
**Latest run:** `test:ci`, 71.444 seconds
**Repeatability:** Three consecutive runs passed with 37 suites and 238 tests each.

## Summary

| Suites | Tests | Passed | Failed | Skipped | Duration |
| -----: | ----: | -----: | -----: | ------: | -------: |
|     37 |   238 |    238 |      0 |       0 | 71.444 s |

Coverage thresholds are 70% for statements, branches, functions, and lines. The latest run exceeded each threshold.

| Scope          |        Statements |         Branches |        Functions |             Lines |
| -------------- | ----------------: | ---------------: | ---------------: | ----------------: |
| Global         |  96.79% (846/874) | 85.81% (242/282) | 96.83% (153/158) |  97.47% (772/792) |
| Services       |  94.04% (347/369) | 87.16% (129/148) |   92.75% (64/69) |  94.72% (323/341) |
| Controllers    | 100.00% (110/110) |     85.71% (6/7) |  100.00% (30/30) | 100.00% (102/102) |
| Auth module    |  99.32% (146/147) |   94.12% (32/34) |  100.00% (26/26) |  99.24% (130/131) |
| Raw SQL search |   100.00% (35/35) |    100.00% (5/5) |    100.00% (6/6) |   100.00% (31/31) |

Coverage groups are based on the source files in each scope: service implementations (including the source service module), `*.controller.ts` files, all auth-module files, and `VillageSearchRepository`.

## Test inventory

| Area                                                                                 |   Tests |
| ------------------------------------------------------------------------------------ | ------: |
| Village CRUD                                                                         |      38 |
| Population & History                                                                 |       8 |
| Auth                                                                                 |      48 |
| Validation                                                                           |      36 |
| Transactions                                                                         |      12 |
| Raw SQL                                                                              |      18 |
| Other (permissions, rate limits, CORS, geocoding, logging, settings, and migrations) |      78 |
| **Total**                                                                            | **238** |

Counts are grouped by their focused test suites; each test is counted once.

## Bugs found and fixed

No behavior bugs or failing tests were found during the baseline run. There were no remaining `// BUG:` comments. The literal `TODO` in `source-validation.spec.ts` is test input for placeholder validation, not a code comment.

The baseline quality checks did identify two unused imports, which were removed. The final lint, format, and build checks passed. No bug-fix commit was needed.

## Known limitations and recommendations

- Tests require a disposable PostgreSQL database whose name ends in `_test`. Integration helpers refuse other database names.
- Nominatim tests use controlled provider responses; they do not depend on a live external service.
- The raw SQL coverage row is for the village-search repository. The health query’s success and broken-connection responses are integration-tested. CLI bootstrap and synthetic-seed commands are not directly invoked by Jest; add command-level tests if those flows change.
- Global coverage still has uncovered branches (85.81%); consider adding focused tests for the remaining HTTP/configuration branches when those behaviors change.

## How to run

Set `DATABASE_URL` to a disposable PostgreSQL database ending in `_test`, then run:

```powershell
$env:NODE_ENV = "test"
$env:DATABASE_URL = "postgres://<user>:<URL-encoded-password>@127.0.0.1:<port>/<database>_test"
npm run test:ci
npm run lint
npm run format:check
npm run build
```

The repository already defines `test:ci` as the CI-friendly full Jest suite with coverage; no additional test script or workflow was needed.
