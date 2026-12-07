# Qaryati – Palestinian Villages Knowledge Platform

Qaryati is a backend platform designed to manage Palestinian village information in a structured, reliable, traceable, and verifiable way.

The system focuses on improving data quality, managing references, preventing conflicting updates, and providing a controlled review process. It also integrates with OpenStreetMap Nominatim for geographic search.

The project includes data management, authentication, role-based authorization, audit history, external API integration, automated testing, and Docker deployment.

**GitHub Repository:** https://github.com/asem-hazem2004/Qariaty

---

## Table of Contents

1. [Main Features](#main-features)
2. [Technology Stack](#technology-stack)
3. [System Architecture](#system-architecture)
4. [Database Design](#database-design)
5. [User Roles](#user-roles)
6. [Data Review Workflow](#data-review-workflow)
7. [External API Integration](#external-api-integration)
8. [API Documentation](#api-documentation)
9. [Project Structure](#project-structure)
10. [Running the Project on Your Computer](#running-the-project-on-your-computer)
11. [Running with Docker](#running-with-docker)
12. [Running Without Docker](#running-without-docker)
13. [Creating the First Admin Account](#creating-the-first-admin-account)
14. [Available Commands](#available-commands)
15. [Testing and Quality](#testing-and-quality)
16. [Performance Testing](#performance-testing)
17. [Additional Documentation](#additional-documentation)

---

## 1. Main Features

### Village Information Management

The platform provides APIs for managing Palestinian village information, including:

- Village names and alternative names.
- Geographic coordinates and locations.
- Population records and reference years.
- Historical events.
- Cultural heritage and landmarks.
- Economic information and facilities.
- Nearby villages and places.

### Source and Reference Management

The system provides a dedicated Sources module for managing references used by village records.

Each source can contain:

- Title and citation.
- Source type.
- Publisher.
- URL.
- Language.
- Publication date.
- Access date.

Sources can be reused by multiple records. The application supports creating and retrieving sources but does not provide normal API update or delete operations for existing sources.

### Data Quality and Conflict Management

The backend validates information before accepting it.

Examples include:

- Population values must be non-negative integers.
- Population records must have valid reference years and dates.
- Geographic coordinates must be valid.
- Required information must have supporting sources.
- Knowledge-entry categories and types must be compatible.
- Invalid village relationships are rejected.
- Conflicting population claims cannot both remain verified for the same village and reference year.

### Review and Verification

The system uses three review statuses:

| Status | Description |
|---|---|
| `PENDING` | Submitted and waiting for review. |
| `VERIFIED` | Reviewed and accepted. |
| `REJECTED` | Reviewed and rejected. |

New records begin as pending. Updated records return to pending review. Rejected records must be corrected and resubmitted before they can be verified.

### Audit History

The system records important changes, including:

- The user who performed the action.
- The affected resource.
- The operation performed.
- The reason for the change.
- Previous and updated record states.
- The event timestamp.

Database transactions ensure that record changes and their corresponding audit events are committed together.

### Authentication and Security

The platform includes:

- JWT-based authentication.
- Password hashing using bcrypt.
- Role-based authorization.
- Protected API routes.
- Request validation.
- Rate limiting.
- CORS configuration.
- Security-focused logging.
- Transactional audit events.

---

## 2. Technology Stack

| Technology | Purpose |
|---|---|
| Node.js | JavaScript runtime |
| TypeScript | Backend programming language |
| NestJS | Backend framework |
| PostgreSQL | Relational database |
| TypeORM | Database ORM and migrations |
| class-validator | Request validation |
| Zod | Environment configuration validation |
| JWT | Authentication |
| bcrypt | Password hashing |
| OpenStreetMap Nominatim | Geocoding service |
| Jest | Automated testing |
| Supertest | HTTP endpoint testing |
| Docker | Application containerization |
| Docker Compose | Local deployment |
| Git and GitHub | Version control |
| OpenAPI | API specification |

---

## 3. System Architecture

Qaryati follows a **Modular Monolithic Architecture** using NestJS.

The application is organized into modules with separate responsibilities:

- **API Layer:** Handles HTTP requests and responses.
- **Validation Layer:** Validates incoming data and configuration.
- **Business Logic Layer:** Handles application rules, permissions, data quality, and review workflows.
- **Database Layer:** Manages PostgreSQL operations, migrations, and transactions.
- **Infrastructure Layer:** Handles external integrations, including Nominatim.

The main application modules include:

- Authentication.
- Villages.
- Sources.
- Geocoding.

This architecture keeps related functionality organized and makes the backend easier to maintain, test, and extend.

---

## 4. Database Design

Qaryati uses PostgreSQL as its relational database and TypeORM for database access and migrations.

The main entities include:

| Entity | Responsibility |
|---|---|
| `ACCOUNT` | Stores user accounts, password hashes, roles, and account status. |
| `VILLAGE` | Stores the main village information. |
| `VILLAGE_NAME` | Stores alternative village names. |
| `POPULATION` | Stores population records and their references. |
| `KNOWLEDGE_ENTRY` | Stores historical, heritage, landmark, economic, and facility information. |
| `NEARBY_PLACE` | Stores nearby villages and places. |
| `SOURCE` | Stores reusable references and citations. |
| `AUDIT_EVENT` | Stores important system and data changes. |

### Database Design Highlights

- Foreign keys maintain relationships between records.
- Unique constraints protect important identifiers.
- Database migrations manage schema changes.
- Indexes support village searching.
- Version fields help prevent conflicting updates.
- Transactions maintain consistency between data changes and audit events.
- Audit records are protected against ordinary modification and deletion operations.

For the complete database model, see `docs/database/model.md`.

---

## 5. User Roles

The platform has four user roles:

| Role | Permissions |
|---|---|
| `ADMIN` | Full system access, account management, role management, archival, and global audit access. |
| `EDITOR` | Create and edit village information, child records, and sources. |
| `VERIFIER` | Review submitted information and access village audit history. |
| `VIEWER` | Read available village and source information. |

Protected endpoints require authentication, and the backend checks user permissions before allowing restricted operations.

---

## 6. Data Review Workflow

The review workflow helps ensure that information is checked before being accepted.

1. An authorized user submits a new record.
2. The record receives `PENDING` status.
3. A Verifier or Admin reviews the information and its supporting source.
4. The reviewer verifies or rejects the record and provides a reason.
5. Rejected information must be corrected and resubmitted before verification.
6. The system records the changes and review decisions in the audit history.

For population records, competing claims can be retained for review, but only one active claim for a particular village and reference year can be verified.

---

## 7. External API Integration

Qaryati integrates with **OpenStreetMap Nominatim** for geographic search and location candidates.

The integration includes:

- Configurable request timeouts.
- Retry handling with exponential backoff.
- HTTP 429 rate-limit handling.
- Support for the `Retry-After` header.
- Minimum intervals between requests.
- In-memory caching.
- Handling of identical concurrent requests.
- Geographic coordinate validation.
- Controlled handling of external service failures.

The geocoding service returns location candidates for review. It does not automatically save or verify village coordinates.

A valid identifying User-Agent with reachable contact information must be configured before live Nominatim requests are enabled.

---

## 8. API Documentation

The backend exposes REST API endpoints under:

`/api/v1`

### Main API Endpoints

| Endpoint | Purpose |
|---|---|
| `/api/v1/health` | Application health check. |
| `/api/v1/auth` | Authentication and current-user information. |
| `/api/v1/accounts` | Account management. |
| `/api/v1/villages` | Village management. |
| `/api/v1/sources` | Source management. |
| `/api/v1/geocoding/candidates` | Geocoding candidate search. |
| `/api/v1/audit` | Global audit history. |

Other village-specific endpoints manage names, population records, knowledge entries, nearby places, and village audit history.

### OpenAPI Specification

The generated API specification is available at:

`docs/api/openapi.json`

When the application is running, the JSON specification can also be accessed at:

`http://localhost:3000/api/v1/openapi.json`

Protected endpoints require a bearer access token:

```http
Authorization: Bearer <access-token>
```

To obtain a token, use:

```http
POST /api/v1/auth/login
```

---

## 9. Project Structure

```text
Qariaty/
├── database/
│   ├── migrations/
│   └── seeds/
├── docs/
│   ├── adr/
│   ├── api/
│   ├── architecture/
│   ├── database/
│   ├── security/
│   ├── TEST_REPORT.md
│   └── configuration.md
├── performance/
│   ├── scenarios/
│   ├── results/
│   └── report.md
├── src/
│   ├── common/
│   ├── config/
│   ├── database/
│   ├── infrastructure/
│   │   └── geocoding/
│   └── modules/
│       ├── auth/
│       ├── geocoding/
│       ├── sources/
│       └── villages/
├── test/
│   ├── helpers/
│   ├── integration/
│   ├── setup/
│   └── unit/
├── .env.example
├── Dockerfile
├── docker-compose.yml
├── package.json
└── README.md
```

---

## 10. Running the Project on Your Computer

This section explains how to download, configure, and run Qaryati locally.

The project is a backend application. After starting it, you can access its API from your computer using a browser, Postman, or another API client.

### Requirements

You need:

- Git.
- Docker Desktop with Docker Compose, recommended.
- An internet connection for downloading dependencies and building containers.

For the manual setup without Docker, you also need:

- Node.js 22 or newer.
- npm.
- PostgreSQL 17 or compatible.

### Step 1 – Download the Project

Open PowerShell, Windows Terminal, or a Linux terminal.

Clone the repository:

```bash
git clone https://github.com/asem-hazem2004/Qariaty.git
```

Enter the project directory:

```bash
cd Qariaty
```

If you already downloaded the ZIP file, extract it and open a terminal inside the extracted `Qariaty` project folder instead.

### Step 2 – Configure Environment Variables

Create your local `.env` file.

**Windows PowerShell:**

```powershell
Copy-Item .env.example .env
```

**Linux / macOS:**

```bash
cp .env.example .env
```

Open `.env` using VS Code or another text editor.

Configure the following values:

```env
POSTGRES_USER=qaryati
POSTGRES_DB=qaryati
POSTGRES_PASSWORD=your_secure_password

DB_HOST_PORT=55433
DATABASE_URL=postgresql://qaryati:your_secure_password@localhost:55433/qaryati
COMPOSE_DATABASE_URL=postgresql://qaryati:your_secure_password@db:5432/qaryati

JWT_SECRET=replace_with_a_random_secret_at_least_32_characters

NODE_ENV=development
PORT=3000
APP_HOST_PORT=3000

GEOCODER_USER_AGENT=
```

Important:

- Replace `your_secure_password` with your own database password.
- Replace the JWT secret with a unique random value of at least 32 characters.
- If the database password contains special characters, URL-encode them in the database URLs.
- Do not upload your `.env` file to GitHub.
- A valid Nominatim User-Agent with contact information is needed if you want to enable live geocoding.

You can leave the other configuration values at their defaults.

---

## 11. Running with Docker

<badge color="success">Recommended method</badge>

Docker Compose automatically starts PostgreSQL, runs database migrations, and starts the backend.

### Step 1 – Install Docker Desktop

Download and install Docker Desktop:

https://www.docker.com/products/docker-desktop/

After installation:

1. Open Docker Desktop.
2. Wait until Docker reports that it is running.
3. Open a terminal.
4. Verify the installation:

```bash
docker --version
docker compose version
```

### Step 2 – Open the Project Directory

Open PowerShell or a terminal inside the `Qariaty` project folder.

Make sure the `.env` file has been created and configured as explained above.

### Step 3 – Build and Start the Project

Run:

```bash
docker compose up --build -d
```

This command:

1. Builds the backend Docker image.
2. Starts the PostgreSQL database.
3. Waits for the database health check.
4. Runs the database migrations.
5. Starts the backend API.
6. Runs the API health check.

The first startup may take a few minutes because Docker needs to download the required images and build the application.

### Step 4 – Check the Running Containers

Run:

```bash
docker compose ps
```

You should see the database and backend services running, with the migration service completed successfully.

### Step 5 – Check the Application Logs

Run:

```bash
docker compose logs --tail=100 app
```

To follow the logs continuously:

```bash
docker compose logs -f app
```

### Step 6 – Test the Backend

Open your browser and visit:

**Health check:**

http://localhost:3000/api/v1/health

**OpenAPI JSON:**

http://localhost:3000/api/v1/openapi.json

A successful health-check response confirms that the API is responding.

### Step 7 – Stop the Project

To stop the application:

```bash
docker compose down
```

To start it again later:

```bash
docker compose up -d
```

The database is stored in a persistent Docker volume, so normal shutdown does not delete its data.

**Warning:** Do not run `docker compose down -v` unless you intentionally want to delete the persistent database volume and its data.

---

## 12. Running Without Docker

You can also run the backend directly on your computer using Node.js and a local PostgreSQL installation.

### Step 1 – Install Node.js

Download Node.js 22 or newer:

https://nodejs.org/

Verify the installation:

```bash
node --version
npm --version
```

### Step 2 – Install PostgreSQL

Install PostgreSQL 17 or a compatible version:

https://www.postgresql.org/download/

Create a database and user matching the credentials in your `.env` file.

For example, if PostgreSQL is listening on its default port `5432`, use a database URL similar to:

```env
DATABASE_URL=postgresql://qaryati:your_secure_password@localhost:5432/qaryati
```

The database must exist before running migrations.

### Step 3 – Install Project Dependencies

From the project directory:

```bash
npm ci
```

### Step 4 – Build the Application

```bash
npm run build
```

### Step 5 – Run Database Migrations

```bash
npm run db:migrate
```

This creates the required database tables and indexes.

### Step 6 – Start the Backend

```bash
npm start
```

The backend should now be available at:

http://localhost:3000

To stop the server, press:

```text
Ctrl + C
```

---

## 13. Creating the First Admin Account

After starting PostgreSQL and applying the database migrations, create the initial Admin account.

The bootstrap command creates the first active Admin account and refuses to create another one if an active Admin already exists.

### If You Are Running Without Docker

First, make sure the application has been built and the database is running.

**Windows PowerShell:**

```powershell
$env:BOOTSTRAP_ADMIN_EMAIL="admin@example.com"
$env:BOOTSTRAP_ADMIN_PASSWORD="YourSecurePassword123!"
npm run db:bootstrap

Remove-Item Env:BOOTSTRAP_ADMIN_EMAIL
Remove-Item Env:BOOTSTRAP_ADMIN_PASSWORD
```

**Linux / macOS:**

```bash
BOOTSTRAP_ADMIN_EMAIL="admin@example.com" \
BOOTSTRAP_ADMIN_PASSWORD="YourSecurePassword123!" \
npm run db:bootstrap
```

### If You Are Running with Docker

Keep the Docker Compose database and application services running.

From the project directory, execute:

**Windows PowerShell:**

```powershell
$env:BOOTSTRAP_ADMIN_EMAIL="admin@example.com"
$env:BOOTSTRAP_ADMIN_PASSWORD="YourSecurePassword123!"

docker compose run --rm `
  -e BOOTSTRAP_ADMIN_EMAIL `
  -e BOOTSTRAP_ADMIN_PASSWORD `
  app node dist/src/database/cli.js bootstrap

Remove-Item Env:BOOTSTRAP_ADMIN_EMAIL
Remove-Item Env:BOOTSTRAP_ADMIN_PASSWORD
```

**Linux / macOS:**

```bash
BOOTSTRAP_ADMIN_EMAIL="admin@example.com" \
BOOTSTRAP_ADMIN_PASSWORD="YourSecurePassword123!" \
docker compose run --rm \
  -e BOOTSTRAP_ADMIN_EMAIL \
  -e BOOTSTRAP_ADMIN_PASSWORD \
  app node dist/src/database/cli.js bootstrap
```

Use your own secure credentials. Do not commit or share the password.

You can now use the Admin credentials when making authenticated API requests through the login endpoint.

---

## 14. Available Commands

Run these commands from the project root.

| Command | Description |
|---|---|
| `npm ci` | Install dependencies. |
| `npm run build` | Compile the TypeScript application. |
| `npm start` | Start the compiled backend. |
| `npm run dev` | Run the compiled application in watch mode. |
| `npm run typecheck` | Check TypeScript types. |
| `npm run lint` | Run ESLint. |
| `npm run format:check` | Check code formatting. |
| `npm test` | Run all Jest tests. |
| `npm run test:unit` | Run unit tests. |
| `npm run test:integration` | Run PostgreSQL integration tests. |
| `npm run test:ci` | Run the complete test suite with coverage. |
| `npm run db:migrate` | Apply database migrations. |
| `npm run db:seed` | Run the database seed command. |
| `npm run db:bootstrap` | Create the initial Admin account. |
| `npm run api:export` | Generate the OpenAPI specification. |

---

## 15. Testing and Quality

The project uses Jest for unit and PostgreSQL integration testing.

The latest documented test execution was completed on December 7, 2026.

### Test Results

| Metric | Result |
|---|---:|
| Test suites | 37 |
| Tests passed | 238 |
| Tests failed | 0 |
| Tests skipped | 0 |
| Statement coverage | 96.91% |
| Branch coverage | 86.17% |
| Function coverage | 96.83% |
| Line coverage | 97.47% |

The documented verification also includes successful:

- ESLint checks.
- TypeScript type checking.
- TypeScript build.
- Formatting checks.
- OpenAPI export validation.
- Docker Compose configuration validation.
- Disposable Docker Compose deployment verification.

### Main Testing Areas

- Authentication and JWT handling.
- Role-based authorization.
- Unauthorized access and IDOR protection.
- Request validation.
- Village and child-record management.
- Population and historical records.
- Source validation.
- Review workflows.
- Audit history.
- Database transactions and rollback.
- PostgreSQL search.
- Nominatim failure handling.
- Rate limiting and CORS.
- Security-related logging.

For detailed results, see `docs/TEST_REPORT.md`.

---

## 16. Performance Testing

The project includes k6 performance-testing scenarios for:

- Read-heavy operations, including listing, searching, filtering, sorting, and pagination.
- Authenticated write operations, including login, record creation, updates, and archival.

The test runner uses the pinned Docker image `grafana/k6:2.4.0`.

**Current status:** Performance-test scenarios and safety checks are implemented, but no baseline or optimized performance measurements are currently available. Therefore, no measured performance improvement is claimed.

See `performance/README.md` for instructions and `performance/report.md` for the current status.

---

## 17. Additional Documentation

| File | Description |
|---|---|
| `docs/architecture/design.md` | System architecture and integration design. |
| `docs/database/model.md` | Relational database model. |
| `docs/security/AUTHN_AUTHZ.md` | Authentication and authorization. |
| `docs/security/SECURITY_REVIEW.md` | Security review documentation. |
| `docs/configuration.md` | Environment and deployment configuration. |
| `docs/TEST_REPORT.md` | Test execution and verification results. |
| `docs/api/openapi.json` | Generated API specification. |
| `docs/adr/` | Architecture decision records. |
| `performance/` | Performance testing scenarios and status. |

---

## Project Status

Qaryati provides a backend platform for managing Palestinian village information through source-backed records, role-based access control, a controlled review workflow, conflict prevention, transactional audit history, and external geocoding integration.

The final repository includes the application source code, database migrations, automated tests, API documentation, and Docker deployment configuration.

The latest documented test run passed all 238 tests. Live Nominatim requests and performance measurements remain environment-dependent and have not been claimed as completed.

**Qaryati – Palestinian Villages Knowledge Platform**
