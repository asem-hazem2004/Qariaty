import { BadRequestException } from "@nestjs/common";
import * as bcrypt from "bcrypt";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { randomBytes } from "node:crypto";
import { readSettings } from "../../src/config/settings";
import { LoginDto } from "../../src/modules/auth/auth.dto";
import {
  hashPassword,
  validatePassword,
} from "../../src/modules/auth/credentials";

describe("password hashing", () => {
  it("uses salted bcrypt hashes at the configured cost and verifies with bcrypt", async () => {
    const settings = readSettings({
      NODE_ENV: "test",
      DATABASE_URL: "postgres://localhost/qariaty_test",
      JWT_SECRET: randomBytes(32).toString("hex"),
    });
    const password = "ordinary-passphrase-47";
    const firstHash = await hashPassword(password, settings.BCRYPT_ROUNDS);
    const secondHash = await hashPassword(password, settings.BCRYPT_ROUNDS);

    expect(settings.BCRYPT_ROUNDS).toBeGreaterThanOrEqual(10);
    expect(bcrypt.getRounds(firstHash)).toBe(settings.BCRYPT_ROUNDS);
    expect(firstHash).not.toBe(password);
    expect(secondHash).not.toBe(firstHash);
    await expect(bcrypt.compare(password, firstHash)).resolves.toBe(true);
    await expect(
      bcrypt.compare("different-passphrase-47", firstHash),
    ).resolves.toBe(false);
  });
});

describe.each([
  { name: "empty", password: "", valid: false },
  { name: "too short", password: "short-pass", valid: false },
  { name: "minimum length", password: "abcdefghijkl", valid: true },
  { name: "maximum ASCII byte length", password: "x".repeat(72), valid: true },
  {
    name: "above maximum character length",
    password: "x".repeat(73),
    valid: false,
  },
  { name: "maximum UTF-8 byte length", password: "é".repeat(36), valid: true },
  {
    name: "above maximum UTF-8 byte length",
    password: "é".repeat(37),
    valid: false,
  },
])("$name password policy", ({ password, valid }) => {
  it(valid ? "is accepted" : "is rejected", () => {
    if (valid) {
      expect(() => validatePassword(password)).not.toThrow();
    } else {
      expect(() => validatePassword(password)).toThrow(BadRequestException);
    }
  });
});

it.each([
  { name: "short", password: "x".repeat(11), rejected: true },
  { name: "minimum length", password: "x".repeat(12), rejected: false },
  { name: "maximum length", password: "x".repeat(72), rejected: false },
  { name: "over maximum length", password: "x".repeat(73), rejected: true },
  { name: "non-string", password: 42, rejected: true },
])(
  "applies login DTO string and length validation to $name passwords",
  async ({ password, rejected }) => {
    const errors = await validate(
      plainToInstance(LoginDto, {
        email: "person@example.test",
        password,
      }),
    );
    const hasPasswordError = errors.some(
      ({ property }) => property === "password",
    );

    expect(hasPasswordError).toBe(rejected);
  },
);
