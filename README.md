# Qaryati – Data Quality & External API Reliability

## Project Overview

Qaryati is a backend application for managing village information in a reliable, traceable, and verifiable way.

This project focuses on two main improvements:

- **Part 1 – Data Quality, Sources & Conflict Management:** Ensuring that village information is supported by valid references, properly reviewed, and protected against conflicting updates.
- **Part 2 – External API Reliability & Integration Testing:** Improving the reliability of the OpenStreetMap Nominatim geocoding integration through timeout handling, retries, rate limiting, caching, and failure handling.

## Technology Stack

- **Backend:** NestJS, TypeScript, Node.js
- **Database:** PostgreSQL
- **ORM:** TypeORM
- **Validation:** class-validator, Zod
- **Authentication:** JWT
- **External API:** OpenStreetMap Nominatim
- **Testing:** Jest
- **Containerization:** Docker and Docker Compose

---

# Part 1 – Data Quality, Sources & Conflict Management

## Objective

Make village information reliable, traceable, and verifiable by improving source management, validating records, defining conflict-resolution rules, and implementing a clear review workflow.

### 1. Source and Reference Management

A dedicated Sources module manages reusable references for village information.

Each source supports:

- Title
- Citation
- Source type
- Publisher
- URL
- Language
- Publication date
- Access date

Validation rules prevent incomplete or placeholder references from being accepted.

Additional validation includes:

- Website sources must provide a valid HTTP or HTTPS URL.
- Reserved placeholder domains are rejected.
- Placeholder titles and citations are rejected.
- Access dates cannot be earlier than publication dates.

Sources are managed through the Sources API and can be reused by different village records.

### 2. Population Source Validation

Population records must reference a valid source.

The backend validates:

- Source ID format.
- Population values as non-negative integers.
- Reference years as valid years that are not in the future.
- Reference dates must belong to the specified reference year and cannot be in the future.

These rules help ensure that population information is traceable to its supporting reference.

### 3. Historical and Heritage References

Historical and heritage information must include supporting sources.

The validation rules require references for:

- Historical events.
- Heritage information.
- Landmark information.
- Village historical information.

The backend also validates knowledge-entry categories and their allowed entry types.

Historical event dates are only accepted for entries belonging to the history category.

### 4. Conflict-Resolution Rules

The system defines rules to prevent conflicting information from being silently accepted.

For population records:

- The same source cannot create duplicate active claims for the same village and reference year.
- Only one active population claim can be verified for a particular village and reference year.
- A conflicting verified claim must be rejected before another claim can be verified.

Database constraints provide additional protection against duplicate and conflicting records.

### 5. Review Workflow

Tracked records use three review statuses:

<<<<<<< HEAD
| Status     | Description                                      |
| ---------- | ------------------------------------------------ |
| `PENDING`  | Information is submitted and waiting for review. |
| `VERIFIED` | Information has been reviewed and accepted.      |
| `REJECTED` | Information has been reviewed and rejected.      |
=======
| Status | Description |
|---|---|
| `PENDING` | Information is submitted and waiting for review. |
| `VERIFIED` | Information has been reviewed and accepted. |
| `REJECTED` | Information has been reviewed and rejected. |
>>>>>>> origin/zyan_branch

Workflow rules:

- New records start with `PENDING` status.
- Review actions require a reason.
- Review metadata records the reviewer and review time.
- Rejected records must be edited and resubmitted before verification.
- Updating a record resets its status to `PENDING`.
- Previous review metadata is cleared when a record is updated.

### 6. Preventing Conflicting Updates

The system uses record versioning to prevent stale updates.

Every tracked record has a version number. An update must include the current version.

If the submitted version does not match the stored version, the backend returns a conflict response instead of overwriting newer information.

This protects records from concurrent updates.

### 7. Validation of Incomplete or Inconsistent Records

Additional validation rules include:

- Latitude and longitude must be supplied or cleared together.
- Population reference dates must match their reference years.
- Population values cannot be negative.
- Knowledge-entry types must match their categories.
- Linked villages must exist and be active.
- A village cannot be linked to itself as a nearby village.
- Submission and review actions require reasons.

### 8. Audit History

The system records important changes through an audit history.

Audit events include:

- The user responsible for the action.
- The affected resource.
- The action performed.
- Previous and updated record states.
- The reason for the change.
- The event timestamp.

Record changes and audit events are handled within database transactions.

### Part 1 Main Files

