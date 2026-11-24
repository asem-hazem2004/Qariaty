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

## Delivery sequence

1. Define schema, access roles and API conventions.
2. Implement configuration, migrations, auth and village resources.
3. Add provider integration, documentation, tests and container deployment.
4. Measure the baseline on a disposable workload, inspect database plans and repeat after applying the search optimization.
5. Record actual results and trace the requirements to code and verification.
