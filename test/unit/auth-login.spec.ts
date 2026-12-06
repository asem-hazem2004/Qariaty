import { UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import * as bcrypt from "bcrypt";
import { randomBytes, randomUUID } from "node:crypto";
import { DataSource } from "typeorm";
import { readSettings } from "../../src/config/settings";
import { Account, Role } from "../../src/database/models";
import { AuthService } from "../../src/modules/auth/auth.service";

const suppliedPassword = "Unrelated-test-password-23";

function createService(
  account: Account | null,
  settings: ReturnType<typeof readSettings>,
) {
  const query = {
    addSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    getOne: jest.fn().mockResolvedValue(account),
  };
  const repository = {
    createQueryBuilder: jest.fn(() => query),
  };
  const db = {
    getRepository: jest.fn(() => repository),
  } as unknown as DataSource;
  const jwt = new JwtService({
    secret: settings.JWT_SECRET,
    signOptions: { algorithm: "HS256" },
  });
  return new AuthService(db, jwt, settings);
}

async function failureMessage(
  service: AuthService,
  email: string,
): Promise<string> {
  try {
    await service.login({ email, password: suppliedPassword });
  } catch (error) {
    if (!(error instanceof UnauthorizedException)) throw error;
    return error.message;
  }
  throw new Error("Expected login to reject invalid credentials");
}

describe("login failure responses", () => {
  it("uses the same unauthorized message for unknown accounts and wrong passwords", async () => {
    const settings = readSettings({
      NODE_ENV: "test",
      DATABASE_URL: "postgres://localhost/qariaty_test",
      JWT_SECRET: randomBytes(32).toString("hex"),
      BCRYPT_ROUNDS: "10",
    });
    const account: Account = {
      id: randomUUID(),
      email: "known@example.test",
      passwordHash: await bcrypt.hash("Another-test-password-42", 10),
      role: Role.EDITOR,
      active: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const unknownAccountMessage = await failureMessage(
      createService(null, settings),
      "unknown@example.test",
    );
    const wrongPasswordMessage = await failureMessage(
      createService(account, settings),
      account.email,
    );

    expect(unknownAccountMessage).toBe(wrongPasswordMessage);
    expect(unknownAccountMessage).toBe("Invalid credentials");
  });
});
