import { UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { randomBytes, randomUUID } from "node:crypto";
import { DataSource } from "typeorm";
import { readSettings } from "../../src/config/settings";
import { Account, Role } from "../../src/database/models";
import { AuthService } from "../../src/modules/auth/auth.service";

const audience = "qaryati-api";
const issuer = "qaryati";

function jwtService(
  secret: string,
  algorithm: "HS256" | "HS384" = "HS256",
  claims: { audience: string; issuer: string } = { audience, issuer },
): JwtService {
  return new JwtService({
    secret,
    signOptions: {
      algorithm,
      expiresIn: 60,
      audience: claims.audience,
      issuer: claims.issuer,
    },
    verifyOptions: {
      algorithms: ["HS256"],
      audience: claims.audience,
      issuer: claims.issuer,
    },
  });
}

function settings() {
  return readSettings({
    NODE_ENV: "test",
    DATABASE_URL: "postgres://localhost/qariaty_test",
    JWT_SECRET: randomBytes(32).toString("hex"),
    BCRYPT_ROUNDS: "10",
  });
}

function account(id: string): Account {
  return {
    id,
    email: "viewer@example.test",
    passwordHash: "unused-test-hash",
    role: Role.VIEWER,
    active: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

function serviceWithAccount(
  jwt: JwtService,
  record: Account | null = account(randomUUID()),
) {
  const repository = {
    findOneBy: jest.fn().mockResolvedValue(record),
  };
  const db = {
    getRepository: jest.fn(() => repository),
  } as unknown as DataSource;
  const auth = new AuthService(db, jwt, settings());
  return { auth, repository };
}

describe("JWT authentication", () => {
  it("rejects malformed, tampered, wrong-key, wrong-algorithm, and expired tokens", async () => {
    const secret = randomBytes(32).toString("hex");
    const jwt = jwtService(secret);
    const id = randomUUID();
    const token = await jwt.signAsync({ sub: id });
    const segments = token.split(".");
    const payload = JSON.parse(
      Buffer.from(segments[1], "base64url").toString("utf8"),
    ) as Record<string, unknown>;
    payload.sub = randomUUID();
    const tampered = `${segments[0]}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.${segments[2]}`;
    const wrongKeyToken = await jwtService(
      randomBytes(32).toString("hex"),
    ).signAsync({ sub: id });
    const wrongAlgorithmToken = await jwtService(secret, "HS384").signAsync({
      sub: id,
    });
    const wrongIssuerToken = await jwtService(secret, "HS256", {
      audience,
      issuer: "untrusted-issuer",
    }).signAsync({ sub: id });
    const wrongAudienceToken = await jwtService(secret, "HS256", {
      audience: "untrusted-audience",
      issuer,
    }).signAsync({ sub: id });
    const expiredToken = await jwt.signAsync({ sub: id }, { expiresIn: -1 });
    const { auth, repository } = serviceWithAccount(jwt);

    for (const invalidToken of [
      "not-a-jwt",
      tampered,
      wrongKeyToken,
      wrongAlgorithmToken,
      wrongIssuerToken,
      wrongAudienceToken,
      expiredToken,
    ]) {
      await expect(auth.authenticate(invalidToken)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    }

    expect(repository.findOneBy).not.toHaveBeenCalled();
  });

  it("rejects unsigned tokens and tokens with an invalid subject", async () => {
    const jwt = jwtService(randomBytes(32).toString("hex"));
    const unsignedHeader = Buffer.from(
      JSON.stringify({ alg: "none", typ: "JWT" }),
    ).toString("base64url");
    const unsignedPayload = Buffer.from(
      JSON.stringify({ sub: randomUUID(), aud: audience, iss: issuer }),
    ).toString("base64url");
    const unsignedToken = `${unsignedHeader}.${unsignedPayload}.`;
    const invalidSubjectToken = await jwt.signAsync({ sub: "not-a-uuid" });
    const { auth, repository } = serviceWithAccount(jwt);

    await expect(auth.authenticate(unsignedToken)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(auth.authenticate(invalidSubjectToken)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(repository.findOneBy).not.toHaveBeenCalled();
  });

  it("loads identity and role from the active account, not token-supplied fields", async () => {
    const jwt = jwtService(randomBytes(32).toString("hex"));
    const id = randomUUID();
    const record = account(id);
    const { auth, repository } = serviceWithAccount(jwt, record);
    const token = await jwt.signAsync({
      sub: id,
      userId: randomUUID(),
      role: Role.ADMIN,
    });

    await expect(auth.authenticate(token)).resolves.toMatchObject({
      id,
      role: Role.VIEWER,
    });
    expect(repository.findOneBy).toHaveBeenCalledWith({
      id,
      active: true,
    });
  });

  it("rejects a valid token when its account is unavailable", async () => {
    const jwt = jwtService(randomBytes(32).toString("hex"));
    const { auth } = serviceWithAccount(jwt, null);
    const token = await jwt.signAsync({ sub: randomUUID() });

    await expect(auth.authenticate(token)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