<<<<<<< HEAD
| File                                                | Responsibility                                              |
| --------------------------------------------------- | ----------------------------------------------------------- |
| `src/modules/sources/source.module.ts`              | Source creation, retrieval, and validation                  |
| `src/modules/villages/rules.ts`                     | Data validation and review rules                            |
| `src/modules/villages/tracked-store.ts`             | Record management, versioning, conflicts, and audit history |
| `src/modules/villages/village.dto.ts`               | Request validation                                          |
| `database/migrations/1740000002000-data-quality.ts` | Data-quality database constraints                           |
| `database/migrations/1740000003000-review-audit.ts` | Review metadata and audit controls                          |
=======
| File | Responsibility |
|---|---|
| `src/modules/sources/source.module.ts` | Source creation, retrieval, and validation |
| `src/modules/villages/rules.ts` | Data validation and review rules |
| `src/modules/villages/tracked-store.ts` | Record management, versioning, conflicts, and audit history |
| `src/modules/villages/village.dto.ts` | Request validation |
| `database/migrations/1740000002000-data-quality.ts` | Data-quality database constraints |
| `database/migrations/1740000003000-review-audit.ts` | Review metadata and audit controls |
>>>>>>> origin/zyan_branch

### Part 1 Tests

Unit tests cover:

- Source metadata validation.
- Required population sources.
- Historical and heritage source requirements.
- Review status transitions.
- Rejected-record resubmission.
- Stale update rejection.
- Concurrent update conflicts.
- Duplicate population claims.
- Verification conflicts.
- Review authorization.
- Database migration constraints.

Test files:

```text
test/unit/
├── source-validation.spec.ts
├── tracked-store.spec.ts
└── data-quality-migrations.spec.ts
```

---

# Part 2 – External API Reliability & Integration Testing

## Objective

Make external API integration reliable even when the provider is slow, unavailable, rate-limited, or returns invalid geographic data.

### 1. Nominatim Integration

The application uses OpenStreetMap Nominatim for geocoding.

The integration is implemented through a dedicated geocoder interface and Nominatim adapter.

Main implementation:

`src/infrastructure/geocoding/nominatim.ts`

The geocoder returns coordinate candidates for human review. It does not automatically save or verify village coordinates.

### 2. Timeout Handling

External requests use a configurable timeout to prevent the application from waiting indefinitely.

Configuration:

```env
GEOCODER_TIMEOUT_MS=1800
```

If a request times out, the adapter handles the failure and returns a controlled unavailable response.

### 3. Retry Strategy

Temporary failures are retried using exponential backoff.

Retryable failures include:

- Network errors.
- DNS resolution failures.
- Request timeouts.
- HTTP 408.
- HTTP 500.
- HTTP 502.
- HTTP 503.
- HTTP 504.

Retry configuration:

<<<<<<< HEAD
| Variable                 | Default | Description            |
| ------------------------ | ------: | ---------------------- |
| `GEOCODER_MAX_RETRIES`   |     `2` | Maximum retry attempts |
| `GEOCODER_RETRY_BASE_MS` |  `1200` | Initial retry delay    |
| `GEOCODER_RETRY_MAX_MS`  | `10000` | Maximum retry delay    |
=======
| Variable | Default | Description |
|---|---:|---|
| `GEOCODER_MAX_RETRIES` | `2` | Maximum retry attempts |
| `GEOCODER_RETRY_BASE_MS` | `1200` | Initial retry delay |
| `GEOCODER_RETRY_MAX_MS` | `10000` | Maximum retry delay |
>>>>>>> origin/zyan_branch

The retry delay increases exponentially and is capped by the configured maximum.

### 4. Rate Limit Handling

The adapter handles HTTP 429 responses and respects the provider's `Retry-After` header.

Supported formats:

- Delay in seconds.
- HTTP date.

If the header is missing or invalid for a 429 response, the adapter applies a 60-second cooldown.

The integration also enforces a minimum interval between requests:

```env
GEOCODER_INTERVAL_MS=1100
```

Only one lookup is active per application process. Identical concurrent requests share the same request, while other requests that arrive too early receive a `busy` response.

### 5. Caching

The geocoding adapter uses an in-memory cache to reduce unnecessary external requests.

Configuration:

<<<<<<< HEAD
| Variable                     | Default | Description           |
| ---------------------------- | ------: | --------------------- |
| `GEOCODER_CACHE_TTL_SECONDS` | `86400` | Cache lifetime        |
| `GEOCODER_CACHE_SIZE`        |   `500` | Maximum cache entries |
=======
| Variable | Default | Description |
|---|---:|---|
| `GEOCODER_CACHE_TTL_SECONDS` | `86400` | Cache lifetime |
| `GEOCODER_CACHE_SIZE` | `500` | Maximum cache entries |
>>>>>>> origin/zyan_branch

