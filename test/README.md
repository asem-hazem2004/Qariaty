# Tests

Run the suite with Node.js 22 or newer:

- `npm run test:unit` for unit tests.
- `npm run test:integration` for integration tests (serially).
- `npm run test:cov` for text, LCOV, and HTML coverage reports.
- `npm run test:watch` for watch mode.
- `npm run test:ci` for the CI coverage command.

Unit tests use `test/unit/*.spec.ts`. Integration tests use `test/integration/*.spec.ts` or `test/integration/*.int-spec.ts`.

Integration tests require a PostgreSQL `DATABASE_URL` whose database name ends in `_test`. The test database guard fails before connecting when this suffix is absent.

Shared setup is in `test/setup/`, database helpers are in `test/helpers/test-db.ts`, app construction is in `test/helpers/test-app.ts`, and reusable fixtures are in `test/helpers/factories.ts`.

To add a factory, export a typed function from `test/helpers/factories.ts`, accept `Partial<Entity>` overrides, assign a unique value, and return the unsaved entity fixture.
