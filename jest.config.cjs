module.exports = {
  testEnvironment: "node",
  transform: { "^.+\\.ts$": ["ts-jest", { tsconfig: "tsconfig.json" }] },
  testMatch: ["<rootDir>/test/**/*.spec.ts"],
  coverageDirectory: "coverage",
  collectCoverageFrom: [
    "src/**/*.ts",
    "!src/main.ts",
    "!src/export-openapi.ts",
    "!src/database/cli.ts",
  ],
  coverageReporters: ["text", "lcov", "json-summary"],
};
