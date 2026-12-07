import { assertTestDatabaseUrl } from "../helpers/test-db";

describe("unit test sanity", () => {
  it("runs under the Jest unit project", () => {
    expect(true).toBe(true);
  });

  it("blocks databases that do not use the _test suffix", () => {
    expect(() => assertTestDatabaseUrl("postgres://localhost/qaryati")).toThrow(
      /does not end in _test/,
    );
  });
});
