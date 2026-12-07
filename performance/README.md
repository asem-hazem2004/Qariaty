# Performance testing

The k6 runner is available as the pinned Docker image `grafana/k6:2.4.0`.
Scenarios are under `scenarios/`; `config.js` refuses to run unless the API
target is private, the database name ends in `_bench`, and
`BENCH_CONFIRM_DISPOSABLE=YES`. It also rejects production-like database names.
This is a guardrail, not a substitute for confirming the target environment.

## Benchmark setup

Prepare a private API backed only by a separate disposable PostgreSQL
benchmark database. Apply migrations and load a stable representative dataset.
Create a dedicated active Admin account and provide an active village UUID for
detail reads. The write scenario creates a unique village per iteration,
updates it with its current version, then archives it; archived rows remain in
the benchmark database, so use equivalent fresh database snapshots for
baseline and optimized runs.

Create a local `.env.bench` file (ignored by Git) with:

```env
BENCH_API_URL=http://host.docker.internal:3000/api/v1
BENCH_DATABASE_URL=postgresql://benchmark:<url-encoded-password>@127.0.0.1:55433/qaryati_bench
BENCH_CONFIRM_DISPOSABLE=YES
BENCH_USER_EMAIL=<dedicated-admin-email>
BENCH_USER_PASSWORD=<dedicated-admin-password>
BENCH_VILLAGE_ID=<active-village-uuid>
BENCH_SEARCH_TERM=<search-text-of-at-least-two-characters>
BENCH_GOVERNORATE=<dataset-governorate>
BENCH_PEAK_VUS=10
BENCH_HOLD_SECONDS=60
```

The Docker-run k6 process reaches a host-local API through
`host.docker.internal`. Private RFC1918 addresses and reserved `.test`,
`.internal`, and `.local` names are also accepted. Public hostnames are
rejected. The database URL is parsed for safety but k6 does not connect to that
database. Do not put credentials in command-line arguments or commit
`.env.bench`.

## Validate and run

From the repository root in PowerShell:

```powershell
docker run --rm --env-file .env.bench -v "${PWD}:/work" -w /work grafana/k6:2.4.0 inspect --include-system-env-vars performance/scenarios/read-heavy.js
docker run --rm --env-file .env.bench -v "${PWD}:/work" -w /work grafana/k6:2.4.0 inspect --include-system-env-vars performance/scenarios/authenticated-write.js
docker run --rm --env-file .env.bench -v "${PWD}:/work" -w /work grafana/k6:2.4.0 run --out json=performance/results/baseline/read-heavy.json --summary-export=performance/results/baseline/read-heavy-summary.json performance/scenarios/read-heavy.js
docker run --rm --env-file .env.bench -v "${PWD}:/work" -w /work grafana/k6:2.4.0 run --out json=performance/results/baseline/authenticated-write.json --summary-export=performance/results/baseline/authenticated-write-summary.json performance/scenarios/authenticated-write.js
```

For optimized runs, use the same commands with `results/optimized/` paths and
the same dataset shape, software/hardware, virtual users, stages, and duration.
`BENCH_PEAK_VUS` controls ramp-up and plateau load; `BENCH_HOLD_SECONDS`
controls the plateau. Both scenarios enforce checks above 99%, failed HTTP
requests below 1%, average latency below 500 ms, and p95 below 1000 ms as
initial test thresholds. Adjust them only before a run and record the reason.

The read scenario covers listing, substring search, detail, filtering, sorting,
and pagination. The write scenario exercises login, expected unauthenticated
401 and validation 400 responses, authorized creation/update, and cleanup.
It never calls Nominatim. Use only a disposable deployment and do not load test
production.

## Measurement and optimization policy

Record the environment, API/DB versions, hardware, dataset size, run duration,
virtual users, ramp, response thresholds, CPU/memory, and PostgreSQL resource
use where available. k6 reports mean and p95 response times, request rate, and
failed-request rate. Preserve raw JSON output and summary files in the matching
`results/baseline/` or `results/optimized/` directory.

Do not select an optimization before measuring a bottleneck. Inspect actual
query plans and endpoint timings, make one meaningful targeted change, run the
full Jest suite, and repeat both scenarios. See [report.md](./report.md) for
the current evidence status.
