# Relational model

```mermaid
erDiagram
  ACCOUNT ||--o{ AUDIT_EVENT : acts
  ACCOUNT o|--o{ VILLAGE : reviews
  ACCOUNT o|--o{ VILLAGE_NAME : reviews
  ACCOUNT o|--o{ POPULATION : reviews
  ACCOUNT o|--o{ KNOWLEDGE_ENTRY : reviews
  ACCOUNT o|--o{ NEARBY_PLACE : reviews
  VILLAGE ||--o{ VILLAGE_NAME : has
  VILLAGE ||--o{ POPULATION : has
  VILLAGE ||--o{ KNOWLEDGE_ENTRY : has
  VILLAGE ||--o{ NEARBY_PLACE : describes
  VILLAGE o|--o{ NEARBY_PLACE : identifies
  VILLAGE o|--o{ AUDIT_EVENT : scopes
  SOURCE ||--o{ POPULATION : supports
  SOURCE o|--o{ VILLAGE : supports
  SOURCE o|--o{ VILLAGE_NAME : supports
  SOURCE o|--o{ NEARBY_PLACE : supports
  SOURCE o|--o{ KNOWLEDGE_ENTRY : supports
  ACCOUNT {
    uuid id PK
    text email UK
    text password_hash
    text role
    bool active
    timestamptz created_at
    timestamptz updated_at
  }
  SOURCE {
    uuid id PK
    text title
    text citation
    text source_type
    text publisher
    text url
    text language
    date publication_date
    date access_date
    timestamptz created_at
  }
  VILLAGE {
    uuid id PK
    text slug UK
    text name_ar
    text name_en
    text name_origin
    text governorate
    text municipality
    text location_description
    text historical_overview
    float latitude
    float longitude
    float elevation_m
    float land_area_km2
    uuid source_id FK
    text status
    int version
    uuid reviewed_by FK
    timestamptz reviewed_at
    text rejection_reason
    timestamptz created_at
    timestamptz updated_at
    timestamptz archived_at
  }
  VILLAGE_NAME {
    uuid id PK
    uuid village_id FK
    uuid source_id FK
    text kind
    text name
    text language
    text status
    int version
    uuid reviewed_by FK
    timestamptz reviewed_at
    text rejection_reason
    timestamptz created_at
    timestamptz updated_at
    timestamptz archived_at
  }
  POPULATION {
    uuid id PK
    uuid village_id FK
    uuid source_id FK
    int value
    int reference_year
    date reference_date
    text status
    int version
    uuid reviewed_by FK
    timestamptz reviewed_at
    text rejection_reason
    timestamptz created_at
    timestamptz updated_at
    timestamptz archived_at
  }
  KNOWLEDGE_ENTRY {
    uuid id PK
    uuid village_id FK
    uuid source_id FK
    text category
    text kind
    text title
    text description
    date event_date
    text status
    int version
    uuid reviewed_by FK
    timestamptz reviewed_at
    text rejection_reason
    timestamptz created_at
    timestamptz updated_at
    timestamptz archived_at
  }
  NEARBY_PLACE {
    uuid id PK
    uuid village_id FK
    uuid target_village_id FK
    uuid source_id FK
    text kind
    text name
    text relationship
    float distance_km
    text status
    int version
    uuid reviewed_by FK
    timestamptz reviewed_at
    text rejection_reason
    timestamptz created_at
    timestamptz updated_at
    timestamptz archived_at
  }
  AUDIT_EVENT {
    uuid id PK
    uuid village_id FK "nullable for global account/source events"
    uuid actor_id FK
    uuid entity_id
    text resource
    text action
    text reason
    jsonb before
    jsonb after
    timestamptz created_at
  }
```

The village slug is a stable identifier and stays reserved after archival. Optional details can be filled later. Sources are independently reusable immutable citations with a type, citation, optional publisher, URL, language and publication/access dates. Website sources require an HTTP(S) URL, and an access date cannot precede publication. A source referenced by a record cannot be deleted because foreign keys use restrictive deletion.

A different source can report a different population for the same year. Each source has at most one active claim per village and year. There can be at most one active verified population per village and year. A reviewer can reject the prior verified claim before verifying a replacement. Population claims and historical, heritage, landmark, village overview and name-origin information must cite an existing source. Audit snapshots retain the previous claim on updates. Dates, when provided, agree with the record year.

The provenance and review-metadata constraints are not validated against legacy rows during migration, so existing records are preserved without fabricated backfills. New or updated records must meet the provenance rules. Common placeholder source values and reserved example domains are rejected, but the API cannot independently prove that a user-supplied citation is genuine.

Sources have no update or delete endpoint. Application-created citations are
therefore immutable; foreign keys also use restrictive deletion so a citation
referenced by historical records cannot be removed. Unreferenced citations are
retained as well, since the current application has no archive/delete policy.
Legacy rows with missing or questionable provenance are preserved and should
be reviewed manually rather than assigned invented sources.

Current names and one overview live on the village. Historical claims and names have independent provenance and review. A categorized knowledge entry shares the same lifecycle across events, cultural heritage, landmarks, economy and facilities. Nearby places can point to an existing village or identify an external locality by name.

A village row lock serializes mutations for one village, including child edits and archival. Version checks prevent stale updates. The data change and audit append commit together. Audit rows are append-only and capture actor, timestamp, required reason and before/after snapshots. Record submissions, edits, reviews and archival require a reason. New records are pending; authorized reviewers can verify or reject pending records, and can reject a verified record when correcting it. Rejections require a reason and record reviewer identity and time. Rejected records must be edited with a reason (which preserves the rejection in audit history and returns the item to pending) before a new verification. Verification rechecks record rules and source existence. Ordinary edits return a previously reviewed item to pending. Account and citation mutations use the same transaction rule; their global audit events have no village scope. Parent archival suppresses child reads and mutations while preserving audits. A requested review transition requires a citation and a version.

For example, if two cited sources report different population values for the
same village and year, both claims may be recorded as pending, but only one
active claim can be verified. The Verifier compares the submitted citations,
documents the decision in the required review reason, rejects the claim that
should not be treated as current, and verifies the selected claim using its
current version. Rejection and verification are separate audited transitions;
neither deletes the competing claim or its prior snapshots. The values in this
example are illustrative, not claims about a real village.

The database schema is defined by the ordered migrations in
`database/migrations/`: the initial relational model and constraints, partial
`pg_trgm` search indexes, data-quality constraints, review/audit metadata and
append-only triggers, then nullable village scope and an index for global audit
events. Some quality and review constraints are added `NOT VALID` to preserve
legacy rows while enforcing them on subsequent writes. The audit triggers
protect against ordinary table DML but do not protect against a database owner
who can change or disable them.
