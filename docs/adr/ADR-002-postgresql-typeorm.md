# ADR-002: PostgreSQL, TypeORM, and Search

- **Status:** Accepted (retrospective record of the current implementation)
- **Date:** 2026-12-07

## Context

The domain has relational ownership (village and child records), reusable
sources, review metadata, population uniqueness rules, and audit history.
Mutations must be version-aware and transactional. Village search combines
multiple name sources and supports filtering, sorting, and pagination.

## Decision

Use PostgreSQL with TypeORM entities and explicit SQL migrations. Use TypeORM
repositories and transaction managers for ordinary persistence. Keep village
search in a dedicated repository using bound parameters and a fixed sort
allowlist. Use partial indexes for active records, partial unique indexes for
population and name rules, row/advisory locks where required, and `pg_trgm`
GIN indexes for substring name search.

## Alternatives considered

- **Document storage:** does not naturally express the current foreign keys,
  uniqueness rules, and transactional audit relationships.
- **Raw SQL for every operation:** provides full control but duplicates
  routine mapping and lifecycle code.
- **TypeORM query builder for all search:** was not chosen for the current
  combined village/historical-name query with a shared count/page snapshot.

## Consequences and trade-offs

Relational constraints complement service validation, and migration history
provides a repeatable schema. PostgreSQL-specific indexes, locking, and
`jsonb` make the persistence layer database-specific. The dedicated search
repository must keep user-controlled terms parameterized and sort expressions
allow-listed. Performance choices should be confirmed with measured workloads
and query plans; the current indexes alone do not prove an improvement.
