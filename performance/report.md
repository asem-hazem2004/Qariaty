# Performance report

**Status: BLOCKED — the harness is ready, but no performance measurements are available.**

## Verification state

| Requirement                                     | Result                                                                               |
| ----------------------------------------------- | ------------------------------------------------------------------------------------ |
| k6 installed and version recorded               | Verified with the Docker runner `grafana/k6:2.4.0`.                                  |
| Disposable benchmark database                   | Not available or verified.                                                           |
| Benchmark API target and dedicated test account | Not configured or verified.                                                          |
| Read-heavy and authenticated-write scenarios    | Implemented and syntax/configuration-inspected with k6; not executed against an API. |
| Baseline and optimized raw results              | None.                                                                                |
| Evidence-based bottleneck and optimization      | None selected; selecting one without measurements would be speculative.              |

Docker is available, but there is no configured benchmark API, representative
dataset, or dedicated benchmark account. The configured integration-test
PostgreSQL endpoint was unreachable during initial checks and is not treated as
a benchmark database. A separate disposable database was used for Jest and
Compose verification only. No requests were sent to production or the public
Nominatim service.

## Next steps

Configure the private disposable target and dedicated account described in
[performance/README.md](./README.md), execute both baseline scenarios, capture
raw output and environment details, inspect query plans, make one measured
optimization, and repeat both scenarios. Record p50/p95 latency, mean latency,
throughput, error rate, CPU, memory, and PostgreSQL resource use where
available. Do not report a percentage improvement without those before/after
measurements.
