module.exports = {
  projects: [
    {
      displayName: "unit",
      preset: "ts-jest",
      testEnvironment: "node",
      transform: { "^.+\\.ts$": ["ts-jest", { tsconfig: "tsconfig.json" }] },
      testMatch: ["<rootDir>/test/unit/**/*.spec.ts"],
      setupFilesAfterEnv: ["<rootDir>/test/setup/jest.setup.ts"],
      clearMocks: true,
      restoreMocks: true,
    },
    {
      displayName: "integration",
      preset: "ts-jest",
      testEnvironment: "node",
      transform: { "^.+\\.ts$": ["ts-jest", { tsconfig: "tsconfig.json" }] },
      testMatch: [
        "<rootDir>/test/integration/**/*.spec.ts",
        "<rootDir>/test/integration/**/*.int-spec.ts",
      ],
      setupFilesAfterEnv: [
        "<rootDir>/test/setup/jest.setup.ts",
        "<rootDir>/test/setup/jest.integration.setup.ts",
      ],
      clearMocks: true,
      restoreMocks: true,
    },
  ],
  coverageDirectory: "coverage",
  collectCoverageFrom: [
    "src/**/*.ts",
    "!src/main.ts",
    "!src/export-openapi.ts",
    "!src/database/cli.ts",
    "!src/**/*.module.ts",
    "src/modules/sources/source.module.ts",
    "!src/**/*.dto.ts",
    "!src/**/*.entity.ts",
    "!database/migrations/**",
    "!database/seeds/**",
  ],
  coverageThreshold: {
    global: {
      statements: 70,
      branches: 70,
      functions: 70,
      lines: 70,
    },
  },
  coverageReporters: ["text", "lcov", "html"],
};
