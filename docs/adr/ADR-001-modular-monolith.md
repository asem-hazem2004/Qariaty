# ADR-001: Modular Monolith and NestJS

- **Status:** Accepted (retrospective record of the current implementation)
- **Date:** 2026-12-07

## Context

Qaryati exposes a versioned API with authentication, village records, reusable
sources, and geocoding. Village edits, review transitions, archival, and audit
events must be coordinated with database transactions. The implementation
needs clear module boundaries without introducing distributed consistency.

## Decision

Keep the backend as a NestJS modular monolith. Auth, villages, sources,
geocoding, shared HTTP infrastructure, and database infrastructure are
separate modules in one process. Modules use Nest dependency injection; the
geocoding boundary is expressed as an interface/token so its provider adapter
can be replaced.

## Alternatives considered

- **A less structured single application module:** fewer files initially, but
  responsibilities and access policy would be harder to isolate.
- **Strict Clean or Hexagonal Architecture throughout:** stronger explicit
  domain/persistence boundaries, but would add mappings and abstractions to
  simple CRUD paths.
- **Microservices:** independent deployments, but record/audit transactions
  and role/account resolution would cross service boundaries.

## Consequences and trade-offs

The current structure keeps request handling, domain rules, persistence, and
provider integration discoverable and keeps multi-record writes atomic.
Deployment and scaling are straightforward for a single API service. A module
split is possible later, but would require explicit event/transaction and
identity boundaries. This ADR records the existing design; it does not claim
the alternatives were formally evaluated when implementation began.
