# Architecture

Qaryati exposes an authenticated, versioned knowledge API. A NestJS module owns its HTTP contract and application logic. TypeORM repositories and a dedicated SQL search repository provide persistence. Geocoding uses an injected port implemented by a replaceable HTTP adapter.

```mermaid
flowchart LR
  Client --> HTTP[Versioned REST controllers]
  HTTP --> Access[JWT and role guards]
  HTTP --> Services[Application services]
  Services --> Rules[Domain rules]
  Services --> Storage[TypeORM repositories and village search]
  Storage --> DB[(PostgreSQL)]
  Services --> Geo[Geocoder port]
  Geo --> OSM[Nominatim adapter]
  Services --> Audit[Transactional audit writer]
  Audit --> DB
```

Auth owns the account lifecycle and request identity. Villages owns identity, geography, names, population and categorized knowledge. Sources owns immutable citations. Geocoding only returns candidates for human review. Common infrastructure applies validation, structured errors, request tracing and throttling. Database configuration and migrations serve both CLI and runtime.

The modular monolith keeps multi-record writes in one transaction and requires one application deployment. Strict Clean Architecture would wrap every persistence operation in ports and domain objects. Hexagonal architecture would prioritize adapters on every boundary. Either can improve substitution at a cost in mappings and navigation. Qaryati applies dependency inversion to the provider and isolates the selected raw SQL while using TypeORM for straightforward persistence. Microservices introduce network calls and distributed consistency and would make atomic verification and auditing harder. See [ADRs](../adr).

## Nominatim geocoding reliability

The authenticated geocoding endpoint calls the `Geocoder` port, implemented by the Nominatim adapter. It returns coordinate candidates for human review; it does not save or verify village coordinates. If `GEOCODER_USER_AGENT` is unset, the adapter is disabled and returns the normal empty fallback response. When set, configuration validation requires an application product/version followed by a parenthesized contact email or HTTPS contact URL, for example `Qaryati/1.0 (contact: geocoding@your-domain.org)`. Use a real, reachable contact; validation checks its format, not whether it can be reached.

The adapter sends JSON search requests with this identifying `User-Agent`, disables redirects, and applies `GEOCODER_TIMEOUT_MS` (default 1800 ms). It permits one active lookup per process and enforces at least a one-second interval between provider requests (`GEOCODER_INTERVAL_MS`, default 1100 ms). Identical concurrent lookups share a request; other simultaneous or too-early requests receive `reason: "busy"`.

Network errors and timeouts, plus HTTP 408, 500, 502, 503, and 504, are retryable. Retries are bounded by `GEOCODER_MAX_RETRIES` (default 2) and use exponential delays based on `GEOCODER_RETRY_BASE_MS` (default 1200 ms), capped by `GEOCODER_RETRY_MAX_MS` (default 10000 ms). The wait also respects the request interval. HTTP 429 and retryable server responses with `Retry-After` do not trigger immediate retries: the adapter sets a cooldown from either delta-seconds or an HTTP date. If the header is absent or invalid for a 429, it uses a 60-second cooldown.

Validated successful results, including valid empty result arrays, are cached in a bounded in-memory cache (`GEOCODER_CACHE_TTL_SECONDS`, default 86400 seconds; `GEOCODER_CACHE_SIZE`, default 500). Cache entries and request-rate state are per process and expire/reset with that process. Failed HTTP requests, malformed JSON, and invalid response structures are not cached. Candidate names must be non-empty, and latitude/longitude must be finite numbers within -90..90 and -180..180.

This process-local coordination is suitable for a single application instance. With multiple replicas or worker processes, each process has its own cache and rate limiter; their combined provider traffic can exceed the intended request budget, and identical requests may be repeated across processes. Before scaling out or sharing the provider quota among multiple services, add shared coordination (for example a distributed rate limiter/request lock and shared cache) so the aggregate traffic respects Nominatim's policy. Qaryati does not currently provide that distributed coordination.

When the provider is unavailable, the adapter returns `available: false`, an empty `candidates` list, and a reason (`provider_unavailable`, `rate_limited`, `invalid_response`, `busy`, or `disabled`) rather than failing the application request. Warnings describe failure types without including the user's place query.

The mocked adapter integration tests never call Nominatim. Run them with `npm run test:integration`; the entire configured Jest suite runs with `npm test`.

## Delivery sequence

1. Define schema, access roles and API conventions.
2. Implement configuration, migrations, auth and village resources.
3. Add provider integration, documentation, tests and container deployment.
4. Measure the baseline on a disposable workload, inspect database plans and repeat after applying the search optimization.
5. Record actual results and trace the requirements to code and verification.
