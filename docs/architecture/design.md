# Architecture

Qaryati is a versioned REST API implemented as a NestJS modular monolith. Each
module owns its route contract and application behavior. TypeORM handles
ordinary persistence; village search is isolated in a parameterized SQL
repository. Nominatim is accessed through an injected geocoder interface.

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

## Module responsibilities

- **Auth and accounts** validate credentials, issue and verify JWTs, resolve
  active accounts, enforce role metadata, and manage accounts.
- **Villages** own village identity, coordinates, names, population claims,
  knowledge entries, nearby places, review, version checks, and archival.
- **Sources** validate and create reusable citations. There is no source
  update or delete API; source rows are immutable through the application.
- **Geocoding** exposes candidate lookup. Candidates are suggestions only and
  are not persisted or verified automatically.
- **Common HTTP infrastructure** configures validation, CORS, throttling,
  request IDs, structured logging, and consistent error responses.
- **Database infrastructure** owns TypeORM configuration, migration ordering,
  locks, and CLI operations.

The dependency direction is HTTP adapter to application/service rules to
persistence or provider adapters. Village services depend on a geocoder
interface rather than the Nominatim implementation. The module composition in
`src/app.module.ts` is the runtime composition root.

## Technology choices and trade-offs

NestJS and TypeScript provide modules, dependency injection, runtime DTO
validation, and a consistent controller structure. PostgreSQL supplies
relational constraints, transactions, partial indexes, advisory/row locks, and
JSONB audit snapshots. TypeORM is used for entity persistence and migrations;
this avoids hand-written SQL for ordinary record operations.

The village search repository uses raw SQL because it needs one parameterized
query to combine village and historical-name matches, apply a validated
sort allowlist, and return page rows with a consistent total count. Search
terms and filters are bound parameters; sort expressions come only from a
fixed map. PostgreSQL `pg_trgm` GIN indexes support substring matching over
active Arabic/English village names and historical names. Query-plan and
benchmark decisions still require measurements against the intended workload.

The modular monolith keeps record mutations and audit insertion within one
database transaction. A village row lock serializes changes within a village;
optimistic versions reject stale client updates. A microservice split would
add network and distributed-transaction complexity to these invariants and is
not part of the current design.

## Data lifecycle and transaction boundaries

Submissions begin in `PENDING`; reviewers can verify or reject them. An edit
resets review state and increments the record version. Verification validates
the current record and source again. Population claims permit competing sources
but allow only one active verified claim per village and reference year. A
replacement requires rejecting the previous claim first; audit snapshots
preserve the prior state.

Mutations, audit events, and account/source audit records use the same
transaction. Application routes append audit events; database triggers reject
UPDATE, DELETE, and TRUNCATE on the audit table. A database owner can alter
those triggers or write directly to domain tables, so this is not protection
against privileged database operators. Parent archival hides child records
from ordinary reads without deleting their history.

## Validation and error responses

DTOs are grouped with the related module. The global validation pipe transforms
input, rejects unknown fields, and omits submitted values from validation
errors. UUID route parameters are parsed before service lookup. Errors use a
stable response containing `statusCode`, `code`, `message`, and `requestId`;
validation errors may include field-level messages. Internal errors return a
generic message and log only safe metadata.

## External API, caching, and scaling

The geocoding module calls the Nominatim adapter through the `Geocoder` port.
It validates provider response structure and coordinates, applies bounded
timeouts/retries, respects `Retry-After`, and requires an identifying
User-Agent before making requests. Successful results use a bounded,
process-local cache. Rate limiting, single-flight request coalescing, and
cooldown state are also process-local. Multiple replicas therefore need shared
coordination to enforce an aggregate provider request budget.

There is no application-data cache outside geocoding. The current API reads
directly from PostgreSQL; adding a distributed cache would require explicit
invalidation rules for edits, reviews, and archival and is not justified by
measured performance evidence yet.

## Observability and environments

HTTP request IDs are returned in `X-Request-Id` and included in structured
request logs. Request/response bodies, authorization headers, passwords, and
raw exception messages are not logged. The API has development, test, and
production configuration through validated environment settings. Docker
Compose runs PostgreSQL, a migration job, and the API; migration completion
precedes application startup. Database and API ports bind to loopback by
default and should be exposed through deployment-specific networking or a
reverse proxy.

## Architecture Decision Records

These are retrospective records of the current implementation, not evidence
that a formal decision was made at project inception:

- [ADR-001: Modular monolith and NestJS](../adr/ADR-001-modular-monolith.md)
- [ADR-002: PostgreSQL, TypeORM, and search](../adr/ADR-002-postgresql-typeorm.md)
- [ADR-003: Nominatim integration](../adr/ADR-003-nominatim.md)