Cache behavior:

- Successful validated results are cached.
- Valid empty result arrays are cached.
- Expired entries are removed when accessed.
- Failed HTTP requests are not cached.
- Malformed JSON and invalid geographic responses are not cached.
- Identical concurrent lookups share an in-flight request.

**Note:** The cache and request coordination are in-memory and apply per application process. A multi-instance deployment would require shared caching and distributed rate-limit coordination.

### 6. Invalid Geographic Response Handling

The adapter validates the Nominatim response before returning candidates.

Validation includes:

- Expected response structure.
- Non-empty candidate names.
- Numeric latitude and longitude values.
- Finite coordinate values.
- Latitude between `-90` and `90`.
- Longitude between `-180` and `180`.

Invalid responses return an `invalid_response` reason and are not cached.

### 7. Handling Unavailable External Services

The integration handles provider failures without crashing the application.

Possible response reasons include:

<<<<<<< HEAD
| Reason                 | Description                                                            |
| ---------------------- | ---------------------------------------------------------------------- |
| `disabled`             | Geocoding is disabled because no identifying User-Agent is configured. |
| `busy`                 | Another request is active or the request interval has not elapsed.     |
| `provider_unavailable` | The provider or network request failed.                                |
| `rate_limited`         | Nominatim returned HTTP 429.                                           |
| `invalid_response`     | The provider returned invalid data.                                    |
=======
| Reason | Description |
|---|---|
| `disabled` | Geocoding is disabled because no identifying User-Agent is configured. |
| `busy` | Another request is active or the request interval has not elapsed. |
| `provider_unavailable` | The provider or network request failed. |
| `rate_limited` | Nominatim returned HTTP 429. |
| `invalid_response` | The provider returned invalid data. |
>>>>>>> origin/zyan_branch

The adapter returns a controlled response containing an availability status, attribution, candidate list, and failure reason when applicable.

### 8. User-Agent Configuration

Nominatim requires an identifying User-Agent.

Configure it using:

```env
GEOCODER_USER_AGENT=Qaryati/1.0 (contact: your-email@example.com)
```

Use a real, reachable contact address or an HTTPS contact page.

If no valid User-Agent is configured, geocoding is disabled.

### 9. Integration Testing

The Nominatim integration tests use mocked HTTP responses. They do not send real requests to the public Nominatim service.

The tests cover:

- DNS resolution failures.
- User-Agent and request parameters.
- Successful responses.
- Empty successful results.
- Concurrent request handling.
- Cache expiration.
- Invalid geographic responses.
- Malformed JSON.
- Failed request caching behavior.
- HTTP 500 retries.
- Exponential backoff.
- Retry limits.
- Timeout handling.
- HTTP 429 handling.
- `Retry-After` seconds and HTTP-date formats.
- Provider-disabled behavior.
- User-Agent validation.

Test file:

```text
test/integration/nominatim.spec.ts
```

---

# Project Setup

## Requirements

- Node.js 22 or newer.
- npm.
- PostgreSQL 17 or compatible.
- Git.
- Docker Desktop (optional, for running PostgreSQL through Docker Compose).

## 1. Clone the Repository

```bash
git clone <repository-url>
cd Qariaty
```

## 2. Install Dependencies

```bash
npm ci
```

## 3. Configure Environment Variables

Create a local `.env` file:

**Windows PowerShell:**

```powershell
Copy-Item .env.example .env
```

Configure the required values in `.env`:

```env
POSTGRES_USER=qaryati
POSTGRES_DB=qaryati
POSTGRES_PASSWORD=your_secure_password

DATABASE_URL=postgresql://qaryati:your_secure_password@localhost:55433/qaryati
COMPOSE_DATABASE_URL=postgresql://qaryati:your_secure_password@db:5432/qaryati

JWT_SECRET=your_secret_at_least_32_characters

NODE_ENV=development
PORT=3000

GEOCODER_USER_AGENT=Qaryati/1.0 (contact: your-email@example.com)
```

The remaining geocoding settings can use the defaults in `.env.example`.

Do not commit `.env` or real credentials to Git.

## 4. Build the Project

```bash
npm run build
```

## 5. Start the Database

If using Docker Compose:

```bash
docker compose up -d db
```

Alternatively, configure the application to use an existing PostgreSQL installation.

## 6. Run Database Migrations

```bash
npm run db:migrate
```

## 7. Start the Backend

```bash
npm start
```

The application runs on:

`http://localhost:3000`

The API uses the `/api/v1` prefix.

---

# Available Commands

