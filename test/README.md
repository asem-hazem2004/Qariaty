# Tests

The Jest configuration defines separate `unit` and `integration` projects.
Tests run serially through the npm scripts to avoid concurrent access to the
shared PostgreSQL test database.

## Structure and helpers

- `test/unit/` contains isolated rule, service, configuration, logging, and
  adapter tests.
- `test/integration/` exercises HTTP controllers, authorization, SQL,
  transactions, and migrations. Tests ending in `.int-spec.ts` are included in
  this project.
- `test/setup/` configures Jest and loads `.env.test` for integration tests.
- `test/helpers/test-db.ts` checks that `DATABASE_URL` names a database ending
  in `_test`, initializes PostgreSQL, runs migrations, and truncates application
  tables between tests. Use only a dedicated disposable database; the suffix
  check does not itself prove a database is safe to erase.
- `test/helpers/test-app.ts` builds the Nest application for HTTP tests.
- `test/helpers/factories.ts` contains reusable typed entity factories.
- `test/helpers/auth.helper.ts` creates authenticated test accounts.

Unit tests mock persistence where the behavior under test is independent of
SQL. Integration tests use actual PostgreSQL; migrations and relational
constraints are not replaced with repository mocks. External HTTP behavior,
including Nominatim, uses controlled fetch responses and does not call the
public provider.

To add a factory, export a typed function from `test/helpers/factories.ts`,
accept `Partial<Entity>` overrides, assign a unique value, and return an
unsaved entity fixture. Keep role and authentication setup in the shared auth
helpers.

## Commands

```powershell
npm run test:unit
npm run test:integration
npm run test:ci
```

`npm run test:ci` runs both projects with coverage output in `coverage/`.
Configured global minimums are 70% for statements, branches, functions, and
lines. `npm run test:cov` is an equivalent full-suite coverage command;
`npm run test:watch` runs Jest in watch mode.

Before running integration tests, configure `.env.test` or `DATABASE_URL` to a
disposable PostgreSQL database whose name ends with `_test`. Integration suites
apply migrations and truncate test tables. Never point them at production or
at a database containing data that must be preserved.

See [the latest test report](../docs/TEST_REPORT.md) for verified suite counts,
coverage, execution environment, and limitations. The CLI bootstrap and
synthetic seed commands require separate command-level verification.
