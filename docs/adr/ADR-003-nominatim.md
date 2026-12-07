# ADR-003: Nominatim Geocoding Integration

- **Status:** Accepted (retrospective record of the current implementation)
- **Date:** 2026-12-07

## Context

The application can suggest coordinates for a village but must not silently
save or verify provider data. The provider may be unavailable, slow, malformed,
or rate-limited, and public Nominatim usage has provider restrictions.

## Decision

Call Nominatim through an injected `Geocoder` interface and a dedicated HTTP
adapter. Require a configured application-identifying User-Agent with contact
information before sending requests. Bound timeouts and retries, respect
`Retry-After`, validate response names and coordinate ranges, and return a
controlled unavailable result on provider failure. Cache validated responses
and coalesce identical in-flight requests in process memory. Return attribution
and candidate coordinates for human review only.

## Alternatives considered

- **Direct provider calls in controllers:** couples HTTP contracts to provider
  behavior and makes controlled tests more difficult.
- **Automatically persist provider coordinates:** would make external
  suggestions authoritative without the application's review workflow.
- **Distributed cache and limiter:** supports multi-replica aggregate
  coordination but adds infrastructure not present in the current deployment.
- **A different geocoder provider:** possible behind the interface, but no
  current provider migration is evidenced by the repository.

## Consequences and trade-offs

Adapter tests can exercise timeout, retry, malformed response, and rate-limit
behavior without making public requests. The process-local cache and limiter
are suitable only when provider traffic is coordinated at one process; several
replicas can collectively exceed the intended request interval. Multi-instance
deployment must add shared coordination or another policy-compliant provider
setup. A real request and live contact configuration require deployment
verification and are not asserted by mocked tests.