<<<<<<< HEAD
| Command                    | Description                       |
| -------------------------- | --------------------------------- |
| `npm ci`                   | Install dependencies              |
| `npm run build`            | Compile TypeScript                |
| `npm start`                | Start the compiled application    |
| `npm run dev`              | Run the application in watch mode |
| `npm run typecheck`        | Check TypeScript types            |
| `npm run lint`             | Run ESLint                        |
| `npm test`                 | Run all Jest tests                |
| `npm run test:unit`        | Run unit tests                    |
| `npm run test:integration` | Run integration tests             |
| `npm run coverage`         | Generate test coverage            |
| `npm run db:migrate`       | Run database migrations           |
| `npm run db:seed`          | Seed the database                 |
| `npm run db:bootstrap`     | Bootstrap the database            |
| `npm run api:export`       | Export the OpenAPI specification  |
=======
| Command | Description |
|---|---|
| `npm ci` | Install dependencies |
| `npm run build` | Compile TypeScript |
| `npm start` | Start the compiled application |
| `npm run dev` | Run the application in watch mode |
| `npm run typecheck` | Check TypeScript types |
| `npm run lint` | Run ESLint |
| `npm test` | Run all Jest tests |
| `npm run test:unit` | Run unit tests |
| `npm run test:integration` | Run integration tests |
| `npm run coverage` | Generate test coverage |
| `npm run db:migrate` | Run database migrations |
| `npm run db:seed` | Seed the database |
| `npm run db:bootstrap` | Bootstrap the database |
| `npm run api:export` | Export the OpenAPI specification |
>>>>>>> origin/zyan_branch

---

# Project Structure

```text
Qariaty/
├── database/
│   ├── migrations/
│   └── seeds/
├── docs/
│   ├── architecture/
│   │   └── design.md
│   └── database/
│       └── model.md
├── src/
│   ├── common/
│   ├── config/
│   ├── database/
│   ├── infrastructure/
│   │   └── geocoding/
│   │       └── nominatim.ts
│   └── modules/
│       ├── auth/
│       ├── geocoding/
│       ├── sources/
│       └── villages/
└── test/
    ├── integration/
    │   └── nominatim.spec.ts
    └── unit/
        ├── data-quality-migrations.spec.ts
        ├── source-validation.spec.ts
        └── tracked-store.spec.ts
```

# Documentation

Additional documentation is available in:

- `docs/architecture/design.md` – System architecture and Nominatim integration design.
- `docs/database/model.md` – Database model documentation.
<<<<<<< HEAD
- `docs/security/SECURITY_REVIEW.md` – Consolidated security review.
- `docs/security/AUTHN_AUTHZ.md` – Authentication and authorization guide.
=======
>>>>>>> origin/zyan_branch
- `.env.example` – Environment configuration reference.

# Deliverables Summary

<<<<<<< HEAD
| Assignment Part | Deliverables                                        |
| --------------- | --------------------------------------------------- |
| Part 1          | Improved data-quality workflow                      |
| Part 1          | Source and reference validation                     |
| Part 1          | Conflict-resolution rules                           |
| Part 1          | Review workflow (`PENDING`, `VERIFIED`, `REJECTED`) |
| Part 1          | Protection against conflicting updates              |
| Part 1          | Automated unit tests                                |
| Part 2          | Reliable Nominatim geocoding integration            |
| Part 2          | Timeout and retry handling                          |
| Part 2          | Rate-limit handling                                 |
| Part 2          | Caching strategy                                    |
| Part 2          | External API failure-handling tests                 |
| Part 2          | Integration architecture documentation              |
=======
| Assignment Part | Deliverables |
|---|---|
| Part 1 | Improved data-quality workflow |
| Part 1 | Source and reference validation |
| Part 1 | Conflict-resolution rules |
| Part 1 | Review workflow (`PENDING`, `VERIFIED`, `REJECTED`) |
| Part 1 | Protection against conflicting updates |
| Part 1 | Automated unit tests |
| Part 2 | Reliable Nominatim geocoding integration |
| Part 2 | Timeout and retry handling |
| Part 2 | Rate-limit handling |
| Part 2 | Caching strategy |
| Part 2 | External API failure-handling tests |
| Part 2 | Integration architecture documentation |
>>>>>>> origin/zyan_branch

## Conclusion

These improvements strengthen the reliability and maintainability of Qaryati.

Part 1 ensures that village information is supported by references, validated before storage, reviewed through a controlled workflow, and protected against conflicting updates.

Part 2 ensures that external geocoding remains controlled and predictable when Nominatim experiences failures, delays, rate limits, or invalid responses.
